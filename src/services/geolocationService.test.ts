import { Geolocation } from '@capacitor/geolocation';

import { buildMapUrl, formatCoordinates, getCurrentCoordinates, LocationError } from './geolocationService';

jest.mock('@capacitor/geolocation', () => ({
  Geolocation: { checkPermissions: jest.fn(), requestPermissions: jest.fn(), getCurrentPosition: jest.fn() },
}));

const geo = Geolocation as unknown as Record<
  'checkPermissions' | 'requestPermissions' | 'getCurrentPosition',
  jest.Mock
>;

const perms = (location: string, coarseLocation = location) => ({ location, coarseLocation });
const position = { coords: { latitude: -33.4372, longitude: -70.6506, accuracy: 12 } };

beforeEach(() => jest.resetAllMocks());

describe('getCurrentCoordinates', () => {
  it('reads the position without asking when permission is already granted', async () => {
    geo.checkPermissions.mockResolvedValue(perms('granted'));
    geo.getCurrentPosition.mockResolvedValue(position);

    await expect(getCurrentCoordinates()).resolves.toEqual({ latitude: -33.4372, longitude: -70.6506, accuracy: 12 });
    expect(geo.requestPermissions).not.toHaveBeenCalled();
    expect(geo.getCurrentPosition).toHaveBeenCalledWith(expect.objectContaining({ enableHighAccuracy: true }));
  });

  it('requests permission when it is still undecided and then reads the position', async () => {
    geo.checkPermissions.mockResolvedValue(perms('prompt'));
    geo.requestPermissions.mockResolvedValue(perms('granted'));
    geo.getCurrentPosition.mockResolvedValue(position);

    await expect(getCurrentCoordinates()).resolves.toMatchObject({ latitude: -33.4372 });
    expect(geo.requestPermissions).toHaveBeenCalledTimes(1);
  });

  it('throws a "denied" error when the user refuses the request', async () => {
    geo.checkPermissions.mockResolvedValue(perms('prompt'));
    geo.requestPermissions.mockResolvedValue(perms('denied'));

    await expect(getCurrentCoordinates()).rejects.toMatchObject({ name: 'LocationError', kind: 'denied' });
    expect(geo.getCurrentPosition).not.toHaveBeenCalled();
  });

  it('treats the Android "prompt-with-rationale" answer as a refusal, not as a grant', async () => {
    geo.checkPermissions.mockResolvedValue(perms('prompt'));
    geo.requestPermissions.mockResolvedValue(perms('prompt-with-rationale'));

    await expect(getCurrentCoordinates()).rejects.toMatchObject({ kind: 'denied' });
  });

  it('explains how to recover when the permission was already denied', async () => {
    geo.checkPermissions.mockResolvedValue(perms('denied'));
    geo.requestPermissions.mockResolvedValue(perms('denied'));

    const error = await getCurrentCoordinates().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LocationError);
    expect((error as LocationError).message).toMatch(/Ajustes/);
  });

  it('accepts approximate location only and does not ask for high accuracy', async () => {
    geo.checkPermissions.mockResolvedValue({ location: 'denied', coarseLocation: 'granted' });
    geo.getCurrentPosition.mockResolvedValue(position);

    await getCurrentCoordinates();
    expect(geo.requestPermissions).not.toHaveBeenCalled();
    expect(geo.getCurrentPosition).toHaveBeenCalledWith(expect.objectContaining({ enableHighAccuracy: false }));
  });

  it('maps a GPS failure (timeout, no signal) to an "unavailable" error', async () => {
    geo.checkPermissions.mockResolvedValue(perms('granted'));
    geo.getCurrentPosition.mockRejectedValue(new Error('Location request timed out'));

    await expect(getCurrentCoordinates()).rejects.toMatchObject({ kind: 'unavailable' });
  });
});

describe('formatting helpers', () => {
  it('formats coordinates with five decimals', () => {
    expect(formatCoordinates(-33.43720123, -70.6506)).toBe('-33.43720, -70.65060');
  });

  it('builds an OpenStreetMap URL with marker and zoom', () => {
    expect(buildMapUrl(-33.4372, -70.6506)).toBe(
      'https://www.openstreetmap.org/?mlat=-33.437200&mlon=-70.650600#map=17/-33.437200/-70.650600',
    );
  });
});
