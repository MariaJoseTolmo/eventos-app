import {
  IonBadge,
  IonButton,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonSkeletonText,
  IonThumbnail,
  IonTitle,
  IonToolbar,
  type RefresherEventDetail,
} from '@ionic/react';
import { add } from 'ionicons/icons';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import { useEvents } from '../hooks/useEvents';
import { useSignedImageUrl } from '../hooks/useSignedImageUrl';
import type { EventItem } from '../types/event';
import { formatEventDate, partitionEvents } from '../utils/eventDates';

const EventRow: React.FC<{ event: EventItem; past: boolean; onOpen: (id: string) => void }> = ({
  event,
  past,
  onOpen,
}) => {
  const thumbnail = useSignedImageUrl(event.imageUrl);
  return (
    <IonItem
      id={`event-item-${event.id}`}
      data-testid={`event-item-${event.id}`}
      button
      detail
      className={past ? 'event-past' : undefined}
      onClick={() => onOpen(event.id)}
    >
      {thumbnail && (
        <IonThumbnail slot="start" className="event-thumbnail">
          <img src={thumbnail} alt="" data-testid={`event-item-thumb-${event.id}`} />
        </IonThumbnail>
      )}
      <IonLabel>
        <h2 data-testid={`event-item-title-${event.id}`}>{event.title}</h2>
        <p>{formatEventDate(event.startsAt)}</p>
        {event.locationName && <p>{event.locationName}</p>}
      </IonLabel>
      {past && (
        <IonBadge slot="end" color="medium">
          Finalizado
        </IonBadge>
      )}
    </IonItem>
  );
};

const EventsPage: React.FC = () => {
  const {
    events,
    loading,
    error,
    isOnline,
    pendingCount,
    syncFailures = [],
    dismissSyncFailures,
    refresh,
  } = useEvents();
  const navigate = useNavigate();

  const { upcoming, past } = useMemo(() => partitionEvents(events), [events]);
  const open = (id: string) => navigate(`/app/events/${id}`);

  const handleRefresh = async (event: CustomEvent<RefresherEventDetail>) => {
    await refresh();
    await event.detail.complete();
  };

  return (
    <IonPage data-testid="events-page">
      <IonHeader>
        <IonToolbar>
          <IonTitle>Eventos</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <IonRefresher slot="fixed" onIonRefresh={handleRefresh} data-testid="events-refresher">
          <IonRefresherContent />
        </IonRefresher>

        {/* Live region: it exists before its content changes, so screen readers announce updates. */}
        <div className="events-status" role="status" aria-live="polite">
          {!isOnline && (
            <p className="events-banner" id="events-offline-banner" data-testid="events-offline-banner">
              Sin conexión. Verás tus eventos guardados y los cambios se sincronizarán al reconectar.
            </p>
          )}
          {pendingCount > 0 && (
            <IonBadge className="events-pending-badge" id="events-pending-badge" data-testid="events-pending-badge">
              {pendingCount === 1
                ? '1 cambio pendiente de sincronizar'
                : `${pendingCount} cambios pendientes de sincronizar`}
            </IonBadge>
          )}
          {syncFailures.length > 0 && (
            <div className="form-error ion-padding-horizontal" id="events-sync-error" data-testid="events-sync-error">
              {syncFailures.map((failure) => (
                <p key={failure.opId}>{`No se pudo sincronizar '${failure.title}': ${failure.reason}`}</p>
              ))}
              <IonButton
                id="events-sync-error-dismiss"
                data-testid="events-sync-error-dismiss"
                size="small"
                fill="outline"
                onClick={() => void dismissSyncFailures?.()}
              >
                Descartar
              </IonButton>
            </div>
          )}
        </div>

        {error && (
          <p className="form-error ion-padding-horizontal" role="alert" id="events-error" data-testid="events-error">
            {error}
          </p>
        )}

        {loading ? (
          <IonList aria-busy="true" aria-label="Cargando eventos" data-testid="events-loading">
            {[0, 1, 2].map((i) => (
              <IonItem key={i}>
                <IonLabel>
                  <IonSkeletonText animated style={{ width: '60%' }} />
                  <IonSkeletonText animated style={{ width: '40%' }} />
                </IonLabel>
              </IonItem>
            ))}
          </IonList>
        ) : events.length === 0 ? (
          <div className="events-empty" id="events-empty" data-testid="events-empty">
            <h2>Aún no tienes eventos</h2>
            <p>Toca el botón &quot;Nuevo evento&quot; para crear el primero.</p>
          </div>
        ) : (
          <IonList id="events-list" data-testid="events-list" aria-label="Lista de eventos">
            {upcoming.length > 0 && (
              <>
                <IonListHeader data-testid="events-upcoming-header">
                  <IonLabel>Próximos</IonLabel>
                </IonListHeader>
                {upcoming.map((event) => (
                  <EventRow key={event.id} event={event} past={false} onOpen={open} />
                ))}
              </>
            )}
            {past.length > 0 && (
              <>
                <IonListHeader data-testid="events-past-header">
                  <IonLabel>Pasados</IonLabel>
                </IonListHeader>
                {past.map((event) => (
                  <EventRow key={event.id} event={event} past onOpen={open} />
                ))}
              </>
            )}
          </IonList>
        )}

        <IonFab slot="fixed" vertical="bottom" horizontal="end">
          <IonFabButton
            id="events-add-fab"
            data-testid="events-add-fab"
            aria-label="Nuevo evento"
            onClick={() => navigate('/app/events/new')}
          >
            <IonIcon aria-hidden="true" icon={add} />
          </IonFabButton>
        </IonFab>
      </IonContent>
    </IonPage>
  );
};

export default EventsPage;
