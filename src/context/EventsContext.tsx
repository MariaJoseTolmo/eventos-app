import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '../hooks/useAuth';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import * as repository from '../services/eventsRepository';
import type { FailedOperation } from '../services/localCache';
import { cancelReminder } from '../services/reminderService';
import { applyEventInput, toOptimisticEvent, type EventInput, type EventItem } from '../types/event';
import { newId } from '../utils/uuid';

import { EventsContext, type EventsContextValue } from './eventsContextDef';

const toMessage = (error: unknown, fallback: string): string => (error instanceof Error ? error.message : fallback);

/**
 * One shared copy of the user's events for every screen under the tabs, so a change made in the
 * form is visible in the list and detail without refetching. Mount it with key={userId}: the
 * state then resets by itself when the account changes.
 */
export const EventsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.id;
  const isOnline = useNetworkStatus();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncFailures, setSyncFailures] = useState<FailedOperation[]>([]);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const snapshot = await repository.listEvents(userId);
      if (!mounted.current) return;
      setEvents(snapshot.events);
      setPendingCount(snapshot.pendingCount);
      setSyncFailures(await repository.readFailed(userId));
      setError(null);
    } catch (e) {
      if (mounted.current) setError(toMessage(e, 'No se pudieron cargar los eventos.'));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [userId]);

  // Stale-while-revalidate: paint the cached events at once, the server answer replaces them.
  useEffect(() => {
    if (!userId) return;
    repository
      .readLocal(userId)
      .then((snapshot) => {
        if (!mounted.current) return;
        // Do not overwrite a fresher server answer that may have arrived first.
        setEvents((current) => (current.length > 0 ? current : snapshot.events));
        setPendingCount((current) => current || snapshot.pendingCount);
        if (snapshot.events.length > 0) setLoading(false);
      })
      .catch(() => undefined);
  }, [userId]);

  // Runs on mount and every time connectivity flips: when it returns, listEvents flushes the
  // pending queue first and then reloads, so the badge clears by itself.
  useEffect(() => {
    // refresh() only sets state after awaiting the repository, never synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh, isOnline]);

  /** Re-reads cache + queue after a mutation: the repository is the source of truth. */
  const reloadLocal = useCallback(async () => {
    if (!userId) return;
    const snapshot = await repository.readLocal(userId);
    if (!mounted.current) return;
    setEvents(snapshot.events);
    setPendingCount(snapshot.pendingCount);
    setSyncFailures(await repository.readFailed(userId));
  }, [userId]);

  const dismissSyncFailures = useCallback(async () => {
    if (!userId) return;
    await repository.dismissFailed(userId);
    if (mounted.current) setSyncFailures([]);
  }, [userId]);

  const create = useCallback(
    async (input: EventInput, id: string = newId()) => {
      if (!userId) throw new Error('Sesión no disponible.');
      setEvents((current) => [...current, toOptimisticEvent(userId, id, input)]);
      try {
        const result = await repository.createEvent(userId, input, id);
        await reloadLocal();
        return result.event as EventItem;
      } catch (e) {
        await reloadLocal(); // roll the optimistic item back
        throw e;
      }
    },
    [userId, reloadLocal],
  );

  const update = useCallback(
    async (id: string, input: EventInput) => {
      if (!userId) throw new Error('Sesión no disponible.');
      setEvents((current) => current.map((e) => (e.id === id ? applyEventInput(e, input) : e)));
      try {
        const result = await repository.updateEvent(userId, id, input);
        await reloadLocal();
        return result.event as EventItem;
      } catch (e) {
        await reloadLocal();
        throw e;
      }
    },
    [userId, reloadLocal],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!userId) throw new Error('Sesión no disponible.');
      setEvents((current) => current.filter((e) => e.id !== id));
      try {
        await repository.removeEvent(userId, id);
        await cancelReminder(id);
        await reloadLocal();
      } catch (e) {
        await reloadLocal();
        throw e;
      }
    },
    [userId, reloadLocal],
  );

  const value = useMemo<EventsContextValue>(
    () => ({
      events,
      loading,
      error,
      isOnline,
      pendingCount,
      syncFailures,
      dismissSyncFailures,
      refresh,
      create,
      update,
      remove,
    }),
    [
      events,
      loading,
      error,
      isOnline,
      pendingCount,
      syncFailures,
      dismissSyncFailures,
      refresh,
      create,
      update,
      remove,
    ],
  );

  return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>;
};
