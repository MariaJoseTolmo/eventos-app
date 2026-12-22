import { expect } from '@wdio/globals';
import { signUpFreshUser } from '../../helpers/session';
import { setAirplaneMode } from '../../helpers/native';
import { switchToNative, switchToWebView } from '../../helpers/context';
import HomePage from '../../pageobjects/home.page';
import TaskList from '../../pageobjects/tasklist.page';
import { skipOnUnsupportedWebView } from '../../helpers/webview';

/**
 * Offline-first behaviour: tasks are stored locally (@capacitor/preferences)
 * without network, survive an app restart, and sync once connectivity returns.
 * The emulator network is cut with airplane mode.
 */
const APP_ID = 'cl.ipss.eventos';

describe('Offline mode', () => {
  before(async function () {
    await skipOnUnsupportedWebView(this);
  });

  before(async () => {
    await signUpFreshUser('offline');
    await setAirplaneMode(true);
  });

  after(async () => {
    // Never leave the emulator offline, even if a test failed.
    await setAirplaneMode(false);
  });

  it('creates a task without network', async () => {
    await TaskList.quickAdd('Tarea offline');
    const task = await TaskList.findByTitle('Tarea offline');
    expect(task.syncPending).toBe(true);
    expect(task.synced).toBe(false);
  });

  it('reports a failed sync instead of a false success', async () => {
    const message = await TaskList.sync();
    expect(message).toBe('No se pudo sincronizar. Verifica tu conexión.');
    expect((await TaskList.findByTitle('Tarea offline')).syncPending).toBe(true);
  });

  it('reports a failed import', async () => {
    expect(await TaskList.importFromApi()).toBe('Error al importar desde la API.');
  });

  it('keeps tasks and session after restarting the app offline', async () => {
    // Leave the WebView first: killing the app while attached to it invalidates the Chromedriver session.
    await switchToNative();
    await browser.terminateApp(APP_ID);
    await browser.activateApp(APP_ID);
    await switchToWebView();
    await HomePage.waitForOpen();

    const task = await TaskList.findByTitle('Tarea offline');
    expect(task.syncPending).toBe(true);
  });

  it('syncs pending tasks once the network is back', async () => {
    await setAirplaneMode(false);
    expect(await TaskList.sync()).toBe('1 tarea sincronizada.');
    const task = await TaskList.findByTitle('Tarea offline');
    expect(task.synced).toBe(true);
    expect(task.syncPending).toBe(false);
  });
});
