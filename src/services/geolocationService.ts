import { Geolocation, type PermissionStatus } from '@capacitor/geolocation';

/** Why a location could not be obtained. The UI maps each kind to a different message. */
export type LocationErrorKind = 'denied' | 'unavailable';

export class LocationError extends Error {
  constructor(
    message: string,
    readonly kind: LocationErrorKind,
  ) {
    super(message);
    this.name = 'LocationError';
  }
}

export interface Coordinates {
  latitude: number;
  longitude: number;
  /** Horizontal accuracy in metres, when the platform reports it. */
  accuracy?: number;
}

export const LOCATION_TIMEOUT_MS = 10000;

// Android 12+ lets the user grant only approximate location: `location` stays 'denied'
// while `coarseLocation` is 'granted'. Approximate is plenty to tag an event.
const hasAnyLocation = (status: PermissionStatus): boolean =>
  status.location === 'granted' || status.coarseLocation === 'granted';

const isDenied = (status: PermissionStatus): boolean =>
  status.location === 'denied' && status.coarseLocation === 'denied';

/**
 * Permission flow: check -> request -> read. Throws LocationError('denied') when the user
 * refuses (or already refused permanently) and LocationError('unavailable') when the GPS
 * cannot produce a fix (no signal, location services off, timeout).
 */
export async function getCurrentCoordinates(): Promise<Coordinates> {
  let status = await Geolocation.checkPermissions();

  if (isDenied(status)) {
    // 'denied' on Android can mean "refused twice": the system no longer shows the dialog.
    // Try once more anyway; if the platform still answers 'denied' the user must use Settings.
    status = await Geolocation.requestPermissions();
    if (!hasAnyLocation(status)) {
      throw new LocationError(
        'Permiso de ubicación denegado. Actívalo en Ajustes del dispositivo para usar tu ubicación.',
        'denied',
      );
    }
  } else if (!hasAnyLocation(status)) {
    status = await Geolocation.requestPermissions();
    // Allow-list on purpose: a first refusal on Android is 'prompt-with-rationale', not 'denied'.
    if (!hasAnyLocation(status)) {
      throw new LocationError('No se otorgó el permiso de ubicación.', 'denied');
    }
  }

  try {
    const position = await Geolocation.getCurrentPosition({
      // High accuracy needs the precise permission; asking for it with approximate access only
      // would make Android prompt again.
      enableHighAccuracy: status.location === 'granted',
      timeout: LOCATION_TIMEOUT_MS,
    });
    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy: position.coords.accuracy ?? undefined,
    };
  } catch {
    throw new LocationError(
      'No se pudo obtener tu ubicación. Revisa que el GPS esté activado e inténtalo de nuevo.',
      'unavailable',
    );
  }
}

/** "-33.43720, -70.65060": the text used as a place name when nothing better is available. */
export const formatCoordinates = (latitude: number, longitude: number): string =>
  `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

/** OpenStreetMap link centred on the point with a marker, opened from the event detail. */
export const buildMapUrl = (latitude: number, longitude: number): string =>
  `https://www.openstreetmap.org/?mlat=${latitude.toFixed(6)}&mlon=${longitude.toFixed(6)}#map=17/${latitude.toFixed(6)}/${longitude.toFixed(6)}`;
