import { byTestId, fillIonInput, tap } from '../helpers/ionic';
import { isVisible, waitForVisible } from '../helpers/visibility';

export interface TaskFormData {
  title: string;
  description?: string;
  withPhoto?: boolean;
  withLocation?: boolean;
}

/** The task form, rendered inside the "add" or "edit" modal. */
class TaskFormPage {
  async waitForOpen(): Promise<void> {
    await waitForVisible(byTestId('task-title-input'));
  }

  async fill({ title, description, withPhoto, withLocation }: TaskFormData): Promise<void> {
    await this.waitForOpen();
    await fillIonInput('task-title-input', title);
    if (description !== undefined) await fillIonInput('task-description-input', description);
    if (withPhoto) await tap('task-photo-toggle');
    if (withLocation) await tap('task-location-toggle');
  }

  async submit(): Promise<void> {
    await tap('task-submit');
  }

  async titleError(): Promise<string> {
    await waitForVisible(byTestId('task-title-error'));
    return (await $(byTestId('task-title-error'))).getText();
  }

  /** Current text of the title field (read from the native <input>). */
  async titleValue(): Promise<string> {
    return (await $(`${byTestId('task-title-input')} input`)).getValue();
  }

  async isOpen(): Promise<boolean> {
    return isVisible(byTestId('task-title-input'));
  }

  /** Closes the "add task" modal and waits until it is gone. */
  async close(): Promise<void> {
    await tap('add-modal-close');
    await (await $(byTestId('task-title-input'))).waitForExist({ reverse: true });
  }
}

export default new TaskFormPage();
