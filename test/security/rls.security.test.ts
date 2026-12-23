/**
 * Security integration tests against the REAL Supabase project (not mocks).
 * They verify that Row Level Security and Storage policies isolate users:
 *   - user B cannot read, update or delete user A's events, profile or images
 *   - the anonymous (publishable) key cannot read anything
 *   - user B cannot write rows or objects on behalf of user A
 *
 * Run with `npm run test:security`. Needs .env with VITE_SUPABASE_URL and
 * VITE_SUPABASE_PUBLISHABLE_KEY. Two throwaway users are created per run; their rows and
 * images are removed at the end. Auth users themselves cannot be deleted with the publishable
 * key (that needs the service role, which must never ship with the app), so they remain as
 * "security-test.*@example.com" accounts.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Jest's sandbox hides process.loadEnvFile, so read .env by hand. Real environment variables win (CI).
try {
  for (const line of readFileSync(path.resolve(__dirname, '../../.env'), 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
} catch {
  // No .env file: variables may come from the environment.
}

const url = process.env.VITE_SUPABASE_URL ?? '';
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
const BUCKET = 'event-images';
const PASSWORD = 'Secret123-Security';

const newClient = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

interface TestUser {
  client: SupabaseClient;
  id: string;
}

async function createUser(label: string): Promise<TestUser> {
  const client = newClient();
  const email = `security-test.${label}.${Date.now()}.${randomUUID().slice(0, 8)}@example.com`;
  const { data, error } = await client.auth.signUp({ email, password: PASSWORD });
  if (error || !data.user || !data.session) {
    throw new Error(`Could not create test user (is e-mail confirmation disabled?): ${error?.message}`);
  }
  return { client, id: data.user.id };
}

let userA: TestUser;
let userB: TestUser;
let anon: SupabaseClient;
const eventId = randomUUID();
const imagePath = () => `${userA.id}/${eventId}.jpg`;
const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);

beforeAll(async () => {
  expect(url).toMatch(/^https:\/\//);
  expect(key.length).toBeGreaterThan(10);
  anon = newClient();
  userA = await createUser('a');
  userB = await createUser('b');

  const inserted = await userA.client.from('events').insert({
    id: eventId,
    title: 'Evento privado de A',
    starts_at: new Date(Date.now() + 86_400_000).toISOString(),
    image_url: imagePath(),
  });
  expect(inserted.error).toBeNull();
  const upload = await userA.client.storage.from(BUCKET).upload(imagePath(), jpegBytes, { contentType: 'image/jpeg' });
  expect(upload.error).toBeNull();
}, 60_000);

afterAll(async () => {
  // Best effort: every statement runs as its owner, the only identity RLS allows to delete.
  if (userA) {
    await userA.client.storage.from(BUCKET).remove([imagePath()]);
    await userA.client.from('events').delete().eq('user_id', userA.id);
    await userA.client.from('profiles').delete().eq('id', userA.id);
    await userA.client.auth.signOut();
  }
  if (userB) {
    await userB.client.from('events').delete().eq('user_id', userB.id);
    await userB.client.from('profiles').delete().eq('id', userB.id);
    await userB.client.auth.signOut();
  }
}, 60_000);

describe('Row Level Security: events', () => {
  it('the owner can read their own event (control)', async () => {
    const { data, error } = await userA.client.from('events').select('id').eq('id', eventId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  it("user B cannot read user A's event by id", async () => {
    const { data, error } = await userB.client.from('events').select('*').eq('id', eventId);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("user B's full listing never contains user A rows", async () => {
    const { data } = await userB.client.from('events').select('id, user_id');
    expect((data ?? []).every((row) => row.user_id === userB.id)).toBe(true);
  });

  it("user B cannot update user A's event (0 rows affected, title unchanged)", async () => {
    const { data } = await userB.client.from('events').update({ title: 'Hackeado' }).eq('id', eventId).select();
    expect(data ?? []).toEqual([]);
    const { data: still } = await userA.client.from('events').select('title').eq('id', eventId).single();
    expect(still?.title).toBe('Evento privado de A');
  });

  it("user B cannot delete user A's event", async () => {
    const { data } = await userB.client.from('events').delete().eq('id', eventId).select();
    expect(data ?? []).toEqual([]);
    const { data: still } = await userA.client.from('events').select('id').eq('id', eventId);
    expect(still).toHaveLength(1);
  });

  it('user B cannot insert an event owned by user A (policy violation)', async () => {
    const { error } = await userB.client.from('events').insert({
      user_id: userA.id,
      title: 'Evento falso',
      starts_at: new Date().toISOString(),
    });
    expect(error).not.toBeNull();
  });

  it('user B cannot hand over their event to user A by changing user_id', async () => {
    const own = randomUUID();
    const created = await userB.client
      .from('events')
      .insert({ id: own, title: 'De B', starts_at: new Date().toISOString() });
    expect(created.error).toBeNull();
    const { error, data } = await userB.client.from('events').update({ user_id: userA.id }).eq('id', own).select();
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });

  it('the anonymous key cannot read events', async () => {
    const { data, error } = await anon.from('events').select('*');
    // RLS answers either an empty list or a permission error; both mean "no data".
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });

  it('the anonymous key cannot insert events', async () => {
    const { error } = await anon.from('events').insert({ title: 'Anon', starts_at: new Date().toISOString() });
    expect(error).not.toBeNull();
  });
});

describe('Row Level Security: profiles', () => {
  it('each user sees only their own profile', async () => {
    const { data } = await userB.client.from('profiles').select('id');
    expect(data).toEqual([{ id: userB.id }]);
  });

  it("user B cannot read user A's profile by id", async () => {
    const { data } = await userB.client.from('profiles').select('*').eq('id', userA.id);
    expect(data).toEqual([]);
  });

  it("user B cannot update user A's profile", async () => {
    const { data } = await userB.client
      .from('profiles')
      .update({ display_name: 'Hackeado' })
      .eq('id', userA.id)
      .select();
    expect(data ?? []).toEqual([]);
    const { data: still } = await userA.client.from('profiles').select('display_name').eq('id', userA.id).single();
    expect(still?.display_name).not.toBe('Hackeado');
  });

  it("user B cannot delete user A's profile", async () => {
    await userB.client.from('profiles').delete().eq('id', userA.id);
    const { data } = await userA.client.from('profiles').select('id').eq('id', userA.id);
    expect(data).toHaveLength(1);
  });

  it('the anonymous key cannot read profiles', async () => {
    const { data, error } = await anon.from('profiles').select('*');
    expect(error !== null || (data ?? []).length === 0).toBe(true);
  });
});

describe('Storage policies: event-images bucket', () => {
  it('the owner can create a signed URL for their image (control)', async () => {
    const { data, error } = await userA.client.storage.from(BUCKET).createSignedUrl(imagePath(), 60);
    expect(error).toBeNull();
    expect(data?.signedUrl).toContain('token=');
  });

  it("user B cannot sign or download user A's image", async () => {
    const signed = await userB.client.storage.from(BUCKET).createSignedUrl(imagePath(), 60);
    expect(signed.error).not.toBeNull();
    const download = await userB.client.storage.from(BUCKET).download(imagePath());
    expect(download.error).not.toBeNull();
  });

  it("user B cannot list user A's folder", async () => {
    const { data } = await userB.client.storage.from(BUCKET).list(userA.id);
    expect(data ?? []).toEqual([]);
  });

  it("user B cannot upload into user A's folder", async () => {
    const { error } = await userB.client.storage
      .from(BUCKET)
      .upload(`${userA.id}/intruso.jpg`, jpegBytes, { contentType: 'image/jpeg' });
    expect(error).not.toBeNull();
  });

  it("user B cannot overwrite or delete user A's image", async () => {
    const overwrite = await userB.client.storage
      .from(BUCKET)
      .update(imagePath(), jpegBytes, { contentType: 'image/jpeg' });
    expect(overwrite.error).not.toBeNull();
    await userB.client.storage.from(BUCKET).remove([imagePath()]);
    const stillThere = await userA.client.storage.from(BUCKET).download(imagePath());
    expect(stillThere.error).toBeNull();
  });

  it('the anonymous key cannot read or list the bucket, and the bucket is not public', async () => {
    const signed = await anon.storage.from(BUCKET).createSignedUrl(imagePath(), 60);
    expect(signed.error).not.toBeNull();
    const list = await anon.storage.from(BUCKET).list(userA.id);
    expect(list.data ?? []).toEqual([]);
    // A private bucket answers 400/404 on the public endpoint instead of serving the file.
    const response = await fetch(`${url}/storage/v1/object/public/${BUCKET}/${imagePath()}`);
    expect(response.ok).toBe(false);
  });
});

describe('Session handling', () => {
  it('a tampered access token is rejected', async () => {
    const { data } = await userA.client.auth.getSession();
    const token = data.session?.access_token ?? '';
    const tampered = `${token.slice(0, -4)}AAAA`;
    const response = await fetch(`${url}/rest/v1/events?select=id`, {
      headers: { apikey: key, Authorization: `Bearer ${tampered}` },
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
  });

  it('a wrong password does not authenticate and gives a generic error', async () => {
    const { data } = await userA.client.auth.getUser();
    const { data: attempt, error } = await newClient().auth.signInWithPassword({
      email: data.user?.email ?? '',
      password: 'WrongPassword-1',
    });
    expect(attempt.session).toBeNull();
    expect(error?.message).toMatch(/invalid login credentials/i);
  });
});
