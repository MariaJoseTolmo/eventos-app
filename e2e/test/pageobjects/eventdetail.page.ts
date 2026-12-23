import { byTestId, tap, textOf, waitForOverlayClosed } from '../helpers/ionic';
import { clickWhenReady, waitForVisible } from '../helpers/visibility';

/** Event detail with edit and delete (confirmation alert lives outside the page). */
class EventDetailPage {
  async waitForOpen(): Promise<void> {
    await waitForVisible(byTestId('event-detail-title'));
  }

  async text(testId: 'title' | 'description' | 'location' | 'start' | 'end'): Promise<string> {
    const selector = byTestId(`event-detail-${testId}`);
    await waitForVisible(selector);
    return (await $(selector)).getText();
  }

  async coordinates(): Promise<string> {
    const selector = byTestId('event-detail-coordinates');
    await waitForVisible(selector);
    return (await $(selector)).getText();
  }

  async mapLinkHref(): Promise<string> {
    const selector = byTestId('event-detail-map-link');
    await waitForVisible(selector);
    return (await (await $(selector)).getAttribute('href')) ?? '';
  }

  async share(): Promise<void> {
    await tap('event-share');
  }

  async exportIcs(): Promise<void> {
    await tap('event-export-ics');
  }

  async status(): Promise<string> {
    return textOf('event-detail-status');
  }

  async waitForStatus(expected: RegExp, timeout = 20000): Promise<string> {
    let last = '';
    await browser.waitUntil(
      async () => {
        last = await this.status();
        return expected.test(last);
      },
      { timeout, timeoutMsg: `Detail status never matched ${expected} (last: "${last}")` },
    );
    return last;
  }

  async hasPhoto(): Promise<boolean> {
    return waitForVisible(byTestId('event-detail-photo'), { timeout: 20000 }).then(
      () => true,
      () => false,
    );
  }

  async edit(): Promise<void> {
    await tap('event-edit');
  }

  async delete(confirm: boolean): Promise<void> {
    await tap('event-delete');
    await clickWhenReady(`[data-testid="${confirm ? 'event-delete-confirm' : 'event-delete-cancel'}"]`);
    await waitForOverlayClosed('ion-alert');
  }

  async goBack(): Promise<void> {
    await clickWhenReady('.ion-page:not(.ion-page-hidden) ion-back-button');
  }
}

export default new EventDetailPage();
