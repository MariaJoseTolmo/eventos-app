import { IonIcon, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs } from '@ionic/react';
import { calendarOutline, personOutline } from 'ionicons/icons';
import { Navigate, Route } from 'react-router-dom';

import EventsPage from './EventsPage';
import ProfilePage from './ProfilePage';

/** Authenticated shell: bottom tabs for Eventos and Perfil. Mounted under /app/* behind AuthGuard. */
const AppTabs: React.FC = () => (
  <IonTabs>
    <IonRouterOutlet>
      <Route path="/app/events" element={<EventsPage />} />
      <Route path="/app/profile" element={<ProfilePage />} />
      <Route path="/app" element={<Navigate to="/app/events" replace />} />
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
);

export default AppTabs;
