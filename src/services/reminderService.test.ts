import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

import { resetPreferences } from '../../test/memoryPreferences';

import { getProfile } from './profileService';
import {
  cancelAllReminders,
  cancelReminder,
  computeReminderTime,
  describeOutcome,
  eventIdFromNotification,
  cacheReminderSettings,
  getReminderSettings,
  notificationIdFor,
  reminderBody,
  scheduleReminder,
  syncReminderForEvent,
} from './reminderService';

jest.mock('@capacitor/preferences', () => jest.requireActual('../../test/memoryPreferences'));
jest.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: jest.fn(() => 'android') } }));
jest.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: jest.fn(),
    requestPermissions: jest.fn(),
    createChannel: jest.fn(),
    checkExactNotificationSetting: jest.fn(),
    schedule: jest.fn(),
    cancel: jest.fn(),
    getPending: jest.fn(),
  },
}));
jest.mock('./profileService', () => ({ getProfile: jest.fn() }));

const ln = LocalNotifications as unknown as Record<
  | 'checkPermissions'
  | 'requestPermissions'
  | 'createChannel'
  | 'schedule'
  | 'cancel'
  | 'getPending'
  | 'checkExactNotificationSetting',
  jest.Mock
>;
const profileMock = getProfile as jest.Mock;

const EVENT_ID = '3f2b8c1e-9a4d-4e7b-8c55-0d1f6a7b9e21';
const NOW = new Date('2035-06-15T08:00:00Z');
const event = { id: EVENT_ID, title: 'Charla de Ionic', startsAt: '2035-06-15T10:00:00Z' };
const on = { minutes: 30, enabled: true };

beforeEach(() => {
  jest.resetAllMocks();
  resetPreferences();
  (Capacitor.getPlatform as jest.Mock).mockReturnValue('android');
  ln.checkPermissions.mockResolvedValue({ display: 'granted' });
  ln.schedule.mockResolvedValue({ notifications: [] });
  ln.cancel.mockResolvedValue(undefined);
  ln.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'denied' });
});

describe('notificationIdFor', () => {
  it('is deterministic: the same event always gets the same id', () => {
    expect(notificationIdFor(EVENT_ID)).toBe(notificationIdFor(EVENT_ID));
  });

  it('always fits a positive 32-bit integer (Android notification ids)', () => {
    for (let i = 0; i < 200; i++) {
      const id = notificationIdFor(`${EVENT_ID}-${i}`);
      expect(Number.isInteger(id)).toBe(true);
      expect(id).toBeGreaterThan(0);
      expect(id).toBeLessThanOrEqual(0x7fffffff);
    }
  });

  it('gives different ids to different events', () => {
    const ids = new Set(Array.from({ length: 500 }, (_, i) => notificationIdFor(`event-${i}`)));
    expect(ids.size).toBe(500);
  });
});

describe('computeReminderTime', () => {
  it('subtracts the lead time from the start', () => {
    expect(computeReminderTime(event.startsAt, 30, NOW)?.toISOString()).toBe('2035-06-15T09:30:00.000Z');
  });

  it('returns null when the reminder moment already passed', () => {
    expect(computeReminderTime('2035-06-15T08:10:00Z', 30, NOW)).toBeNull();
    expect(computeReminderTime('2035-06-15T08:00:00Z', 0, NOW)).toBeNull();
  });
});

describe('reminderBody', () => {
  it.each([
    [0, 'Comienza ahora'],
    [1, 'Comienza en 1 minuto'],
    [30, 'Comienza en 30 minutos'],
    [60, 'Comienza en 1 hora'],
    [120, 'Comienza en 2 horas'],
    [90, 'Comienza en 90 minutos'],
  ])('%d minutes -> %s', (minutes, expected) => {
    expect(reminderBody(minutes)).toBe(expected);
  });
});

describe('scheduleReminder', () => {
  it('schedules one notification with the derived id, the event id as extra data and allowWhileIdle', async () => {
    const outcome = await scheduleReminder(event, on, NOW);

    expect(outcome).toEqual({ status: 'scheduled', at: new Date('2035-06-15T09:30:00Z') });
    const { notifications } = ln.schedule.mock.calls[0][0];
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      id: notificationIdFor(EVENT_ID),
      title: 'Charla de Ionic',
      body: 'Comienza en 30 minutos',
      extra: { eventId: EVENT_ID },
      schedule: { at: new Date('2035-06-15T09:30:00Z'), allowWhileIdle: true },
    });
  });

  it('schedules an inexact alarm when exact alarms are not allowed, so Android never opens the settings screen (BUG-011)', async () => {
    await scheduleReminder(event, on, NOW);

    expect(ln.schedule.mock.calls[0][0].notifications[0].isExactNotification).toBe(false);
  });

  it('uses an exact alarm only when the user already granted that permission', async () => {
    ln.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'granted' });

    await scheduleReminder(event, on, NOW);

    expect(ln.schedule.mock.calls[0][0].notifications[0].isExactNotification).toBe(true);
  });

  it('falls back to inexact when the exact-alarm check itself fails', async () => {
    ln.checkExactNotificationSetting.mockRejectedValue(new Error('unimplemented'));

    await scheduleReminder(event, on, NOW);

    expect(ln.schedule.mock.calls[0][0].notifications[0].isExactNotification).toBe(false);
  });

  it('cancels the previous notification first, so an edit reschedules instead of duplicating', async () => {
    await scheduleReminder(event, on, NOW);

    expect(ln.cancel).toHaveBeenCalledWith({ notifications: [{ id: notificationIdFor(EVENT_ID) }] });
    expect(ln.cancel.mock.invocationCallOrder[0]).toBeLessThan(ln.schedule.mock.invocationCallOrder[0]);
  });

  it('creates the Android channel only once', async () => {
    await scheduleReminder(event, on, NOW);
    await scheduleReminder(event, on, NOW);
    expect(ln.createChannel.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('requests the permission when it is not granted yet', async () => {
    ln.checkPermissions.mockResolvedValue({ display: 'prompt' });
    ln.requestPermissions.mockResolvedValue({ display: 'granted' });

    await expect(scheduleReminder(event, on, NOW)).resolves.toMatchObject({ status: 'scheduled' });
    expect(ln.requestPermissions).toHaveBeenCalledTimes(1);
  });

  it('reports "denied" and schedules nothing when the user refuses the permission', async () => {
    ln.checkPermissions.mockResolvedValue({ display: 'prompt' });
    ln.requestPermissions.mockResolvedValue({ display: 'denied' });

    await expect(scheduleReminder(event, on, NOW)).resolves.toEqual({ status: 'denied' });
    expect(ln.schedule).not.toHaveBeenCalled();
  });

  it('only cancels (no permission prompt, no schedule) when reminders are turned off', async () => {
    ln.checkPermissions.mockResolvedValue({ display: 'prompt' });

    await expect(scheduleReminder(event, { minutes: 30, enabled: false }, NOW)).resolves.toEqual({
      status: 'disabled',
    });
    expect(ln.cancel).toHaveBeenCalled();
    expect(ln.requestPermissions).not.toHaveBeenCalled();
    expect(ln.schedule).not.toHaveBeenCalled();
  });

  it('does not schedule a reminder in the past, but still clears an old one', async () => {
    const soon = { ...event, startsAt: '2035-06-15T08:10:00Z' };

    await expect(scheduleReminder(soon, on, NOW)).resolves.toEqual({ status: 'past' });
    expect(ln.cancel).toHaveBeenCalled();
    expect(ln.schedule).not.toHaveBeenCalled();
  });

  it('returns "error" instead of throwing when the plugin fails', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    ln.schedule.mockRejectedValue(new Error('boom'));

    await expect(scheduleReminder(event, on, NOW)).resolves.toEqual({ status: 'error' });
  });
});

describe('cancelReminder', () => {
  it('cancels by the derived id', async () => {
    await cancelReminder(EVENT_ID);
    expect(ln.cancel).toHaveBeenCalledWith({ notifications: [{ id: notificationIdFor(EVENT_ID) }] });
  });

  it('never throws, even if the plugin does', async () => {
    ln.cancel.mockRejectedValue(new Error('not available'));
    await expect(cancelReminder(EVENT_ID)).resolves.toBeUndefined();
  });
});

describe('getReminderSettings / syncReminderForEvent', () => {
  it('uses the profile the first time and remembers it for offline use', async () => {
    profileMock.mockResolvedValue({ reminder_minutes: 15, notifications_enabled: false });
    await expect(getReminderSettings('u1')).resolves.toEqual({ minutes: 15, enabled: false });

    profileMock.mockRejectedValue(new Error('offline'));
    await expect(getReminderSettings('u1')).resolves.toEqual({ minutes: 15, enabled: false });
  });

  it('answers from the device copy without waiting for the network (BUG-018)', async () => {
    await cacheReminderSettings('u2', { minutes: 10, enabled: true });
    profileMock.mockReturnValue(new Promise(() => undefined)); // a request that never answers
    await expect(getReminderSettings('u2')).resolves.toEqual({ minutes: 10, enabled: true });
  });

  it('refreshes the device copy in the background for the next save', async () => {
    await cacheReminderSettings('u3', { minutes: 10, enabled: true });
    profileMock.mockResolvedValue({ reminder_minutes: 45, notifications_enabled: true });
    await getReminderSettings('u3');
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(getReminderSettings('u3')).resolves.toEqual({ minutes: 45, enabled: true });
  });

  it('does not touch the network when offline with no device copy', async () => {
    const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    profileMock.mockClear();
    await expect(getReminderSettings('u4')).resolves.toEqual({ minutes: 30, enabled: true });
    expect(profileMock).not.toHaveBeenCalled();
    online.mockRestore();
  });

  it('falls back to 30 minutes enabled when the profile was never read', async () => {
    profileMock.mockRejectedValue(new Error('offline'));
    await expect(getReminderSettings('new-user')).resolves.toEqual({ minutes: 30, enabled: true });
  });

  it('schedules with the profile lead time', async () => {
    profileMock.mockResolvedValue({ reminder_minutes: 60, notifications_enabled: true });
    const future = { ...event, startsAt: new Date(Date.now() + 3 * 3600_000).toISOString() };

    const outcome = await syncReminderForEvent('u1', future);

    expect(outcome.status).toBe('scheduled');
    expect(ln.schedule.mock.calls[0][0].notifications[0].body).toBe('Comienza en 1 hora');
  });
});

describe('describeOutcome / eventIdFromNotification', () => {
  it('only produces a message for outcomes the user must know about', () => {
    expect(describeOutcome({ status: 'denied' })).toMatch(/permiso/);
    expect(describeOutcome({ status: 'error' })).toMatch(/no se pudo programar/);
    expect(describeOutcome({ status: 'past' })).toBeNull();
    expect(describeOutcome({ status: 'disabled' })).toBeNull();
    expect(describeOutcome({ status: 'scheduled', at: NOW })).toBeNull();
  });

  it('extracts the event id from the notification extra data', () => {
    expect(eventIdFromNotification({ eventId: EVENT_ID })).toBe(EVENT_ID);
    expect(eventIdFromNotification({ eventId: 42 })).toBeNull();
    expect(eventIdFromNotification(undefined)).toBeNull();
    expect(eventIdFromNotification('x')).toBeNull();
  });
});

describe('cancelAllReminders (sign-out, BUG-031)', () => {
  it('cancels every pending notification', async () => {
    ln.getPending.mockResolvedValue({ notifications: [{ id: 11 }, { id: 22 }] });
    await cancelAllReminders();
    expect(ln.cancel).toHaveBeenCalledWith({ notifications: [{ id: 11 }, { id: 22 }] });
  });

  it('does nothing when nothing is scheduled', async () => {
    ln.getPending.mockResolvedValue({ notifications: [] });
    await cancelAllReminders();
    expect(ln.cancel).not.toHaveBeenCalled();
  });

  it('never throws when the plugin is unavailable', async () => {
    ln.getPending.mockRejectedValue(new Error('unimplemented'));
    await expect(cancelAllReminders()).resolves.toBeUndefined();
  });
});
