import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import { buildIcs, escapeIcsText, exportEventIcs, foldLine, icsFileName, toIcsDate } from './icsService';

jest.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: jest.fn() } }));
jest.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: jest.fn() },
}));
jest.mock('@capacitor/share', () => ({ Share: { share: jest.fn() } }));

const native = Capacitor.isNativePlatform as jest.Mock;
const writeFile = Filesystem.writeFile as jest.Mock;
const share = Share.share as jest.Mock;

const NOW = new Date('2035-06-01T12:00:00Z');
const event = {
  id: '3f2b8c1e-9a4d-4e7b-8c55-0d1f6a7b9e21',
  title: 'Charla de Ionic',
  description: 'Introducción',
  startsAt: '2035-06-15T14:00:00Z',
  endsAt: '2035-06-15T16:30:00Z',
  locationName: 'Sala 101',
  latitude: null,
  longitude: null,
};

beforeEach(() => jest.resetAllMocks());

describe('toIcsDate', () => {
  it('formats UTC date-times as YYYYMMDDTHHMMSSZ without milliseconds', () => {
    expect(toIcsDate('2035-06-15T14:00:00.000Z')).toBe('20350615T140000Z');
    expect(toIcsDate('2035-06-15T10:00:00-04:00')).toBe('20350615T140000Z');
  });
});

describe('escapeIcsText', () => {
  it('escapes backslash, semicolon, comma and newlines (RFC 5545 3.3.11)', () => {
    expect(escapeIcsText('a\\b; c, d\ne\r\nf')).toBe('a\\\\b\\; c\\, d\\ne\\nf');
  });

  it('leaves plain text and accents untouched', () => {
    expect(escapeIcsText('Reunión de equipo')).toBe('Reunión de equipo');
  });
});

describe('foldLine', () => {
  it('leaves short lines alone', () => {
    expect(foldLine('SUMMARY:Hola')).toBe('SUMMARY:Hola');
  });

  it('folds long lines at 75 octets with a CRLF + space continuation', () => {
    const folded = foldLine(`DESCRIPTION:${'a'.repeat(200)}`);
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(2);
    expect(parts[0]).toHaveLength(75);
    expect(parts.slice(1).every((p) => p.startsWith(' ') && p.length <= 75)).toBe(true);
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join('')).toBe(`DESCRIPTION:${'a'.repeat(200)}`);
  });

  it('counts bytes, not characters, and never splits a multi-byte character', () => {
    const line = `SUMMARY:${'ñ'.repeat(80)}`;
    const parts = foldLine(line).split('\r\n');
    const encoder = new TextEncoder();
    expect(parts.every((p) => encoder.encode(p).length <= 75)).toBe(true);
    expect(parts.map((p, i) => (i === 0 ? p : p.slice(1))).join('')).toBe(line);
  });
});

describe('buildIcs', () => {
  const lines = (text: string) => text.split('\r\n');

  it('produces a VCALENDAR with one VEVENT, CRLF line endings and a trailing CRLF', () => {
    const ics = buildIcs(event, NOW);
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/); // no bare LF or CR anywhere
    const l = lines(ics);
    expect(l[0]).toBe('BEGIN:VCALENDAR');
    expect(l).toContain('VERSION:2.0');
    expect(l).toContain('BEGIN:VEVENT');
    expect(l).toContain('END:VEVENT');
    expect(l[l.length - 2]).toBe('END:VCALENDAR');
  });

  it('writes UTC times, a stable UID and the stamp of the export', () => {
    const l = lines(buildIcs(event, NOW));
    expect(l).toContain('DTSTART:20350615T140000Z');
    expect(l).toContain('DTEND:20350615T163000Z');
    expect(l).toContain('DTSTAMP:20350601T120000Z');
    expect(l).toContain(`UID:${event.id}@eventos.ipss.cl`);
  });

  it('defaults the end to one hour after the start when the event has none', () => {
    expect(lines(buildIcs({ ...event, endsAt: null }, NOW))).toContain('DTEND:20350615T150000Z');
  });

  it('escapes special characters in title, description and location', () => {
    const ics = buildIcs(
      {
        ...event,
        title: 'Taller; Ionic, nivel 1',
        description: 'Línea 1\nLínea 2',
        locationName: 'Sala 101, Edificio A',
      },
      NOW,
    );
    expect(ics).toContain('SUMMARY:Taller\\; Ionic\\, nivel 1\r\n');
    expect(ics).toContain('DESCRIPTION:Línea 1\\nLínea 2\r\n');
    expect(ics).toContain('LOCATION:Sala 101\\, Edificio A\r\n');
  });

  it('adds GEO only when the event has coordinates, and omits empty optional fields', () => {
    const bare = buildIcs({ ...event, description: null, locationName: null }, NOW);
    expect(bare).not.toMatch(/DESCRIPTION|LOCATION|GEO/);
    expect(buildIcs({ ...event, latitude: -33.4372, longitude: -70.6506 }, NOW)).toContain('GEO:-33.4372;-70.6506\r\n');
  });

  it('keeps every content line within 75 octets', () => {
    const ics = buildIcs({ ...event, description: 'palabra '.repeat(60) }, NOW);
    const encoder = new TextEncoder();
    expect(lines(ics).every((l) => encoder.encode(l).length <= 75)).toBe(true);
  });
});

describe('icsFileName', () => {
  it('builds a safe slug', () => {
    expect(icsFileName('Charla de Ionic: ¡Introducción!')).toBe('charla-de-ionic-introduccion.ics');
    expect(icsFileName('???')).toBe('evento.ics');
  });
});

describe('exportEventIcs', () => {
  it('on a device writes the file to the cache and shares its URI', async () => {
    native.mockReturnValue(true);
    writeFile.mockResolvedValue({ uri: 'file:///data/cache/charla-de-ionic.ics' });
    share.mockResolvedValue({});

    await expect(exportEventIcs(event)).resolves.toBe('shared');
    expect(writeFile).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'charla-de-ionic.ics', directory: Directory.Cache, encoding: 'utf8' }),
    );
    expect(writeFile.mock.calls[0][0].data).toContain('BEGIN:VCALENDAR');
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: 'file:///data/cache/charla-de-ionic.ics' }));
  });

  it('treats dismissing the share sheet as a cancellation', async () => {
    native.mockReturnValue(true);
    writeFile.mockResolvedValue({ uri: 'file:///x.ics' });
    share.mockRejectedValue(new Error('Share canceled'));

    await expect(exportEventIcs(event)).resolves.toBe('cancelled');
  });

  it('on the web downloads the file through a temporary link', async () => {
    native.mockReturnValue(false);
    const createObjectURL = jest.fn(() => 'blob:ics');
    const revokeObjectURL = jest.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    await expect(exportEventIcs(event)).resolves.toBe('downloaded');
    expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: 'text/calendar;charset=utf-8' }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:ics');
    expect(writeFile).not.toHaveBeenCalled();
    click.mockRestore();
  });
});
