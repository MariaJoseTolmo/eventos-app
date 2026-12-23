import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useState } from 'react';

import * as authService from '../services/authService';
import { discardLocalData } from '../services/eventsRepository';
import { cancelAllReminders } from '../services/reminderService';

import { AuthContext, type AuthContextValue } from './authContextDef';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    // Subscribe first so no event between getSession() and subscribing is lost.
    const unsubscribe = authService.onAuthStateChange((next) => {
      if (!active) return;
      setSession(next);
      setLoading(false);
    });

    authService
      .getSession()
      .then((current) => {
        if (active) setSession(current);
      })
      .catch(() => {
        if (active) setSession(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    await authService.signUp(email, password, displayName);
  }, []);
  const signIn = useCallback(async (email: string, password: string) => {
    await authService.signIn(email, password);
  }, []);
  const signOut = useCallback(async () => {
    const userId = session?.user.id;
    await authService.signOut();
    // Privacy on shared devices: the previous user's reminders must not fire and their cached
    // events must not stay readable. Failures here must not undo the sign-out.
    await Promise.allSettled([cancelAllReminders(), userId ? discardLocalData(userId) : Promise.resolve(false)]);
  }, [session]);

  const value = useMemo<AuthContextValue>(
    () => ({ session, user: session?.user ?? null, loading, signUp, signIn, signOut }),
    [session, loading, signUp, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
