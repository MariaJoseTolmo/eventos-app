import { supabase } from '../lib/supabaseClient';

import { AuthServiceError, getSession, mapAuthError, onAuthStateChange, signIn, signOut, signUp } from './authService';

jest.mock('../lib/supabaseClient', () => ({
  supabase: {
    auth: {
      signUp: jest.fn(),
      signInWithPassword: jest.fn(),
      signOut: jest.fn(),
      getSession: jest.fn(),
      onAuthStateChange: jest.fn(),
    },
  },
}));

const auth = supabase.auth as unknown as Record<string, jest.Mock>;
const user = { id: 'u1', email: 'ana@ipss.cl' };

beforeEach(() => jest.resetAllMocks());

describe('signUp', () => {
  it('sends trimmed email and display name as metadata and returns the user', async () => {
    auth.signUp.mockResolvedValue({ data: { user }, error: null });
    await expect(signUp(' ana@ipss.cl ', 'Secret123', ' Ana ')).resolves.toBe(user);
    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'ana@ipss.cl',
      password: 'Secret123',
      options: { data: { display_name: 'Ana' } },
    });
  });

  it('maps an existing account to a friendly message', async () => {
    auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { message: 'User already registered', code: 'user_already_exists', status: 422 },
    });
    await expect(signUp('a@b.cl', 'Secret123', 'Ana')).rejects.toMatchObject({
      message: 'Ya existe una cuenta con ese correo electrónico.',
      code: 'user_already_exists',
    });
  });

  it('maps weak_password', async () => {
    auth.signUp.mockResolvedValue({
      data: { user: null },
      error: { message: 'weak', code: 'weak_password', status: 422 },
    });
    await expect(signUp('a@b.cl', '1', 'Ana')).rejects.toThrow(/demasiado débil/);
  });
});

describe('signIn', () => {
  it('returns the user on success', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { user, session: {} }, error: null });
    await expect(signIn('ana@ipss.cl', 'Secret123')).resolves.toBe(user);
  });

  it('maps invalid credentials', async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 },
    });
    await expect(signIn('a@b.cl', 'wrongpass1')).rejects.toThrow('Correo o contraseña incorrectos.');
  });

  it('wraps a thrown network failure into AuthServiceError', async () => {
    auth.signInWithPassword.mockRejectedValue(new TypeError('Failed to fetch'));
    const promise = signIn('a@b.cl', 'Secret123');
    await expect(promise).rejects.toBeInstanceOf(AuthServiceError);
    await expect(promise).rejects.toThrow(/No hay conexión/);
  });
});

describe('signOut / getSession', () => {
  it('signOut resolves on success and throws a mapped error otherwise', async () => {
    auth.signOut.mockResolvedValueOnce({ error: null });
    await expect(signOut()).resolves.toBeUndefined();
    auth.signOut.mockResolvedValueOnce({ error: { message: 'boom' } });
    await expect(signOut()).rejects.toThrow('Ocurrió un error inesperado. Inténtalo de nuevo.');
  });

  it('getSession returns the current session', async () => {
    const session = { user };
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    await expect(getSession()).resolves.toBe(session);
  });
});

describe('onAuthStateChange', () => {
  it('forwards the session and returns an unsubscribe function', () => {
    const unsubscribe = jest.fn();
    auth.onAuthStateChange.mockImplementation((cb: (event: string, s: unknown) => void) => {
      cb('SIGNED_IN', { user });
      return { data: { subscription: { unsubscribe } } };
    });
    const callback = jest.fn();
    const stop = onAuthStateChange(callback);
    expect(callback).toHaveBeenCalledWith({ user });
    stop();
    expect(unsubscribe).toHaveBeenCalled();
  });
});

describe('mapAuthError', () => {
  it('falls back to message sniffing when there is no code', () => {
    expect(mapAuthError({ message: 'Invalid login credentials' }).message).toBe('Correo o contraseña incorrectos.');
    expect(mapAuthError({ message: 'User already registered' }).message).toMatch(/Ya existe/);
  });
  it('detects rate limiting by status', () => {
    expect(mapAuthError({ message: 'x', status: 429 }).message).toMatch(/Demasiados intentos/);
  });
  it('maps the generic validation_failed code', () => {
    expect(mapAuthError({ message: 'x', code: 'validation_failed', status: 400 }).message).toMatch(/Revisa los datos/);
  });
  it('uses a generic message for unknown errors', () => {
    expect(mapAuthError({ message: 'something odd' }).message).toBe('Ocurrió un error inesperado. Inténtalo de nuevo.');
  });
});
