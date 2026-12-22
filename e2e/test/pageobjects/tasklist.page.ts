import { getToastMessage, inVisiblePage, tap, waitForOverlayClosed } from '../helpers/ionic';
import TaskForm from './taskform.page';
import { clickWhenReady } from '../helpers/visibility';

export type TaskFilter = 'all' | 'pending' | 'completed';

export interface TaskSnapshot {
  id: number;
  title: string;
  status: string;
  hasPhoto: boolean;
  photo: { format: string; width: number; height: number } | null;
  location: string | null;
  syncPending: boolean;
  synced: boolean;
}

/** Task list on the home page. Tasks are located by title, then addressed by id. */
class TaskListPage {
  async openAddForm(): Promise<void> {
    await tap('home-add-task');
  }

  /** Reads every visible task as plain data, so assertions stay readable. */
  async all(): Promise<TaskSnapshot[]> {
    return browser.execute(() => {
      const items = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.ion-page:not(.ion-page-hidden) [data-testid="task-item"]',
        ),
      );
      return items.map((item) => {
        const text = (id: string) => {
          const el = item.querySelector(`[data-testid="${id}"]`);
          return el && el.textContent !== null ? el.textContent.trim() : null;
        };
        const img = item.querySelector<HTMLImageElement>('[data-testid="task-photo"]');
        return {
          id: Number(item.dataset.taskId),
          title: text('task-title') || '',
          status: text('task-status') || '',
          hasPhoto: Boolean(img),
          photo: img
            ? {
                format: img.src.slice(5, img.src.indexOf(';')),
                width: img.naturalWidth,
                height: img.naturalHeight,
              }
            : null,
          location: text('task-location'),
          syncPending: Boolean(item.querySelector('[data-testid="task-sync-pending"]')),
          synced: Boolean(item.querySelector('[data-testid="task-synced"]')),
        };
      });
    });
  }

  async findByTitle(title: string, timeout = 15000): Promise<TaskSnapshot> {
    let found: TaskSnapshot | undefined;
    await browser.waitUntil(
      async () => {
        found = (await this.all()).find((t) => t.title === title);
        return Boolean(found);
      },
      { timeout, timeoutMsg: `Task "${title}" not found in the list` },
    );
    return found as TaskSnapshot;
  }

  async exists(title: string): Promise<boolean> {
    return (await this.all()).some((t) => t.title === title);
  }

  private async itemAction(title: string, testId: string): Promise<void> {
    const { id } = await this.findByTitle(title);
    await clickWhenReady(
      inVisiblePage(`[data-testid="task-item"][data-task-id="${id}"] [data-testid="${testId}"]`),
    );
  }

  async toggleComplete(title: string): Promise<void> {
    await this.itemAction(title, 'task-checkbox');
  }

  async edit(title: string): Promise<void> {
    await this.itemAction(title, 'task-edit');
  }

  /** Opens the delete confirmation and answers it. The alert lives outside the page. */
  async delete(title: string, confirm: boolean): Promise<void> {
    await this.itemAction(title, 'task-delete');
    await clickWhenReady(`[data-testid="${confirm ? 'delete-confirm' : 'delete-cancel'}"]`);
    await waitForOverlayClosed('ion-alert');
  }

  async filter(filter: TaskFilter): Promise<void> {
    await tap(`filter-${filter}`);
    await browser.pause(300); // segment change re-renders the list
  }

  async sync(): Promise<string> {
    await tap('home-sync');
    return this.toast();
  }

  async importFromApi(): Promise<string> {
    await tap('home-import');
    return this.toast();
  }

  /** Creates a task without peripherals and waits for the success toast. */
  async quickAdd(title: string): Promise<void> {
    await this.openAddForm();
    await TaskForm.fill({ title });
    await TaskForm.submit();
    const message = await this.toast();
    if (message !== 'Tarea agregada correctamente.') {
      throw new Error(`Unexpected toast after creating "${title}": ${message}`);
    }
  }

  toast(): Promise<string> {
    return getToastMessage('home-toast');
  }
}

export default new TaskListPage();
