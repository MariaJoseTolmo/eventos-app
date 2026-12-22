/**
 * Helpers for driving Ionic components inside the WebView.
 *
 * Ionic keeps previously visited pages in the DOM (hidden with `ion-page-hidden`),
 * so selectors are scoped to the visible page to avoid matching stale elements.
 */

import { clickWhenReady, waitForClickable } from './visibility';

const VISIBLE_PAGE = '.ion-page:not(.ion-page-hidden)';

/** Scopes any CSS selector to the visible page. */
export const inVisiblePage = (css: string): string => `${VISIBLE_PAGE} ${css}`;

/** Selector for an element with the given data-testid inside the visible page. */
export const byTestId = (testId: string): string => inVisiblePage(`[data-testid="${testId}"]`);

/** Types into an ion-input. Writes into its native <input> so `ionInput` fires. */
export async function fillIonInput(testId: string, value: string): Promise<void> {
  const selector = `${byTestId(testId)} input`;
  // Wait until it can be tapped, not just seen: during Ionic page transitions an input
  // is already visible but Chrome rejects clear()/typing as "not interactable"
  // (observed on Android 14 / Chrome 113).
  await waitForClickable(selector);
  const input = await $(selector);
  await input.clearValue();
  await input.setValue(value);
}

/** Taps an element of the visible page once a user could tap it. */
export async function tap(testId: string): Promise<void> {
  await clickWhenReady(byTestId(testId));
}

/** Waits until the router reaches the given path (e.g. "/home"). */
export async function waitForPath(path: string, timeout = 15000): Promise<void> {
  await browser.waitUntil(
    async () => (await browser.execute(() => window.location.pathname)) === path,
    { timeout, timeoutMsg: `Expected route ${path}` },
  );
}

/**
 * Returns the message of a presented ion-toast.
 * The message lives in the toast's shadow DOM, so it is read from the
 * component's `message` property once the overlay is visible.
 */
export async function getToastMessage(testId: string, timeout = 10000): Promise<string> {
  let message = '';
  await browser.waitUntil(
    async () => {
      message = await browser.execute((id: string) => {
        const toast = document.querySelector(`ion-toast[data-testid="${id}"]`) as
          | (HTMLElement & { message?: string })
          | null;
        if (!toast || toast.classList.contains('overlay-hidden')) return '';
        return toast.message || '';
      }, testId);
      return message.length > 0;
    },
    { timeout, timeoutMsg: `Toast ${testId} was not presented` },
  );

  // Wait for the toast to close so the next assertion cannot read a stale message.
  await browser.waitUntil(
    async () =>
      browser.execute((id: string) => {
        const toast = document.querySelector(`ion-toast[data-testid="${id}"]`);
        return !toast || toast.classList.contains('overlay-hidden');
      }, testId),
    { timeout, timeoutMsg: `Toast ${testId} did not close` },
  );
  return message;
}

/**
 * Waits until no overlay of the given tag is presented.
 * Inline Ionic overlays (isOpen prop) stay in the DOM and are hidden with
 * `overlay-hidden`, so "element gone" is the wrong condition.
 */
export async function waitForOverlayClosed(tag: string, timeout = 10000): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (t: string) =>
          Array.from(document.querySelectorAll(t)).every((el) =>
            el.classList.contains('overlay-hidden'),
          ),
        tag,
      ),
    { timeout, timeoutMsg: `${tag} is still presented` },
  );
}

/** Navigates inside the SPA without reloading native state. */
export async function goTo(path: string): Promise<void> {
  await browser.execute((p: string) => {
    window.history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}
