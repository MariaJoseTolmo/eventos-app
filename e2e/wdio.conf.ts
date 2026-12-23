import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const DEVICE_NAME = process.env.DEVICE_NAME ?? 'local';
const UDID = process.env.UDID ?? 'emulator-5554';
const REPORTS_DIR = path.resolve(__dirname, 'reports', DEVICE_NAME);
const ADB = path.join(process.env.ANDROID_HOME ?? '', 'platform-tools', 'adb');
const APP_WEBVIEW = 'WEBVIEW_cl.ipss.eventos';

// APK_PATH lets a run target another build (e.g. the previous APK for a before/after comparison).
const APK_PATH =
  process.env.APK_PATH ?? path.resolve(__dirname, '../android/app/build/outputs/apk/debug/app-debug.apk');

export const config: WebdriverIO.Config = {
  runner: 'local',
  // _legacy/ holds the previous assignment's specs, kept as templates only.
  specs: ['./test/specs/*.e2e.ts'],
  maxInstances: 1,

  // Appium server is started and stopped automatically by the appium service.
  port: 4723,
  services: [
    [
      'appium',
      {
        command: path.resolve(__dirname, 'node_modules/.bin/appium'),
        args: {
          // Lets Appium download the Chromedriver that matches the emulator WebView.
          allowInsecure: 'uiautomator2:chromedriver_autodownload',
        },
      },
    ],
  ],

  capabilities: [
    {
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      'appium:deviceName': DEVICE_NAME,
      'appium:udid': UDID,
      'appium:app': APK_PATH,
      // Always reinstall: debug builds keep the same versionCode, so without this
      // UiAutomator2 skips installation and tests run against a stale APK.
      'appium:enforceAppInstall': true,
      'appium:appPackage': 'cl.ipss.eventos',
      'appium:appActivity': '.MainActivity',
      // Clears app data between sessions so each run starts logged out.
      'appium:fullReset': false,
      'appium:noReset': false,
      'appium:autoGrantPermissions': false,
      'appium:newCommandTimeout': 240,
    },
  ],

  logLevel: 'warn',
  waitforTimeout: 15000,
  connectionRetryTimeout: 120000,
  connectionRetryCount: 2,

  /**
   * After each test: on failure, save a full-device screenshot (adb, so native dialogs
   * are included) for debugging and evidence; then return to the WebView so one failed
   * test cannot leave the next one stuck in the NATIVE_APP context.
   */
  afterTest: async (test, _context, { passed, error }) => {
    // Skipped tests also report passed=false but carry no error: no screenshot for them.
    if (!passed && error) {
      const dir = path.join(REPORTS_DIR, 'failures');
      mkdirSync(dir, { recursive: true });
      // Timestamp in the name: a rerun must never overwrite the evidence of an earlier failure.
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
      const name = `${stamp}_${test.parent} - ${test.title}`.replace(/[^\w-]+/g, '_').slice(0, 140);
      try {
        const png = execFileSync(ADB, ['-s', UDID, 'exec-out', 'screencap', '-p'], {
          // A 1280x2856 PNG is ~1 MB: above the 1 MiB default it fails with ENOBUFS (BUG-018).
          maxBuffer: 32 * 1024 * 1024,
        });
        writeFileSync(path.join(dir, `${name}.png`), png);
      } catch (err) {
        console.warn('Could not capture failure screenshot:', err);
      }
    }
    try {
      const contexts = (await browser.getContexts()) as string[];
      if (contexts.includes(APP_WEBVIEW)) await browser.switchContext(APP_WEBVIEW);
    } catch {
      // The app may have died; the next test's own setup will report it.
    }
  },

  framework: 'mocha',
  reporters: [
    'spec',
    [
      'junit',
      {
        // One folder per device so the emulator matrix keeps separate results.
        outputDir: REPORTS_DIR,
        outputFileFormat: ({ cid }: { cid: string }) => `results-${cid}.xml`,
      },
    ],
  ],
  mochaOpts: {
    ui: 'bdd',
    timeout: 120000,
  },
};
