import { Preferences } from '@capacitor/preferences';

import type { EventInput, EventItem } from '../types/event';

/**
 * Device-side persistence for the offline-first repository, on Capacitor Preferences.
 * Two documents per user: the cached events and the queue of operations not yet sent.
 * Keys include the user id so two accounts on the same device never see each other's data.
 */

interface BaseOperation {
  /** Unique id of the queue entry (not of the event). */
  opId: string;
  eventId: string;
  queuedAt: string;
  /** Failed sync attempts so far. */
  attempts: number;
  lastError?: string;
}

export type PendingOperation =
  (BaseOperation & { type: 'create' | 'update'; payload: EventInput }) | (BaseOperation & { type: 'delete' });

const eventsKey = (userId: string) => `events:cache:${userId}`;
const queueKey = (userId: string) => `events:queue:${userId}`;

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const { value } = await Preferences.get({ key });
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    // Corrupted entry: start clean instead of crashing the whole screen.
    return fallback;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  await Preferences.set({ key, value: JSON.stringify(value) });
}

export const getCachedEvents = (userId: string): Promise<EventItem[]> => readJson(eventsKey(userId), []);

export const saveCachedEvents = (userId: string, events: EventItem[]): Promise<void> =>
  writeJson(eventsKey(userId), events);

export async function upsertCachedEvent(userId: string, event: EventItem): Promise<void> {
  const events = await getCachedEvents(userId);
  const index = events.findIndex((e) => e.id === event.id);
  if (index >= 0) events[index] = event;
  else events.push(event);
  await saveCachedEvents(userId, events);
}

export async function removeCachedEvent(userId: string, eventId: string): Promise<void> {
  const events = await getCachedEvents(userId);
  await saveCachedEvents(
    userId,
    events.filter((e) => e.id !== eventId),
  );
}

export const getPendingOperations = (userId: string): Promise<PendingOperation[]> => readJson(queueKey(userId), []);

export const savePendingOperations = (userId: string, operations: PendingOperation[]): Promise<void> =>
  writeJson(queueKey(userId), operations);

/**
 * Adds an operation to a queue, coalescing it with what is already pending for the same event
 * so the server receives the minimum needed (and an event that never reached it is not sent at all):
 *  - update after create/update  -> replaces the pending payload (last write wins)
 *  - delete after create         -> both vanish (the server never knew the event)
 *  - delete after updates        -> the updates are dropped, only the delete is sent
 * Pure function: returns a new array.
 */
export function coalesceOperation(queue: PendingOperation[], operation: PendingOperation): PendingOperation[] {
  const sameEvent = queue.filter((op) => op.eventId === operation.eventId);
  const others = queue.filter((op) => op.eventId !== operation.eventId);
  const pendingCreate = sameEvent.find((op) => op.type === 'create');

  if (operation.type === 'delete') {
    if (pendingCreate) return others;
    return [...others, operation];
  }

  if (operation.type === 'update') {
    const pendingWrite = sameEvent.find((op) => op.type === 'create' || op.type === 'update');
    if (pendingWrite && pendingWrite.type !== 'delete') {
      // Keep the original position and type (a create stays a create), swap the payload.
      return queue.map((op) =>
        op.opId === pendingWrite.opId
          ? { ...pendingWrite, payload: operation.payload, attempts: 0, lastError: undefined }
          : op,
      );
    }
  }

  return [...queue, operation];
}

export async function enqueueOperation(userId: string, operation: PendingOperation): Promise<PendingOperation[]> {
  const next = coalesceOperation(await getPendingOperations(userId), operation);
  await savePendingOperations(userId, next);
  return next;
}

export async function clearUserData(userId: string): Promise<void> {
  await Preferences.remove({ key: eventsKey(userId) });
  await Preferences.remove({ key: queueKey(userId) });
}
