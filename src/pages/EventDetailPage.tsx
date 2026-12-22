import {
  IonAlert,
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonSpinner,
  IonTitle,
  IonToolbar,
  useIonRouter,
} from '@ionic/react';
import { calendarOutline, shareSocialOutline } from 'ionicons/icons';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { useEvents } from '../hooks/useEvents';
import { useSignedImageUrl } from '../hooks/useSignedImageUrl';
import { deleteEventImage } from '../services/eventImageService';
import { buildMapUrl, formatCoordinates } from '../services/geolocationService';
import { exportEventIcs } from '../services/icsService';
import { shareEvent } from '../services/shareService';
import { formatEventDate, isPastEvent } from '../utils/eventDates';

const EventDetailPage: React.FC = () => {
  const { id = '' } = useParams<{ id: string }>();
  const { events, loading, remove } = useEvents();
  const navigate = useNavigate();
  const ionRouter = useIonRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [status, setStatus] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const event = events.find((e) => e.id === id);
  const photoUrl = useSignedImageUrl(event?.imageUrl);

  const runAction = async (task: () => Promise<string>, failure: string) => {
    setActionError(null);
    setStatus('');
    try {
      setStatus(await task());
    } catch {
      setActionError(failure);
    }
  };

  const handleShare = () =>
    runAction(async () => {
      if (!event) return '';
      const outcome = await shareEvent(event);
      if (outcome === 'copied') return 'Datos del evento copiados al portapapeles.';
      if (outcome === 'unsupported') return 'Este dispositivo no permite compartir.';
      return outcome === 'shared' ? 'Evento compartido.' : '';
    }, 'No se pudo compartir el evento.');

  const handleExportIcs = () =>
    runAction(async () => {
      if (!event) return '';
      const outcome = await exportEventIcs(event);
      if (outcome === 'downloaded') return 'Archivo de calendario descargado.';
      return outcome === 'shared' ? 'Archivo de calendario listo para abrir en tu app de calendario.' : '';
    }, 'No se pudo exportar el evento al calendario.');

  const goToList = () => {
    if (ionRouter.canGoBack()) ionRouter.goBack();
    else ionRouter.push('/app/events', 'root', 'replace');
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const imagePath = event?.imageUrl;
      await remove(id);
      void deleteEventImage(imagePath);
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
          {event.latitude != null && event.longitude != null && (
            <>
              <dt>Coordenadas</dt>
              <dd>
                <span data-testid="event-detail-coordinates">{formatCoordinates(event.latitude, event.longitude)}</span>{' '}
                <a
                  id="event-detail-map-link"
                  data-testid="event-detail-map-link"
                  href={buildMapUrl(event.latitude, event.longitude)}
                  rel="noopener noreferrer"
                  aria-label="Ver en mapa (abre OpenStreetMap)"
                >
                  Ver en mapa
                </a>
              </dd>
            </>
          )}
          {event.description && (
            <>
              <dt>Descripción</dt>
              <dd data-testid="event-detail-description">{event.description}</dd>
            </>
          )}
        </dl>

        {photoUrl && (
          <img
            className="event-photo-preview"
            id="event-detail-photo"
            data-testid="event-detail-photo"
            src={photoUrl}
            alt={`Foto del evento ${event.title}`}
          />
        )}

        <div className="event-actions" role="group" aria-label="Compartir y calendario">
          <IonButton id="event-share" data-testid="event-share" fill="outline" onClick={() => void handleShare()}>
            <IonIcon slot="start" icon={shareSocialOutline} aria-hidden="true" />
            Compartir
          </IonButton>
          <IonButton
            id="event-export-ics"
            data-testid="event-export-ics"
            fill="outline"
            onClick={() => void handleExportIcs()}
          >
            <IonIcon slot="start" icon={calendarOutline} aria-hidden="true" />
            Agregar al calendario
          </IonButton>
        </div>
        {/* Live region: present before its text changes so the result of each action is announced. */}
        <p
          className="form-hint"
          id="event-detail-status"
          data-testid="event-detail-status"
          role="status"
          aria-live="polite"
        >
          {status}
        </p>
        {actionError && (
          <p className="form-error" role="alert" data-testid="event-detail-action-error">
            {actionError}
          </p>
        )}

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
