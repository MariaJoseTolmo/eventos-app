import { render, screen, waitFor } from '@testing-library/react';

import App from './App';
import * as authService from './services/authService';

jest.mock('./services/authService');
jest.mock('./lib/supabaseClient', () => ({ supabase: {} }));
const mocked = authService as jest.Mocked<typeof authService>;

beforeEach(() => {
  jest.resetAllMocks();
  mocked.onAuthStateChange.mockReturnValue(() => undefined);
});

test('an unauthenticated visitor is sent to the login page', async () => {
  mocked.getSession.mockResolvedValue(null);
  window.history.pushState({}, '', '/app/events');
  render(<App />);
  await waitFor(() => expect(window.location.pathname).toBe('/login'));
  expect(await screen.findByTestId('login-submit')).toBeInTheDocument();
});

test('a signed-in visitor lands on the events tab', async () => {
  mocked.getSession.mockResolvedValue({ user: { id: 'u1', email: 'a@b.cl' } } as never);
  window.history.pushState({}, '', '/login');
  render(<App />);
  await waitFor(() => expect(window.location.pathname).toBe('/app/events'));
  expect(await screen.findByTestId('events-page')).toBeInTheDocument();
  expect(screen.getByTestId('tab-profile')).toBeInTheDocument();
});
