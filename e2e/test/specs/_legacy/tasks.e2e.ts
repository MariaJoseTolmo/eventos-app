import { expect } from '@wdio/globals';
import { signUpFreshUser } from '../../helpers/session';
import TaskForm from '../../pageobjects/taskform.page';
import TaskList from '../../pageobjects/tasklist.page';
import { skipOnUnsupportedWebView } from '../../helpers/webview';

/**
 * Task CRUD without peripherals: create, validate, edit, complete, filter and delete.
 */
describe('Tasks', () => {
  before(async function () {
    await skipOnUnsupportedWebView(this);
  });

  before(async () => {
    await signUpFreshUser('tasks');
  });

  describe('Create', () => {
    it('requires a title', async () => {
      await TaskList.openAddForm();
      await TaskForm.fill({ title: '' });
      await TaskForm.submit();
      expect(await TaskForm.titleError()).toBe('El título de la tarea es obligatorio.');
    });

    it('creates a pending, unsynced task', async () => {
      await TaskForm.fill({ title: 'Estudiar Appium', description: 'Contextos NATIVE y WEBVIEW' });
      await TaskForm.submit();

      expect(await TaskList.toast()).toBe('Tarea agregada correctamente.');
      const task = await TaskList.findByTitle('Estudiar Appium');
      expect(task.status).toContain('Pendiente');
      expect(task.syncPending).toBe(true);
      expect(task.hasPhoto).toBe(false);
      expect(task.location).toBeNull();
    });

    it('creates a second task', async () => {
      await TaskList.openAddForm();
      await TaskForm.fill({ title: 'Preparar informe' });
      await TaskForm.submit();
      expect(await TaskList.toast()).toBe('Tarea agregada correctamente.');
      expect((await TaskList.all()).length).toBe(2);
    });
  });

  describe('Edit', () => {
    it('updates the task title', async () => {
      const { id } = await TaskList.findByTitle('Preparar informe');
      await TaskList.edit('Preparar informe');
      await TaskForm.fill({ title: 'Preparar informe EVU3' });
      await TaskForm.submit();

      expect(await TaskList.toast()).toBe(`Tarea #${id} actualizada.`);
      expect(await TaskList.exists('Preparar informe EVU3')).toBe(true);
      expect(await TaskList.exists('Preparar informe')).toBe(false);
    });
  });

  describe('Complete and filter', () => {
    it('marks a task as completed', async () => {
      await TaskList.toggleComplete('Estudiar Appium');
      await browser.waitUntil(
        async () => (await TaskList.findByTitle('Estudiar Appium')).status.includes('Completada'),
        { timeoutMsg: 'Task was not marked as completed' },
      );
    });

    it('shows only pending tasks', async () => {
      await TaskList.filter('pending');
      expect((await TaskList.all()).map((t) => t.title)).toEqual(['Preparar informe EVU3']);
    });

    it('shows only completed tasks', async () => {
      await TaskList.filter('completed');
      expect((await TaskList.all()).map((t) => t.title)).toEqual(['Estudiar Appium']);
    });

    it('shows all tasks again', async () => {
      await TaskList.filter('all');
      expect((await TaskList.all()).length).toBe(2);
    });
  });

  describe('Delete', () => {
    it('keeps the task when deletion is cancelled', async () => {
      await TaskList.delete('Estudiar Appium', false);
      expect(await TaskList.exists('Estudiar Appium')).toBe(true);
    });

    it('removes the task when deletion is confirmed', async () => {
      const { id } = await TaskList.findByTitle('Estudiar Appium');
      await TaskList.delete('Estudiar Appium', true);

      expect(await TaskList.toast()).toBe(`Tarea #${id} eliminada.`);
      expect(await TaskList.exists('Estudiar Appium')).toBe(false);
      expect((await TaskList.all()).length).toBe(1);
    });
  });
});
