import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { generateId, loadDemoDb, saveDemoDb } from '../lib/demoStore';
import { useLiveSync } from '../hooks/useLiveSync';
import type { Profile } from '../types/database';

const DEMO_SESSION_KEY = 'crimsonstay_demo_session_uid';

interface AuthContextValue {
  user: Profile | null;
  loading: boolean;
  isDemoMode: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
  }) => Promise<{ requiresEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSupabaseProfile = async (authUser: {
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
    created_at?: string;
  }): Promise<Profile> => {
    const fallbackProfile: Profile = {
      id: authUser.id,
      full_name:
        (typeof authUser.user_metadata?.full_name === 'string' &&
          authUser.user_metadata.full_name.trim()) ||
        (authUser.email ? authUser.email.split('@')[0] : 'Resident'),
      email: authUser.email ?? '',
      phone:
        typeof authUser.user_metadata?.phone === 'string'
          ? authUser.user_metadata.phone
          : null,
      role: 'tenant',
      created_at: authUser.created_at ?? new Date().toISOString(),
    };

    if (!supabase) return fallbackProfile;

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (error) {
      console.error('[CrimsonStay] Failed to read public.profiles:', error.message);
      return fallbackProfile;
    }

    if (data) {
      return data as Profile;
    }

    // Profile row missing in public.profiles — attempt safe self-heal insert
    const { data: inserted } = await supabase
      .from('profiles')
      .insert({
        id: fallbackProfile.id,
        full_name: fallbackProfile.full_name,
        email: fallbackProfile.email,
        phone: fallbackProfile.phone,
        role: 'tenant',
      })
      .select('*')
      .maybeSingle();

    return (inserted as Profile | null) ?? fallbackProfile;
  };

  useEffect(() => {
    let active = true;

    async function init() {
      if (isSupabaseConfigured && supabase) {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user && active) {
          const profile = await loadSupabaseProfile(session.user);
          if (active) setUser(profile);
        }
        if (active) setLoading(false);

        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
          if (session?.user) {
            const authUser = session.user;
            // Defer PostgREST query outside Supabase Auth lock callback
            setTimeout(() => {
              loadSupabaseProfile(authUser).then((profile) => {
                if (active) setUser(profile);
              });
            }, 0);
          } else {
            if (active) setUser(null);
          }
        });

        return () => {
          active = false;
          subscription.unsubscribe();
        };
      } else {
        // Local storage session restoration
        const savedUid = localStorage.getItem(DEMO_SESSION_KEY);
        if (savedUid) {
          const db = loadDemoDb();
          const found = db.profiles.find((p) => p.id === savedUid) ?? null;
          if (active) setUser(found);
        }
        if (active) setLoading(false);
        return () => {
          active = false;
        };
      }
    }

    const cleanupPromise = init();
    return () => {
      active = false;
      cleanupPromise.then((fn) => fn && fn());
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) throw new Error(error.message);
      if (data.user) {
        const profile = await loadSupabaseProfile(data.user);
        setUser(profile);
      }
      return;
    }

    // Demo Mode login
    const db = loadDemoDb();
    const expectedPw = db.passwords[cleanEmail];
    const profile = db.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
    if (!profile || !expectedPw || expectedPw !== password) {
      throw new Error('Invalid email or password. Please check your credentials and try again.');
    }
    localStorage.setItem(DEMO_SESSION_KEY, profile.id);
    setUser(profile);
  };

  const signUp = async (input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
  }) => {
    const cleanEmail = input.email.trim().toLowerCase();
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: input.password,
        options: {
          data: {
            full_name: input.fullName.trim(),
            phone: input.phone.trim(),
          },
        },
      });
      if (error) throw new Error(error.message);
      if (data.user && data.session) {
        // Wait briefly for handle_new_user() trigger if needed
        await new Promise((r) => setTimeout(r, 300));
        const profile = await loadSupabaseProfile(data.user);
        setUser(profile);
        return { requiresEmailConfirmation: false };
      }
      return { requiresEmailConfirmation: true };
    }

    // Local fallback signup
    const db = loadDemoDb();
    if (db.profiles.some((p) => p.email.toLowerCase() === cleanEmail)) {
      throw new Error('An account with this email already exists.');
    }
    const newProfile: Profile = {
      id: generateId('usr'),
      full_name: input.fullName.trim(),
      email: cleanEmail,
      phone: input.phone.trim() || null,
      role: 'tenant',
      created_at: new Date().toISOString(),
    };
    db.profiles.push(newProfile);
    db.passwords[cleanEmail] = input.password;
    saveDemoDb(db);
    localStorage.setItem(DEMO_SESSION_KEY, newProfile.id);
    setUser(newProfile);
    return { requiresEmailConfirmation: false };
  };

  const signOut = async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    localStorage.removeItem(DEMO_SESSION_KEY);
    setUser(null);
  };

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      if (data) {
        setUser((prev) => (JSON.stringify(prev) === JSON.stringify(data) ? prev : (data as Profile)));
      }
    } else {
      const db = loadDemoDb();
      const found = db.profiles.find((p) => p.id === user.id);
      if (found) {
        setUser((prev) => (JSON.stringify(prev) === JSON.stringify(found) ? prev : found));
      }
    }
  }, [user]);

  // Keep user profile (name, phone, avatar, role) synced across devices logged into the same account
  useLiveSync({
    enabled: Boolean(user),
    tables: ['profiles'],
    onSync: refreshProfile,
    intervalMs: 12000,
  });

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isDemoMode: !isSupabaseConfigured,
        signIn,
        signUp,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
