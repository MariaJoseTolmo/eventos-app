import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';

import type { EventItem } from '../types/event';

import { getProfile } from './profileService';

/**
 * Local reminders (no server, no push): one notification per event, scheduled on the device
 * `reminder_minutes` before the event starts.
 *
 * Known limits, documented on purpose:
 *  - Reminders live on the device that created/edited the event; an event edited elsewhere is
 *    not rescheduled here until it is edited here too.
 *  - Changing the lead time in the profile only affects events saved afterwards.
 *  - Without the exact-alarm permission Android may deliver the notification a few minutes late.
 */

export const REMINDER_CHANNEL_ID = 'reminders';
export const DEFAULT_REMINDER_MINUTES = 30;

export interface ReminderSettings {
  minutes: number;
  enabled: boolean;
}

export type ReminderOutcome =
  /** Notification scheduled for `at`. */
  | { status: 'scheduled'; at: Date }
  /** The user turned reminders off in the profile. */
  | { status: 'disabled' }
  /** The reminder moment is already in the past. */
  | { status: 'past' }
  /** The user refused the notification permission. */
  | { status: 'denied' }
  /** Scheduling failed for another reason (plugin error). */
  | { status: 'error' };

/**
 * Deterministic notification id from the event UUID (FNV-1a, 32 bit, folded to a positive int).
 * Android notification ids are 32-bit ints, so the UUID cannot be used as is. The same event
 * always maps to the same id, which is what makes cancel/reschedule work without storing ids.
 */
export function notificationIdFor(eventId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < eventId.length; i++) {
    hash ^= eventId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const id = (hash >>> 0) & 0x7fffffff;
  return id === 0 ? 1 : id;
}

/** Moment the reminder should fire, or null when it would not be in the future. */
export function computeReminderTime(startsAt: string, minutesBefore: number, now = new Date()): Date | null {
  const at = new Date(new Date(startsAt).getTime() - minutesBefore * 60_000);
  return at.getTime() > now.getTime() ? at : null;
}

/** "Comienza en 30 minutos" / "Comienza en 1 hora" / "Comienza ahora". */
export function reminderBody(minutesBefore: number): string {
  if (minutesBefore <= 0) return 'Comienza ahora';
  if (minutesBefore < 60) return `Comienza en ${minutesBefore} ${minutesBefore === 1 ? 'minuto' : 'minutos'}`;
  if (minutesBefore % 60 === 0) {
    const hours = minutesBefore / 60;
    return `Comienza en ${hours} ${hours === 1 ? 'hora' : 'horas'}`;
  }
  return `Comienza en ${minutesBefore} minutos`;
}

/** check -> request -> graceful denial. Returns true when notifications may be shown. */
export async function ensureNotificationPermission(): Promise<boolean> {
  const current = await LocalNotifications.checkPermissions();
  if (current.display === 'granted') return true;
  const requested = await LocalNotifications.requestPermissions();
  return requested.display === 'granted';
}

/**
 * True only when the user already allowed exact alarms. Never prompts.
 * Why: with `isExactNotification` left at its default (true) the plugin opens the system
 * "Alarms & reminders" settings screen on Android 12+ the first time and keeps the schedule()
 * promise pending until the user comes back, which froze the save button (BUG-011).
 * A reminder "30 minutes before" does not need to-the-second accuracy, so the default is an
 * inexact alarm that still fires while the device is idle.
 */
async function canUseExactAlarms(): Promise<boolean> {
  if (Capacitor.getPlatform() !== 'android') return false;
  try {
    return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
  } catch {
    return false;
  }
}

let channelReady = false;

async function ensureChannel(): Promise<void> {
  if (channelReady || Capacitor.getPlatform() !== 'android') return;
  await LocalNotifications.createChannel({
    id: REMINDER_CHANNEL_ID,
    name: 'Recordatorios de eventos',
    description: 'Avisos antes de que comience un evento',
    importance: 4,
    visibility: 1,
  });
  channelReady = true;
}

export async function cancelReminder(eventId: string): Promise<void> {
  try {
    await LocalNotifications.cancel({ notifications: [{ id: notificationIdFor(eventId) }] });
  } catch {
    // Nothing scheduled or plugin unavailable (web): there is nothing to cancel.
  }
}

/**
 * Cancels every reminder scheduled on this device. Called on sign-out: reminders are local and
 * not tied to the session, so on a shared device the previous user's notifications would otherwise
 * keep firing for someone else (BUG-031). Only one account is ever signed in at a time and the
 * app schedules nothing but event reminders, so "all pending" is exactly "this user's".
 */
export async function cancelAllReminders(): Promise<void> {
  try {
    const { notifications } = await LocalNotifications.getPending();
    if (notifications.length === 0) return;
    await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) });
  } catch {
    // Plugin unavailable (web) or nothing scheduled: there is nothing to cancel.
  }
}

/**
 * Schedules (or reschedules) the reminder of one event. Always cancels the previous one first,
 * so editing the start time or turning reminders off leaves no stale notification behind.
 */
export async function scheduleReminder(
  event: Pick<EventItem, 'id' | 'title' | 'startsAt'>,
  settings: ReminderSettings,
  now = new Date(),
): Promise<ReminderOutcome> {
  await cancelReminder(event.id);
  if (!settings.enabled) return { status: 'disabled' };

  const at = computeReminderTime(event.startsAt, settings.minutes, now);
  if (!at) return { status: 'past' };

  try {
    if (!(await ensureNotificationPermission())) return { status: 'denied' };
    await ensureChannel();
    const exact = await canUseExactAlarms();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: notificationIdFor(event.id),
          title: event.title,
          body: reminderBody(settings.minutes),
          channelId: REMINDER_CHANNEL_ID,
          schedule: { at, allowWhileIdle: true },
          isExactNotification: exact,
          extra: { eventId: event.id },
        },
      ],
    });
    return { status: 'scheduled', at };
  } catch (error) {
    console.warn('Could not schedule the reminder', error);
    return { status: 'error' };
  }
}

/** User-facing sentence for an outcome, or null when nothing needs to be said. */
export function describeOutcome(outcome: ReminderOutcome): string | null {
  switch (outcome.status) {
    case 'denied':
      return 'No se programó el recordatorio porque no diste permiso para notificaciones. Puedes activarlo en Ajustes del dispositivo.';
    case 'error':
      return 'El evento se guardó, pero no se pudo programar el recordatorio.';
    default:
      return null;
  }
}

const settingsKey = (userId: string) => `reminder_settings:${userId}`;

const DEFAULT_SETTINGS: ReminderSettings = { minutes: DEFAULT_REMINDER_MINUTES, enabled: true };

async function readCachedSettings(userId: string): Promise<ReminderSettings | null> {
  const { value } = await Preferences.get({ key: settingsKey(userId) });
  if (!value) return null;
  try {
    return JSON.parse(value) as ReminderSettings;
  } catch {
    return null; // corrupted: treat as missing
  }
}

/** Remembers the reminder preferences on the device (called whenever the profile is read or saved). */
export async function cacheReminderSettings(userId: string, settings: ReminderSettings): Promise<void> {
  await Preferences.set({ key: settingsKey(userId), value: JSON.stringify(settings) });
}

/** Reads the profile and refreshes the local copy. Throws when the profile cannot be reached. */
async function fetchReminderSettings(userId: string): Promise<ReminderSettings> {
  const profile = await getProfile(userId);
  const settings = { minutes: profile.reminder_minutes, enabled: profile.notifications_enabled };
  await cacheReminderSettings(userId, settings);
  return settings;
}

/**
 * Reminder preferences, local copy first (stale-while-revalidate).
 * Saving an event used to wait for a Supabase round-trip just to learn the lead time: online it
 * added latency to every save and offline it blocked the save button until the request timed out
 * (about 8 s on the API 37 emulator, BUG-018). The device copy is kept fresh by the profile
 * screen, and a background refresh picks up changes made on another device.
 * Only a user with no local copy waits for the network, and not even then when the device is offline.
 */
export async function getReminderSettings(userId: string): Promise<ReminderSettings> {
  const cached = await readCachedSettings(userId);
  if (cached) {
    void fetchReminderSettings(userId).catch(() => undefined);
    return cached;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return DEFAULT_SETTINGS;
  return fetchReminderSettings(userId).catch(() => DEFAULT_SETTINGS);
}

/** Profile-aware convenience used after saving an event. */
export async function syncReminderForEvent(
  userId: string,
  event: Pick<EventItem, 'id' | 'title' | 'startsAt'>,
): Promise<ReminderOutcome> {
  const settings = await getReminderSettings(userId);
  return scheduleReminder(event, settings);
}

/** Id of the event a tapped notification refers to, if any. */
export function eventIdFromNotification(extra: unknown): string | null {
  if (extra && typeof extra === 'object' && 'eventId' in extra) {
    const value = (extra as { eventId: unknown }).eventId;
    return typeof value === 'string' && value ? value : null;
  }
  return null;
}
