const APP_WEBVIEW = 'WEBVIEW_cl.ipss.eventos';

/**
 * Ionic renders the UI inside an Android WebView.
 * Appium starts in NATIVE_APP, so tests must switch to the WebView context
 * to interact with Ionic components, and back to NATIVE_APP for system dialogs.
 */
export async function switchToWebView(timeout = 30000): Promise<void> {
  await browser.waitUntil(
    async () => {
      const contexts = (await browser.getContexts()) as string[];
      return contexts.includes(APP_WEBVIEW);
    },
    { timeout, timeoutMsg: `WebView context ${APP_WEBVIEW} not available` },
  );
  await browser.switchContext(APP_WEBVIEW);
}

export async function switchToNative(): Promise<void> {
  await browser.switchContext('NATIVE_APP');
}
