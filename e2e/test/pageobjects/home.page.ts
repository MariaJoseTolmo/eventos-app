import { byTestId, waitForPath } from '../helpers/ionic';
import { clickWhenReady, isVisible, waitForClickable, waitForVisible } from '../helpers/visibility';

const MENU_LOGOUT = '[data-testid="menu-logout"]';

class HomePage {
  async waitForOpen(): Promise<void> {
    await waitForPath('/home');
    await waitForVisible(byTestId('home-menu-button'));
  }

  /** Opens the side menu. The menu is rendered outside the page, so it is not scoped. */
  async openMenu(): Promise<void> {
    await clickWhenReady(byTestId('home-menu-button'));
    await waitForClickable(MENU_LOGOUT);
  }

  async signedInUser(): Promise<{ username: string; email: string }> {
    await this.openMenu();
    const username = await (await $('[data-testid="menu-username"]')).getText();
    const email = await (await $('[data-testid="menu-email"]')).getText();
    return { username, email };
  }

  async logout(): Promise<void> {
    if (!(await isVisible(MENU_LOGOUT))) await this.openMenu();
    await clickWhenReady(MENU_LOGOUT);
  }
}

export default new HomePage();
