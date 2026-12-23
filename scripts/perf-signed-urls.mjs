#!/usr/bin/env node
/**
 * Measures the cost of signing the images of an events list against the real Supabase project:
 * N parallel createSignedUrl calls (old behaviour, one per row) vs one createSignedUrls call (new).
 * Usage: node scripts/perf-signed-urls.mjs [images=10] [rounds=7]   (needs .env). Cleans up after itself.
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

for (const line of readFileSync('.env', 'utf8').split('\n')) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}
const [imagesArg = '10', roundsArg = '7'] = process.argv.slice(2);
const N = Number(imagesArg);
const ROUNDS = Number(roundsArg);
const client = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false },
});
const median = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const { data: auth, error } = await client.auth.signUp({
  email: `perf.${Date.now()}@example.com`,
  password: 'Secret123-Perf',
});
if (error || !auth.session) throw error ?? new Error('no session');
const uid = auth.user.id;
const bucket = client.storage.from('event-images');
const paths = Array.from({ length: N }, (_, i) => `${uid}/perf-${i}.jpg`);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
await Promise.all(paths.map((p) => bucket.upload(p, jpeg, { contentType: 'image/jpeg' })));

const perRow = [];
const batched = [];
for (let r = 0; r < ROUNDS + 1; r++) {
  let t = performance.now();
  await Promise.all(paths.map((p) => bucket.createSignedUrl(p, 3600)));
  const a = performance.now() - t;
  t = performance.now();
  await bucket.createSignedUrls(paths, 3600);
  const b = performance.now() - t;
  if (r > 0) {
    perRow.push(a);
    batched.push(b);
  }
}
await bucket.remove(paths);
await client.from('profiles').delete().eq('id', uid);

const out = {
  images: N,
  rounds: ROUNDS,
  perRowParallel: { requests: N, medianMs: Math.round(median(perRow)), samples: perRow.map(Math.round) },
  batched: { requests: 1, medianMs: Math.round(median(batched)), samples: batched.map(Math.round) },
};
console.log(JSON.stringify(out, null, 2));
