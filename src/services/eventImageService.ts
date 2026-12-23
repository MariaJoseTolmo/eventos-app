import { Camera, MediaTypeSelection } from '@capacitor/camera';

import { supabase } from '../lib/supabaseClient';

/**
 * Event photos: capture/pick -> (resized by the native plugin) -> upload to the private Supabase
 * bucket `event-images` -> keep only the storage path in events.image_url -> show through a
 * short-lived signed URL.
 *
 * Limitation (documented): uploading needs connectivity. Offline, the photo controls are disabled
 * with an explanation instead of queueing multi-megabyte blobs in Preferences (see BUG-001 of the
 * previous project, where base64 photos in Preferences ran the app out of memory).
 */

export const IMAGE_BUCKET = 'event-images';
/** Longest side in pixels. 1280 is sharp on a phone and keeps the JPEG around 150-300 KB. */
export const PHOTO_MAX_SIZE = 1280;
export const PHOTO_QUALITY = 70;
export const SIGNED_URL_TTL_SECONDS = 3600;

export type PhotoSource = 'camera' | 'gallery';

export class PhotoError extends Error {
  constructor(
    message: string,
    readonly kind: 'denied' | 'failed' | 'upload',
  ) {
    super(message);
    this.name = 'PhotoError';
  }
}

/** `<userId>/<eventId>.jpg`: the first folder must be the user id (storage policy). */
export function buildImagePath(userId: string, eventId: string): string {
  return `${userId}/${eventId}.jpg`;
}

/** Scales (width, height) down so the longest side is at most `max`. Never scales up. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Downscales and re-encodes the photo as JPEG in the WebView. The native plugin is asked to resize
 * too, but Camera.takePhoto returned the full capture (1392x1856 with a 1280 limit, BUG-015), so the
 * size that reaches Storage must not depend on it. If the image cannot be decoded the original is
 * kept: a big photo is better than a lost one.
 */
export async function resizeToJpeg(blob: Blob, maxSize = PHOTO_MAX_SIZE, quality = PHOTO_QUALITY / 100): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const target = fitWithin(bitmap.width, bitmap.height, maxSize);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext('2d');
    if (!context) return blob;
    context.drawImage(bitmap, 0, 0, target.width, target.height);
    bitmap.close();
    const encoded = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    return encoded ?? blob;
  } catch {
    return blob;
  }
}

export interface PickedPhoto {
  /** Local URL usable in <img> for the preview. */
  previewUrl: string;
  blob: Blob;
}

const isCancel = (error: unknown) => error instanceof Error && /cancel/i.test(error.message);

async function ensureCameraPermission(): Promise<void> {
  const current = await Camera.checkPermissions();
  if (current.camera === 'granted') return;
  const requested = await Camera.requestPermissions({ permissions: ['camera'] });
  // Allow-list: on Android a first refusal answers 'prompt-with-rationale', not 'denied'.
  if (requested.camera !== 'granted') {
    throw new PhotoError(
      current.camera === 'denied'
        ? 'Permiso de cámara denegado. Actívalo en Ajustes del dispositivo para tomar fotos.'
        : 'No se otorgó el permiso de cámara.',
      'denied',
    );
  }
}

/**
 * Takes a photo or picks one from the gallery. Returns null when the user cancels.
 * The gallery uses the Android photo picker, which needs no storage permission.
 */
export async function pickPhoto(source: PhotoSource): Promise<PickedPhoto | null> {
  try {
    let webPath: string | undefined;
    if (source === 'camera') {
      await ensureCameraPermission();
      const result = await Camera.takePhoto({
        quality: PHOTO_QUALITY,
        targetWidth: PHOTO_MAX_SIZE,
        targetHeight: PHOTO_MAX_SIZE,
        correctOrientation: true,
        saveToGallery: false,
      });
      webPath = result.webPath;
    } else {
      const { results } = await Camera.chooseFromGallery({
        mediaType: MediaTypeSelection.Photo,
        allowMultipleSelection: false,
        quality: PHOTO_QUALITY,
        targetWidth: PHOTO_MAX_SIZE,
        targetHeight: PHOTO_MAX_SIZE,
        correctOrientation: true,
      });
      webPath = results[0]?.webPath;
    }
    if (!webPath) return null;
    const blob = await resizeToJpeg(await (await fetch(webPath)).blob());
    return { previewUrl: URL.createObjectURL(blob), blob };
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    if (isCancel(error)) return null;
    throw new PhotoError('No se pudo obtener la foto. Inténtalo de nuevo.', 'failed');
  }
}

/** Uploads (or replaces) the photo and returns the storage path to keep in image_url. */
export async function uploadEventImage(userId: string, eventId: string, blob: Blob): Promise<string> {
  const path = buildImagePath(userId, eventId);
  const { error } = await supabase.storage
    .from(IMAGE_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new PhotoError('No se pudo subir la foto. Revisa tu conexión e inténtalo de nuevo.', 'upload');
  signedUrlCache.delete(path); // an overwritten photo must not keep showing the old one
  return path;
}

/** Best-effort cleanup: a leftover file is harmless, a failed delete must not break the UI. */
export async function deleteEventImage(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try {
    await supabase.storage.from(IMAGE_BUCKET).remove([path]);
    signedUrlCache.delete(path);
  } catch {
    // ignored on purpose
  }
}

interface CachedUrl {
  url: string;
  expiresAt: number;
}
const signedUrlCache = new Map<string, CachedUrl>();
/** Refresh a minute early so an image never starts loading with an about-to-expire URL. */
const EXPIRY_MARGIN_MS = 60_000;

interface PendingSign {
  resolvers: ((url: string | null) => void)[];
}
let pendingSigns = new Map<string, PendingSign>();

function cacheSigned(path: string, url: string, now: number): void {
  signedUrlCache.set(path, { url, expiresAt: now + SIGNED_URL_TTL_SECONDS * 1000 });
}

/** Signs every path requested during the same tick with ONE request (createSignedUrls). */
async function flushSignQueue(now: number): Promise<void> {
  const batch = pendingSigns;
  pendingSigns = new Map();
  const paths = [...batch.keys()];
  const settle = (path: string, url: string | null) => batch.get(path)?.resolvers.forEach((resolve) => resolve(url));
  try {
    const storage = supabase.storage.from(IMAGE_BUCKET);
    if (paths.length === 1) {
      const { data, error } = await storage.createSignedUrl(paths[0], SIGNED_URL_TTL_SECONDS);
      if (!error && data?.signedUrl) cacheSigned(paths[0], data.signedUrl, now);
      settle(paths[0], !error && data?.signedUrl ? data.signedUrl : null);
      return;
    }
    const { data, error } = await storage.createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
    const byPath = new Map((error ? [] : (data ?? [])).map((item) => [item.path, item.signedUrl]));
    for (const path of paths) {
      const url = byPath.get(path) ?? null;
      if (url) cacheSigned(path, url, now);
      settle(path, url);
    }
  } catch {
    paths.forEach((path) => settle(path, null));
  }
}

/**
 * Signed URL for a stored path, cached in memory so list rows do not re-sign on every render.
 * Requests made in the same tick (every row of the events list mounts together) are coalesced into
 * a single createSignedUrls call: N rows cost 1 round-trip instead of N.
 */
export function getSignedImageUrl(path: string, now = Date.now()): Promise<string | null> {
  const cached = signedUrlCache.get(path);
  if (cached && cached.expiresAt - EXPIRY_MARGIN_MS > now) return Promise.resolve(cached.url);
  return new Promise((resolve) => {
    const queued = pendingSigns.get(path);
    if (queued) {
      queued.resolvers.push(resolve);
      return;
    }
    const first = pendingSigns.size === 0;
    pendingSigns.set(path, { resolvers: [resolve] });
    if (first) queueMicrotask(() => void flushSignQueue(now));
  });
}

export const clearSignedUrlCache = (): void => signedUrlCache.clear();
