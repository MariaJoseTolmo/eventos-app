#!/usr/bin/env node
/**
 * Cold-start benchmark of the installed debug app, measured on the emulator.
 *
 * Per run: force-stop -> `am start -W` (native launch time) -> attach to the WebView through the
 * Chrome DevTools Protocol -> read Navigation Timing, First Contentful Paint, Largest Contentful
 * Paint, long tasks (>50 ms, buffered) and the JavaScript transferred/evaluated.
 *
 * Usage: node scripts/perf-startup.mjs <label> [runs=7] [udid=emulator-5554]
 * Output: reports/perf/startup-<label>.json (also printed). Requires the app installed (debug build).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [label = 'run', runsArg = '7', udid = 'emulator-5554'] = process.argv.slice(2);
const RUNS = Number(runsArg);
const APP_ID = 'cl.ipss.eventos';
const PORT = 9223;
const ADB = path.join(process.env.ANDROID_HOME ?? `${process.env.HOME}/Library/Android/sdk`, 'platform-tools', 'adb');
const adb = (...args) => execFileSync(ADB, ['-s', udid, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const OUT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'reports', 'perf');

async function connect() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const pid = adb('shell', 'pidof', APP_ID).trim();
      const socket = adb('shell', 'cat', '/proc/net/unix').match(new RegExp(`webview_devtools_remote_${pid}\\b`));
      if (pid && socket) {
        adb('forward', `tcp:${PORT}`, `localabstract:${socket[0]}`);
        const targets = await (await fetch(`http://localhost:${PORT}/json/list`)).json();
        const page = targets.find((t) => t.type === 'page' && t.url.startsWith('https://localhost'));
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // not ready yet
    }
    await sleep(250);
  }
  throw new Error('WebView DevTools target not found');
}

async function inPage(wsUrl, fn) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  const result = await new Promise((resolve, reject) => {
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id !== 1) return;
      if (msg.error || msg.result?.exceptionDetails) reject(new Error(JSON.stringify(msg.error ?? msg.result.exceptionDetails).slice(0, 200)));
      else resolve(msg.result.result.value);
    };
    ws.send(
      JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression: `(${fn.toString()})()`, awaitPromise: true, returnByValue: true },
      }),
    );
  });
  ws.close();
  return result;
}

/** Runs inside the WebView. */
async function collect() {
  // Wait for the first screen (login form or events list) so late paints are included.
  const t0 = performance.now();
  while (!document.querySelector('[data-testid="login-page"], [data-testid="events-page"]') && performance.now() - t0 < 15000) {
    await new Promise((r) => setTimeout(r, 50));
  }
  const readyAt = performance.now();
  await new Promise((r) => setTimeout(r, 1500)); // let paint and long-task entries settle
  const nav = performance.getEntriesByType('navigation')[0];
  const fcp = performance.getEntriesByName('first-contentful-paint')[0];
  const lcp = await new Promise((resolve) => {
    let last = null;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) last = e.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    setTimeout(() => resolve(last), 200);
  });
  const longTasks = await new Promise((resolve) => {
    const seen = [];
    try {
      new PerformanceObserver((list) => seen.push(...list.getEntries().map((e) => e.duration))).observe({
        type: 'longtask',
        buffered: true,
      });
    } catch {
      resolve(null);
    }
    setTimeout(() => resolve(seen), 200);
  });
  const scripts = performance.getEntriesByType('resource').filter((r) => r.name.endsWith('.js'));
  return {
    firstScreenMs: Math.round(readyAt),
    domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
    loadEventMs: Math.round(nav.loadEventEnd),
    fcpMs: fcp ? Math.round(fcp.startTime) : null,
    lcpMs: lcp ? Math.round(lcp) : null,
    longTaskCount: longTasks ? longTasks.length : null,
    longTaskTotalMs: longTasks ? Math.round(longTasks.reduce((a, b) => a + b, 0)) : null,
    scriptRequests: scripts.length,
    scriptBytes: scripts.reduce((a, r) => a + (r.decodedBodySize || 0), 0),
    jsHeapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1e6).toFixed(1) : null,
  };
}

const runs = [];
for (let i = 0; i < RUNS + 1; i++) {
  adb('shell', 'am', 'force-stop', APP_ID);
  await sleep(1500);
  const out = adb('shell', 'am', 'start', '-W', '-n', `${APP_ID}/.MainActivity`);
  const totalTime = Number(/TotalTime:\s*(\d+)/.exec(out)?.[1]);
  // The page may still be navigating when the socket opens: retry the evaluation a few times.
  let metrics;
  for (let attempt = 0; ; attempt++) {
    try {
      metrics = await inPage(await connect(), collect);
      break;
    } catch (error) {
      if (attempt >= 5) throw error;
      await sleep(700);
    }
  }
  const row = { nativeLaunchMs: totalTime, ...metrics };
  // The first run only warms the file cache and JIT: it is reported but not counted.
  console.log(i === 0 ? 'warm-up' : `run ${i}`, JSON.stringify(row));
  if (i > 0) runs.push(row);
}

const summary = { label, udid, runs: RUNS, median: {} };
for (const key of Object.keys(runs[0])) {
  const values = runs.map((r) => r[key]).filter((v) => typeof v === 'number');
  if (values.length) summary.median[key] = median(values);
}
summary.samples = runs;
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(path.join(OUT_DIR, `startup-${label}.json`), JSON.stringify(summary, null, 2));
console.log('median', JSON.stringify(summary.median));
