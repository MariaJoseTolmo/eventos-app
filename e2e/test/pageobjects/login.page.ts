import { byTestId, fillIonInput, tap, waitForPath } from '../helpers/ionic';
import { waitForVisible } from '../helpers/visibility';

class LoginPage {
  async waitForOpen(): Promise<void> {
    await waitForPath('/login');
    await waitForVisible(byTestId('login-email'));
  }

  async login(email: string, password: string): Promise<void> {
    await fillIonInput('login-email', email);
    await fillIonInput('login-password', password);
    await tap('login-submit');
  }

  async goToRegister(): Promise<void> {
    await tap('login-go-register');
  }

  async fieldError(field: 'email' | 'password'): Promise<string> {
    const selector = byTestId(`login-${field}-error`);
    await waitForVisible(selector);
    return (await $(selector)).getText();
  }

  /** Text of the form-level error (wrong credentials, network...). */
  async errorMessage(): Promise<string> {
    await waitForVisible(byTestId('login-error'));
    return (await $(byTestId('login-error'))).getText();
  }
}

export default new LoginPage();
