import { Share } from '@capacitor/share';

import type { EventItem } from '../types/event';
import { formatEventDate } from '../utils/eventDates';

import { buildMapUrl } from './geolocationService';

/** Plain-text summary of an event, used as the body of the share sheet. */
export function buildShareText(
  event: Pick<EventItem, 'title' | 'startsAt' | 'endsAt' | 'locationName' | 'latitude' | 'longitude'>,
): string {
  const lines = [event.title, `Fecha: ${formatEventDate(event.startsAt)}`];
  if (event.endsAt) lines.push(`Hasta: ${formatEventDate(event.endsAt)}`);
  if (event.locationName) lines.push(`Lugar: ${event.locationName}`);
  if (event.latitude != null && event.longitude != null) {
    lines.push(`Mapa: ${buildMapUrl(event.latitude, event.longitude)}`);
  }
  return lines.join('\n');
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'unsupported';

const isCancel = (error: unknown) => error instanceof Error && /cancel/i.test(error.message);

/** Opens the system share sheet; on platforms without one it copies the text to the clipboard. */
export async function shareEvent(event: Parameters<typeof buildShareText>[0]): Promise<ShareOutcome> {
  const text = buildShareText(event);
  const { value: canShare } = await Share.canShare();
  if (!canShare) {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
    return 'unsupported';
  }
  try {
    await Share.share({ title: event.title, text, dialogTitle: 'Compartir evento' });
    return 'shared';
  } catch (error) {
    // Dismissing the sheet rejects on Android/iOS: that is a user choice, not a failure.
    if (isCancel(error)) return 'cancelled';
    throw error;
  }
}
