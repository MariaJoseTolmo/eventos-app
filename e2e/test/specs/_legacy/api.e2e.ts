import { expect } from '@wdio/globals';
import { signUpFreshUser } from '../../helpers/session';
import TaskForm from '../../pageobjects/taskform.page';
import TaskList from '../../pageobjects/tasklist.page';
import { skipOnUnsupportedWebView } from '../../helpers/webview';

/**
 * External API integration (JSONPlaceholder): sync local tasks and import remote ones.
 * Requires internet access on the emulator.
 */
const IMPORTED_DESCRIPTION = 'Importada desde API externa (JSONPlaceholder)';

describe('API integration', () => {
  before(async function () {
    await skipOnUnsupportedWebView(this);
  });

  before(async () => {
    await signUpFreshUser('api');
  });

  describe('Sync', () => {
    it('uploads every pending task', async () => {
      await TaskList.quickAdd('Sync A');
      await TaskList.quickAdd('Sync B');

      expect(await TaskList.sync()).toBe('2 tareas sincronizadas.');
      for (const title of ['Sync A', 'Sync B']) {
        const task = await TaskList.findByTitle(title);
        expect(task.synced).toBe(true);
        expect(task.syncPending).toBe(false);
      }
    });

    it('marks an edited task as pending again', async () => {
      await TaskList.edit('Sync A');
      await TaskForm.fill({ title: 'Sync A editada' });
      await TaskForm.submit();
      await TaskList.toast();

      const task = await TaskList.findByTitle('Sync A editada');
      expect(task.syncPending).toBe(true);
    });

    it('re-syncs an edited task', async () => {
      expect(await TaskList.sync()).toBe('1 tarea sincronizada.');
      const task = await TaskList.findByTitle('Sync A editada');
      expect(task.synced).toBe(true);
      expect(task.syncPending).toBe(false);
    });
  });

  describe('Import', () => {
    it('imports 5 tasks from the API as already synced', async () => {
      const before = (await TaskList.all()).length;
      expect(await TaskList.importFromApi()).toBe('5 tareas importadas desde la API.');

      const tasks = await TaskList.all();
      expect(tasks.length).toBe(before + 5);
      const imported = await TaskList.findByTitle('delectus aut autem');
      expect(imported.synced).toBe(true);
      expect(imported.syncPending).toBe(false);
    });

    it('does not duplicate tasks on a second import', async () => {
      const before = (await TaskList.all()).length;
      expect(await TaskList.importFromApi()).toBe('No hay tareas nuevas para importar.');
      expect((await TaskList.all()).length).toBe(before);
    });

    it('labels imported tasks with their origin', async () => {
      const descriptions = await browser.execute(() =>
        Array.from(document.querySelectorAll('[data-testid="task-item"] p')).map((p) =>
          (p.textContent || '').trim(),
        ),
      );
      expect(descriptions.filter((d) => d === IMPORTED_DESCRIPTION).length).toBe(5);
    });
  });
});
