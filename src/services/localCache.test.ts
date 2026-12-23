import { rawPreferences, resetPreferences } from '../../test/memoryPreferences';
import type { EventItem } from '../types/event';

import {
  addFailedOperations,
  clearUserData,
  clearUserDataOnSignOut,
  getFailedOperations,
  coalesceOperation,
  enqueueOperation,
  getCachedEvents,
  getPendingOperations,
  removeCachedEvent,
  saveCachedEvents,
  upsertCachedEvent,
  type PendingOperation,
} from './localCache';

jest.mock('@capacitor/preferences', () => jest.requireActual('../../test/memoryPreferences'));

const event = (id: string, title = `Evento ${id}`): EventItem => ({
  id,
  userId: 'u1',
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

const base = { queuedAt: '2030-01-01T00:00:00.000Z', attempts: 0 };
const payload = (title: string) => ({ title, startsAt: '2030-01-01T10:00:00.000Z' });
const create = (opId: string, eventId: string, title = 'A'): PendingOperation => ({
  ...base,
  opId,
  eventId,
  type: 'create',
  payload: payload(title),
});
const update = (opId: string, eventId: string, title: string): PendingOperation => ({
  ...base,
  opId,
  eventId,
  type: 'update',
  payload: payload(title),
});
const del = (opId: string, eventId: string): PendingOperation => ({ ...base, opId, eventId, type: 'delete' });

beforeEach(resetPreferences);

describe('events cache', () => {
  it('returns an empty list when nothing is stored', async () => {
    expect(await getCachedEvents('u1')).toEqual([]);
  });

  it('stores and reads events per user', async () => {
    await saveCachedEvents('u1', [event('a')]);
    await saveCachedEvents('u2', [event('b')]);
    expect((await getCachedEvents('u1')).map((e) => e.id)).toEqual(['a']);
    expect((await getCachedEvents('u2')).map((e) => e.id)).toEqual(['b']);
  });

  it('upserts: inserts new events and replaces existing ones', async () => {
    await upsertCachedEvent('u1', event('a', 'Old'));
    await upsertCachedEvent('u1', event('b'));
    await upsertCachedEvent('u1', event('a', 'New'));
    const events = await getCachedEvents('u1');
    expect(events).toHaveLength(2);
    expect(events.find((e) => e.id === 'a')?.title).toBe('New');
  });

  it('removes an event', async () => {
    await saveCachedEvents('u1', [event('a'), event('b')]);
    await removeCachedEvent('u1', 'a');
    expect((await getCachedEvents('u1')).map((e) => e.id)).toEqual(['b']);
  });

  it('recovers from a corrupted entry instead of throwing', async () => {
    rawPreferences().set('events:cache:u1', '{not json');
    expect(await getCachedEvents('u1')).toEqual([]);
  });

  it('clears the data of one user only', async () => {
    await saveCachedEvents('u1', [event('a')]);
    await saveCachedEvents('u2', [event('b')]);
    await enqueueOperation('u1', del('o1', 'a'));
    await clearUserData('u1');
    expect(await getCachedEvents('u1')).toEqual([]);
    expect(await getPendingOperations('u1')).toEqual([]);
    expect(await getCachedEvents('u2')).toHaveLength(1);
  });
});

describe('clearUserDataOnSignOut (BUG-031)', () => {
  const failed = {
    ...del('f1', 'x'),
    title: 'X',
    failedAt: '2030-01-01T00:00:00.000Z',
    reason: 'rechazado',
  };

  it('wipes everything of that user when nothing is pending', async () => {
    await saveCachedEvents('u1', [event('a')]);
    await addFailedOperations('u1', [failed]);
    await saveCachedEvents('u2', [event('b')]);
    expect(await clearUserDataOnSignOut('u1')).toBe(false);
    expect(await getCachedEvents('u1')).toEqual([]);
    expect(await getFailedOperations('u1')).toEqual([]);
    expect(await getCachedEvents('u2')).toHaveLength(1);
  });

  it('keeps only the unsynced queue, and drops cached events and failure notices', async () => {
    await saveCachedEvents('u1', [event('a')]);
    await enqueueOperation('u1', del('o1', 'a'));
    await addFailedOperations('u1', [failed]);
    expect(await clearUserDataOnSignOut('u1')).toBe(true);
    expect(await getCachedEvents('u1')).toEqual([]);
    expect(await getFailedOperations('u1')).toEqual([]);
    expect((await getPendingOperations('u1')).map((o) => o.opId)).toEqual(['o1']);
  });
});

describe('coalesceOperation', () => {
  it('appends operations on different events in order', () => {
    const queue = coalesceOperation([create('o1', 'a')], create('o2', 'b'));
    expect(queue.map((o) => o.opId)).toEqual(['o1', 'o2']);
  });

  it('folds an update into a pending create (it stays a create)', () => {
    const queue = coalesceOperation([create('o1', 'a', 'Old')], update('o2', 'a', 'New'));
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ opId: 'o1', type: 'create', payload: { title: 'New' } });
  });

  it('keeps only the last of two updates on the same event', () => {
    const queue = coalesceOperation([update('o1', 'a', 'One')], update('o2', 'a', 'Two'));
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ type: 'update', payload: { title: 'Two' } });
  });

  it('cancels everything when a still-unsynced event is deleted', () => {
    const queue = coalesceOperation([create('o1', 'a'), create('o2', 'b')], del('o3', 'a'));
    expect(queue.map((o) => o.opId)).toEqual(['o2']);
  });

  it('replaces pending updates with a delete', () => {
    const queue = coalesceOperation([update('o1', 'a', 'X')], del('o2', 'a'));
    expect(queue.map((o) => o.type)).toEqual(['delete']);
  });

  it('does not mutate the original queue', () => {
    const original = [create('o1', 'a')];
    coalesceOperation(original, update('o2', 'a', 'B'));
    expect(original[0]).toMatchObject({ payload: { title: 'A' } });
  });
});

describe('pending queue persistence', () => {
  it('persists coalesced operations', async () => {
    await enqueueOperation('u1', create('o1', 'a', 'Old'));
    await enqueueOperation('u1', update('o2', 'a', 'New'));
    const queue = await getPendingOperations('u1');
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ type: 'create', payload: { title: 'New' } });
  });
});
