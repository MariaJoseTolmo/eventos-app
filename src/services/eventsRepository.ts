import { applyEventInput, toOptimisticEvent, type EventInput, type EventItem } from '../types/event';
import { newId } from '../utils/uuid';

import * as api from './eventsApi';
import { EventsApiError } from './eventsApi';
import {
  enqueueOperation,
  getCachedEvents,
  getPendingOperations,
  removeCachedEvent,
  saveCachedEvents,
  savePendingOperations,
  upsertCachedEvent,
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
 *    kept (never dropped) and retried on the next sync.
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

async function syncUnlocked(userId: string): Promise<SyncResult> {
  const queue = await getPendingOperations(userId);
  if (queue.length === 0) return { synced: 0, failed: 0, remaining: 0 };

  const remaining: PendingOperation[] = [];
  const blockedEvents = new Set<string>();
  let synced = 0;
  let failed = 0;
  let offline = false;

  for (let i = 0; i < queue.length; i++) {
    const op = queue[i];
    // After a network failure everything else would fail too; after a server rejection, later
    // operations on the same event depend on the failed one and must keep their order.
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
        blockedEvents.add(op.eventId);
        remaining.push({ ...op, attempts: op.attempts + 1, lastError: errorMessage(error) });
      }
    }
    // Persist progress after every operation so a crash cannot resend what already succeeded.
    await savePendingOperations(userId, [...remaining, ...queue.slice(i + 1)]);
  }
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
