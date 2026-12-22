import { byTestId, tap, waitForPath } from '../helpers/ionic';
import { waitForVisible } from '../helpers/visibility';

export interface ListedEvent {
  id: string;
  title: string;
}

/** Events tab (list) plus the shared bottom tab bar. */
class EventsPage {
  async waitForOpen(): Promise<void> {
    await waitForPath('/app/events');
    await waitForVisible(byTestId('events-page'));
  }

  async openProfileTab(): Promise<void> {
    await tap('tab-profile');
  }

  async openNewEventForm(): Promise<void> {
    await tap('events-add-fab');
  }

  /** Waits for the empty state (list loaded and no events). */
  async waitForEmpty(): Promise<void> {
    await waitForVisible(byTestId('events-empty'), { timeout: 20000 });
  }

  /** Every event row currently rendered in the visible page. */
  async items(): Promise<ListedEvent[]> {
    return browser.execute(function () {
      var rows = document.querySelectorAll(
        '.ion-page:not(.ion-page-hidden) ion-item[data-testid^="event-item-"]',
      );
      return Array.prototype.map.call(rows, function (row: Element) {
        var title = row.querySelector('h2');
        return {
          id: (row.getAttribute('data-testid') || '').replace('event-item-', ''),
          title: title && title.textContent ? title.textContent.trim() : '',
        };
      }) as ListedEvent[];
    });
  }

  async titles(): Promise<string[]> {
    return (await this.items()).map((item) => item.title);
  }

  async waitForEvent(title: string, timeout = 20000): Promise<ListedEvent> {
    let found: ListedEvent | undefined;
    await browser.waitUntil(
      async () => {
        found = (await this.items()).find((item) => item.title === title);
        return Boolean(found);
      },
      { timeout, timeoutMsg: `Event "${title}" not found in the list` },
    );
    return found as ListedEvent;
  }

  async waitForEventGone(title: string, timeout = 20000): Promise<void> {
    await browser.waitUntil(async () => !(await this.titles()).includes(title), {
      timeout,
      timeoutMsg: `Event "${title}" is still in the list`,
    });
  }

  async openEvent(title: string): Promise<void> {
    const { id } = await this.waitForEvent(title);
    await tap(`event-item-${id}`);
  }

  async waitForOfflineBanner(visible: boolean): Promise<void> {
    await waitForVisible(byTestId('events-offline-banner'), { reverse: !visible, timeout: 30000 });
  }

  /** Text of the pending-sync badge, or null when it is not rendered. */
  async pendingBadge(): Promise<string | null> {
    return browser.execute(function () {
      var badge = document.querySelector(
        '.ion-page:not(.ion-page-hidden) [data-testid="events-pending-badge"]',
      );
      return badge && badge.textContent ? badge.textContent.trim() : null;
    });
  }

  async waitForPendingBadge(expected: string | null, timeout = 20000): Promise<void> {
    await browser.waitUntil(async () => (await this.pendingBadge()) === expected, {
      timeout,
      timeoutMsg: `Pending badge never became ${JSON.stringify(expected)} (last: ${JSON.stringify(await this.pendingBadge())})`,
    });
  }
}

export default new EventsPage();
