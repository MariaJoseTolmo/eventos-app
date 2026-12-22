import { supabase } from './supabaseClient';

describe('supabaseClient', () => {
  it('creates a client from the (mocked) env config', () => {
    expect(supabase).toBeDefined();
    expect(typeof supabase.auth.getSession).toBe('function');
  });
});
