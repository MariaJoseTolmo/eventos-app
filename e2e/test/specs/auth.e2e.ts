import { expect } from '@wdio/globals';
import { switchToWebView } from '../helpers/context';
import { e2eEnv, uniqueEmail } from '../helpers/env';
import { goTo, waitForPath } from '../helpers/ionic';
import { skipOnUnsupportedWebView } from '../helpers/webview';
import EventsPage from '../pageobjects/events.page';
import LoginPage from '../pageobjects/login.page';
import ProfilePage from '../pageobjects/profile.page';
import RegisterPage from '../pageobjects/register.page';

/**
 * Authentication + profile suite (Supabase Auth).
 * Tests run in order and share one app session. A unique e-mail per run avoids collisions.
 */
const user = {
  name: 'QA Tester',
  email: uniqueEmail('qa'),
  password: e2eEnv.password,
};

describe('Authentication and profile', () => {
  before(async function () {
    await skipOnUnsupportedWebView(this);
  });

  before(async () => {
    await switchToWebView();
    await LoginPage.waitForOpen();
  });

  describe('Register validation', () => {
    before(async () => {
      await LoginPage.goToRegister();
      await RegisterPage.waitForOpen();
    });

    it('rejects an empty form', async () => {
      await RegisterPage.register({ name: '', email: '', password: '', confirm: '' });
      expect(await RegisterPage.fieldError('name')).toBe('Ingresa tu nombre.');
      expect(await RegisterPage.fieldError('email')).toBe('Ingresa tu correo electrónico.');
    });

    it('rejects a password shorter than 8 characters', async () => {
      await RegisterPage.register({ ...user, password: '1234567', confirm: '1234567' });
      expect(await RegisterPage.fieldError('password')).toBe(
        'La contraseña debe tener al menos 8 caracteres.',
      );
    });

    it('rejects mismatching password confirmation', async () => {
      await RegisterPage.register({ ...user, confirm: 'Different123' });
      expect(await RegisterPage.fieldError('confirm')).toBe('Las contraseñas no coinciden.');
    });
  });

  describe('Register and session', () => {
    it('registers a new user and lands on the events tab', async () => {
      await RegisterPage.register(user);
      await EventsPage.waitForOpen();
    });

    it('keeps a signed-in user out of the login page (GuestGuard)', async () => {
      await goTo('/login');
      await waitForPath('/app/events');
    });

    it('logs out from the profile tab and returns to login', async () => {
      await EventsPage.openProfileTab();
      await ProfilePage.waitForOpen();
      await ProfilePage.logout();
      await LoginPage.waitForOpen();
    });

    it('blocks the private area without a session (AuthGuard)', async () => {
      await goTo('/app/events');
      await waitForPath('/login');
    });
  });

  describe('Login', () => {
    it('rejects an empty form', async () => {
      await LoginPage.login('', '');
      expect(await LoginPage.fieldError('email')).toBe('Ingresa tu correo electrónico.');
      expect(await LoginPage.fieldError('password')).toBe('Ingresa tu contraseña.');
    });

    it('rejects a wrong password with a friendly error', async () => {
      await LoginPage.login(user.email, 'WrongPass123');
      expect(await LoginPage.errorMessage()).toBe('Correo o contraseña incorrectos.');
    });

    it('rejects an unknown e-mail', async () => {
      await LoginPage.login(uniqueEmail('nobody'), user.password);
      expect(await LoginPage.errorMessage()).toBe('Correo o contraseña incorrectos.');
    });

    it('signs in with valid credentials', async () => {
      await LoginPage.login(user.email, user.password);
      await EventsPage.waitForOpen();
    });
  });

  describe('Profile', () => {
    it('shows the registered e-mail and display name', async () => {
      await EventsPage.openProfileTab();
      await ProfilePage.waitForOpen();
      expect(await ProfilePage.email()).toBe(user.email);
      expect(await ProfilePage.value('profile-name')).toBe(user.name);
    });

    it('persists profile changes after logging out and back in', async () => {
      await ProfilePage.update('QA Renamed', 45);
      expect(await ProfilePage.successMessage()).toBe('Cambios guardados.');

      await ProfilePage.logout();
      await LoginPage.waitForOpen();
      await LoginPage.login(user.email, user.password);
      await EventsPage.waitForOpen();
      await EventsPage.openProfileTab();
      await ProfilePage.waitForOpen();

      expect(await ProfilePage.value('profile-name')).toBe('QA Renamed');
      expect(await ProfilePage.value('profile-reminder')).toBe('45');
    });
  });
});
