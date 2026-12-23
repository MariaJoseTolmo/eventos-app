import { act, renderHook, waitFor } from '@testing-library/react';

import { useAuth } from '../hooks/useAuth';
import * as authService from '../services/authService';
import { discardLocalData } from '../services/eventsRepository';
import { cancelAllReminders } from '../services/reminderService';

import { AuthProvider } from './AuthContext';

jest.mock('../services/authService');
jest.mock('../services/eventsRepository', () => ({ discardLocalData: jest.fn() }));
jest.mock('../services/reminderService', () => ({ cancelAllReminders: jest.fn() }));

const mockAuth = authService as jest.Mocked<typeof authService>;
const session = { user: { id: 'u1' } } as unknown as Awaited<ReturnType<typeof authService.getSession>>;

beforeEach(() => {
  jest.resetAllMocks();
  mockAuth.onAuthStateChange.mockReturnValue(() => undefined);
  mockAuth.getSession.mockResolvedValue(session);
  mockAuth.signOut.mockResolvedValue(undefined);
  (discardLocalData as jest.Mock).mockResolvedValue(false);
  (cancelAllReminders as jest.Mock).mockResolvedValue(undefined);
});

const setup = async () => {
  const hook = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(hook.result.current.user?.id).toBe('u1'));
  return hook;
};

describe('AuthProvider.signOut (BUG-031)', () => {
  it('cancels the reminders and discards the local copy of the signed-out user', async () => {
    const { result } = await setup();
    await act(() => result.current.signOut());
    expect(mockAuth.signOut).toHaveBeenCalled();
    expect(cancelAllReminders).toHaveBeenCalled();
    expect(discardLocalData).toHaveBeenCalledWith('u1');
  });

  it('does not clean anything when the sign-out itself fails', async () => {
    mockAuth.signOut.mockRejectedValue(new Error('network'));
    const { result } = await setup();
    await act(async () => {
      await expect(result.current.signOut()).rejects.toThrow('network');
    });
    expect(cancelAllReminders).not.toHaveBeenCalled();
    expect(discardLocalData).not.toHaveBeenCalled();
  });

  it('still signs out when the cleanup fails', async () => {
    (cancelAllReminders as jest.Mock).mockRejectedValue(new Error('boom'));
    const { result } = await setup();
    await expect(act(() => result.current.signOut())).resolves.toBeUndefined();
  });
});
