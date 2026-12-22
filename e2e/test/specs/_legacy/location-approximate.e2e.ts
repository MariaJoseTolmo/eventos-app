import { expect } from '@wdio/globals';
import { signUpFreshUser } from '../../helpers/session';
import { answerPermission, setEmulatorLocation } from '../../helpers/native';
import { switchToNative, switchToWebView } from '../../helpers/context';
import { skipOnUnsupportedWebView } from '../../helpers/webview';
import TaskForm from '../../pageobjects/taskform.page';
import TaskList from '../../pageobjects/tasklist.page';

/**
 * Approximate location (Android 12+ lets the user grant only coarse location).
 * Runs in its own spec so the permission dialog is shown again with fresh app data.
 *
 * Regression for a code-review finding confirmed with this spec: after the user picked
 * "Approximate", the app requested a high-accuracy fix, so Android immediately asked
 * again "Change to precise location?", and the task was saved silently without location.
 *
 * Environment note: a coarse-only, low-accuracy request needs a network location
 * provider. The emulator only has GPS, so there it returns no position (verified by
 * calling the plugin directly over DevTools). The test therefore accepts both honest
 * outcomes: a location near the injected point, or the "no location" warning.
 */
const SANTIAGO = { latitude: -33.4489, longitude: -70.6693 };

describe('Approximate location', () => {
  before(async function () {
    await skipOnUnsupportedWebView(this);
  });

  before(async () => {
    await signUpFreshUser('coarse');
    await setEmulatorLocation(SANTIAGO.latitude, SANTIAGO.longitude);
  });

  it('does not ask again for precise location after the user chose approximate', async () => {
    await TaskList.openAddForm();
    await TaskForm.fill({ title: 'Ubicación aproximada', withLocation: true });
    await TaskForm.submit();

    await answerPermission('allow', { accuracy: 'approximate' });

    // A second dialog ("Change ... from approximate to precise?") would appear here.
    await switchToNative();
    const secondDialog = await $('id=com.android.permissioncontroller:id/permission_message');
    await browser.pause(3000);
    expect(await secondDialog.isExisting()).toBe(false);
    await switchToWebView();
  });

  it('saves the task and tells the truth about its location', async () => {
    const message = await TaskList.toast();
    const task = await TaskList.findByTitle('Ubicación aproximada');

    if (message === 'Tarea agregada correctamente.') {
      const [lat, lng] = (task.location ?? '').split(',').map((v) => Number(v.trim()));
      // Coarse fixes are deliberately imprecise (~1-3 km).
      expect(Math.abs(lat - SANTIAGO.latitude)).toBeLessThan(0.1);
      expect(Math.abs(lng - SANTIAGO.longitude)).toBeLessThan(0.1);
    } else {
      expect(message).toBe('Tarea agregada, pero no se pudo obtener la ubicación.');
      expect(task.location).toBeNull();
    }
  });
});
