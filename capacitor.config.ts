import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Minimum Android WebView (Chromium) major version.
 * Ionic 9 supports Chromium 89+ (https://ionicframework.com/docs/reference/browser-support).
 * Older WebViews (e.g. stock Android 10 ships Chrome 74) render the app but break some components.
 */
export const MIN_WEBVIEW_VERSION = 89;

const config: CapacitorConfig = {
  appId: 'cl.ipss.eventos',
  appName: 'Eventos',
  webDir: 'dist',
  server: {
    // Loaded instead of the app when the WebView is older than minWebViewVersion.
    errorPath: 'webview-unsupported.html',
  },
  android: {
    minWebViewVersion: MIN_WEBVIEW_VERSION,
  },
};

export default config;
