import { expect } from '@wdio/globals';
import { switchToWebView } from '../../helpers/context';
import { goTo, waitForPath } from '../../helpers/ionic';
import LoginPage from '../../pageobjects/login.page';
import RegisterPage from '../../pageobjects/register.page';
import HomePage from '../../pageobjects/home.page';
import { skipOnUnsupportedWebView } from '../../helpers/webview';

/**
 * Authentication suite.
 * Tests run in order and share one app session (app data is cleared per spec file).
 * A unique email per run avoids collisions with previously stored users.
 */
const user = {
  username: 'QA Tester',
  email: `qa.${Date.now()}@ipss.cl`,
  password: 'Secret123',
};

describe('Authentication', () => {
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
      await RegisterPage.register({ username: '', email: '', password: '' });
      expect(await RegisterPage.errorMessage()).toBe('Completa todos los campos obligatorios.');
    });

    it('rejects a password shorter than 6 characters', async () => {
      await RegisterPage.register({ ...user, password: '123', confirm: '123' });
      expect(await RegisterPage.errorMessage()).toBe(
        'La contraseña debe tener al menos 6 caracteres.',
      );
    });

    it('rejects mismatching password confirmation', async () => {
      await RegisterPage.register({ ...user, confirm: 'Different123' });
      expect(await RegisterPage.errorMessage()).toBe('Las contraseñas no coinciden.');
    });
  });

  describe('Register and session', () => {
    it('registers a new user and lands on home', async () => {
      await RegisterPage.register(user);
      await HomePage.waitForOpen();
    });

    it('shows the signed-in user in the menu', async () => {
      const signedIn = await HomePage.signedInUser();
      expect(signedIn).toEqual({ username: user.username, email: user.email });
    });

    it('keeps a signed-in user out of the login page (GuestGuard)', async () => {
      await goTo('/login');
      await waitForPath('/home');
    });

    it('logs out and returns to login', async () => {
      await HomePage.logout();
      await LoginPage.waitForOpen();
    });

    it('blocks /home without a session (AuthGuard)', async () => {
      await goTo('/home');
      await waitForPath('/login');
    });
  });

  describe('Login', () => {
    it('rejects an empty form', async () => {
      await LoginPage.login('', '');
      expect(await LoginPage.errorMessage()).toBe('Completa todos los campos.');
    });

    it('rejects a wrong password', async () => {
      await LoginPage.login(user.email, 'WrongPass1');
      expect(await LoginPage.errorMessage()).toBe('Correo o contraseña incorrectos.');
    });

    it('rejects an unknown email', async () => {
      await LoginPage.login('nobody@ipss.cl', user.password);
      expect(await LoginPage.errorMessage()).toBe('Correo o contraseña incorrectos.');
    });

    it('signs in with valid credentials', async () => {
      await LoginPage.login(user.email, user.password);
      await HomePage.waitForOpen();
    });
  });

  describe('Duplicate account', () => {
    before(async () => {
      await HomePage.logout();
      await LoginPage.waitForOpen();
      await LoginPage.goToRegister();
      await RegisterPage.waitForOpen();
    });

    it('rejects registering an email that already exists', async () => {
      await RegisterPage.register({ ...user, username: 'Another' });
      expect(await RegisterPage.errorMessage()).toBe(
        'Ya existe una cuenta con ese correo electrónico.',
      );
    });
  });
});
