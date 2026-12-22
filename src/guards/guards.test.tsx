import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import { useAuth } from '../hooks/useAuth';

import AuthGuard from './AuthGuard';
import GuestGuard from './GuestGuard';

jest.mock('../hooks/useAuth');
const mockUseAuth = useAuth as jest.MockedFunction<typeof useAuth>;

function setAuth(state: { user: object | null; loading: boolean }) {
  mockUseAuth.mockReturnValue(state as unknown as ReturnType<typeof useAuth>);
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/login"
          element={
            <GuestGuard>
              <p>login page</p>
            </GuestGuard>
          }
        />
        <Route
          path="/app/events"
          element={
            <AuthGuard>
              <p>private events</p>
            </AuthGuard>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AuthGuard', () => {
  it('redirects to /login without a session', () => {
    setAuth({ user: null, loading: false });
    renderAt('/app/events');
    expect(screen.getByText('login page')).toBeInTheDocument();
    expect(screen.queryByText('private events')).not.toBeInTheDocument();
  });

  it('renders children for a signed-in user', () => {
    setAuth({ user: { id: 'u1' }, loading: false });
    renderAt('/app/events');
    expect(screen.getByText('private events')).toBeInTheDocument();
  });

  it('shows a loading state (and does not redirect) while the session loads', () => {
    setAuth({ user: null, loading: true });
    renderAt('/app/events');
    expect(screen.getByTestId('auth-loading')).toBeInTheDocument();
    expect(screen.queryByText('login page')).not.toBeInTheDocument();
  });
});

describe('GuestGuard', () => {
  it('redirects a signed-in user away from /login', () => {
    setAuth({ user: { id: 'u1' }, loading: false });
    renderAt('/login');
    expect(screen.queryByText('login page')).not.toBeInTheDocument();
  });

  it('renders children for guests', () => {
    setAuth({ user: null, loading: false });
    renderAt('/login');
    expect(screen.getByText('login page')).toBeInTheDocument();
  });

  it('renders nothing while loading', () => {
    setAuth({ user: null, loading: true });
    renderAt('/login');
    expect(screen.queryByText('login page')).not.toBeInTheDocument();
  });

  it('does not hijack navigation inside /app when its hidden view is still mounted (BUG-007)', () => {
    setAuth({ user: { id: 'u1' }, loading: false });
    const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
    render(
      <MemoryRouter initialEntries={['/app/events/abc']}>
        <GuestGuard>
          <p>login page</p>
        </GuestGuard>
        <Where />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('where')).toHaveTextContent('/app/events/abc');
  });
});
