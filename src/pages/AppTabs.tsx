import { IonIcon, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs } from '@ionic/react';
import { calendarOutline, personOutline } from 'ionicons/icons';
import { Navigate, Route } from 'react-router-dom';

import { EventsProvider } from '../context/EventsContext';
import { useAuth } from '../hooks/useAuth';

import EventDetailPage from './EventDetailPage';
import EventFormPage from './EventFormPage';
import EventsPage from './EventsPage';
import ProfilePage from './ProfilePage';

/** Authenticated shell: bottom tabs for Eventos and Perfil. Mounted under /app/* behind AuthGuard. */
const AppTabs: React.FC = () => {
  const { user } = useAuth();
  return (
    // key: a different account must never see the previous account's in-memory events.
    <EventsProvider key={user?.id}>
      <IonTabs>
        <IonRouterOutlet>
          <Route path="/app/events" element={<EventsPage />} />
          <Route path="/app/events/new" element={<EventFormPage />} />
          <Route path="/app/events/:id" element={<EventDetailPage />} />
          <Route path="/app/events/:id/edit" element={<EventFormPage />} />
          <Route path="/app" element={<Navigate to="/app/events" replace />} />
          <Route path="/app/profile" element={<ProfilePage />} />
        </IonRouterOutlet>
        <IonTabBar slot="bottom">
          <IonTabButton tab="events" href="/app/events" data-testid="tab-events">
            <IonIcon aria-hidden="true" icon={calendarOutline} />
            <IonLabel>Eventos</IonLabel>
          </IonTabButton>
          <IonTabButton tab="profile" href="/app/profile" data-testid="tab-profile">
            <IonIcon aria-hidden="true" icon={personOutline} />
            <IonLabel>Perfil</IonLabel>
          </IonTabButton>
        </IonTabBar>
      </IonTabs>
    </EventsProvider>
  );
};

export default AppTabs;
