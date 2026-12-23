/**
 * Automated WCAG checks (axe-core through jest-axe) on the main pages.
 * Scope: the light DOM that Ionic React renders in jsdom. Ionic's shadow DOM is only built in a real
 * browser, so Lighthouse (docs/auditoria-accesibilidad.md) covers that part.
 */
import { render, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { MemoryRouter } from 'react-router-dom';

import { useAuth } from '../hooks/useAuth';
import { useEvents } from '../hooks/useEvents';
import EventFormPage from '../pages/EventFormPage';
import EventsPage from '../pages/EventsPage';
import LoginPage from '../pages/LoginPage';
import ProfilePage from '../pages/ProfilePage';
import RegisterPage from '../pages/RegisterPage';
import type { EventItem } from '../types/event';

expect.extend(toHaveNoViolations);

jest.mock('../hooks/useAuth');
jest.mock('../hooks/useEvents');
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }));
jest.mock('../services/reminderService', () => ({ cacheReminderSettings: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../services/profileService', () => ({
  getProfile: jest.fn().mockResolvedValue({
    display_name: 'Ana',
    reminder_minutes: 30,
    notifications_enabled: true,
  }),
  updateProfile: jest.fn(),
}));

const mockUseAuth = useAuth as jest.MockedFunction<typeof useAuth>;
const mockUseEvents = useEvents as jest.MockedFunction<typeof useEvents>;

const sampleEvent: EventItem = {
  id: 'e1',
  userId: 'u1',
  title: 'Charla de accesibilidad',
  description: null,
  startsAt: new Date(Date.now() + 86_400_000).toISOString(),
  endsAt: null,
  locationName: 'Sala 2',
  latitude: null,
  longitude: null,
  imageUrl: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const eventsState = (events: EventItem[]): ReturnType<typeof useEvents> => ({
  events,
  loading: false,
  error: null,
  isOnline: true,
  pendingCount: 0,
  syncFailures: [],
  dismissSyncFailures: jest.fn(async () => undefined),
  refresh: jest.fn(async () => undefined),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
});

const renderPage = (page: React.ReactElement) => render(<MemoryRouter>{page}</MemoryRouter>);

beforeEach(() => {
  mockUseAuth.mockReturnValue({
    user: { id: 'u1', email: 'ana@ipss.cl' },
    signIn: jest.fn(),
    signUp: jest.fn(),
    signOut: jest.fn(),
  } as unknown as ReturnType<typeof useAuth>);
  mockUseEvents.mockReturnValue(eventsState([sampleEvent]));
});

describe('Accessibility (axe, WCAG 2 A/AA rules)', () => {
  it('Login page has no violations', async () => {
    const { container } = renderPage(<LoginPage />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('Register page has no violations', async () => {
    const { container } = renderPage(<RegisterPage />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('Events list (with items) has no violations', async () => {
    const { container } = renderPage(<EventsPage />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('Events list (empty state) has no violations', async () => {
    mockUseEvents.mockReturnValue(eventsState([]));
    const { container } = renderPage(<EventsPage />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('Event form has no violations', async () => {
    const { container } = renderPage(<EventFormPage />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('Profile page has no violations', async () => {
    const { container, findByTestId } = renderPage(<ProfilePage />);
    await findByTestId('profile-save');
    await waitFor(() => expect(container.querySelector('form')).not.toBeNull());
    // jsdom has no shadow DOM, so ion-toggle's inner <input> looks like a focusable child of the
    // role="switch" host ("nested-interactive"). In a real browser the input lives in the shadow root and
    // the rule passes: scripts/a11y-audit.mjs reports 0 violations on this screen (docs/auditoria-accesibilidad.md).
    expect(await axe(container, { rules: { 'nested-interactive': { enabled: false } } })).toHaveNoViolations();
  });
});
