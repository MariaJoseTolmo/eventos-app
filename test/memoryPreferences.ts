// In-memory stand-in for @capacitor/preferences, shared by the Jest suites that touch the local cache.
// Plain functions (not jest.fn) so jest.resetAllMocks() in a suite cannot wipe the implementation.
const store = new Map<string, string>();

export const Preferences = {
  get: async ({ key }: { key: string }): Promise<{ value: string | null }> => ({
    value: store.has(key) ? (store.get(key) as string) : null,
  }),
  set: async ({ key, value }: { key: string; value: string }): Promise<void> => {
    store.set(key, value);
  },
  remove: async ({ key }: { key: string }): Promise<void> => {
    store.delete(key);
  },
};

export const resetPreferences = (): void => store.clear();

export const rawPreferences = (): Map<string, string> => store;
