import { IonContent, IonPage, IonSpinner } from '@ionic/react';
import { Navigate } from 'react-router-dom';

import { useAuth } from '../hooks/useAuth';

/** Renders children only for signed-in users; everyone else is sent to /login. */
const AuthGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <IonPage>
        <IonContent>
          <div className="centered-status" role="status" data-testid="auth-loading">
            <IonSpinner name="crescent" aria-hidden="true" />
            <p>Verificando sesión…</p>
          </div>
        </IonContent>
      </IonPage>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

export default AuthGuard;
