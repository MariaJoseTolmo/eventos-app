import { Camera } from '@capacitor/camera';

import { supabase } from '../lib/supabaseClient';

import {
  buildImagePath,
  clearSignedUrlCache,
  fitWithin,
  resizeToJpeg,
  deleteEventImage,
  getSignedImageUrl,
  pickPhoto,
  PHOTO_MAX_SIZE,
  uploadEventImage,
} from './eventImageService';

jest.mock('../lib/supabaseClient', () => ({ supabase: { storage: { from: jest.fn() } } }));
jest.mock('@capacitor/camera', () => ({
  Camera: {
    checkPermissions: jest.fn(),
    requestPermissions: jest.fn(),
    takePhoto: jest.fn(),
    chooseFromGallery: jest.fn(),
  },
  MediaTypeSelection: { Photo: 0 },
}));

const camera = Camera as unknown as Record<
  'checkPermissions' | 'requestPermissions' | 'takePhoto' | 'chooseFromGallery',
  jest.Mock
>;
const storageFrom = supabase.storage.from as unknown as jest.Mock;
const bucket = { upload: jest.fn(), remove: jest.fn(), createSignedUrl: jest.fn(), createSignedUrls: jest.fn() };

const USER = 'u-1';
const EVENT = 'e-1';

beforeEach(() => {
  jest.resetAllMocks();
  clearSignedUrlCache();
  storageFrom.mockReturnValue(bucket);
  global.fetch = jest.fn().mockResolvedValue({ blob: async () => new Blob(['jpg'], { type: 'image/jpeg' }) });
  // jsdom has neither createImageBitmap nor object URLs: resizeToJpeg keeps the original, previews are fake.
  Object.assign(global, { createImageBitmap: undefined });
  Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:preview') });
});

describe('buildImagePath', () => {
  it('puts the user id first, as the storage policy requires', () => {
    expect(buildImagePath(USER, EVENT)).toBe('u-1/e-1.jpg');
  });
});

describe('fitWithin', () => {
  it.each([
    [1392, 1856, 1280, { width: 960, height: 1280 }],
    [4000, 3000, 1280, { width: 1280, height: 960 }],
    [800, 600, 1280, { width: 800, height: 600 }],
    [1280, 1280, 1280, { width: 1280, height: 1280 }],
  ])('%dx%d within %d -> %o', (w, h, max, expected) => {
    expect(fitWithin(w, h, max)).toEqual(expected);
  });
});

describe('resizeToJpeg', () => {
  const draw = jest.fn();
  const encoded = new Blob(['small'], { type: 'image/jpeg' });

  beforeEach(() => {
    draw.mockReset();
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ drawImage: draw } as unknown as CanvasRenderingContext2D);
    jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback: BlobCallback) => callback(encoded));
    Object.assign(global, {
      createImageBitmap: jest.fn().mockResolvedValue({ width: 1392, height: 1856, close: jest.fn() }),
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('draws the photo at the reduced size and returns the re-encoded JPEG', async () => {
    const original = new Blob(['x'.repeat(1000)], { type: 'image/jpeg' });

    const result = await resizeToJpeg(original, 1280, 0.7);

    expect(result).toBe(encoded);
    expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 960, 1280);
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.7);
  });

  it('keeps the original when the image cannot be decoded', async () => {
    (global.createImageBitmap as jest.Mock).mockRejectedValue(new Error('bad image'));
    const original = new Blob(['x']);

    await expect(resizeToJpeg(original)).resolves.toBe(original);
  });

  it('keeps the original when there is no 2D canvas', async () => {
    (HTMLCanvasElement.prototype.getContext as jest.Mock).mockReturnValue(null);
    const original = new Blob(['x']);

    await expect(resizeToJpeg(original)).resolves.toBe(original);
  });
});

describe('pickPhoto', () => {
  it('takes a resized photo after the permission is granted', async () => {
    camera.checkPermissions.mockResolvedValue({ camera: 'prompt', photos: 'prompt' });
    camera.requestPermissions.mockResolvedValue({ camera: 'granted', photos: 'granted' });
    camera.takePhoto.mockResolvedValue({ webPath: 'http://localhost/_capacitor_file_/photo.jpg' });

    const photo = await pickPhoto('camera');

    expect(photo?.previewUrl).toBe('blob:preview');
    expect(photo?.blob).toBeInstanceOf(Blob);
    expect(camera.takePhoto).toHaveBeenCalledWith(
      expect.objectContaining({ targetWidth: PHOTO_MAX_SIZE, targetHeight: PHOTO_MAX_SIZE, quality: 70 }),
    );
  });

  it('skips the request when the camera permission is already granted', async () => {
    camera.checkPermissions.mockResolvedValue({ camera: 'granted', photos: 'granted' });
    camera.takePhoto.mockResolvedValue({ webPath: 'x' });

    await pickPhoto('camera');
    expect(camera.requestPermissions).not.toHaveBeenCalled();
  });

  it('throws a denied PhotoError with a Settings hint when the permission was refused for good', async () => {
    camera.checkPermissions.mockResolvedValue({ camera: 'denied', photos: 'denied' });
    camera.requestPermissions.mockResolvedValue({ camera: 'denied', photos: 'denied' });

    await expect(pickPhoto('camera')).rejects.toMatchObject({
      name: 'PhotoError',
      kind: 'denied',
      message: expect.stringMatching(/Ajustes/),
    });
    expect(camera.takePhoto).not.toHaveBeenCalled();
  });

  it('treats "prompt-with-rationale" after the request as not granted', async () => {
    camera.checkPermissions.mockResolvedValue({ camera: 'prompt', photos: 'prompt' });
    camera.requestPermissions.mockResolvedValue({ camera: 'prompt-with-rationale', photos: 'prompt' });

    await expect(pickPhoto('camera')).rejects.toMatchObject({ kind: 'denied' });
  });

  it('returns null when the user cancels the camera', async () => {
    camera.checkPermissions.mockResolvedValue({ camera: 'granted', photos: 'granted' });
    camera.takePhoto.mockRejectedValue(new Error('User cancelled photos app'));

    await expect(pickPhoto('camera')).resolves.toBeNull();
  });

  it('picks from the gallery without asking for camera permission', async () => {
    camera.chooseFromGallery.mockResolvedValue({ results: [{ webPath: 'http://localhost/g.jpg' }] });

    const photo = await pickPhoto('gallery');

    expect(photo?.previewUrl).toBe('blob:preview');
    expect(camera.checkPermissions).not.toHaveBeenCalled();
  });

  it('returns null when the gallery picker returns nothing', async () => {
    camera.chooseFromGallery.mockResolvedValue({ results: [] });
    await expect(pickPhoto('gallery')).resolves.toBeNull();
  });

  it('wraps unexpected failures in a friendly PhotoError', async () => {
    camera.checkPermissions.mockResolvedValue({ camera: 'granted', photos: 'granted' });
    camera.takePhoto.mockRejectedValue(new Error('native crash'));

    await expect(pickPhoto('camera')).rejects.toMatchObject({ kind: 'failed' });
  });
});

describe('uploadEventImage', () => {
  it('uploads a JPEG to <user>/<event>.jpg, replacing an earlier photo, and returns the path', async () => {
    bucket.upload.mockResolvedValue({ error: null });
    const blob = new Blob(['x']);

    await expect(uploadEventImage(USER, EVENT, blob)).resolves.toBe('u-1/e-1.jpg');
    expect(storageFrom).toHaveBeenCalledWith('event-images');
    expect(bucket.upload).toHaveBeenCalledWith('u-1/e-1.jpg', blob, { contentType: 'image/jpeg', upsert: true });
  });

  it('throws an upload PhotoError when Storage rejects the file', async () => {
    bucket.upload.mockResolvedValue({ error: { message: 'Failed to fetch' } });

    await expect(uploadEventImage(USER, EVENT, new Blob(['x']))).rejects.toMatchObject({ kind: 'upload' });
  });
});

describe('getSignedImageUrl', () => {
  it('signs once and serves the next call from memory (measurable: one storage request)', async () => {
    bucket.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://signed/1' }, error: null });

    const first = await getSignedImageUrl('u-1/e-1.jpg', 0);
    const second = await getSignedImageUrl('u-1/e-1.jpg', 1000);

    expect(first).toBe('https://signed/1');
    expect(second).toBe('https://signed/1');
    expect(bucket.createSignedUrl).toHaveBeenCalledTimes(1);
  });

  it('signs again when the cached URL is about to expire', async () => {
    bucket.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://signed/1' }, error: null });

    await getSignedImageUrl('p.jpg', 0);
    await getSignedImageUrl('p.jpg', 3600_000 - 30_000);

    expect(bucket.createSignedUrl).toHaveBeenCalledTimes(2);
  });

  it('forgets the cached URL after the photo is replaced', async () => {
    bucket.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://signed/1' }, error: null });
    bucket.upload.mockResolvedValue({ error: null });

    await getSignedImageUrl('u-1/e-1.jpg', 0);
    await uploadEventImage(USER, EVENT, new Blob(['x']));
    await getSignedImageUrl('u-1/e-1.jpg', 1);

    expect(bucket.createSignedUrl).toHaveBeenCalledTimes(2);
  });

  it('coalesces the rows of one list into a single createSignedUrls request (BUG-021)', async () => {
    const paths = Array.from({ length: 10 }, (_, i) => `u-1/e-${i}.jpg`);
    bucket.createSignedUrls.mockResolvedValue({
      data: paths.map((path) => ({ path, signedUrl: `https://signed/${path}`, error: null })),
      error: null,
    });

    const urls = await Promise.all(paths.map((path) => getSignedImageUrl(path, 0)));

    expect(urls).toEqual(paths.map((path) => `https://signed/${path}`));
    expect(bucket.createSignedUrls).toHaveBeenCalledTimes(1);
    expect(bucket.createSignedUrl).not.toHaveBeenCalled();
    // and they are cached afterwards
    await getSignedImageUrl(paths[3], 1);
    expect(bucket.createSignedUrls).toHaveBeenCalledTimes(1);
  });

  it('shares one request between callers asking for the same path in the same tick', async () => {
    bucket.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://signed/1' }, error: null });
    const results = await Promise.all([getSignedImageUrl('same.jpg', 0), getSignedImageUrl('same.jpg', 0)]);
    expect(results).toEqual(['https://signed/1', 'https://signed/1']);
    expect(bucket.createSignedUrl).toHaveBeenCalledTimes(1);
  });

  it('resolves every row with null when the batch request fails', async () => {
    bucket.createSignedUrls.mockResolvedValue({ data: null, error: { message: 'offline' } });
    const urls = await Promise.all([getSignedImageUrl('a.jpg', 0), getSignedImageUrl('b.jpg', 0)]);
    expect(urls).toEqual([null, null]);
  });

  it('returns null when signing fails (e.g. offline)', async () => {
    bucket.createSignedUrl.mockResolvedValue({ data: null, error: { message: 'x' } });
    await expect(getSignedImageUrl('p.jpg')).resolves.toBeNull();
  });
});

describe('deleteEventImage', () => {
  it('removes the stored file', async () => {
    bucket.remove.mockResolvedValue({ error: null });
    await deleteEventImage('u-1/e-1.jpg');
    expect(bucket.remove).toHaveBeenCalledWith(['u-1/e-1.jpg']);
  });

  it('does nothing without a path and never throws', async () => {
    await deleteEventImage(null);
    expect(storageFrom).not.toHaveBeenCalled();

    bucket.remove.mockRejectedValue(new Error('offline'));
    await expect(deleteEventImage('p.jpg')).resolves.toBeUndefined();
  });
});
