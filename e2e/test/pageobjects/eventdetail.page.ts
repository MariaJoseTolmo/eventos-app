import { byTestId, tap, waitForOverlayClosed } from '../helpers/ionic';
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
