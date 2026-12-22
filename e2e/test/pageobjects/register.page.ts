import { byTestId, fillIonInput, tap, waitForPath } from '../helpers/ionic';
import { waitForVisible } from '../helpers/visibility';

export interface RegisterData {
  name: string;
  email: string;
  password: string;
  confirm?: string;
}

class RegisterPage {
  async waitForOpen(): Promise<void> {
    await waitForPath('/register');
    await waitForVisible(byTestId('register-name'));
  }

  async register({ name, email, password, confirm = password }: RegisterData): Promise<void> {
    await fillIonInput('register-name', name);
    await fillIonInput('register-email', email);
    await fillIonInput('register-password', password);
    await fillIonInput('register-confirm', confirm);
    await tap('register-submit');
  }

  async backToLogin(): Promise<void> {
    await tap('register-back');
  }

  async errorMessage(): Promise<string> {
    await waitForVisible(byTestId('register-error'));
    return (await $(byTestId('register-error'))).getText();
  }

  async fieldError(field: 'name' | 'email' | 'password' | 'confirm'): Promise<string> {
    const selector = byTestId(`register-${field}-error`);
    await waitForVisible(selector);
    return (await $(selector)).getText();
  }
}

export default new RegisterPage();
