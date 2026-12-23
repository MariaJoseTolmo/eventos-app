#!/usr/bin/env node
/**
 * Periodic WCAG audit in a REAL browser (axe-core 4 injected into every screen of the production build).
 * Unlike the jest-axe unit tests (jsdom), this also checks what only exists in a browser: Ionic's
 * shadow DOM, real colour contrast, focus order and the viewport meta tag.
 *
 * Usage:  npm run build && npx vite preview --port 4173 &   then   npm run audit:a11y
 * Env:    AUDIT_URL (default http://localhost:4173), CHROME_PATH (default: Google Chrome on macOS)
 *         AUDIT_DARK=1 to audit with prefers-color-scheme: dark
 * Output: reports/a11y/audit-<light|dark>.json and a table on stdout. Exit code 1 if any violation.
 * A throwaway user is registered through the UI (needs the Supabase variables of the build).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import puppeteer from 'puppeteer-core';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = process.env.AUDIT_URL ?? 'http://localhost:4173';
const DARK = process.env.AUDIT_DARK === '1';
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: DARK ? 'dark' : 'light' }]);

const results = [];
async function audit(name) {
  await new Promise((r) => setTimeout(r, 1200)); // let Ionic finish its page transition
  await page.evaluate(axeSource);
  const report = await page.evaluate(
    (tags) => window.axe.run(document, { runOnly: { type: 'tag', values: tags } }),
    TAGS,
  );
  const violations = report.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
    detail: v.nodes[0]?.any?.[0]?.message ?? v.nodes[0]?.failureSummary ?? '',
    count: v.nodes.length,
  }));
  results.push({ screen: name, url: page.url().replace(BASE, ''), passes: report.passes.length, violations });
  console.log(`${name.padEnd(22)} passes=${String(report.passes.length).padEnd(3)} violations=${violations.length}`);
  for (const v of violations)
    console.log(
      `   - [${v.impact}] ${v.id} (${v.count}): ${v.help}  e.g. ${v.nodes[0]}${v.detail ? ` -> ${v.detail}` : ''}`,
    );
}

const fill = async (selector, value) => {
  await page.waitForSelector(selector, { visible: true });
  await page.click(selector);
  await page.type(selector, value);
};
const tap = async (selector) => {
  await page.waitForSelector(selector, { visible: true });
  await page.click(selector);
};

await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
await audit('login');

await tap('[data-testid="login-go-register"]');
await page.waitForSelector('[data-testid="register-page"]');
await audit('register');

const email = `a11y.${Date.now()}@example.com`;
await fill('[data-testid="register-name"] input', 'Auditoria A11y');
await fill('[data-testid="register-email"] input', email);
await fill('[data-testid="register-password"] input', 'Secret123');
await fill('[data-testid="register-confirm"] input', 'Secret123');
await tap('[data-testid="register-submit"]');
await page.waitForSelector('[data-testid="events-page"]', { visible: true, timeout: 20000 });
await audit('events (empty)');

await tap('[data-testid="events-add-fab"]');
await page.waitForSelector('[data-testid="event-form-page"] [data-testid="event-title"] input', { visible: true });
await audit('event form');

await fill('[data-testid="event-title"] input', 'Evento de auditoría');
await tap('[data-testid="event-save"]');
await page.waitForSelector('[data-testid^="event-item-"]', { visible: true, timeout: 20000 });
await audit('events (with item)');

await tap('[data-testid^="event-item-"]');
await page.waitForSelector('[data-testid="event-detail-page"]', { visible: true });
await audit('event detail');

await page.goto(`${BASE}/app/profile`, { waitUntil: 'networkidle0' });
await page.waitForSelector('[data-testid="profile-save"]', { visible: true, timeout: 20000 });
await audit('profile');

await browser.close();

mkdirSync('reports/a11y', { recursive: true });
const out = `reports/a11y/audit-${DARK ? 'dark' : 'light'}.json`;
writeFileSync(out, JSON.stringify({ base: BASE, scheme: DARK ? 'dark' : 'light', tags: TAGS, results }, null, 2));
const total = results.reduce((n, r) => n + r.violations.length, 0);
console.log(`\n${total} violation type(s) across ${results.length} screens. Report: ${out}`);
process.exit(total ? 1 : 0);
