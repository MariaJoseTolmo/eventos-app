import { IonButton, IonContent, IonHeader, IonPage, IonSpinner, IonTitle, IonToolbar } from '@ionic/react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import FormField from '../components/FormField';
import { useAuth } from '../hooks/useAuth';
import { validateEmail, validatePassword } from '../utils/validators';

interface FieldErrors {
  email: string | null;
  password: string | null;
}

const LoginPage: React.FC = () => {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({ email: null, password: null });
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<HTMLIonInputElement>(null);
  const passwordRef = useRef<HTMLIonInputElement>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    const next = { email: validateEmail(email), password: validatePassword(password) };
    setErrors(next);
    setFormError(null);
    if (next.email || next.password) {
      // Move focus to the first invalid field so keyboard and screen reader users land on the problem.
      (next.email ? emailRef : passwordRef).current?.setFocus();
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
      navigate('/app/events', { replace: true });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Ocurrió un error inesperado.');
      passwordRef.current?.setFocus();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <IonPage data-testid="login-page">
      <IonHeader>
        <IonToolbar>
          <IonTitle>Iniciar sesión</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <form className="form-page" onSubmit={handleSubmit} noValidate aria-label="Formulario de inicio de sesión">
          <FormField
            id="login-email"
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
            id="login-password"
            label="Contraseña"
            type="password"
            autocomplete="current-password"
            value={password}
            onChange={setPassword}
            error={errors.password}
            inputRef={passwordRef}
          />
          {formError && (
            <p className="form-error" role="alert" data-testid="login-error">
              {formError}
            </p>
          )}
          <IonButton
            id="login-submit"
            data-testid="login-submit"
            type="submit"
            expand="block"
            disabled={submitting}
            aria-busy={submitting}
          >
            {submitting && <IonSpinner name="crescent" className="button-spinner" aria-hidden="true" />}
            {submitting ? 'Ingresando…' : 'Iniciar sesión'}
          </IonButton>
          <div className="form-links">
            <IonButton
              id="login-go-register"
              data-testid="login-go-register"
              fill="clear"
              routerLink="/register"
              aria-label="Ir a crear una cuenta"
            >
              ¿No tienes cuenta? Regístrate
            </IonButton>
          </div>
        </form>
      </IonContent>
    </IonPage>
  );
};

export default LoginPage;
