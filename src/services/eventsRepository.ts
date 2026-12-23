import { applyEventInput, toOptimisticEvent, type EventInput, type EventItem } from '../types/event';
import { newId } from '../utils/uuid';

import * as api from './eventsApi';
import { EventsApiError } from './eventsApi';
import {
  addFailedOperations,
  clearFailedOperations,
  clearUserDataOnSignOut,
  enqueueOperation,
  getCachedEvents,
  getFailedOperations,
  getPendingOperations,
  removeCachedEvent,
  saveCachedEvents,
  savePendingOperations,
  upsertCachedEvent,
  type FailedOperation,
  type PendingOperation,
} from './localCache';
import { isOnline } from './networkService';

/**
 * Offline-first repository: the only door the UI uses to read or write events.
 *
 *   UI -> eventsRepository -> eventsApi (Supabase)      when there is connectivity
 *                          -> localCache (Preferences)  always: cache + pending-operation queue
 *
 * Rules:
 *  - Online: write to the server, then mirror the confirmed row into the cache.
 *  - Offline (or the request fails at network level): apply the change to the cache and enqueue it,
 *    so the UI keeps working. Offline-created events get their final UUID on the client.
 *  - syncPending() replays the queue in order when connectivity returns. Operations that fail are
 *    kept and retried on the next sync, up to MAX_SYNC_ATTEMPTS rejections by the server (RLS, 400,
 *    401...). After that the operation is "dead-lettered": moved to a failed-operations store so it
 *    stops blocking every later write, the event is refreshed from the server and the UI tells the
 *    user. Network failures never count as attempts.
 *  - Conflict policy: LAST WRITE WINS. A queued update overwrites whatever the server has, with no
 *    version check. Acceptable for a single-user, per-user-owned dataset (RLS), where the only
 *    concurrent writer is the same user on another device.
 *
 * All entry points run through one mutex, because the queue is read-modify-written in Preferences
 * and interleaved calls (e.g. a user tap during a reconnect sync) would otherwise lose operations.
 */

export interface MutationResult {
  event: EventItem | null;
  /** True when the change was stored locally and is waiting to be synced. */
  queued: boolean;
}

export interface LocalSnapshot {
  events: EventItem[];
  pendingCount: number;
}

export interface SyncResult {
  synced: number;
  failed: number;
  remaining: number;
}

/** Server rejections tolerated for one operation before it is moved to the failed store. */
export const MAX_SYNC_ATTEMPTS = 3;

let chain: Promise<unknown> = Promise.resolve();

/** Serialises async work: each call starts when the previous one settled. */
function exclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.catch(() => undefined);
  return run;
}

const isNetworkError = (error: unknown): boolean => error instanceof EventsApiError && error.isNetwork;

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : 'Error desconocido');

/** Re-applies pending operations over a list of events (used after fetching the server state). */
export function applyQueue(events: EventItem[], queue: PendingOperation[], userId: string): EventItem[] {
  const byId = new Map(events.map((e) => [e.id, e]));
  for (const op of queue) {
    if (op.type === 'delete') {
      byId.delete(op.eventId);
    } else if (op.type === 'create') {
      byId.set(op.eventId, toOptimisticEvent(userId, op.eventId, op.payload, new Date(op.queuedAt)));
    } else {
      const current = byId.get(op.eventId);
      if (current) byId.set(op.eventId, applyEventInput(current, op.payload, new Date(op.queuedAt)));
    }
  }
  return [...byId.values()];
}

async function runOperation(op: PendingOperation): Promise<void> {
  if (op.type === 'delete') {
    await api.deleteEvent(op.eventId);
    return;
  }
  if (op.type === 'create') {
    try {
      await api.createEvent(op.eventId, op.payload);
    } catch (error) {
      // A previous attempt may have reached the server and lost its response: the event exists already.
      if (error instanceof EventsApiError && error.code === api.UNIQUE_VIOLATION) return;
      throw error;
    }
    return;
  }
  try {
    await api.updateEvent(op.eventId, op.payload);
  } catch (error) {
    // The row vanished remotely (deleted from another device): last write wins, so recreate it.
    if (error instanceof EventsApiError && error.code === api.NOT_FOUND) {
      await api.createEvent(op.eventId, op.payload);
      return;
    }
    throw error;
  }
}

const titleOf = (op: PendingOperation, cached: EventItem[]): string =>
  op.type === 'delete' ? (cached.find((e) => e.id === op.eventId)?.title ?? 'evento') : op.payload.title;

/**
 * Moves operations the server will not accept out of the queue and puts the cache back in line
 * with the server: refreshed from it when reachable, otherwise just dropping the optimistic copy
 * of an event that was never created.
 */
async function deadLetter(userId: string, dead: PendingOperation[]): Promise<void> {
  const cached = await getCachedEvents(userId);
  const failedAt = new Date().toISOString();
  await addFailedOperations(
    userId,
    dead.map((op): FailedOperation => ({
      ...op,
      title: titleOf(op, cached),
      failedAt,
      reason: op.lastError ?? 'Error desconocido',
    })),
  );
  try {
    const remote = await api.listEvents();
    await saveCachedEvents(userId, applyQueue(remote, await getPendingOperations(userId), userId));
  } catch {
    const neverCreated = new Set(dead.filter((op) => op.type === 'create').map((op) => op.eventId));
    await saveCachedEvents(
      userId,
      cached.filter((e) => !neverCreated.has(e.id)),
    );
  }
}

async function syncUnlocked(userId: string): Promise<SyncResult> {
  const queue = await getPendingOperations(userId);
  if (queue.length === 0) return { synced: 0, failed: 0, remaining: 0 };

  const remaining: PendingOperation[] = [];
  const dead: PendingOperation[] = [];
  const deadEvents = new Set<string>();
  const blockedEvents = new Set<string>();
  let synced = 0;
  let failed = 0;
  let offline = false;

  for (let i = 0; i < queue.length; i++) {
    const op = queue[i];
    // After a network failure everything else would fail too; after a server rejection, later
    // operations on the same event depend on the failed one and must keep their order.
    // Operations queued behind a dead-lettered one depend on it: they fail with it.
    if (deadEvents.has(op.eventId)) {
      dead.push(op);
      await savePendingOperations(userId, [...remaining, ...queue.slice(i + 1)]);
      continue;
    }
    if (offline || blockedEvents.has(op.eventId)) {
      remaining.push(op);
      continue;
    }
    try {
      await runOperation(op);
      synced++;
    } catch (error) {
      if (isNetworkError(error)) {
        offline = true;
        remaining.push(op);
      } else {
        failed++;
        const next = { ...op, attempts: op.attempts + 1, lastError: errorMessage(error) };
        if (next.attempts >= MAX_SYNC_ATTEMPTS) {
          dead.push(next);
          deadEvents.add(op.eventId);
        } else {
          blockedEvents.add(op.eventId);
          remaining.push(next);
        }
      }
    }
    // Persist progress after every operation so a crash cannot resend what already succeeded.
    await savePendingOperations(userId, [...remaining, ...queue.slice(i + 1)]);
  }
  if (dead.length > 0) await deadLetter(userId, dead);
  return { synced, failed, remaining: remaining.length };
}

/** True when the device is online AND nothing older is waiting in the queue (ordering is preserved). */
async function canWriteDirectly(userId: string): Promise<boolean> {
  if (!(await isOnline())) return false;
  const result = await syncUnlocked(userId);
  return result.remaining === 0;
}

async function queueOperation(
  userId: string,
  op: Omit<PendingOperation, 'opId' | 'queuedAt' | 'attempts'> & { payload?: EventInput },
): Promise<void> {
  await enqueueOperation(userId, {
    ...op,
    opId: newId(),
    queuedAt: new Date().toISOString(),
    attempts: 0,
  } as PendingOperation);
}

export function readLocal(userId: string): Promise<LocalSnapshot> {
  return exclusive(async () => {
    const [events, queue] = await Promise.all([getCachedEvents(userId), getPendingOperations(userId)]);
    return { events, pendingCount: queue.length };
  });
}

/** Server state when reachable (after flushing the queue), otherwise the local copy. */
export function listEvents(userId: string): Promise<LocalSnapshot & { fromCache: boolean }> {
  return exclusive(async () => {
    if (await isOnline()) {
      try {
        await syncUnlocked(userId);
        const remote = await api.listEvents();
        // Operations that could not be synced yet must survive the refresh.
        const queue = await getPendingOperations(userId);
        const events = applyQueue(remote, queue, userId);
        await saveCachedEvents(userId, events);
        return { events, pendingCount: queue.length, fromCache: false };
      } catch (error) {
        if (!isNetworkError(error)) throw error;
      }
    }
    const [events, queue] = await Promise.all([getCachedEvents(userId), getPendingOperations(userId)]);
    return { events, pendingCount: queue.length, fromCache: true };
  });
}

/** Operations the server rejected for good; the UI shows them until the user dismisses them. */
export function readFailed(userId: string): Promise<FailedOperation[]> {
  return exclusive(() => getFailedOperations(userId));
}

export function dismissFailed(userId: string): Promise<void> {
  return exclusive(() => clearFailedOperations(userId));
}

export function createEvent(userId: string, input: EventInput, id: string = newId()): Promise<MutationResult> {
  return exclusive(async () => {
    try {
      if (await canWriteDirectly(userId)) {
        const saved = await api.createEvent(id, input);
        await upsertCachedEvent(userId, saved);
        return { event: saved, queued: false };
      }
    } catch (error) {
      if (!isNetworkError(error)) throw error;
    }
    const optimistic = toOptimisticEvent(userId, id, input);
    await upsertCachedEvent(userId, optimistic);
    await queueOperation(userId, { type: 'create', eventId: id, payload: input });
    return { event: optimistic, queued: true };
  });
}

export function updateEvent(userId: string, id: string, input: EventInput): Promise<MutationResult> {
  return exclusive(async () => {
    try {
      if (await canWriteDirectly(userId)) {
        const saved = await api.updateEvent(id, input);
        await upsertCachedEvent(userId, saved);
        return { event: saved, queued: false };
      }
    } catch (error) {
      if (!isNetworkError(error)) throw error;
    }
    const current = (await getCachedEvents(userId)).find((e) => e.id === id);
    if (!current) throw new Error('El evento no existe en este dispositivo.');
    const optimistic = applyEventInput(current, input);
    await upsertCachedEvent(userId, optimistic);
    await queueOperation(userId, { type: 'update', eventId: id, payload: input });
    return { event: optimistic, queued: true };
  });
}

export function removeEvent(userId: string, id: string): Promise<MutationResult> {
  return exclusive(async () => {
    try {
      if (await canWriteDirectly(userId)) {
        await api.deleteEvent(id);
        await removeCachedEvent(userId, id);
        return { event: null, queued: false };
      }
    } catch (error) {
      if (!isNetworkError(error)) throw error;
    }
    await removeCachedEvent(userId, id);
    await queueOperation(userId, { type: 'delete', eventId: id });
    return { event: null, queued: true };
  });
}

/** Flushes the pending queue in order. Safe to call at any time (e.g. on reconnect). */
export function syncPending(userId: string): Promise<SyncResult> {
  return exclusive(async () => {
    if (!(await isOnline())) {
      const queue = await getPendingOperations(userId);
      return { synced: 0, failed: 0, remaining: queue.length };
    }
    return syncUnlocked(userId);
  });
}

/**
 * Sign-out cleanup of the device copy (see clearUserDataOnSignOut). Runs inside the mutex so it
 * cannot interleave with a sync that is rewriting the queue.
 */
export function discardLocalData(userId: string): Promise<boolean> {
  return exclusive(() => clearUserDataOnSignOut(userId));
}
