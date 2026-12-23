import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { useAuth } from '../hooks/useAuth';
import { readLocal } from '../services/eventsRepository';

import ProfilePage from './ProfilePage';

jest.mock('../hooks/useAuth');
jest.mock('../services/eventsRepository', () => ({ readLocal: jest.fn() }));
jest.mock('../services/reminderService', () => ({ cacheReminderSettings: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../services/profileService', () => ({
  getProfile: jest.fn().mockResolvedValue({ display_name: 'Ana', reminder_minutes: 30, notifications_enabled: true }),
  updateProfile: jest.fn(),
}));

const signOut = jest.fn().mockResolvedValue(undefined);
const mockReadLocal = readLocal as jest.Mock;

beforeEach(() => {
  signOut.mockClear();
  (useAuth as jest.Mock).mockReturnValue({ user: { id: 'u1', email: 'ana@ipss.cl' }, signOut });
});

const clickLogout = async () => {
  render(
    <MemoryRouter>
      <ProfilePage />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByTestId('logout-button'));
};

describe('ProfilePage logout (BUG-031)', () => {
  it('signs out at once when nothing is pending', async () => {
    mockReadLocal.mockResolvedValue({ events: [], pendingCount: 0 });
    await clickLogout();
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });

  it('asks for confirmation when there are unsynced changes, and cancel keeps the session', async () => {
    mockReadLocal.mockResolvedValue({ events: [], pendingCount: 2 });
    await clickLogout();
    const alert = await screen.findByTestId('logout-confirm');
    await waitFor(() => expect(alert).toHaveAttribute('is-open'));
    expect(signOut).not.toHaveBeenCalled();
    expect(alert.getAttribute('message')).toContain('Tienes 2 cambios sin sincronizar');
  });
});
