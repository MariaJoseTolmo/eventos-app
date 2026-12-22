import { MIN_WEBVIEW_VERSION } from '../../../capacitor.config';
import { switchToWebView } from './context';

export { MIN_WEBVIEW_VERSION };

let cachedMajor: number | null = null;

/** Major Chromium version of the device WebView, read from its user agent. */
export async function webViewMajorVersion(): Promise<number> {
  if (cachedMajor !== null) return cachedMajor;
  await switchToWebView();
  const userAgent = await browser.execute(() => navigator.userAgent);
  const match = /Chrome\/(\d+)/.exec(userAgent);
  cachedMajor = match ? Number(match[1]) : 0;
  return cachedMajor;
}

export async function isSupportedWebView(): Promise<boolean> {
  return (await webViewMajorVersion()) >= MIN_WEBVIEW_VERSION;
}

/**
 * Skips the current suite or test on WebViews older than the app minimum.
 * There the app shows the "update WebView" page instead of the UI, which is
 * covered by compat.e2e.ts, so functional suites do not apply.
 */
export async function skipOnUnsupportedWebView(context: Mocha.Context): Promise<void> {
  const major = await webViewMajorVersion();
  if (major < MIN_WEBVIEW_VERSION) {
    console.log(
      `Skipping: WebView Chrome ${major} < ${MIN_WEBVIEW_VERSION} (app shows the update page)`,
    );
    context.skip();
  }
}
