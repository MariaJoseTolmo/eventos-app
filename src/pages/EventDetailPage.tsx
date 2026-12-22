import {
  IonAlert,
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonPage,
  IonSpinner,
  IonTitle,
  IonToolbar,
  useIonRouter,
} from '@ionic/react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useEvents } from '../hooks/useEvents';
import { formatEventDate, isPastEvent } from '../utils/eventDates';

const EventDetailPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const { events, loading, remove } = useEvents();
  const navigate = useNavigate();
  const ionRouter = useIonRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const event = events.find((e) => e.id === id);

  const goToList = () => {
    if (ionRouter.canGoBack()) ionRouter.goBack();
    else ionRouter.push('/app/events', 'root', 'replace');
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await remove(id);
      goToList();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'No se pudo eliminar el evento.');
      setDeleting(false);
    }
  };

  let body: React.ReactNode;
  if (loading || deleting) {
    body = (
      <div className="centered-status" role="status">
        <IonSpinner name="crescent" aria-hidden="true" />
        <p>{deleting ? 'Eliminando evento…' : 'Cargando evento…'}</p>
      </div>
    );
  } else if (!event) {
    body = (
      <div className="event-detail" data-testid="event-not-found">
        <h1>Evento no encontrado</h1>
        <p>Puede que se haya eliminado en otro dispositivo.</p>
        <IonButton fill="outline" onClick={goToList}>
          Volver a la lista
        </IonButton>
      </div>
    );
  } else {
    body = (
      <article className="event-detail" aria-labelledby="event-detail-title">
        <h1 id="event-detail-title" data-testid="event-detail-title">
          {event.title}
        </h1>
        {isPastEvent(event) && <IonBadge color="medium">Finalizado</IonBadge>}
        <dl>
          <dt>Inicio</dt>
          <dd data-testid="event-detail-start">{formatEventDate(event.startsAt)}</dd>
          {event.endsAt && (
            <>
              <dt>Término</dt>
              <dd data-testid="event-detail-end">{formatEventDate(event.endsAt)}</dd>
            </>
          )}
          {event.locationName && (
            <>
              <dt>Lugar</dt>
              <dd data-testid="event-detail-location">{event.locationName}</dd>
            </>
          )}
          {event.description && (
            <>
              <dt>Descripción</dt>
              <dd data-testid="event-detail-description">{event.description}</dd>
            </>
          )}
        </dl>

        {/*
          EXTENSION POINTS (Block 4) - intentionally not implemented yet:
          - GPS: show the saved coordinates (event.latitude / event.longitude) and an "open in maps" action.
          - Camera: render event.imageUrl (photo taken with @capacitor/camera).
          - Share: button wired to @capacitor/share with the title, date and place.
          - .ics export: button that builds an iCalendar file and saves it with @capacitor/filesystem.
          - Reminders: schedule/cancel a local notification (@capacitor/local-notifications).
        */}

        {deleteError && (
          <p className="form-error" role="alert" data-testid="event-delete-error">
            {deleteError}
          </p>
        )}
        <IonButton
          id="event-edit"
          data-testid="event-edit"
          expand="block"
          onClick={() => navigate(`/app/events/${id}/edit`)}
        >
          Editar
        </IonButton>
        <IonButton
          id="event-delete"
          data-testid="event-delete"
          expand="block"
          fill="outline"
          color="danger"
          onClick={() => setConfirmOpen(true)}
        >
          Eliminar
        </IonButton>
      </article>
    );
  }

  return (
    <IonPage data-testid="event-detail-page">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/app/events" text="Eventos" />
          </IonButtons>
          <IonTitle>Detalle</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>{body}</IonContent>
      <IonAlert
        isOpen={confirmOpen}
        header="Eliminar evento"
        message={event ? `¿Eliminar "${event.title}"? Esta acción no se puede deshacer.` : '¿Eliminar este evento?'}
        buttons={[
          {
            text: 'Cancelar',
            role: 'cancel',
            id: 'event-delete-cancel',
            htmlAttributes: { 'data-testid': 'event-delete-cancel' },
          },
          {
            text: 'Eliminar',
            role: 'destructive',
            id: 'event-delete-confirm',
            htmlAttributes: { 'data-testid': 'event-delete-confirm' },
            handler: () => {
              void handleDelete();
            },
          },
        ]}
        onDidDismiss={() => setConfirmOpen(false)}
      />
    </IonPage>
  );
};

export default EventDetailPage;
