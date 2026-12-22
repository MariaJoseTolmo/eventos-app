import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonDatetime,
  IonDatetimeButton,
  IonHeader,
  IonModal,
  IonPage,
  IonSpinner,
  IonTextarea,
  IonTitle,
  IonToolbar,
  useIonRouter,
  useIonToast,
  useIonViewDidLeave,
} from '@ionic/react';
import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';

import FormField from '../components/FormField';
import LocationPicker, { type PickedCoordinates } from '../components/LocationPicker';
import PhotoPicker from '../components/PhotoPicker';
import { useAuth } from '../hooks/useAuth';
import { useEvents } from '../hooks/useEvents';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { deleteEventImage, uploadEventImage, type PickedPhoto } from '../services/eventImageService';
import { describeOutcome, syncReminderForEvent } from '../services/reminderService';
import type { EventInput, EventItem } from '../types/event';
import { defaultEnd, defaultStart, fromLocalInputValue, toLocalInputValue } from '../utils/eventDates';
import { newId } from '../utils/uuid';
import { validateEventEnd, validateEventStart, validateEventTitle } from '../utils/validators';

interface DateTimeFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
}

/** Labelled date-time picker (button that opens a modal calendar). */
const DateTimeField: React.FC<DateTimeFieldProps> = ({ id, label, value, onChange, error }) => (
  <div className="form-field">
    <div className="event-datetime-group" role="group" aria-labelledby={`${id}-label`}>
      <span className="event-datetime-label" id={`${id}-label`}>
        {label}
      </span>
      <IonDatetimeButton datetime={id} />
    </div>
    <IonModal keepContentsMounted>
      <IonDatetime
        id={id}
        data-testid={id}
        presentation="date-time"
        value={value}
        onIonChange={(event) => onChange(String(event.detail.value ?? ''))}
      />
    </IonModal>
    {error && (
      <p id={`${id}-error`} className="form-error" role="alert" data-testid={`${id}-error`}>
        {error}
      </p>
    )}
  </div>
);

const EventForm: React.FC<{ existing?: EventItem }> = ({ existing }) => {
  const { create, update } = useEvents();
  const { user } = useAuth();
  const isOnline = useNetworkStatus();
  const ionRouter = useIonRouter();
  const [presentToast] = useIonToast();
  // The photo is uploaded under the event id before the row exists, so a new event needs it up front.
  const [eventId] = useState(() => existing?.id ?? newId());

  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [location, setLocation] = useState(existing?.locationName ?? '');
  const [start, setStart] = useState(() => (existing ? toLocalInputValue(existing.startsAt) : defaultStart()));
  const [end, setEnd] = useState(() =>
    existing?.endsAt
      ? toLocalInputValue(existing.endsAt)
      : defaultEnd(existing ? toLocalInputValue(existing.startsAt) : defaultStart()),
  );
  const [coords, setCoords] = useState<PickedCoordinates | null>(
    existing?.latitude != null && existing?.longitude != null
      ? { latitude: existing.latitude, longitude: existing.longitude }
      : null,
  );
  // True while the place field holds text we filled in ourselves, so a later GPS fix may replace
  // it without overwriting something the user typed.
  const locationAutoFilled = useRef(false);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [errors, setErrors] = useState<{ title: string | null; start: string | null; end: string | null }>({
    title: null,
    start: null,
    end: null,
  });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const goBack = () => {
    if (ionRouter.canGoBack()) ionRouter.goBack();
    else ionRouter.push('/app/events', 'root', 'replace');
  };

  const handleSubmit = async (submit: React.FormEvent) => {
    submit.preventDefault();
    if (saving) return;

    const next = {
      title: validateEventTitle(title),
      start: validateEventStart(start),
      end: validateEventEnd(start, end),
    };
    setErrors(next);
    setSaveError(null);
    if (next.title || next.start || next.end) return;

    const input: EventInput = {
      title: title.trim(),
      description,
      locationName: location,
      startsAt: fromLocalInputValue(start),
      endsAt: fromLocalInputValue(end),
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      imageUrl: photoRemoved ? null : (existing?.imageUrl ?? null),
    };

    setSaving(true);
    try {
      if (photo) {
        if (!user) throw new Error('Sesión no disponible.');
        input.imageUrl = await uploadEventImage(user.id, eventId, photo.blob);
      }
      const saved = existing ? await update(existing.id, input) : await create(input, eventId);
      if (photoRemoved && !photo) void deleteEventImage(existing?.imageUrl);

      // The event is already saved: a reminder problem is reported, never turned into a save error.
      if (user) {
        const outcome = await syncReminderForEvent(user.id, saved).catch(() => ({ status: 'error' }) as const);
        const message = describeOutcome(outcome);
        if (message) {
          void presentToast({
            message,
            duration: 6000,
            position: 'top',
            color: 'warning',
            htmlAttributes: { 'data-testid': 'event-reminder-toast', role: 'status' },
          });
        }
      }
      goBack();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'No se pudo guardar el evento.');
      setSaving(false);
    }
  };

  return (
    <form
      className="form-page"
      onSubmit={handleSubmit}
      noValidate
      aria-label={existing ? 'Editar evento' : 'Nuevo evento'}
    >
      <FormField id="event-title" label="Título" value={title} onChange={setTitle} error={errors.title} />
      <div className="form-field">
        <IonTextarea
          id="event-description"
          data-testid="event-description"
          label="Descripción (opcional)"
          labelPlacement="stacked"
          fill="outline"
          autoGrow
          rows={3}
          value={description}
          onIonInput={(event) => setDescription(String(event.detail.value ?? ''))}
        />
      </div>
      <DateTimeField id="event-start" label="Inicio" value={start} onChange={setStart} error={errors.start} />
      <DateTimeField id="event-end" label="Término" value={end} onChange={setEnd} error={errors.end} />
      <FormField
        id="event-location"
        label="Lugar (opcional)"
        value={location}
        onChange={(value) => {
          locationAutoFilled.current = false; // the user is typing: never overwrite it
          setLocation(value);
        }}
        autocomplete="off"
      />
      <LocationPicker
        value={coords}
        onChange={setCoords}
        onPlaceName={(name) => {
          if (location.trim() === '' || locationAutoFilled.current) {
            locationAutoFilled.current = true;
            setLocation(name);
          }
        }}
      />
      <PhotoPicker
        existingPath={existing?.imageUrl ?? null}
        staged={photo}
        removed={photoRemoved}
        online={isOnline}
        onStage={(picked) => {
          setPhoto(picked);
          setPhotoRemoved(false);
        }}
        onRemove={() => {
          setPhoto(null);
          setPhotoRemoved(true);
        }}
      />

      {saveError && (
        <p className="form-error" role="alert" id="event-error" data-testid="event-error">
          {saveError}
        </p>
      )}
      <IonButton
        id="event-save"
        data-testid="event-save"
        type="submit"
        expand="block"
        disabled={saving}
        aria-busy={saving}
      >
        {saving && <IonSpinner name="crescent" className="button-spinner" aria-hidden="true" />}
        {saving ? 'Guardando…' : 'Guardar evento'}
      </IonButton>
    </form>
  );
};

/** Create (/app/events/new) and edit (/app/events/:id/edit) share this page. */
const EventFormPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { events, loading } = useEvents();
  const existing = id ? events.find((e) => e.id === id) : undefined;
  // Ionic React 9 keeps a popped page alive when its route has no params, so "/app/events/new"
  // would come back with the previous form state (even a stuck "Guardando…" button). Bumping the
  // key after the page has left mounts a fresh form for the next visit (BUG-012).
  const [visit, setVisit] = useState(0);
  useIonViewDidLeave(() => setVisit((current) => current + 1));

  let body: React.ReactNode;
  if (id && loading) {
    body = (
      <div className="centered-status" role="status">
        <IonSpinner name="crescent" aria-hidden="true" />
        <p>Cargando evento…</p>
      </div>
    );
  } else if (id && !existing) {
    body = (
      <div className="form-page" data-testid="event-not-found">
        <h1>Evento no encontrado</h1>
      </div>
    );
  } else {
    // key: the form keeps its own state, so a different event must mount a fresh form.
    body = <EventForm key={`${existing?.id ?? 'new'}-${visit}`} existing={existing} />;
  }

  return (
    <IonPage data-testid="event-form-page">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/app/events" text="Atrás" />
          </IonButtons>
          <IonTitle>{id ? 'Editar evento' : 'Nuevo evento'}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>{body}</IonContent>
    </IonPage>
  );
};

export default EventFormPage;
