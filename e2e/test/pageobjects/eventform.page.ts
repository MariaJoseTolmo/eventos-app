import { byTestId, fillIonInput, fillIonTextarea, setIonDatetime, tap, waitForPath } from '../helpers/ionic';
import { waitForVisible } from '../helpers/visibility';

export interface EventFormData {
  title?: string;
  description?: string;
  location?: string;
  /** Local date-times without offset, e.g. "2030-06-15T10:00:00". */
  start?: string;
  end?: string;
}

/** Create / edit event form. */
class EventFormPage {
  async waitForOpen(): Promise<void> {
    await waitForVisible(byTestId('event-form-page'));
    await waitForVisible(byTestId('event-title'));
  }

  async fill(data: EventFormData): Promise<void> {
    if (data.title !== undefined) await fillIonInput('event-title', data.title);
    if (data.description !== undefined) await fillIonTextarea('event-description', data.description);
    if (data.location !== undefined) await fillIonInput('event-location', data.location);
    if (data.start !== undefined) await setIonDatetime('event-start', data.start);
    if (data.end !== undefined) await setIonDatetime('event-end', data.end);
  }

  async save(): Promise<void> {
    await tap('event-save');
  }

  /** Current value of the title input (to check the edit form was prefilled). */
  async titleValue(): Promise<string> {
    return (await $(`${byTestId('event-title')} input`)).getValue();
  }

  async fieldError(field: 'title' | 'start' | 'end'): Promise<string> {
    const selector = byTestId(`event-${field}-error`);
    await waitForVisible(selector);
    return (await $(selector)).getText();
  }

  async waitForClosed(): Promise<void> {
    await waitForPath('/app/events');
  }
}

export default new EventFormPage();
