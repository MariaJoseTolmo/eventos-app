/**
 * Visibility and clickability checks for elements inside the WebView.
 *
 * Why this exists: WebdriverIO 10 implements isDisplayed / waitForDisplayed /
 * waitForClickable / toBeDisplayed in WebViews by injecting a script that uses
 * optional chaining (`?.`). Older Android WebViews (Android 10 ships Chrome 74,
 * optional chaining needs Chrome 80+) reject it with "SyntaxError: Unexpected token .".
 *
 * The functions passed to browser.execute below run on the device, so they are
 * written without `?.`, `??` or other post-ES2017 syntax.
 * Native contexts are not affected: there WebdriverIO asks UiAutomator2 directly.
 */

export interface WaitOptions {
  timeout?: number;
  /** Wait for the opposite condition (not visible). */
  reverse?: boolean;
}

/** Runs on the device. Returns whether the element is rendered and visible. */
function checkVisible(selector: string): boolean {
  const el = document.querySelector(selector) as HTMLElement | null;
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
  }
  return true;
}

/**
 * Runs on the device. Returns whether a user could tap the element now:
 * visible, enabled, centre inside the viewport and not covered by another element
 * (e.g. a modal or menu that is still animating, or a toast on top of it).
 */
function checkClickable(selector: string): boolean {
  const el = document.querySelector(selector) as (HTMLElement & { disabled?: boolean }) | null;
  if (!el) return false;
  if (el.disabled === true || el.hasAttribute('disabled')) return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;

  el.scrollIntoView({ block: 'center', inline: 'center' });

  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
  }

  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false;

  // Shadow DOM content is retargeted to its host, so a hit on the element itself
  // or on any of its light-DOM children counts as "not covered".
  const hit = document.elementFromPoint(x, y);
  return hit !== null && (hit === el || el.contains(hit));
}

export async function isVisible(selector: string): Promise<boolean> {
  return browser.execute(checkVisible, selector);
}

export async function isClickable(selector: string): Promise<boolean> {
  return browser.execute(checkClickable, selector);
}

export async function waitForVisible(
  selector: string,
  { timeout = 15000, reverse = false }: WaitOptions = {},
): Promise<void> {
  await browser.waitUntil(async () => (await isVisible(selector)) !== reverse, {
    timeout,
    timeoutMsg: `${selector} ${reverse ? 'still visible' : 'not visible'} after ${timeout}ms`,
  });
}

export async function waitForClickable(selector: string, timeout = 15000): Promise<void> {
  await browser.waitUntil(() => isClickable(selector), {
    timeout,
    timeoutMsg: `${selector} not clickable after ${timeout}ms`,
  });
}

/** Waits until the element can be tapped, then taps it through WebDriver. */
export async function clickWhenReady(selector: string, timeout = 15000): Promise<void> {
  await waitForClickable(selector, timeout);
  await (await $(selector)).click();
}
