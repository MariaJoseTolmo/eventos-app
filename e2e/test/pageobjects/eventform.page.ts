import { byTestId, dismissKeyboard, fillIonInput, fillIonTextarea, setIonDatetime, tap, textOf, waitForPath } from '../helpers/ionic';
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
    await dismissKeyboard();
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

  /** Taps "Usar mi ubicación". Permission dialogs (if any) are answered by the caller. */
  async useMyLocation(): Promise<void> {
    await dismissKeyboard();
    await tap('event-use-location');
  }

  async coordinates(): Promise<string> {
    return (await $(byTestId('event-coordinates'))).getText();
  }

  async locationStatus(): Promise<string> {
    return textOf('event-location-status');
  }

  /** Waits until the status region contains the text (progress messages replace each other). */
  async waitForLocationStatus(expected: RegExp, timeout = 30000): Promise<string> {
    let last = '';
    await browser.waitUntil(
      async () => {
        last = await this.locationStatus();
        return expected.test(last);
      },
      { timeout, timeoutMsg: `Location status never matched ${expected} (last: "${last}")` },
    );
    return last;
  }

  async locationError(): Promise<string> {
    const selector = byTestId('event-location-error');
    await waitForVisible(selector);
    return (await $(selector)).getText();
  }

  async locationValue(): Promise<string> {
    return (await $(`${byTestId('event-location')} input`)).getValue();
  }

  async isDisabled(testId: string): Promise<boolean> {
    return browser.execute(function (selector: string) {
      var el = document.querySelector(selector);
      return !!el && (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true');
    }, byTestId(testId));
  }

  async takePhoto(): Promise<void> {
    await dismissKeyboard();
    await tap('event-photo-camera');
  }

  async photoError(): Promise<string> {
    const selector = byTestId('event-photo-error');
    await waitForVisible(selector);
    return (await $(selector)).getText();
  }

  async photoStatus(): Promise<string> {
    return textOf('event-photo-status');
  }

  async hasPhotoPreview(): Promise<boolean> {
    return waitForVisible(byTestId('event-photo-preview'), { timeout: 20000 }).then(
      () => true,
      () => false,
    );
  }

  async waitForClosed(): Promise<void> {
    await waitForPath('/app/events');
  }
}

export default new EventFormPage();
