import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

import type { EventItem } from '../types/event';

type IcsEvent = Pick<
  EventItem,
  'id' | 'title' | 'description' | 'startsAt' | 'endsAt' | 'locationName' | 'latitude' | 'longitude'
>;

const CRLF = '\r\n';
const DEFAULT_DURATION_MS = 60 * 60 * 1000;

/** RFC 5545 section 3.3.5: UTC date-time, "YYYYMMDDTHHMMSSZ". */
export function toIcsDate(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/** RFC 5545 section 3.3.11: escape backslash, semicolon, comma and line breaks in TEXT values. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/**
 * RFC 5545 section 3.1: content lines are folded at 75 octets (not characters), continuation
 * lines start with one space. Folding never splits a multi-byte UTF-8 character.
 */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  let limit = 75;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > limit) {
      parts.push(current);
      current = '';
      size = 0;
      limit = 74; // the leading space of continuation lines counts too
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join(CRLF + ' ');
}

/** Builds a VCALENDAR with a single VEVENT. Lines end with CRLF, times are UTC. */
export function buildIcs(event: IcsEvent, now = new Date()): string {
  const start = new Date(event.startsAt);
  const end = event.endsAt ? new Date(event.endsAt) : new Date(start.getTime() + DEFAULT_DURATION_MS);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//IPSS//Eventos//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@eventos.ipss.cl`,
    `DTSTAMP:${toIcsDate(now)}`,
    `DTSTART:${toIcsDate(start)}`,
    `DTEND:${toIcsDate(end)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
  ];
  if (event.description) lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  if (event.locationName) lines.push(`LOCATION:${escapeIcsText(event.locationName)}`);
  if (event.latitude != null && event.longitude != null) {
    lines.push(`GEO:${event.latitude};${event.longitude}`);
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(foldLine).join(CRLF) + CRLF;
}

/** Safe file name: "Charla de Ionic" -> "charla-de-ionic.ics". */
export function icsFileName(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${slug || 'evento'}.ics`;
}

export type IcsOutcome = 'shared' | 'downloaded' | 'cancelled';

/**
 * Native: writes the file to the app cache with Filesystem and hands it to the share sheet, so the
 * user can open it in Google Calendar / Outlook. Web: regular file download.
 */
export async function exportEventIcs(event: IcsEvent): Promise<IcsOutcome> {
  const content = buildIcs(event);
  const fileName = icsFileName(event.title);

  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return 'downloaded';
  }

  const { uri } = await Filesystem.writeFile({
    path: fileName,
    data: content,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });
  try {
    await Share.share({ title: event.title, url: uri, dialogTitle: 'Agregar al calendario' });
    return 'shared';
  } catch (error) {
    if (error instanceof Error && /cancel/i.test(error.message)) return 'cancelled';
    throw error;
  }
}
