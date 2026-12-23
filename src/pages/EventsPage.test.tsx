import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { useEvents } from '../hooks/useEvents';
import type { EventItem } from '../types/event';

import EventsPage from './EventsPage';

jest.mock('../hooks/useEvents');
const mockUseEvents = useEvents as jest.MockedFunction<typeof useEvents>;
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

const DAY = 24 * 60 * 60 * 1000;
const event = (id: string, title: string, offsetDays: number, locationName: string | null = null): EventItem => {
  const startsAt = new Date(Date.now() + offsetDays * DAY).toISOString();
  return {
    id,
    userId: 'u',
    title,
    description: null,
    startsAt,
    endsAt: null,
    locationName,
    latitude: null,
    longitude: null,
    imageUrl: null,
    createdAt: startsAt,
    updatedAt: startsAt,
  };
};

const state = (overrides: Partial<ReturnType<typeof useEvents>> = {}): ReturnType<typeof useEvents> => ({
  events: [],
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
  ...overrides,
});

const renderPage = (overrides?: Partial<ReturnType<typeof useEvents>>) => {
  mockUseEvents.mockReturnValue(state(overrides));
  return render(
    <MemoryRouter>
      <EventsPage />
    </MemoryRouter>,
  );
};

beforeEach(() => mockNavigate.mockReset());

describe('EventsPage', () => {
  it('shows a loading skeleton while loading', () => {
    renderPage({ loading: true });
    expect(screen.getByTestId('events-loading')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByTestId('events-empty')).not.toBeInTheDocument();
  });

  it('shows the empty state when there are no events', () => {
    renderPage();
    expect(screen.getByTestId('events-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('events-list')).not.toBeInTheDocument();
  });

  it('lists upcoming events soonest first and past events in their own section', () => {
    renderPage({
      events: [
        event('b', 'Charla viernes', 5, 'Sala 2'),
        event('a', 'Charla lunes', 1),
        event('p', 'Evento pasado', -3),
      ],
    });
    const list = screen.getByTestId('events-list');
    const order = within(list)
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent);
    expect(order).toEqual(['Charla lunes', 'Charla viernes', 'Evento pasado']);
    expect(screen.getByTestId('events-upcoming-header')).toBeInTheDocument();
    expect(screen.getByTestId('events-past-header')).toBeInTheDocument();
    expect(within(screen.getByTestId('event-item-p')).getByText('Finalizado')).toBeInTheDocument();
    expect(within(screen.getByTestId('event-item-a')).queryByText('Finalizado')).not.toBeInTheDocument();
    expect(screen.getByText('Sala 2')).toBeInTheDocument();
  });

  it('opens the detail of an event when it is tapped', () => {
    renderPage({ events: [event('a', 'Charla', 1)] });
    fireEvent.click(screen.getByTestId('event-item-a'));
    expect(mockNavigate).toHaveBeenCalledWith('/app/events/a');
  });

  it('shows no offline banner nor pending badge when online and synced', () => {
    renderPage({ events: [event('a', 'Charla', 1)] });
    expect(screen.queryByTestId('events-offline-banner')).not.toBeInTheDocument();
    expect(screen.queryByTestId('events-pending-badge')).not.toBeInTheDocument();
  });

  it('shows the offline banner and the pending badge inside a polite live region', () => {
    renderPage({ events: [event('a', 'Charla', 1)], isOnline: false, pendingCount: 2 });
    const banner = screen.getByTestId('events-offline-banner');
    const badge = screen.getByTestId('events-pending-badge');
    expect(banner).toHaveTextContent('Sin conexión');
    expect(badge).toHaveTextContent('2 cambios pendientes de sincronizar');
    const region = banner.closest('[aria-live]');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toContainElement(badge);
  });

  it('announces operations the server rejected and lets the user dismiss them', () => {
    const dismissSyncFailures = jest.fn(async () => undefined);
    renderPage({
      dismissSyncFailures,
      syncFailures: [
        {
          opId: 'o1',
          eventId: 'e1',
          type: 'create',
          payload: { title: 'Charla', startsAt: '2030-01-01T10:00:00.000Z' },
          queuedAt: '2030-01-01T00:00:00.000Z',
          attempts: 3,
          title: 'Charla',
          failedAt: '2030-01-01T00:00:00.000Z',
          reason: 'No se pudo crear el evento.',
        },
      ],
    });
    const notice = screen.getByTestId('events-sync-error');
    expect(notice).toHaveTextContent("No se pudo sincronizar 'Charla': No se pudo crear el evento.");
    expect(notice.closest('[aria-live="polite"]')).not.toBeNull();
    fireEvent.click(screen.getByTestId('events-sync-error-dismiss'));
    expect(dismissSyncFailures).toHaveBeenCalled();
  });

  it('shows no sync error notice when nothing failed', () => {
    renderPage();
    expect(screen.queryByTestId('events-sync-error')).not.toBeInTheDocument();
  });

  it('uses the singular form for one pending change', () => {
    renderPage({ pendingCount: 1 });
    expect(screen.getByTestId('events-pending-badge')).toHaveTextContent('1 cambio pendiente de sincronizar');
  });

  it('still shows cached events while offline', () => {
    renderPage({ events: [event('a', 'Charla', 1)], isOnline: false });
    expect(screen.getByTestId('event-item-a')).toBeInTheDocument();
  });

  it('shows load errors as an alert', () => {
    renderPage({ error: 'No se pudieron cargar los eventos.' });
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar los eventos.');
  });

  it('has an accessible FAB that opens the creation form', () => {
    renderPage();
    const fab = screen.getByTestId('events-add-fab');
    expect(fab).toHaveAttribute('aria-label', 'Nuevo evento');
    fireEvent.click(fab);
    expect(mockNavigate).toHaveBeenCalledWith('/app/events/new');
  });
});
