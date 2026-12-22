import { formatCoordinates } from './geolocationService';

/**
 * Reverse geocoding with Nominatim (OpenStreetMap).
 * Usage policy: https://operations.osmfoundation.org/policies/nominatim/
 *  - at most 1 request per second          -> requests go through a serial queue with a 1100 ms gap
 *  - identify the application              -> the WebView sends its own Referer (https://localhost/) and
 *                                             a generic `User-Agent` cannot be overridden from fetch();
 *                                             no personal data is ever added to the request
 *  - cache results                         -> in-memory cache keyed by coordinates rounded to ~11 m
 *  - no heavy/repeated use                 -> identical in-flight requests share one fetch
 * A failed or slow lookup never blocks the user: the caller gets "lat, lng" text instead.
 */

export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/reverse';
export const MIN_INTERVAL_MS = 1100;
export const REQUEST_TIMEOUT_MS = 8000;
const CACHE_DECIMALS = 4;
const MAX_CACHE_ENTRIES = 100;

export type GeocodeSource = 'network' | 'cache' | 'fallback';

export interface GeocodeResult {
  name: string;
  source: GeocodeSource;
}

export interface GeocodingStats {
  /** Lookups asked for (cache hits + network attempts + shared in-flight). */
  lookups: number;
  /** HTTP requests actually sent to Nominatim. */
  requests: number;
  cacheHits: number;
  fallbacks: number;
}

interface NominatimAddress {
  road?: string;
  pedestrian?: string;
  house_number?: string;
  suburb?: string;
  neighbourhood?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  [key: string]: string | undefined;
}

interface NominatimResponse {
  name?: string;
  display_name?: string;
  address?: NominatimAddress;
  error?: string;
}

/** Builds a short, readable place name: "Plaza de Armas 951, Santiago". */
export function summarizeAddress(data: NominatimResponse): string | null {
  const address = data.address;
  if (address) {
    const road = address.road ?? address.pedestrian;
    const street = road ? [road, address.house_number].filter(Boolean).join(' ') : undefined;
    const area = address.suburb ?? address.neighbourhood;
    const city = address.city ?? address.town ?? address.village ?? address.municipality;
    const parts = [data.name && data.name !== road ? data.name : undefined, street, area, city].filter(
      (part): part is string => Boolean(part),
    );
    // Drop duplicates such as city === neighbourhood.
    const unique = parts.filter((part, index) => parts.indexOf(part) === index);
    if (unique.length > 0) return unique.slice(0, 3).join(', ');
  }
  return data.display_name ? data.display_name.split(',').slice(0, 3).join(',').trim() : null;
}

export interface GeocoderOptions {
  fetchFn?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  minIntervalMs?: number;
  timeoutMs?: number;
}

export interface Geocoder {
  reverseGeocode: (latitude: number, longitude: number) => Promise<GeocodeResult>;
  getStats: () => GeocodingStats;
  clear: () => void;
}

export function createGeocoder(options: GeocoderOptions = {}): Geocoder {
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const now = options.now ?? (() => Date.now());
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const minIntervalMs = options.minIntervalMs ?? MIN_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;

  const cache = new Map<string, string>();
  const inFlight = new Map<string, Promise<GeocodeResult>>();
  const stats: GeocodingStats = { lookups: 0, requests: 0, cacheHits: 0, fallbacks: 0 };
  let queue: Promise<unknown> = Promise.resolve();
  let lastRequestAt = Number.NEGATIVE_INFINITY;

  const keyOf = (latitude: number, longitude: number) =>
    `${latitude.toFixed(CACHE_DECIMALS)},${longitude.toFixed(CACHE_DECIMALS)}`;

  /** Serial queue: each request waits until `minIntervalMs` passed since the previous one started. */
  function throttled<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(async () => {
      const wait = lastRequestAt + minIntervalMs - now();
      if (wait > 0) await sleep(wait);
      lastRequestAt = now();
      return task();
    });
    queue = run.catch(() => undefined);
    return run;
  }

  async function fetchName(latitude: number, longitude: number): Promise<string | null> {
    const params = new URLSearchParams({
      format: 'jsonv2',
      lat: String(latitude),
      lon: String(longitude),
      zoom: '18',
      addressdetails: '1',
      'accept-language': 'es',
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      stats.requests++;
      const response = await fetchFn(`${NOMINATIM_URL}?${params.toString()}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) return null;
      const data = (await response.json()) as NominatimResponse;
      if (data.error) return null;
      return summarizeAddress(data);
    } catch {
      return null; // network failure, abort (timeout) or malformed JSON: all degrade the same way
    } finally {
      clearTimeout(timer);
    }
  }

  async function reverseGeocode(latitude: number, longitude: number): Promise<GeocodeResult> {
    stats.lookups++;
    const key = keyOf(latitude, longitude);

    const cached = cache.get(key);
    if (cached !== undefined) {
      stats.cacheHits++;
      return { name: cached, source: 'cache' };
    }

    const shared = inFlight.get(key);
    if (shared) return shared;

    const lookup = throttled(() => fetchName(latitude, longitude))
      .then((name): GeocodeResult => {
        if (name) {
          if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
          cache.set(key, name);
          return { name, source: 'network' };
        }
        stats.fallbacks++;
        return { name: formatCoordinates(latitude, longitude), source: 'fallback' };
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, lookup);
    return lookup;
  }

  return {
    reverseGeocode,
    getStats: (): GeocodingStats => ({ ...stats }),
    clear: () => {
      cache.clear();
      inFlight.clear();
    },
  };
}

const defaultGeocoder = createGeocoder();

export const reverseGeocode = defaultGeocoder.reverseGeocode;
export const getGeocodingStats = defaultGeocoder.getStats;
