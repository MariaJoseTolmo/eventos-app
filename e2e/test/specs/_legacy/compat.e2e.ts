import { expect } from '@wdio/globals';
import { isVisible, waitForVisible } from '../../helpers/visibility';
import { MIN_WEBVIEW_VERSION, isSupportedWebView, webViewMajorVersion } from '../../helpers/webview';

/**
 * WebView compatibility guard.
 * Ionic 9 needs Chromium 89+. On older WebViews (stock Android 10 ships Chrome 74)
 * Capacitor must load webview-unsupported.html instead of a half-broken app.
 * Only runs on unsupported WebViews; on supported ones the functional suites cover the app.
 */
describe('WebView compatibility guard', () => {
  before(async function () {
    if (await isSupportedWebView()) this.skip();
  });

  it('shows the "update WebView" page instead of the app', async () => {
    await waitForVisible('[data-testid="webview-unsupported"]');
    const path = await browser.execute(() => window.location.pathname);
    expect(path).toBe('/webview-unsupported.html');
  });

  it('tells the user the detected and the required WebView version', async () => {
    const detected = await (await $('[data-testid="webview-version"]')).getText();
    const required = await (await $('[data-testid="webview-required"]')).getText();

    expect(detected).toBe(String(await webViewMajorVersion()));
    expect(required).toBe(String(MIN_WEBVIEW_VERSION));
  });

  it('offers a link to update Android System WebView', async () => {
    expect(await isVisible('[data-testid="webview-update-link"]')).toBe(true);
    const href = await (await $('[data-testid="webview-update-link"]')).getAttribute('href');
    expect(href).toContain('id=com.google.android.webview');
  });

  it('does not load the Ionic app at all', async () => {
    const hasIonApp = await browser.execute(() => document.querySelector('ion-app') !== null);
    expect(hasIonApp).toBe(false);
  });
});
