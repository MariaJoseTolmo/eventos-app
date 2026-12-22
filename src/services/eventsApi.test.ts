import { supabase } from '../lib/supabaseClient';
import type { EventRow } from '../types/event';

import { createEvent, deleteEvent, EventsApiError, getEvent, listEvents, updateEvent } from './eventsApi';

jest.mock('../lib/supabaseClient', () => ({ supabase: { from: jest.fn() } }));

const row: EventRow = {
  id: 'e1',
  user_id: 'u1',
  title: 'Demo',
  description: 'Desc',
  starts_at: '2030-01-01T10:00:00+00:00',
  ends_at: '2030-01-01T11:00:00+00:00',
  location_name: 'Sala 1',
  latitude: -33.4,
  longitude: -70.6,
  image_url: 'https://img/x.png',
  created_at: '2029-12-01T00:00:00+00:00',
  updated_at: '2029-12-02T00:00:00+00:00',
};

/** Chainable query builder that resolves to `result` and records every call. */
function mockQuery(result: { data?: unknown; error?: { message: string; code?: string } | null }) {
  const calls: Record<string, unknown[]> = {};
  const builder: Record<string, unknown> = {};
  for (const name of ['select', 'insert', 'update', 'delete', 'eq', 'order', 'single']) {
    builder[name] = jest.fn((...args: unknown[]) => {
      calls[name] = args;
      return builder;
    });
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null, ...result });
  (supabase.from as jest.Mock).mockReturnValue(builder);
  return calls;
}

describe('eventsApi', () => {
  it('lists events ordered by starts_at and maps snake_case to camelCase', async () => {
    const calls = mockQuery({ data: [row] });
    const events = await listEvents();
    expect(supabase.from).toHaveBeenCalledWith('events');
    expect(calls.order).toEqual(['starts_at', { ascending: true }]);
    expect(events[0]).toEqual({
      id: 'e1',
      userId: 'u1',
      title: 'Demo',
      description: 'Desc',
      startsAt: '2030-01-01T10:00:00+00:00',
      endsAt: '2030-01-01T11:00:00+00:00',
      locationName: 'Sala 1',
      latitude: -33.4,
      longitude: -70.6,
      imageUrl: 'https://img/x.png',
      createdAt: '2029-12-01T00:00:00+00:00',
      updatedAt: '2029-12-02T00:00:00+00:00',
    });
  });

  it('gets one event by id', async () => {
    const calls = mockQuery({ data: row });
    expect((await getEvent('e1')).id).toBe('e1');
    expect(calls.eq).toEqual(['id', 'e1']);
  });

  it('inserts with the explicit client id and normalised columns', async () => {
    const calls = mockQuery({ data: row });
    await createEvent('e1', {
      title: '  Demo  ',
      description: '   ',
      startsAt: '2030-01-01T10:00:00.000Z',
      locationName: ' Sala 1 ',
    });
    expect(calls.insert).toEqual([
      {
        id: 'e1',
        title: 'Demo',
        description: null,
        starts_at: '2030-01-01T10:00:00.000Z',
        ends_at: null,
        location_name: 'Sala 1',
        latitude: null,
        longitude: null,
        image_url: null,
      },
    ]);
  });

  it('updates by id without sending id or owner', async () => {
    const calls = mockQuery({ data: row });
    await updateEvent('e1', { title: 'Nuevo', startsAt: '2030-01-01T10:00:00.000Z' });
    expect(calls.eq).toEqual(['id', 'e1']);
    expect(calls.update?.[0]).not.toHaveProperty('id');
    expect(calls.update?.[0]).not.toHaveProperty('user_id');
  });

  it('deletes by id', async () => {
    const calls = mockQuery({});
    await deleteEvent('e1');
    expect(calls.eq).toEqual(['id', 'e1']);
  });

  it('flags transport failures as network errors', async () => {
    mockQuery({ error: { message: 'TypeError: Failed to fetch' } });
    await expect(listEvents()).rejects.toMatchObject({ isNetwork: true });
  });

  it('does not flag a server rejection as a network error and keeps its code', async () => {
    mockQuery({ error: { message: 'duplicate key value', code: '23505' } });
    const error = await createEvent('e1', { title: 'x', startsAt: '2030-01-01T10:00:00.000Z' }).catch((e) => e);
    expect(error).toBeInstanceOf(EventsApiError);
    expect(error).toMatchObject({ isNetwork: false, code: '23505' });
  });
});
