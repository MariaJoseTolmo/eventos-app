import type { Session, User } from '@supabase/supabase-js';

import { supabase } from '../lib/supabaseClient';

/** Error whose message is already safe and friendly to show in the UI. */
export class AuthServiceError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'AuthServiceError';
  }
}

interface SupabaseLikeError {
  message: string;
  code?: string;
  status?: number;
}

const MESSAGES_BY_CODE: Record<string, string> = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  user_already_exists: 'Ya existe una cuenta con ese correo electrónico.',
  email_exists: 'Ya existe una cuenta con ese correo electrónico.',
  weak_password: 'La contraseña es demasiado débil. Usa al menos 8 caracteres.',
  email_not_confirmed: 'Debes confirmar tu correo antes de iniciar sesión.',
  over_request_rate_limit: 'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
  over_email_send_rate_limit: 'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
  email_address_invalid: 'Ingresa un correo electrónico válido.',
  validation_failed: 'Revisa los datos ingresados e inténtalo de nuevo.',
  signup_disabled: 'El registro de nuevas cuentas está deshabilitado.',
};

const GENERIC_MESSAGE = 'Ocurrió un error inesperado. Inténtalo de nuevo.';
const NETWORK_MESSAGE = 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.';

/** Maps a Supabase auth error to a friendly Spanish message. Falls back to message sniffing for older error shapes. */
export function mapAuthError(error: SupabaseLikeError): AuthServiceError {
  const { code, message, status } = error;
  if (code && MESSAGES_BY_CODE[code]) return new AuthServiceError(MESSAGES_BY_CODE[code], code);

  const text = (message ?? '').toLowerCase();
  if (status === 0 || text.includes('failed to fetch') || text.includes('network')) {
    return new AuthServiceError(NETWORK_MESSAGE, code ?? 'network');
  }
  if (text.includes('invalid login credentials')) {
    return new AuthServiceError(MESSAGES_BY_CODE.invalid_credentials, 'invalid_credentials');
  }
  if (text.includes('already registered')) {
    return new AuthServiceError(MESSAGES_BY_CODE.user_already_exists, 'user_already_exists');
  }
  if (status === 429) return new AuthServiceError(MESSAGES_BY_CODE.over_request_rate_limit, code);
  return new AuthServiceError(GENERIC_MESSAGE, code);
}

/** Wraps unexpected rejections (e.g. fetch throwing) into the same error type. */
function toServiceError(error: unknown): AuthServiceError {
  if (error instanceof AuthServiceError) return error;
  if (error && typeof error === 'object' && 'message' in error) {
    return mapAuthError(error as SupabaseLikeError);
  }
  return new AuthServiceError(GENERIC_MESSAGE);
}

export async function signUp(email: string, password: string, displayName: string): Promise<User> {
  try {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      // The DB trigger copies display_name into the profiles row.
      options: { data: { display_name: displayName.trim() } },
    });
    if (error) throw mapAuthError(error);
    if (!data.user) throw new AuthServiceError(GENERIC_MESSAGE);
    return data.user;
  } catch (error) {
    throw toServiceError(error);
  }
}

export async function signIn(email: string, password: string): Promise<User> {
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw mapAuthError(error);
    return data.user;
  } catch (error) {
    throw toServiceError(error);
  }
}

export async function signOut(): Promise<void> {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) throw mapAuthError(error);
  } catch (error) {
    throw toServiceError(error);
  }
}

export async function getSession(): Promise<Session | null> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw mapAuthError(error);
    return data.session;
  } catch (error) {
    throw toServiceError(error);
  }
}

/** Subscribes to session changes. Returns the unsubscribe function. */
export function onAuthStateChange(callback: (session: Session | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session));
  return () => data.subscription.unsubscribe();
}
