import { IonContent, IonHeader, IonPage, IonTitle, IonToolbar } from '@ionic/react';

// Placeholder: the events list (CRUD) is implemented in the next block.
const EventsPage: React.FC = () => (
  <IonPage data-testid="events-page">
    <IonHeader>
      <IonToolbar>
        <IonTitle>Eventos</IonTitle>
      </IonToolbar>
    </IonHeader>
    <IonContent className="ion-padding">
      <p data-testid="events-placeholder">Aún no tienes eventos.</p>
    </IonContent>
  </IonPage>
);

export default EventsPage;
