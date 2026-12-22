import { Share } from '@capacitor/share';

import { buildShareText, shareEvent } from './shareService';

jest.mock('@capacitor/share', () => ({ Share: { canShare: jest.fn(), share: jest.fn() } }));

const share = Share as unknown as Record<'canShare' | 'share', jest.Mock>;

const full = {
  title: 'Charla de Ionic',
  startsAt: '2035-06-15T14:00:00Z',
  endsAt: '2035-06-15T16:00:00Z',
  locationName: 'Sala 101',
  latitude: -33.4372,
  longitude: -70.6506,
};

beforeEach(() => jest.resetAllMocks());

describe('buildShareText', () => {
  it('includes title, dates, place and a map link', () => {
    const text = buildShareText(full);
    const lines = text.split('\n');
    expect(lines[0]).toBe('Charla de Ionic');
    expect(lines[1]).toMatch(/^Fecha: /);
    expect(lines[2]).toMatch(/^Hasta: /);
    expect(lines[3]).toBe('Lugar: Sala 101');
    expect(lines[4]).toBe(
      'Mapa: https://www.openstreetmap.org/?mlat=-33.437200&mlon=-70.650600#map=17/-33.437200/-70.650600',
    );
  });

  it('omits what the event does not have', () => {
    const text = buildShareText({ ...full, endsAt: null, locationName: null, latitude: null, longitude: null });
    expect(text.split('\n')).toHaveLength(2);
  });
});

describe('shareEvent', () => {
  it('opens the share sheet with the text', async () => {
    share.canShare.mockResolvedValue({ value: true });
    share.share.mockResolvedValue({});

    await expect(shareEvent(full)).resolves.toBe('shared');
    expect(share.share).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Charla de Ionic', text: buildShareText(full) }),
    );
  });

  it('treats dismissing the sheet as a cancellation, not an error', async () => {
    share.canShare.mockResolvedValue({ value: true });
    share.share.mockRejectedValue(new Error('Share canceled'));

    await expect(shareEvent(full)).resolves.toBe('cancelled');
  });

  it('propagates real failures', async () => {
    share.canShare.mockResolvedValue({ value: true });
    share.share.mockRejectedValue(new Error('no activity found'));

    await expect(shareEvent(full)).rejects.toThrow('no activity found');
  });

  it('copies the text to the clipboard when sharing is not supported', async () => {
    share.canShare.mockResolvedValue({ value: false });
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await expect(shareEvent(full)).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith(buildShareText(full));
    expect(share.share).not.toHaveBeenCalled();
  });
});
