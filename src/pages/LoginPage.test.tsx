import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { useAuth } from '../hooks/useAuth';

import LoginPage from './LoginPage';

jest.mock('../hooks/useAuth');
const mockUseAuth = useAuth as jest.MockedFunction<typeof useAuth>;
const signIn = jest.fn();

const renderPage = () =>
  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );

/** ion-input reports changes through the custom `ionInput` event. */
function type(testId: string, value: string) {
  fireEvent(screen.getByTestId(testId), new CustomEvent('ionInput', { detail: { value } }));
}

const submit = () => fireEvent.submit(screen.getByRole('form', { name: /inicio de sesión/i }));

beforeEach(() => {
  jest.resetAllMocks();
  mockUseAuth.mockReturnValue({ signIn } as unknown as ReturnType<typeof useAuth>);
});

describe('LoginPage', () => {
  it('shows both required-field messages on an empty submit and does not call signIn', async () => {
    renderPage();
    submit();
    expect(await screen.findByTestId('login-email-error')).toHaveTextContent('Ingresa tu correo electrónico.');
    expect(screen.getByTestId('login-password-error')).toHaveTextContent('Ingresa tu contraseña.');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('flags the invalid fields for assistive tech', async () => {
    renderPage();
    submit();
    const email = await screen.findByTestId('login-email');
    const native = email.querySelector('input') ?? email;
    console.log(email.outerHTML);
    expect(native).toHaveAttribute('aria-invalid', 'true');
    expect(native).toHaveAttribute('aria-describedby', 'login-email-error');
    expect(screen.getByTestId('login-email-error')).toHaveAttribute('role', 'alert');
  });

  it('validates email format and password length', async () => {
    renderPage();
    type('login-email', 'not-an-email');
    type('login-password', '123');
    submit();
    expect(await screen.findByTestId('login-email-error')).toHaveTextContent('correo electrónico válido');
    expect(screen.getByTestId('login-password-error')).toHaveTextContent('al menos 8 caracteres');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('calls signIn with the typed credentials when valid', async () => {
    signIn.mockResolvedValue(undefined);
    renderPage();
    type('login-email', 'ana@ipss.cl');
    type('login-password', 'Secret123');
    submit();
    await waitFor(() => expect(signIn).toHaveBeenCalledWith('ana@ipss.cl', 'Secret123'));
    expect(screen.queryByTestId('login-error')).not.toBeInTheDocument();
  });

  it('shows the service error message in an alert when sign-in fails', async () => {
    signIn.mockRejectedValue(new Error('Correo o contraseña incorrectos.'));
    renderPage();
    type('login-email', 'ana@ipss.cl');
    type('login-password', 'WrongPass1');
    await act(async () => submit());
    const alert = await screen.findByTestId('login-error');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveTextContent('Correo o contraseña incorrectos.');
  });

  it('exposes stable selectors for E2E tests', () => {
    renderPage();
    for (const id of ['login-email', 'login-password', 'login-submit', 'login-go-register']) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });
});
