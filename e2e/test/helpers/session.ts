import { switchToWebView } from './context';
import { e2eEnv, uniqueEmail } from './env';
import LoginPage from '../pageobjects/login.page';
import RegisterPage from '../pageobjects/register.page';
import EventsPage from '../pageobjects/events.page';

/** Registers a fresh user and leaves the app on the events tab. */
export async function signUpFreshUser(prefix: string): Promise<void> {
  await switchToWebView();
  await LoginPage.waitForOpen();
  await LoginPage.goToRegister();
  await RegisterPage.waitForOpen();
  await RegisterPage.register({
    name: `QA ${prefix}`,
    email: uniqueEmail(`qa.${prefix}`),
    password: e2eEnv.password,
  });
  await EventsPage.waitForOpen();
}
