import { expect } from '@wdio/globals';
import { switchToWebView } from '../helpers/context';
import {
  restoreDeviceConditions,
  setFontScale,
  setNetworkProfile,
  setSystemDarkMode,
  setUserRotation,
} from '../helpers/device';
import { waitForClickable } from '../helpers/visibility';
import { byTestId, fillIonInput } from '../helpers/ionic';
import { skipOnUnsupportedWebView } from '../helpers/webview';
import LoginPage from '../pageobjects/login.page';
import EventsPage from '../pageobjects/events.page';
import { signUpFreshUser } from '../helpers/session';

const SUBMIT = byTestId('login-submit');

/** Layout facts read from the page: horizontal overflow and the size of the submit button. */
const layout = () =>
  browser.execute(function (selector: string) {
    var button = document.querySelector(selector) as HTMLElement | null;
    var box = button ? button.getBoundingClientRect() : null;
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      buttonHeight: box ? Math.round(box.height) : -1,
      buttonRight: box ? Math.round(box.right) : -1,
    };
  }, SUBMIT);

describe('Device simulation', () => {
  before(async function () {
    await switchToWebView();
    await skipOnUnsupportedWebView(this);
    await LoginPage.waitForOpen();
  });

  afterEach(async () => {
    restoreDeviceConditions();
    await browser.pause(500);
  });

  after(() => restoreDeviceConditions());

  it('follows the system dark theme and keeps the login usable', async () => {
    // In the light theme the body background is transparent (the page shows white); the dark.system
    // palette paints it rgb(18, 18, 18). Read the effective red channel.
    const backgroundChannel = () =>
      browser.execute(() => {
        const match = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(getComputedStyle(document.body).backgroundColor);
        return !match || match[4] === '0' ? 255 : Number(match[1]);
      });
    expect(await backgroundChannel()).toBeGreaterThan(200); // light theme: white

    setSystemDarkMode(true);
    await browser.waitUntil(
      async () => browser.execute(() => window.matchMedia('(prefers-color-scheme: dark)').matches),
      { timeout: 15000, timeoutMsg: 'WebView never reported prefers-color-scheme: dark' },
    );
    await browser.waitUntil(async () => (await backgroundChannel()) < 80, {
      timeout: 10000,
      timeoutMsg: 'Page background did not turn dark',
    });
    await waitForClickable(SUBMIT);
  });

  it('scales text live with the system font size (1.3x, 2.0x) without losing form data or breaking the layout', async () => {
    await fillIonInput('login-email', 'conserva@ipss.cl');
    const fontSize = () =>
      browser.execute(function (selector: string) {
        var el = document.querySelector(selector);
        return el ? parseFloat(getComputedStyle(el).fontSize) : -1;
      }, SUBMIT);
    const normal = await layout();
    const normalFont = await fontSize();

    for (const scale of [1.3, 2.0]) {
      setFontScale(scale);
      await browser.waitUntil(async () => (await fontSize()) >= normalFont * scale * 0.95, {
        timeout: 15000,
        timeoutMsg: `Text did not scale to ${scale}x (still ${await fontSize()}px, base ${normalFont}px)`,
      });
      const scaled = await layout();
      console.log(`[sim] font ${scale}x: button text ${normalFont}px -> ${await fontSize()}px, button height ${normal.buttonHeight}px -> ${scaled.buttonHeight}px`);
      // Changing the font size must not reload the app: what the user typed is still there (BUG-027).
      expect(await $(`${byTestId('login-email')} input`).getValue()).toBe('conserva@ipss.cl');
      // No horizontal scrolling and the primary action is still on screen and tappable.
      expect(scaled.scrollWidth).toBeLessThanOrEqual(scaled.innerWidth + 1);
      expect(scaled.buttonRight).toBeLessThanOrEqual(scaled.innerWidth + 1);
      await waitForClickable(SUBMIT);
    }
  });

  it('works in landscape: the form is reachable and nothing overflows', async () => {
    setUserRotation(1);
    await browser.waitUntil(async () => browser.execute(() => window.innerWidth > window.innerHeight), {
      timeout: 15000,
      timeoutMsg: 'The WebView never switched to landscape',
    });
    const landscape = await layout();
    expect(landscape.scrollWidth).toBeLessThanOrEqual(landscape.innerWidth + 1);
    // In landscape the button may be below the fold: it must be reachable by scrolling.
    await (await $(SUBMIT)).scrollIntoView();
    await waitForClickable(SUBMIT);
    setUserRotation(0);
    await browser.waitUntil(async () => browser.execute(() => window.innerHeight > window.innerWidth), {
      timeout: 15000,
      timeoutMsg: 'The WebView never returned to portrait',
    });
  });

  it('shows progress and still signs the user up on a slow 3G connection', async () => {
    setNetworkProfile('umts', 'umts');
    const startedAt = Date.now();
    await signUpFreshUser('sim3g');
    const elapsed = Date.now() - startedAt;
    console.log(`[sim] sign-up on UMTS took ${elapsed} ms`);
    await EventsPage.waitForOpen();
    expect(elapsed).toBeLessThan(90000);
  });
});
