import { createGeocoder, summarizeAddress } from './geocodingService';

const response = (body: unknown, ok = true) => ({ ok, json: async () => body }) as unknown as Response;

const museum = {
  name: 'Museo Histórico Nacional',
  display_name: 'Museo Histórico Nacional, 951, Plaza de Armas, Santiago, Chile',
  address: { road: 'Plaza de Armas', house_number: '951', city: 'Santiago', neighbourhood: 'Santiago' },
};

/** Fake clock: sleep() advances time instead of waiting, so rate limiting is testable in ms. */
function setup(fetchFn: jest.Mock, extra: Parameters<typeof createGeocoder>[0] = {}) {
  let time = 1_000_000;
  const sleeps: number[] = [];
  const geocoder = createGeocoder({
    fetchFn: fetchFn as unknown as typeof fetch,
    now: () => time,
    sleep: async (ms) => {
      sleeps.push(ms);
      time += ms;
    },
    ...extra,
  });
  return { geocoder, sleeps, advance: (ms: number) => (time += ms) };
}

describe('summarizeAddress', () => {
  it('builds a short name without duplicated parts', () => {
    expect(summarizeAddress(museum)).toBe('Museo Histórico Nacional, Plaza de Armas 951, Santiago');
  });

  it('falls back to the first parts of display_name when there is no address', () => {
    expect(summarizeAddress({ display_name: 'A, B, C, D, E' })).toBe('A, B, C');
  });

  it('returns null when there is nothing usable', () => {
    expect(summarizeAddress({})).toBeNull();
  });
});

describe('reverseGeocode', () => {
  it('queries Nominatim with the coordinates, Spanish language and a JSON accept header', async () => {
    const fetchFn = jest.fn().mockResolvedValue(response(museum));
    const { geocoder } = setup(fetchFn);

    const result = await geocoder.reverseGeocode(-33.4372, -70.6506);

    expect(result).toEqual({ name: 'Museo Histórico Nacional, Plaza de Armas 951, Santiago', source: 'network' });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toContain('https://nominatim.openstreetmap.org/reverse?');
    expect(url).toContain('lat=-33.4372');
    expect(url).toContain('lon=-70.6506');
    expect(url).toContain('accept-language=es');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    // Only the coordinates leave the device: no e-mail, user id or any other personal data.
    expect(url).not.toMatch(/email|user/i);
  });

  it('serves a repeated lookup from the cache without a second request (measurable)', async () => {
    const fetchFn = jest.fn().mockResolvedValue(response(museum));
    const { geocoder } = setup(fetchFn);

    const first = await geocoder.reverseGeocode(-33.4372, -70.6506);
    const second = await geocoder.reverseGeocode(-33.4372, -70.6506);

    expect(second).toEqual({ name: first.name, source: 'cache' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(geocoder.getStats()).toMatchObject({ lookups: 2, requests: 1, cacheHits: 1 });
  });

  it('shares the cache between points that round to the same ~11 m cell', async () => {
    const fetchFn = jest.fn().mockResolvedValue(response(museum));
    const { geocoder } = setup(fetchFn);

    await geocoder.reverseGeocode(-33.43721, -70.65061);
    const near = await geocoder.reverseGeocode(-33.43724, -70.65063);

    expect(near.source).toBe('cache');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('does not reuse the cache for a point in another cell', async () => {
    const fetchFn = jest.fn().mockResolvedValue(response(museum));
    const { geocoder } = setup(fetchFn);

    await geocoder.reverseGeocode(-33.4372, -70.6506);
    await geocoder.reverseGeocode(-33.4472, -70.6506);

    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('shares one request between identical concurrent lookups', async () => {
    const fetchFn = jest.fn().mockResolvedValue(response(museum));
    const { geocoder } = setup(fetchFn);

    const [a, b] = await Promise.all([
      geocoder.reverseGeocode(-33.4372, -70.6506),
      geocoder.reverseGeocode(-33.4372, -70.6506),
    ]);

    expect(a.name).toBe(b.name);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('spaces different requests at least 1 second apart (usage policy)', async () => {
    const fetchFn = jest.fn().mockResolvedValue(response(museum));
    const { geocoder, sleeps } = setup(fetchFn);

    await Promise.all([geocoder.reverseGeocode(1, 1), geocoder.reverseGeocode(2, 2), geocoder.reverseGeocode(3, 3)]);

    expect(fetchFn).toHaveBeenCalledTimes(3);
    // The first goes out at once, the 2nd and 3rd each wait the full interval.
    expect(sleeps).toEqual([1100, 1100]);
  });

  it('does not wait when enough time already passed since the last request', async () => {
    const fetchFn = jest.fn().mockResolvedValue(response(museum));
    const { geocoder, sleeps, advance } = setup(fetchFn);

    await geocoder.reverseGeocode(1, 1);
    advance(5000);
    await geocoder.reverseGeocode(2, 2);

    expect(sleeps).toEqual([]);
  });

  it('falls back to "lat, lng" when the server answers with an error status', async () => {
    const fetchFn = jest.fn().mockResolvedValue(response({}, false));
    const { geocoder } = setup(fetchFn);

    await expect(geocoder.reverseGeocode(-33.4372, -70.6506)).resolves.toEqual({
      name: '-33.43720, -70.65060',
      source: 'fallback',
    });
    expect(geocoder.getStats().fallbacks).toBe(1);
  });

  it('falls back when Nominatim reports "Unable to geocode"', async () => {
    const fetchFn = jest.fn().mockResolvedValue(response({ error: 'Unable to geocode' }));
    const { geocoder } = setup(fetchFn);

    expect((await geocoder.reverseGeocode(0, 0)).source).toBe('fallback');
  });

  it('falls back when the network fails, and does not cache the failure', async () => {
    const fetchFn = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(response(museum));
    const { geocoder } = setup(fetchFn);

    expect((await geocoder.reverseGeocode(-33.4372, -70.6506)).source).toBe('fallback');
    expect((await geocoder.reverseGeocode(-33.4372, -70.6506)).source).toBe('network');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('aborts a request that exceeds the timeout and falls back', async () => {
    jest.useFakeTimers();
    try {
      const fetchFn = jest.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          }),
      );
      const geocoder = createGeocoder({
        fetchFn: fetchFn as unknown as typeof fetch,
        sleep: async () => undefined,
        timeoutMs: 8000,
      });

      const pending = geocoder.reverseGeocode(-33.4372, -70.6506);
      await jest.advanceTimersByTimeAsync(8000);

      await expect(pending).resolves.toMatchObject({ source: 'fallback' });
      expect(fetchFn.mock.calls[0][1].signal?.aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
