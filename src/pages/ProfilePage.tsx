import {
  IonAlert,
  IonButton,
  IonContent,
  IonHeader,
  IonPage,
  IonSpinner,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/react';
import { useEffect, useRef, useState } from 'react';

import FormField from '../components/FormField';
import { useAuth } from '../hooks/useAuth';
import { readLocal } from '../services/eventsRepository';
import { getProfile, updateProfile } from '../services/profileService';
import { cacheReminderSettings } from '../services/reminderService';
import { validateDisplayName, validateReminderMinutes } from '../utils/validators';

const ProfilePage: React.FC = () => {
  const { user, signOut } = useAuth();
  const userId = user?.id;
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState('30');
  const [notifications, setNotifications] = useState(true);
  const [errors, setErrors] = useState<{ name: string | null; minutes: string | null }>({
    name: null,
    minutes: null,
  });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingOnLogout, setPendingOnLogout] = useState(0);
  const nameRef = useRef<HTMLIonInputElement>(null);
  const minutesRef = useRef<HTMLIonInputElement>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    getProfile(userId)
      .then((profile) => {
        if (!active) return;
        setName(profile.display_name ?? '');
        setMinutes(String(profile.reminder_minutes));
        setNotifications(profile.notifications_enabled);
        void cacheReminderSettings(userId, {
          minutes: profile.reminder_minutes,
          enabled: profile.notifications_enabled,
        }).catch(() => undefined);
      })
      .catch((error: Error) => active && setLoadError(error.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [userId]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!userId || saving) return;

    const next = { name: validateDisplayName(name), minutes: validateReminderMinutes(minutes) };
    setErrors(next);
    setSaveError(null);
    setSaved(false);
    if (next.name || next.minutes) {
      (next.name ? nameRef : minutesRef).current?.setFocus();
      return;
    }

    setSaving(true);
    try {
      await updateProfile(userId, {
        display_name: name.trim(),
        reminder_minutes: Number(minutes),
        notifications_enabled: notifications,
      });
      // Event saves read the lead time from the device copy, so it must change with the profile.
      await cacheReminderSettings(userId, {
        minutes: Number(minutes),
        enabled: notifications,
      }).catch(() => undefined);
      setSaved(true);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'No se pudieron guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  const doSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'No se pudo cerrar la sesión.');
    }
  };

  // Unsynced changes are the only data that cannot be rebuilt from the server: warn before leaving.
  const handleLogout = async () => {
    const pending = userId
      ? await readLocal(userId)
          .then((s) => s.pendingCount)
          .catch(() => 0)
      : 0;
    if (pending > 0) setPendingOnLogout(pending);
    else await doSignOut();
  };

  return (
    <IonPage data-testid="profile-page">
      <IonHeader>
        <IonToolbar>
          <IonTitle>Perfil</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        {loading ? (
          <div className="centered-status" role="status">
            <IonSpinner name="crescent" aria-hidden="true" />
            <p>Cargando perfil…</p>
          </div>
        ) : (
          <form className="form-page" onSubmit={handleSave} noValidate aria-label="Formulario de perfil">
            {loadError && (
              <p className="form-error" role="alert" data-testid="profile-load-error">
                {loadError}
              </p>
            )}
            <p data-testid="profile-email">{user?.email}</p>
            <FormField
              id="profile-name"
              label="Nombre"
              autocomplete="name"
              value={name}
              onChange={setName}
              error={errors.name}
              inputRef={nameRef}
            />
            <FormField
              id="profile-reminder"
              label="Recordatorio (minutos antes del evento)"
              type="number"
              inputMode="numeric"
              value={minutes}
              onChange={setMinutes}
              error={errors.minutes}
              inputRef={minutesRef}
            />
            <div className="form-field">
              <IonToggle
                id="profile-notifications"
                data-testid="profile-notifications"
                checked={notifications}
                onIonChange={(event) => setNotifications(event.detail.checked)}
              >
                Notificaciones activadas
              </IonToggle>
            </div>
            {saveError && (
              <p className="form-error" role="alert" data-testid="profile-error">
                {saveError}
              </p>
            )}
            <p className="form-success" role="status" data-testid="profile-success">
              {saved ? 'Cambios guardados.' : ''}
            </p>
            <IonButton
              id="profile-save"
              data-testid="profile-save"
              type="submit"
              expand="block"
              disabled={saving}
              aria-busy={saving}
            >
              {saving && <IonSpinner name="crescent" className="button-spinner" aria-hidden="true" />}
              {saving ? 'Guardando…' : 'Guardar cambios'}
            </IonButton>
            <IonButton
              id="logout-button"
              data-testid="logout-button"
              type="button"
              expand="block"
              fill="outline"
              color="medium"
              onClick={handleLogout}
            >
              Cerrar sesión
            </IonButton>
          </form>
        )}
        <IonAlert
          id="logout-confirm"
          data-testid="logout-confirm"
          isOpen={pendingOnLogout > 0}
          header="Cerrar sesión"
          message={`Tienes ${pendingOnLogout} ${pendingOnLogout === 1 ? 'cambio sin sincronizar' : 'cambios sin sincronizar'}; si cierras sesión no se enviarán hasta que vuelvas a entrar con esta cuenta en este dispositivo.`}
          onDidDismiss={() => setPendingOnLogout(0)}
          buttons={[
            {
              text: 'Cancelar',
              role: 'cancel',
              id: 'logout-cancel',
              htmlAttributes: { 'data-testid': 'logout-cancel' },
            },
            {
              text: 'Cerrar sesión',
              role: 'destructive',
              id: 'logout-confirm-button',
              htmlAttributes: { 'data-testid': 'logout-confirm-button' },
              handler: () => {
                void doSignOut();
              },
            },
          ]}
        />
      </IonContent>
    </IonPage>
  );
};

export default ProfilePage;
