import type { EventItem } from '../types/event';

const pad = (n: number): string => String(n).padStart(2, '0');

/** ISO instant -> local "YYYY-MM-DDTHH:mm:00" (no offset), the value format IonDatetime works with. */
export function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}

/** Local "YYYY-MM-DDTHH:mm[:ss]" (no offset) -> ISO UTC instant. */
export function fromLocalInputValue(local: string): string {
  return new Date(local).toISOString();
}

/** Next full hour after `now`: the default start for a new event. */
export function defaultStart(now = new Date()): string {
  const d = new Date(now);
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return toLocalInputValue(d.toISOString());
}

/** One hour after the given local value: the default end. */
export function defaultEnd(startLocal: string): string {
  const d = new Date(startLocal);
  d.setHours(d.getHours() + 1);
  return toLocalInputValue(d.toISOString());
}

const dateTimeFormat = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' });

export function formatEventDate(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

/** An event is over once its end (or its start when it has no end) is in the past. */
export function isPastEvent(event: Pick<EventItem, 'startsAt' | 'endsAt'>, now = new Date()): boolean {
  return new Date(event.endsAt ?? event.startsAt).getTime() < now.getTime();
}

/** Upcoming events soonest first, then past events most recent first. */
export function partitionEvents(events: EventItem[], now = new Date()): { upcoming: EventItem[]; past: EventItem[] } {
  // Compare instants, not strings: Supabase returns "+00:00" offsets while toISOString() uses "Z".
  const byStart = (a: EventItem, b: EventItem) => Date.parse(a.startsAt) - Date.parse(b.startsAt);
  const upcoming = events.filter((e) => !isPastEvent(e, now)).sort(byStart);
  const past = events.filter((e) => isPastEvent(e, now)).sort((a, b) => byStart(b, a));
  return { upcoming, past };
}
