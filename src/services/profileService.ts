import { supabase } from '../lib/supabaseClient';

export interface Profile {
  id: string;
  display_name: string | null;
  reminder_minutes: number;
  notifications_enabled: boolean;
  created_at: string;
}

export type ProfileUpdate = Partial<Pick<Profile, 'display_name' | 'reminder_minutes' | 'notifications_enabled'>>;

export class ProfileServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProfileServiceError';
  }
}

const NETWORK_HINT = /failed to fetch|network/i;

function toProfileError(action: 'load' | 'save', message: string): ProfileServiceError {
  if (NETWORK_HINT.test(message)) {
    return new ProfileServiceError('No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.');
  }
  return new ProfileServiceError(
    action === 'load' ? 'No se pudo cargar tu perfil.' : 'No se pudieron guardar los cambios.',
  );
}

export async function getProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();
  if (error || !data) throw toProfileError('load', error?.message ?? '');
  return data as Profile;
}

export async function updateProfile(userId: string, changes: ProfileUpdate): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').update(changes).eq('id', userId).select().single();
  if (error || !data) throw toProfileError('save', error?.message ?? '');
  return data as Profile;
}
