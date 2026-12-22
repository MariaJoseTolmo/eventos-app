import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { switchToNative, switchToWebView } from './context';

const ADB = path.join(process.env.ANDROID_HOME ?? '', 'platform-tools', 'adb');
const UDID = process.env.UDID ?? 'emulator-5554';

/**
 * Moves the emulator GPS through the emulator console (`adb emu geo fix`).
 * Appium's setGeoLocation only feeds a mock provider, while Capacitor reads the
 * emulator GPS, so the console is the reliable way to inject a location.
 * Note: geo fix takes longitude first.
 */
export async function setEmulatorLocation(latitude: number, longitude: number): Promise<void> {
  execFileSync(ADB, ['-s', UDID, 'emu', 'geo', 'fix', String(longitude), String(latitude)]);
  await browser.pause(1500); // let the location provider publish the new fix
}

/**
 * Helpers for native Android screens that appear outside the Ionic WebView:
 * runtime permission dialogs, the Capacitor photo source sheet and the camera app.
 * Selectors were taken from the UiAutomator page source of an API 37 emulator.
 */

const PERMISSION = 'com.android.permissioncontroller:id';
const CAMERA_APP = 'com.android.camera2:id';

async function tapNative(selector: string, timeout = 15000): Promise<void> {
  const el = await $(selector);
  await el.waitForDisplayed({ timeout });
  await el.click();
}

/**
 * Turns emulator airplane mode on/off, cutting Wi-Fi and mobile data at once.
 * Waits until the WebView reports the expected connectivity state.
 */
export async function setAirplaneMode(enabled: boolean): Promise<void> {
  execFileSync(ADB, [
    '-s',
    UDID,
    'shell',
    'cmd',
    'connectivity',
    'airplane-mode',
    enabled ? 'enable' : 'disable',
  ]);
  await browser.waitUntil(
    async () => (await browser.execute(() => navigator.onLine)) === !enabled,
    { timeout: 30000, timeoutMsg: `WebView did not go ${enabled ? 'offline' : 'online'}` },
  );
  if (!enabled) await browser.pause(2000); // give DNS/routing a moment after reconnecting
}

/**
 * Dismisses system "App isn't responding" (ANR) dialogs by choosing "Wait".
 * Emulators under memory pressure sometimes show one for the launcher or System UI,
 * and it covers the dialog the test is waiting for. Must be called in NATIVE_APP.
 */
export async function dismissSystemAnrDialogs(): Promise<number> {
  let dismissed = 0;
  for (let i = 0; i < 3; i++) {
    const wait = await $('id=android:id/aerr_wait');
    if (!(await wait.isExisting())) break;
    console.warn('Dismissing a system "isn\'t responding" dialog (emulator ANR)');
    await wait.click();
    dismissed++;
    await browser.pause(1000);
  }
  return dismissed;
}

/** Answers the Android runtime permission dialog, then returns to the WebView. */
export async function answerPermission(
  answer: 'allow' | 'deny',
  { accuracy }: { accuracy?: 'precise' | 'approximate' } = {},
): Promise<string> {
  await switchToNative();
  await dismissSystemAnrDialogs();
  const message = await $(`id=${PERMISSION}/permission_message`);
  await message.waitForDisplayed({ timeout: 15000 });
  const text = await message.getText();

  // Android 12+ location dialogs offer Precise / Approximate radio buttons.
  if (accuracy) {
    const radio = await $(
      `id=${PERMISSION}/permission_location_accuracy_radio_${accuracy === 'precise' ? 'fine' : 'coarse'}`,
    );
    if (await radio.isDisplayed()) await radio.click();
  }

  // Button ids differ between Android versions, so the first one present is used:
  // - Android 11+: "While using the app" (foreground_only) for camera and location.
  // - Android 10: camera has a plain "Allow" (allow_button); location uses foreground_only.
  const candidates =
    answer === 'allow'
      ? ['permission_allow_foreground_only_button', 'permission_allow_button']
      : ['permission_deny_button'];

  for (const id of candidates) {
    const button = await $(`id=${PERMISSION}/${id}`);
    if (await button.isDisplayed()) {
      await button.click();
      return text;
    }
  }
  throw new Error(`No "${answer}" button found in the permission dialog`);
}

/** Picks "Take Picture" in the Capacitor source sheet (CameraSource.Prompt). */
export async function chooseTakePicture(): Promise<void> {
  await switchToNative();
  await tapNative('android=new UiSelector().text("Take Picture")');
}

/** Takes a photo in the system camera app and confirms it. */
export async function shootAndConfirm(): Promise<void> {
  await switchToNative();
  await tapNative(`id=${CAMERA_APP}/shutter_button`, 20000);
  await tapNative(`id=${CAMERA_APP}/done_button`, 20000);
  await switchToWebView();
}

/** Takes a photo and then cancels instead of confirming. */
export async function shootAndCancel(): Promise<void> {
  await switchToNative();
  await tapNative(`id=${CAMERA_APP}/shutter_button`, 20000);
  await tapNative(`id=${CAMERA_APP}/cancel_button`, 20000);
  await switchToWebView();
}

/** Full happy path: grant permission, choose camera, shoot and confirm. */
export async function capturePhotoFlow(): Promise<void> {
  await answerPermission('allow');
  await chooseTakePicture();
  await shootAndConfirm();
}

/** Local "YYYY-MM-DDTHH:mm:00" for `minutesFromNow`, computed on the device clock the app uses. */
export async function deviceLocalTime(minutesFromNow: number): Promise<string> {
  return browser.execute(function (minutes: number) {
    var d = new Date(Date.now() + minutes * 60000);
    function pad(n: number) {
      return n < 10 ? '0' + n : String(n);
    }
    return (
      d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':00'
    );
  }, minutesFromNow);
}
