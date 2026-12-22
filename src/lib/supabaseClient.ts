import { createClient } from '@supabase/supabase-js';

import { env } from '../config/env';

if (!env.supabaseUrl || !env.supabasePublishableKey) {
  console.warn('Supabase env vars are missing. Copy .env.example to .env and fill them in.');
}

export const supabase = createClient(env.supabaseUrl, env.supabasePublishableKey);
