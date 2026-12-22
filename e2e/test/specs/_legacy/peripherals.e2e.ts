import { expect } from '@wdio/globals';
import { signUpFreshUser } from '../../helpers/session';
import {
  answerPermission,
  capturePhotoFlow,
  setEmulatorLocation,
  chooseTakePicture,
  shootAndCancel,
  shootAndConfirm,
} from '../../helpers/native';
import { switchToWebView } from '../../helpers/context';
import TaskForm from '../../pageobjects/taskform.page';
import TaskList from '../../pageobjects/tasklist.page';
import { skipOnUnsupportedWebView } from '../../helpers/webview';

/**
 * Peripherals with permissions granted: camera (@capacitor/camera) and GPS (@capacitor/geolocation).
 * The emulator location is injected by Appium, so the expected coordinates are known.
 */
const SANTIAGO = { latitude: -33.4489, longitude: -70.6693 };
const LA_SERENA = { latitude: -29.9027, longitude: -71.2519 };
const SANTIAGO_LABEL = '-33.44890, -70.66930';

describe('Peripherals', () => {
  before(async function () {
    await skipOnUnsupportedWebView(this);
  });

  before(async () => {
    await signUpFreshUser('peripherals');
    await setEmulatorLocation(SANTIAGO.latitude, SANTIAGO.longitude);
  });

  describe('Camera', () => {
    it('asks for camera permission and attaches the captured photo', async () => {
      await TaskList.openAddForm();
      await TaskForm.fill({ title: 'Tarea con foto', withPhoto: true });
      await TaskForm.submit();
      await capturePhotoFlow();

      expect(await TaskList.toast()).toBe('Tarea agregada correctamente.');
      const task = await TaskList.findByTitle('Tarea con foto');
      expect(task.hasPhoto).toBe(true);
      expect(task.photo?.format).toBe('image/jpeg');
      expect(task.photo?.width).toBeGreaterThan(0);
      expect(task.photo?.height).toBeGreaterThan(0);
      // Photos are downscaled at capture to keep base64 storage bounded (see cameraService).
      expect(Math.max(task.photo?.width ?? 0, task.photo?.height ?? 0)).toBeLessThanOrEqual(1280);
      expect(task.location).toBeNull();
    });

    it('creates the task without photo when the capture is cancelled', async () => {
      await TaskList.openAddForm();
      await TaskForm.fill({ title: 'Foto cancelada', withPhoto: true });
      await TaskForm.submit();
      // Permission was granted in the previous test, so no dialog is expected.
      await chooseTakePicture();
      await shootAndCancel();

      expect(await TaskList.toast()).toBe('Tarea agregada correctamente.');
      const task = await TaskList.findByTitle('Foto cancelada');
      expect(task.hasPhoto).toBe(false);
    });
  });

  describe('GPS', () => {
    it('asks for location permission and stores the injected coordinates', async () => {
      await TaskList.openAddForm();
      await TaskForm.fill({ title: 'Tarea con GPS', withLocation: true });
      await TaskForm.submit();

      const prompt = await answerPermission('allow');
      expect(prompt).toContain('location');
      await switchToWebView();

      expect(await TaskList.toast()).toBe('Tarea agregada correctamente.');
      const task = await TaskList.findByTitle('Tarea con GPS');
      expect(task.location).toBe(SANTIAGO_LABEL);
      expect(task.hasPhoto).toBe(false);
    });

    it('follows a location change on the next task', async () => {
      await setEmulatorLocation(LA_SERENA.latitude, LA_SERENA.longitude);
      await TaskList.openAddForm();
      await TaskForm.fill({ title: 'Tarea en La Serena', withLocation: true });
      await TaskForm.submit();

      await browser.waitUntil(
        async () => (await TaskList.exists('Tarea en La Serena')),
        { timeoutMsg: 'Task with new location was not created' },
      );
      const task = await TaskList.findByTitle('Tarea en La Serena');
      expect(task.location).toBe('-29.90270, -71.25190');
    });
  });

  describe('Camera + GPS', () => {
    it('stores photo and location in the same task', async () => {
      await setEmulatorLocation(SANTIAGO.latitude, SANTIAGO.longitude);
      await TaskList.openAddForm();
      await TaskForm.fill({ title: 'Foto y GPS', withPhoto: true, withLocation: true });
      await TaskForm.submit();
      await chooseTakePicture();
      await shootAndConfirm();

      expect(await TaskList.toast()).toBe('Tarea agregada correctamente.');
      const task = await TaskList.findByTitle('Foto y GPS');
      expect(task.hasPhoto).toBe(true);
      expect(task.location).toBe(SANTIAGO_LABEL);
    });
  });
});
