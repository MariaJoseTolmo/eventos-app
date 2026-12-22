import {
  IonButton,
  IonButtons,
  IonBackButton,
  IonContent,
  IonHeader,
  IonPage,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import FormField from '../components/FormField';
import { useAuth } from '../hooks/useAuth';
import { validateDisplayName, validateEmail, validatePassword } from '../utils/validators';

interface FieldErrors {
  name: string | null;
  email: string | null;
  password: string | null;
  confirm: string | null;
}

const NO_ERRORS: FieldErrors = { name: null, email: null, password: null, confirm: null };

const RegisterPage: React.FC = () => {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const nameRef = useRef<HTMLIonInputElement>(null);
  const emailRef = useRef<HTMLIonInputElement>(null);
  const passwordRef = useRef<HTMLIonInputElement>(null);
  const confirmRef = useRef<HTMLIonInputElement>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    const next: FieldErrors = {
      name: validateDisplayName(name),
      email: validateEmail(email),
      password: validatePassword(password),
      confirm: confirm === password ? null : 'Las contraseñas no coinciden.',
    };
    setErrors(next);
    setFormError(null);
    const firstInvalid = (['name', 'email', 'password', 'confirm'] as const).find((key) => next[key]);
    if (firstInvalid) {
      ({ name: nameRef, email: emailRef, password: passwordRef, confirm: confirmRef })[
        firstInvalid
      ].current?.setFocus();
      return;
    }

    setSubmitting(true);
    try {
      await signUp(email, password, name);
      navigate('/app/events', { replace: true });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Ocurrió un error inesperado.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <IonPage data-testid="register-page">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/login" text="Volver" data-testid="register-back" />
          </IonButtons>
          <IonTitle>Crear cuenta</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <form className="form-page" onSubmit={handleSubmit} noValidate aria-label="Formulario de registro">
          <FormField
            id="register-name"
            label="Nombre"
            autocomplete="name"
            value={name}
            onChange={setName}
            error={errors.name}
            inputRef={nameRef}
          />
          <FormField
            id="register-email"
            label="Correo electrónico"
            type="email"
            autocomplete="email"
            inputMode="email"
            value={email}
            onChange={setEmail}
            error={errors.email}
            inputRef={emailRef}
          />
          <FormField
            id="register-password"
            label="Contraseña (mínimo 8 caracteres)"
            type="password"
            autocomplete="new-password"
            value={password}
            onChange={setPassword}
            error={errors.password}
            inputRef={passwordRef}
          />
          <FormField
            id="register-confirm"
            label="Confirmar contraseña"
            type="password"
            autocomplete="new-password"
            value={confirm}
            onChange={setConfirm}
            error={errors.confirm}
            inputRef={confirmRef}
          />
          {formError && (
            <p className="form-error" role="alert" data-testid="register-error">
              {formError}
            </p>
          )}
          <IonButton
            id="register-submit"
            data-testid="register-submit"
            type="submit"
            expand="block"
            disabled={submitting}
            aria-busy={submitting}
          >
            {submitting && <IonSpinner name="crescent" className="button-spinner" aria-hidden="true" />}
            {submitting ? 'Creando cuenta…' : 'Crear cuenta'}
          </IonButton>
        </form>
      </IonContent>
    </IonPage>
  );
};

export default RegisterPage;
