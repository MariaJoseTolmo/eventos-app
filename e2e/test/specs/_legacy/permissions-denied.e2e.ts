import { expect } from '@wdio/globals';
import { signUpFreshUser } from '../../helpers/session';
import { answerPermission } from '../../helpers/native';
import { switchToWebView } from '../../helpers/context';
import TaskForm from '../../pageobjects/taskform.page';
import TaskList from '../../pageobjects/tasklist.page';
import { skipOnUnsupportedWebView } from '../../helpers/webview';

/**
 * Denied permissions. Runs in its own spec (own session, cleared app data)
 * because a denied permission cannot be re-granted from the app in the same session.
 */
describe('Denied permissions', () => {
  before(async function () {
    await skipOnUnsupportedWebView(this);
  });

  before(async () => {
    await signUpFreshUser('denied');
  });

  afterEach(async () => {
    await switchToWebView();
    if (await TaskForm.isOpen()) await TaskForm.close();
  });

  it('does not create the task when camera permission is denied', async () => {
    await TaskList.openAddForm();
    await TaskForm.fill({ title: 'Sin permiso de cámara', withPhoto: true });
    await TaskForm.submit();

    const prompt = await answerPermission('deny');
    expect(prompt).toContain('pictures');
    await switchToWebView();

    expect(await TaskList.toast()).toBe('No se otorgó permiso para usar la cámara.');
    expect(await TaskList.exists('Sin permiso de cámara')).toBe(false);
    // Regression (code review): the form used to clear before knowing the outcome,
    // so a failed save lost everything the user typed.
    expect(await TaskForm.titleValue()).toBe('Sin permiso de cámara');
  });

  it('does not create the task when location permission is denied', async () => {
    await TaskList.openAddForm();
    await TaskForm.fill({ title: 'Sin permiso de GPS', withLocation: true });
    await TaskForm.submit();

    const prompt = await answerPermission('deny');
    expect(prompt).toContain('location');
    await switchToWebView();

    expect(await TaskList.toast()).toBe('No se otorgó permiso para acceder a la ubicación.');
    expect(await TaskList.exists('Sin permiso de GPS')).toBe(false);
  });

  it('still allows creating tasks without peripherals', async () => {
    await TaskList.openAddForm();
    await TaskForm.fill({ title: 'Tarea sin periféricos' });
    await TaskForm.submit();

    expect(await TaskList.toast()).toBe('Tarea agregada correctamente.');
    expect(await TaskList.exists('Tarea sin periféricos')).toBe(true);
  });
});
