// Single place that reads Vite env vars, so tests can swap it out (import.meta is not valid in Jest).
export const env = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL as string,
  supabasePublishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string,
};
