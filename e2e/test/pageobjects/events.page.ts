import { byTestId, tap, waitForPath } from '../helpers/ionic';
import { waitForVisible } from '../helpers/visibility';

/** Events tab (placeholder until the events CRUD exists) plus the shared bottom tab bar. */
class EventsPage {
  async waitForOpen(): Promise<void> {
    await waitForPath('/app/events');
    await waitForVisible(byTestId('events-page'));
  }

  async openProfileTab(): Promise<void> {
    await tap('tab-profile');
  }
}

export default new EventsPage();
