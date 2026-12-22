import { supabase } from '../lib/supabaseClient';
import { toEventItem, toEventWriteRow, type EventInput, type EventItem, type EventRow } from '../types/event';

/**
 * Thin Supabase layer for public.events. It knows nothing about caching or connectivity:
 * that is the repository's job. Errors are normalised to EventsApiError so the repository
 * can tell "no connection" (retry later, keep the data) from "server rejected it".
 */
export class EventsApiError extends Error {
  constructor(
    message: string,
    /** True when the request never reached the server (offline, DNS, timeout). */
    readonly isNetwork: boolean,
    /** Postgres / PostgREST error code, when the server answered. */
    readonly code?: string,
  ) {
    super(message);
    this.name = 'EventsApiError';
  }
}

const NETWORK_HINT = /failed to fetch|network|load failed|timeout|fetch/i;
export const UNIQUE_VIOLATION = '23505';
export const NOT_FOUND = 'PGRST116';

interface SupabaseErrorLike {
  message: string;
  code?: string;
}

function toApiError(action: string, error: SupabaseErrorLike): EventsApiError {
  // A server answer always carries a code; transport failures (fetch rejections) do not.
  const isNetwork = !error.code && NETWORK_HINT.test(error.message);
  const message = isNetwork ? 'No hay conexión con el servidor.' : `No se pudo ${action} el evento.`;
  return new EventsApiError(message, isNetwork, error.code);
}

export async function listEvents(): Promise<EventItem[]> {
  const { data, error } = await supabase.from('events').select('*').order('starts_at', { ascending: true });
  if (error) throw toApiError('cargar los', error);
  return (data as EventRow[]).map(toEventItem);
}

export async function getEvent(id: string): Promise<EventItem> {
  const { data, error } = await supabase.from('events').select('*').eq('id', id).single();
  if (error || !data) throw toApiError('cargar', error ?? { message: 'empty' });
  return toEventItem(data as EventRow);
}

/** Inserts with an explicit, client-generated id so offline-created events keep it. */
export async function createEvent(id: string, input: EventInput): Promise<EventItem> {
  const { data, error } = await supabase
    .from('events')
    .insert({ id, ...toEventWriteRow(input) })
    .select()
    .single();
  if (error || !data) throw toApiError('crear', error ?? { message: 'empty' });
  return toEventItem(data as EventRow);
}

export async function updateEvent(id: string, input: EventInput): Promise<EventItem> {
  const { data, error } = await supabase.from('events').update(toEventWriteRow(input)).eq('id', id).select().single();
  if (error || !data) throw toApiError('actualizar', error ?? { message: 'empty' });
  return toEventItem(data as EventRow);
}

export async function deleteEvent(id: string): Promise<void> {
  const { error } = await supabase.from('events').delete().eq('id', id);
  if (error) throw toApiError('eliminar', error);
}
