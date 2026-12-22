import { Navigate, useLocation } from 'react-router-dom';

import { useAuth } from '../hooks/useAuth';

const GUEST_ONLY_PATHS = ['/login', '/register'];

/** Keeps signed-in users away from login/register. */
const GuestGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();

  if (loading) return null;
  if (user) {
    // Ionic keeps the login view mounted (hidden) in its view stack after login -> register -> app.
    // That hidden guard still sees the CURRENT location, and <Navigate> re-fires its redirect on
    // every location change, bouncing any navigation inside /app back to /app/events (BUG-007).
    // So only redirect while the user is actually on a guest-only page.
    return GUEST_ONLY_PATHS.includes(pathname) ? <Navigate to="/app/events" replace /> : null;
  }
  return <>{children}</>;
};

export default GuestGuard;
