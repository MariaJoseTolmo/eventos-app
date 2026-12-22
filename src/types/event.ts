/** Domain model of an event as used by the UI (camelCase). */
export interface EventItem {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  /** ISO 8601 (UTC) instant. */
  startsAt: string;
  endsAt: string | null;
  locationName: string | null;
  // Extension points for Block 4 (GPS, camera). Already persisted by the schema.
  latitude: number | null;
  longitude: number | null;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Data the user edits in the form. The id and the owner are never part of the input. */
export interface EventInput {
  title: string;
  description?: string | null;
  startsAt: string;
  endsAt?: string | null;
  locationName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  imageUrl?: string | null;
}

/** Row shape of public.events (snake_case), as returned by Supabase. */
export interface EventRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  image_url: string | null;
  created_at: string;
  updated_at: string;
}

/** Writable columns of public.events. `id` is only sent on insert (client-generated UUID). */
export type EventWriteRow = Omit<EventRow, 'id' | 'user_id' | 'created_at' | 'updated_at'>;

const blankToNull = (value: string | null | undefined): string | null => {
  const text = value?.trim();
  return text ? text : null;
};

export function toEventItem(row: EventRow): EventItem {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    locationName: row.location_name,
    latitude: row.latitude,
    longitude: row.longitude,
    imageUrl: row.image_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Maps form input to writable columns, normalising blank strings to null. */
export function toEventWriteRow(input: EventInput): EventWriteRow {
  return {
    title: input.title.trim(),
    description: blankToNull(input.description),
    starts_at: input.startsAt,
    ends_at: input.endsAt ?? null,
    location_name: blankToNull(input.locationName),
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    image_url: input.imageUrl ?? null,
  };
}

/** Builds the item shown immediately (optimistic UI) before the server confirms it. */
export function toOptimisticEvent(userId: string, id: string, input: EventInput, now = new Date()): EventItem {
  const row = toEventWriteRow(input);
  const timestamp = now.toISOString();
  return {
    id,
    userId,
    title: row.title,
    description: row.description,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    locationName: row.location_name,
    latitude: row.latitude,
    longitude: row.longitude,
    imageUrl: row.image_url,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

/** Applies an edit over an existing item, keeping identity and creation date. */
export function applyEventInput(item: EventItem, input: EventInput, now = new Date()): EventItem {
  const next = toOptimisticEvent(item.userId, item.id, input, now);
  return { ...next, createdAt: item.createdAt };
}
