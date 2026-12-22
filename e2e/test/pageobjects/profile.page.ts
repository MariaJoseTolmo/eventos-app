import { byTestId, fillIonInput, tap, waitForPath } from '../helpers/ionic';
import { waitForVisible } from '../helpers/visibility';

class ProfilePage {
  async waitForOpen(): Promise<void> {
    await waitForPath('/app/profile');
    // The form only appears once the profile has been loaded from Supabase.
    await waitForVisible(byTestId('profile-name'), { timeout: 20000 });
  }

  async email(): Promise<string> {
    return (await $(byTestId('profile-email'))).getText();
  }

  /** Current value of an ion-input, read from its native <input>. */
  async value(testId: 'profile-name' | 'profile-reminder'): Promise<string> {
    return (await $(`${byTestId(testId)} input`)).getValue();
  }

  async update(name: string, reminderMinutes: number): Promise<void> {
    await fillIonInput('profile-name', name);
    await fillIonInput('profile-reminder', String(reminderMinutes));
    await tap('profile-save');
  }

  async successMessage(): Promise<string> {
    const selector = byTestId('profile-success');
    await browser.waitUntil(async () => (await (await $(selector)).getText()).length > 0, {
      timeout: 15000,
      timeoutMsg: 'Profile save confirmation did not appear',
    });
    return (await $(selector)).getText();
  }

  async logout(): Promise<void> {
    await tap('logout-button');
  }
}

export default new ProfilePage();
