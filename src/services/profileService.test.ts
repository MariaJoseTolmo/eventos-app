import { supabase } from '../lib/supabaseClient';

import { getProfile, ProfileServiceError, updateProfile } from './profileService';

jest.mock('../lib/supabaseClient', () => ({ supabase: { from: jest.fn() } }));

const from = supabase.from as unknown as jest.Mock;

/** Builds a chainable query mock whose terminal `single()` resolves to `result`. */
function mockQuery(result: { data: unknown; error: { message: string } | null }) {
  const query = {
    select: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue(result),
  };
  from.mockReturnValue(query);
  return query;
}

const profile = {
  id: 'u1',
  display_name: 'Ana',
  reminder_minutes: 30,
  notifications_enabled: true,
  created_at: '2026-12-22T00:00:00Z',
};

beforeEach(() => jest.resetAllMocks());

describe('getProfile', () => {
  it('queries the profiles table by id', async () => {
    const query = mockQuery({ data: profile, error: null });
    await expect(getProfile('u1')).resolves.toEqual(profile);
    expect(from).toHaveBeenCalledWith('profiles');
    expect(query.eq).toHaveBeenCalledWith('id', 'u1');
  });

  it('throws a friendly error on failure', async () => {
    mockQuery({ data: null, error: { message: 'row not found' } });
    await expect(getProfile('u1')).rejects.toThrow('No se pudo cargar tu perfil.');
  });
});

describe('updateProfile', () => {
  it('sends only the given changes and returns the updated row', async () => {
    const updated = { ...profile, reminder_minutes: 60 };
    const query = mockQuery({ data: updated, error: null });
    await expect(updateProfile('u1', { reminder_minutes: 60 })).resolves.toEqual(updated);
    expect(query.update).toHaveBeenCalledWith({ reminder_minutes: 60 });
    expect(query.eq).toHaveBeenCalledWith('id', 'u1');
  });

  it('throws ProfileServiceError with a save message', async () => {
    mockQuery({ data: null, error: { message: 'permission denied' } });
    const promise = updateProfile('u1', { display_name: 'X' });
    await expect(promise).rejects.toBeInstanceOf(ProfileServiceError);
    await expect(promise).rejects.toThrow('No se pudieron guardar los cambios.');
  });

  it('reports connectivity problems', async () => {
    mockQuery({ data: null, error: { message: 'TypeError: Failed to fetch' } });
    await expect(updateProfile('u1', {})).rejects.toThrow(/No hay conexión/);
  });
});
