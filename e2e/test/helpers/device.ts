import { execFileSync } from 'node:child_process';
import path from 'node:path';

const ADB = path.join(process.env.ANDROID_HOME ?? '', 'platform-tools', 'adb');
const UDID = process.env.UDID ?? 'emulator-5554';
export const APP_ID = 'cl.ipss.eventos';

/** Runs an adb command against the test emulator and returns its stdout. */
export function adb(...args: string[]): string {
  return execFileSync(ADB, ['-s', UDID, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

/** Runs a shell command inside the app sandbox (debug builds only). */
export function runAs(...args: string[]): string {
  // exec-out (not shell): `adb shell` allocates a tty that rewrites "\r\n", which would hide CRLF bugs.
  return adb('exec-out', 'run-as', APP_ID, ...args);
}

/** Runtime permission state as the OS sees it: true when granted. */
export function isPermissionGranted(permission: string): boolean {
  const dump = adb('shell', 'dumpsys', 'package', APP_ID);
  const match = new RegExp(`${permission.replace(/\./g, '\\.')}: granted=(true|false)`).exec(dump);
  return match?.[1] === 'true';
}

/** Grants the permission without any dialog (equivalent to Appium's autoGrantPermissions for one permission). */
export function grantPermission(permission: string): void {
  adb('shell', 'pm', 'grant', APP_ID, permission);
}

/**
 * Number of alarms AlarmManager holds for the app. Every scheduled local notification is one
 * alarm, so this tells whether a reminder was scheduled or cancelled without opening the UI.
 */
export function pendingAlarmCount(): number {
  const dump = adb('shell', 'dumpsys', 'alarm');
  const lines = dump.split('\n').filter((line) => line.includes(`${APP_ID}`) && /\b(RTC_WAKEUP|RTC|ELAPSED_WAKEUP|ELAPSED)\b #\d+/.test(line));
  return lines.length;
}

/** Contents of a file in the app cache directory. */
export function readCacheFile(name: string): string {
  return runAs('cat', `cache/${name}`);
}

export function listCacheFiles(): string[] {
  return runAs('ls', '-1', 'cache').split('\n').map((s) => s.trim()).filter(Boolean);
}

export function pressBack(): void {
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
}

const RUNTIME_PERMISSIONS = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.CAMERA',
];

/**
 * Puts every runtime permission of the app back to "never asked" so a scenario can rely on seeing
 * the system dialog. Revoking kills the app process, so the caller must relaunch it afterwards.
 * (Appium's `noReset: false` clears app data between sessions, but not always the permission state.)
 */
export function resetRuntimePermissions(): void {
  for (const permission of RUNTIME_PERMISSIONS) {
    try {
      adb('shell', 'pm', 'revoke', APP_ID, permission);
    } catch {
      // not granted / not declared on this API level
    }
    try {
      adb('shell', 'pm', 'clear-permission-flags', APP_ID, permission, 'user-set', 'user-fixed');
    } catch {
      // flags command differs between API levels; the revoke above is what matters
    }
  }
}

/** Closes the notification shade / any status-bar panel left open by a previous test or run. */
export function collapseStatusBar(): void {
  adb('shell', 'cmd', 'statusbar', 'collapse');
}

/** Window that currently has focus (e.g. the share sheet is `com.android.intentresolver/...ChooserActivity`). */
export function focusedWindow(): string {
  return (
    adb('shell', 'dumpsys', 'window')
      .split('\n')
      .find((line) => line.includes('mCurrentFocus')) ?? ''
  ).trim();
}

// ---------------------------------------------------------------------------------------------
// Device simulation: conditions a real user has and a default emulator does not.
// ---------------------------------------------------------------------------------------------

/** System dark theme (`cmd uimode night`). The WebView reports it through prefers-color-scheme. */
export function setSystemDarkMode(enabled: boolean): void {
  adb('shell', 'cmd', 'uimode', 'night', enabled ? 'yes' : 'no');
}

/** Accessibility "font size" slider (1.0 default, 1.3 large, 2.0 largest). */
export function setFontScale(scale: number): void {
  adb('shell', 'settings', 'put', 'system', 'font_scale', String(scale));
}

/** Locks the screen in portrait (0) or landscape (1) regardless of the sensor. */
export function setUserRotation(rotation: 0 | 1): void {
  adb('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0');
  adb('shell', 'settings', 'put', 'system', 'user_rotation', String(rotation));
}

/**
 * Throttles the emulated radio (emulator console). speed: gsm, hscsd, gprs, edge, umts, hsdpa, lte,
 * evdo, full. delay: gprs, edge, umts, none.
 */
export function setNetworkProfile(speed: string, delay: string): void {
  adb('emu', 'network', 'speed', speed);
  adb('emu', 'network', 'delay', delay);
}

/** Returns the emulator to its normal conditions. Safe to call when nothing was changed. */
export function restoreDeviceConditions(): void {
  for (const step of [
    () => setSystemDarkMode(false),
    () => setFontScale(1.0),
    () => setUserRotation(0),
    () => setNetworkProfile('full', 'none'),
  ]) {
    try {
      step();
    } catch {
      // keep restoring the rest
    }
  }
}
