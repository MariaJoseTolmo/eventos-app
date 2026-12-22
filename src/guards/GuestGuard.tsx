import { Navigate } from 'react-router-dom';

import { useAuth } from '../hooks/useAuth';

/** Keeps signed-in users away from login/register. */
const GuestGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) return null;
  if (user) return <Navigate to="/app/events" replace />;
  return <>{children}</>;
};

export default GuestGuard;
