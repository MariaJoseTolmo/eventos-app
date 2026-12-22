#!/usr/bin/env node
/**
 * Storage performance benchmark for photos saved as base64 in Capacitor Preferences.
 *
 * Connects to the app WebView through the Chrome DevTools Protocol (the same channel
 * Chrome DevTools uses), runs the benchmark inside the app with the real Preferences
 * plugin, and records native memory and on-device file size with adb.
 *
 * Usage: node scripts/perf-storage.mjs <label> <photoBase64Bytes> [taskCounts] [udid]
 *   label              name for the result file (e.g. "before", "after")
 *   photoBase64Bytes   size of one photo as base64 text (e.g. 4000000 for a 12 MP photo)
 *   taskCounts         comma-separated task counts to measure (default 0,1,5,10,20)
 *
 * Requires: emulator running, debug build of the app open (WebView debugging enabled).
 * Output: reports/perf/storage-<label>.json
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [label = 'run', photoBytesArg = '4000000', countsArg = '0,1,5,10,20', udid = 'emulator-5554'] =
  process.argv.slice(2);
const PHOTO_BYTES = Number(photoBytesArg);
const TASK_COUNTS = countsArg.split(',').map(Number);
const RUNS = 3;
const APP_ID = 'cl.ipss.eventos';
const PORT = 9222;

const ADB = path.join(process.env.ANDROID_HOME ?? `${process.env.HOME}/Library/Android/sdk`, 'platform-tools', 'adb');
const adb = (...args) => execFileSync(ADB, ['-s', udid, ...args], { encoding: 'utf8' });
const OUT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'reports', 'perf');

/** Forwards the app WebView DevTools socket to localhost:PORT. */
function forwardDevTools() {
  const pid = adb('shell', 'pidof', APP_ID).trim();
  if (!pid) throw new Error(`${APP_ID} is not running`);
  const sockets = adb('shell', 'cat', '/proc/net/unix');
  const socket = sockets.match(new RegExp(`webview_devtools_remote_${pid}\\b`));
  if (!socket) throw new Error(`DevTools socket for pid ${pid} not found (is it a debug build?)`);
  adb('forward', `tcp:${PORT}`, `localabstract:${socket[0]}`);
  return pid;
}

/** Minimal Chrome DevTools Protocol client over Node's built-in WebSocket. */
async function connectCdp() {
  const targets = await (await fetch(`http://localhost:${PORT}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page' && t.url.startsWith('https://localhost'));
  if (!page) throw new Error('App page not found among DevTools targets');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 1;
  let closed = false;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id).resolve(msg);
      pending.delete(msg.id);
    }
  };
  // If the app process dies (e.g. OutOfMemoryError) the socket closes: fail loudly
  // instead of leaving the promise pending and exiting silently.
  ws.onclose = () => {
    closed = true;
    for (const { reject } of pending.values()) {
      reject(new Error('WebView connection closed — the app process died (check logcat for OutOfMemoryError)'));
    }
    pending.clear();
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      // A request sent after the app died would never get an answer: fail at once.
      if (closed) return reject(new Error('WebView connection already closed'));
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  return { send, close: () => ws.close() };
}

/** Runs `fn(args)` inside the app page and returns its result. */
async function evaluate(cdp, fn, args) {
  const res = await cdp.send('Runtime.evaluate', {
    expression: `(${fn.toString()})(${JSON.stringify(args)})`,
    awaitPromise: true,
    returnByValue: true,
    timeout: 120000,
  });
  if (res.error || res.result?.exceptionDetails) {
    throw new Error(JSON.stringify(res.error ?? res.result.exceptionDetails).slice(0, 300));
  }
  return res.result.result.value;
}

/** Executed on the device: stores and reloads N tasks with photos via Preferences. */
async function benchmarkInPage({ count, photoBytes, runs }) {
  const Preferences = window.Capacitor.Plugins.Preferences;
  const key = 'perf_bench';
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(photoBytes);
  const tasks = Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    title: `Tarea ${i + 1}`,
    description: 'benchmark',
    completed: false,
    imageBase64: photo,
    syncPending: true,
  }));
  const median = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];

  const save = [];
  const load = [];
  let payloadChars = 0;
  for (let r = 0; r < runs; r++) {
    let t = performance.now();
    const json = JSON.stringify(tasks);
    await Preferences.set({ key, value: json });
    save.push(performance.now() - t);
    payloadChars = json.length;

    t = performance.now();
    const { value } = await Preferences.get({ key });
    JSON.parse(value);
    load.push(performance.now() - t);
  }
  return {
    count,
    payloadMB: +(payloadChars / 1e6).toFixed(2),
    saveMs: Math.round(median(save)),
    loadMs: Math.round(median(load)),
    jsHeapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1e6).toFixed(1) : null,
  };
}

function nativeMemoryMB() {
  const out = adb('shell', 'dumpsys', 'meminfo', APP_ID);
  const total = out.match(/TOTAL PSS:\s+(\d+)/) ?? out.match(/TOTAL\s+(\d+)/);
  return total ? +(Number(total[1]) / 1024).toFixed(1) : null;
}

function prefsFileMB() {
  try {
    const out = adb('shell', 'run-as', APP_ID, 'ls', '-l', 'shared_prefs/CapacitorStorage.xml');
    const size = Number(out.trim().split(/\s+/)[4]);
    return +(size / 1e6).toFixed(2);
  } catch {
    return null;
  }
}

async function main() {
  forwardDevTools();
  const cdp = await connectCdp();
  const results = [];
  console.log(`Benchmark "${label}" — photo = ${(PHOTO_BYTES / 1e6).toFixed(2)} MB base64`);
  console.log('tasks | payload MB | save ms | load ms | JS heap MB | native PSS MB | prefs file MB');

  for (const count of TASK_COUNTS) {
    let row;
    try {
      row = await evaluate(cdp, benchmarkInPage, { count, photoBytes: PHOTO_BYTES, runs: RUNS });
      row.nativePssMB = nativeMemoryMB();
      row.prefsFileMB = prefsFileMB();
    } catch (err) {
      row = { count, error: String(err.message ?? err) };
    }
    results.push(row);
    console.log(
      row.error
        ? `${count} | ERROR: ${row.error}`
        : `${count} | ${row.payloadMB} | ${row.saveMs} | ${row.loadMs} | ${row.jsHeapMB} | ${row.nativePssMB} | ${row.prefsFileMB}`,
    );
    if (row.error) break;
  }

  // Save first: a crash is a result too, and the cleanup below may fail if the app died.
  mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `storage-${label}.json`);
  const crashed = results.some((r) => r.error);
  writeFileSync(
    file,
    JSON.stringify({ label, photoBase64Bytes: PHOTO_BYTES, runs: RUNS, crashed, results }, null, 2),
  );
  console.log(`Saved ${file}`);

  // Leave no benchmark data behind (only possible while the app is alive).
  try {
    await evaluate(cdp, () => window.Capacitor.Plugins.Preferences.remove({ key: 'perf_bench' }), {});
  } catch {
    console.warn(
      'Could not remove benchmark data (app not running). Relaunch the app and remove the "perf_bench" key.',
    );
  }
  cdp.close();
  try {
    adb('forward', '--remove', `tcp:${PORT}`);
  } catch {
    // forward already gone
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
