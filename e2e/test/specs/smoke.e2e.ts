import { expect } from '@wdio/globals';
import { switchToWebView } from '../helpers/context';
import { skipOnUnsupportedWebView } from '../helpers/webview';

describe('Smoke: app launch', () => {
  it('exposes a debuggable WebView context', async () => {
    await switchToWebView();
    const context = await browser.getContext();
    expect(context).toBe('WEBVIEW_cl.ipss.eventos');
  });

  it('renders the Ionic app shell', async function () {
    await skipOnUnsupportedWebView(this);
    const app = await $('ion-app');
    await app.waitForExist({ timeout: 15000 });
    expect(await app.isExisting()).toBe(true);
  });
});
