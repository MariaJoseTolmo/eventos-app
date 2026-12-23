import { rawPreferences, resetPreferences } from '../../test/memoryPreferences';
import type { EventInput, EventItem } from '../types/event';

import * as api from './eventsApi';
import { EventsApiError } from './eventsApi';
import * as repository from './eventsRepository';
import { getCachedEvents, getPendingOperations, saveCachedEvents } from './localCache';
import { isOnline } from './networkService';

jest.mock('@capacitor/preferences', () => jest.requireActual('../../test/memoryPreferences'));
jest.mock('./networkService', () => ({ isOnline: jest.fn() }));
jest.mock('./eventsApi', () => ({
  ...jest.requireActual('./eventsApi'),
  listEvents: jest.fn(),
  createEvent: jest.fn(),
  updateEvent: jest.fn(),
  deleteEvent: jest.fn(),
}));

const mockApi = api as jest.Mocked<typeof api>;
const mockIsOnline = isOnline as jest.MockedFunction<typeof isOnline>;
const USER = 'u1';

const input = (title: string): EventInput => ({ title, startsAt: '2030-01-01T10:00:00.000Z' });
const item = (id: string, title = `Evento ${id}`): EventItem => ({
  id,
  userId: USER,
  title,
  description: null,
  startsAt: '2030-01-01T10:00:00.000Z',
  endsAt: null,
  locationName: null,
  latitude: null,
  longitude: null,
  imageUrl: null,
  createdAt: '2029-01-01T00:00:00.000Z',
  updatedAt: '2029-01-01T00:00:00.000Z',
});
const networkError = () => new EventsApiError('No hay conexión con el servidor.', true);
const serverError = (code = '42501') => new EventsApiError('No se pudo crear el evento.', false, code);

beforeEach(() => {
  resetPreferences();
  jest.resetAllMocks();
  mockIsOnline.mockResolvedValue(true);
  mockApi.createEvent.mockImplementation(async (id, value) => item(id, value.title));
  mockApi.updateEvent.mockImplementation(async (id, value) => item(id, value.title));
  mockApi.deleteEvent.mockResolvedValue(undefined);
  mockApi.listEvents.mockResolvedValue([]);
});

describe('online path', () => {
  it('create goes to the API with the client id and mirrors the result in the cache', async () => {
    const result = await repository.createEvent(USER, input('Online'), 'id-1');
    expect(mockApi.createEvent).toHaveBeenCalledWith('id-1', input('Online'));
    expect(result.queued).toBe(false);
    expect((await getCachedEvents(USER)).map((e) => e.id)).toEqual(['id-1']);
    expect(await getPendingOperations(USER)).toEqual([]);
  });

  it('generates a UUID when no id is given', async () => {
    const result = await repository.createEvent(USER, input('Auto'));
    expect(result.event?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('update and delete go to the API and update the cache', async () => {
    await saveCachedEvents(USER, [item('a'), item('b')]);
    await repository.updateEvent(USER, 'a', input('Changed'));
    await repository.removeEvent(USER, 'b');
    expect(mockApi.updateEvent).toHaveBeenCalledWith('a', input('Changed'));
    expect(mockApi.deleteEvent).toHaveBeenCalledWith('b');
    const cached = await getCachedEvents(USER);
    expect(cached.map((e) => [e.id, e.title])).toEqual([['a', 'Changed']]);
  });

  it('list fetches from the server and refreshes the cache', async () => {
    await saveCachedEvents(USER, [item('stale')]);
    mockApi.listEvents.mockResolvedValue([item('fresh')]);
    const snapshot = await repository.listEvents(USER);
    expect(snapshot).toMatchObject({ fromCache: false, pendingCount: 0 });
    expect(snapshot.events.map((e) => e.id)).toEqual(['fresh']);
    expect((await getCachedEvents(USER)).map((e) => e.id)).toEqual(['fresh']);
  });

  it('a server rejection is thrown and nothing is queued or cached', async () => {
    mockApi.createEvent.mockRejectedValue(serverError());
    await expect(repository.createEvent(USER, input('Bad'), 'id-1')).rejects.toThrow('No se pudo crear');
    expect(await getPendingOperations(USER)).toEqual([]);
    expect(await getCachedEvents(USER)).toEqual([]);
  });
});

describe('offline path', () => {
  beforeEach(() => mockIsOnline.mockResolvedValue(false));

  it('create stores the event locally and enqueues it without calling the API', async () => {
    const result = await repository.createEvent(USER, input('Offline'), 'id-1');
    expect(result).toMatchObject({ queued: true, event: { id: 'id-1', title: 'Offline' } });
    expect(mockApi.createEvent).not.toHaveBeenCalled();
    expect((await getCachedEvents(USER)).map((e) => e.id)).toEqual(['id-1']);
    expect(await getPendingOperations(USER)).toMatchObject([{ type: 'create', eventId: 'id-1' }]);
  });

  it('reads the cache (with pending changes applied) instead of calling the API', async () => {
    await saveCachedEvents(USER, [item('a')]);
    await repository.createEvent(USER, input('New'), 'b');
    const snapshot = await repository.listEvents(USER);
    expect(mockApi.listEvents).not.toHaveBeenCalled();
    expect(snapshot).toMatchObject({ fromCache: true, pendingCount: 1 });
    expect(snapshot.events.map((e) => e.id).sort()).toEqual(['a', 'b']);
  });

  it('update and delete are applied to the cache and queued', async () => {
    await saveCachedEvents(USER, [item('a'), item('b')]);
    await repository.updateEvent(USER, 'a', input('Edited'));
    await repository.removeEvent(USER, 'b');
    const cached = await getCachedEvents(USER);
    expect(cached.map((e) => [e.id, e.title])).toEqual([['a', 'Edited']]);
    expect((await getPendingOperations(USER)).map((o) => o.type)).toEqual(['update', 'delete']);
  });

  it('editing an unsynced event keeps a single create with the latest data', async () => {
    await repository.createEvent(USER, input('v1'), 'id-1');
    await repository.updateEvent(USER, 'id-1', input('v2'));
    expect(await getPendingOperations(USER)).toMatchObject([{ type: 'create', payload: { title: 'v2' } }]);
  });

  it('refuses to edit an event that is not on the device', async () => {
    await expect(repository.updateEvent(USER, 'ghost', input('x'))).rejects.toThrow('no existe');
  });

  it('falls back to the queue when the request fails at network level', async () => {
    mockIsOnline.mockResolvedValue(true); // device says connected, but the server is unreachable
    mockApi.createEvent.mockRejectedValue(networkError());
    const result = await repository.createEvent(USER, input('Flaky'), 'id-1');
    expect(result.queued).toBe(true);
    expect(await getPendingOperations(USER)).toHaveLength(1);
  });
});

describe('syncPending', () => {
  it('flushes the queue in order and empties it', async () => {
    mockIsOnline.mockResolvedValue(false);
    await saveCachedEvents(USER, [item('old')]);
    await repository.createEvent(USER, input('One'), 'c1');
    await repository.createEvent(USER, input('Two'), 'c2');
    await repository.updateEvent(USER, 'old', input('Edited'));
    await repository.removeEvent(USER, 'c1'); // never reached the server: cancelled

    mockIsOnline.mockResolvedValue(true);
    const order: string[] = [];
    mockApi.createEvent.mockImplementation(async (id, v) => (order.push(`create:${id}`), item(id, v.title)));
    mockApi.updateEvent.mockImplementation(async (id, v) => (order.push(`update:${id}`), item(id, v.title)));

    const result = await repository.syncPending(USER);
    expect(result).toEqual({ synced: 2, failed: 0, remaining: 0 });
    expect(order).toEqual(['create:c2', 'update:old']);
    expect(await getPendingOperations(USER)).toEqual([]);
  });

  it('does nothing while offline and keeps the queue', async () => {
    mockIsOnline.mockResolvedValue(false);
    await repository.createEvent(USER, input('Wait'), 'c1');
    expect(await repository.syncPending(USER)).toEqual({ synced: 0, failed: 0, remaining: 1 });
    expect(mockApi.createEvent).not.toHaveBeenCalled();
  });

  it('partial failure: keeps the failed operation (with attempts and error) and syncs the rest', async () => {
    mockIsOnline.mockResolvedValue(false);
    await repository.createEvent(USER, input('Rejected'), 'bad');
    await repository.createEvent(USER, input('Fine'), 'good');
    mockIsOnline.mockResolvedValue(true);
    mockApi.createEvent.mockImplementation(async (id, v) => {
      if (id === 'bad') throw serverError();
      return item(id, v.title);
    });

    const result = await repository.syncPending(USER);
    expect(result).toEqual({ synced: 1, failed: 1, remaining: 1 });
    const queue = await getPendingOperations(USER);
    expect(queue).toMatchObject([{ eventId: 'bad', attempts: 1, lastError: 'No se pudo crear el evento.' }]);
    // The optimistic copy is still in the cache: no data lost.
    expect((await getCachedEvents(USER)).map((e) => e.id).sort()).toEqual(['bad', 'good']);
  });

  it('a failed create blocks later operations on the same event (ordering)', async () => {
    mockIsOnline.mockResolvedValue(false);
    await repository.createEvent(USER, input('Rejected'), 'bad');
    await repository.removeEvent(USER, 'other').catch(() => undefined);
    await repository.updateEvent(USER, 'bad', input('Edit of rejected'));
    mockIsOnline.mockResolvedValue(true);
    mockApi.createEvent.mockRejectedValue(serverError());

    await repository.syncPending(USER);
    expect(mockApi.updateEvent).not.toHaveBeenCalled();
    expect((await getPendingOperations(USER)).map((o) => o.eventId)).toContain('bad');
  });

  it('stops at the first network failure and keeps everything that was not sent', async () => {
    mockIsOnline.mockResolvedValue(false);
    await repository.createEvent(USER, input('One'), 'c1');
    await repository.createEvent(USER, input('Two'), 'c2');
    await repository.createEvent(USER, input('Three'), 'c3');
    mockIsOnline.mockResolvedValue(true);
    mockApi.createEvent.mockResolvedValueOnce(item('c1')).mockRejectedValueOnce(networkError());

    const result = await repository.syncPending(USER);
    expect(result).toEqual({ synced: 1, failed: 0, remaining: 2 });
    expect((await getPendingOperations(USER)).map((o) => o.eventId)).toEqual(['c2', 'c3']);
    expect(mockApi.createEvent).toHaveBeenCalledTimes(2);
  });

  it('treats a duplicate-key error on create as already synced (response lost earlier)', async () => {
    mockIsOnline.mockResolvedValue(false);
    await repository.createEvent(USER, input('Twice'), 'c1');
    mockIsOnline.mockResolvedValue(true);
    mockApi.createEvent.mockRejectedValue(serverError(api.UNIQUE_VIOLATION));
    expect(await repository.syncPending(USER)).toEqual({ synced: 1, failed: 0, remaining: 0 });
  });

  it('recreates an event that was deleted remotely when its update is synced (last write wins)', async () => {
    mockIsOnline.mockResolvedValue(false);
    await saveCachedEvents(USER, [item('a')]);
    await repository.updateEvent(USER, 'a', input('Mine'));
    mockIsOnline.mockResolvedValue(true);
    mockApi.updateEvent.mockRejectedValue(serverError(api.NOT_FOUND));
    expect(await repository.syncPending(USER)).toEqual({ synced: 1, failed: 0, remaining: 0 });
    expect(mockApi.createEvent).toHaveBeenCalledWith('a', input('Mine'));
  });

  it('listing while online flushes the queue first and keeps operations that still failed', async () => {
    mockIsOnline.mockResolvedValue(false);
    await repository.createEvent(USER, input('Rejected'), 'bad');
    mockIsOnline.mockResolvedValue(true);
    mockApi.createEvent.mockRejectedValue(serverError());
    mockApi.listEvents.mockResolvedValue([item('remote')]);

    const snapshot = await repository.listEvents(USER);
    expect(snapshot.pendingCount).toBe(1);
    expect(snapshot.events.map((e) => e.id).sort()).toEqual(['bad', 'remote']);
  });

  it('new writes made online wait behind an older pending operation (queued, not sent)', async () => {
    mockIsOnline.mockResolvedValue(false);
    await repository.createEvent(USER, input('Rejected'), 'bad');
    mockIsOnline.mockResolvedValue(true);
    mockApi.createEvent.mockRejectedValue(serverError());
    const result = await repository.createEvent(USER, input('Later'), 'later');
    expect(result.queued).toBe(true);
    expect((await getPendingOperations(USER)).map((o) => o.eventId)).toEqual(['bad', 'later']);
  });
});

describe('applyQueue', () => {
  it('overlays creates, updates and deletes on a server list', () => {
    const queue = [
      {
        opId: '1',
        type: 'create' as const,
        eventId: 'n',
        payload: input('New'),
        queuedAt: '2030-01-01T00:00:00.000Z',
        attempts: 0,
      },
      {
        opId: '2',
        type: 'update' as const,
        eventId: 'a',
        payload: input('Edited'),
        queuedAt: '2030-01-01T00:00:00.000Z',
        attempts: 0,
      },
      { opId: '3', type: 'delete' as const, eventId: 'b', queuedAt: '2030-01-01T00:00:00.000Z', attempts: 0 },
    ];
    const events = repository.applyQueue([item('a'), item('b')], queue, USER);
    expect(events.map((e) => [e.id, e.title]).sort()).toEqual([
      ['a', 'Edited'],
      ['n', 'New'],
    ]);
  });
});

afterAll(() => rawPreferences().clear());

describe('poison operations (BUG-030)', () => {
  const queuePoison = async () => {
    mockIsOnline.mockResolvedValue(false);
    await repository.createEvent(USER, input('Poison'), 'bad');
    mockIsOnline.mockResolvedValue(true);
    mockApi.createEvent.mockImplementation(async (id, v) => {
      if (id === 'bad') throw serverError();
      return item(id, v.title);
    });
  };

  it('a rejected operation does not block later writes forever: they go direct again', async () => {
    await queuePoison();
    for (let i = 0; i < 3; i++) await repository.syncPending(USER);

    const result = await repository.createEvent(USER, input('After'), 'good');
    expect(result.queued).toBe(false);
    expect(await getPendingOperations(USER)).toEqual([]);
  });

  it('keeps the operation queued below the cap and dead-letters it at MAX_SYNC_ATTEMPTS', async () => {
    await queuePoison();
    for (let i = 0; i < repository.MAX_SYNC_ATTEMPTS - 1; i++) await repository.syncPending(USER);
    expect(await getPendingOperations(USER)).toMatchObject([
      { eventId: 'bad', attempts: repository.MAX_SYNC_ATTEMPTS - 1 },
    ]);
    expect(await repository.readFailed(USER)).toEqual([]);

    await repository.syncPending(USER);
    expect(await getPendingOperations(USER)).toEqual([]);
    expect(await repository.readFailed(USER)).toMatchObject([
      {
        eventId: 'bad',
        title: 'Poison',
        reason: 'No se pudo crear el evento.',
        attempts: repository.MAX_SYNC_ATTEMPTS,
      },
    ]);
  });

  it('removes the optimistic copy of a rejected create and refreshes from the server', async () => {
    await queuePoison();
    mockApi.listEvents.mockResolvedValue([item('server')]);
    for (let i = 0; i < repository.MAX_SYNC_ATTEMPTS; i++) await repository.syncPending(USER);
    expect((await getCachedEvents(USER)).map((e) => e.id)).toEqual(['server']);
  });

  it('drops the optimistic copy even when the refresh itself fails', async () => {
    await queuePoison();
    mockApi.listEvents.mockRejectedValue(networkError());
    for (let i = 0; i < repository.MAX_SYNC_ATTEMPTS; i++) await repository.syncPending(USER);
    expect(await getCachedEvents(USER)).toEqual([]);
  });

  it('restores the server version of a rejected update', async () => {
    await saveCachedEvents(USER, [item('a', 'Server title')]);
    mockIsOnline.mockResolvedValue(false);
    await repository.updateEvent(USER, 'a', input('Rejected edit'));
    mockIsOnline.mockResolvedValue(true);
    mockApi.updateEvent.mockRejectedValue(serverError());
    mockApi.listEvents.mockResolvedValue([item('a', 'Server title')]);
    for (let i = 0; i < repository.MAX_SYNC_ATTEMPTS; i++) await repository.syncPending(USER);
    expect((await getCachedEvents(USER)).map((e) => e.title)).toEqual(['Server title']);
    expect(await repository.readFailed(USER)).toMatchObject([{ type: 'update', title: 'Rejected edit' }]);
  });

  it('network failures never count as attempts', async () => {
    await queuePoison();
    mockApi.createEvent.mockRejectedValue(networkError());
    for (let i = 0; i < 6; i++) await repository.syncPending(USER);
    expect(await getPendingOperations(USER)).toMatchObject([{ eventId: 'bad', attempts: 0 }]);
    expect(await repository.readFailed(USER)).toEqual([]);
  });

  it('does not touch operations of other events when one is dead-lettered', async () => {
    await queuePoison();
    mockIsOnline.mockResolvedValue(false);
    await repository.createEvent(USER, input('Fine'), 'good');
    mockIsOnline.mockResolvedValue(true);
    for (let i = 0; i < repository.MAX_SYNC_ATTEMPTS; i++) await repository.syncPending(USER);
    expect(mockApi.createEvent).toHaveBeenCalledWith('good', input('Fine'));
    expect((await repository.readFailed(USER)).map((o) => o.eventId)).toEqual(['bad']);
    expect(await getPendingOperations(USER)).toEqual([]);
  });

  it('dismissFailed clears the notices', async () => {
    await queuePoison();
    for (let i = 0; i < repository.MAX_SYNC_ATTEMPTS; i++) await repository.syncPending(USER);
    await repository.dismissFailed(USER);
    expect(await repository.readFailed(USER)).toEqual([]);
  });
});

describe('discardLocalData (sign-out)', () => {
  it('clears the cache when nothing is pending', async () => {
    await saveCachedEvents(USER, [item('a')]);
    expect(await repository.discardLocalData(USER)).toBe(false);
    expect(await getCachedEvents(USER)).toEqual([]);
  });

  it('keeps unsynced operations', async () => {
    mockIsOnline.mockResolvedValue(false);
    await repository.createEvent(USER, input('Offline'), 'c1');
    expect(await repository.discardLocalData(USER)).toBe(true);
    expect((await getPendingOperations(USER)).map((o) => o.eventId)).toEqual(['c1']);
    expect(await getCachedEvents(USER)).toEqual([]);
  });
});
