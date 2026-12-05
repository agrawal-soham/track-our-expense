'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { UserProfile } from '@/types';
import { User, Session } from '@supabase/supabase-js';

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    username: string,
    upiId?: string
  ) => Promise<{ error?: string }>;
  updateUpiId: (upiId: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const loadedProfileUserIdRef = useRef<string | null>(null);

  const fetchProfile = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (!error && data) {
        loadedProfileUserIdRef.current = userId;
        setProfile(data);
      }
    } catch (err) {
      console.error('Error fetching profile:', err);
    }
  };

  useEffect(() => {
    // Initial session check
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id).finally(() => setLoading(false));
      } else {
        loadedProfileUserIdRef.current = null;
        setLoading(false);
      }
    });

    // Listen to auth changes (avoid redundant profile fetches on token refresh / initial duplicate)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        if (
          event !== 'TOKEN_REFRESHED' &&
          (loadedProfileUserIdRef.current !== session.user.id || event === 'USER_UPDATED')
        ) {
          await fetchProfile(session.user.id);
        }
      } else {
        loadedProfileUserIdRef.current = null;
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      return { error: error.message };
    }
    return {};
  };

  const signUp = async (
    email: string,
    password: string,
    fullName: string,
    username: string,
    upiId?: string
  ) => {
    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanUpi = upiId?.trim() || '';

    // Check if username is already taken in public.profiles
    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', cleanUsername)
      .single();

    if (existing) {
      return { error: `User ID @${cleanUsername} is already taken. Please choose another.` };
    }

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: fullName.trim(),
          username: cleanUsername,
          ...(cleanUpi ? { upi_id: cleanUpi } : {}),
        },
      },
    });

    if (error) {
      return { error: error.message };
    }

    if (data.user) {
      // Ensure profile exists in profiles table (fallback gracefully if upi_id column missing)
      const upsertPayload: Record<string, any> = {
        id: data.user.id,
        username: cleanUsername,
        full_name: fullName.trim(),
        email: email.trim(),
      };
      if (cleanUpi) {
        upsertPayload.upi_id = cleanUpi;
      }
      const { error: upsertErr } = await supabase.from('profiles').upsert(upsertPayload);
      if (upsertErr && cleanUpi) {
        await supabase.from('profiles').upsert({
          id: data.user.id,
          username: cleanUsername,
          full_name: fullName.trim(),
          email: email.trim(),
        });
      }
      await fetchProfile(data.user.id);
    }

    return {};
  };

  const updateUpiId = async (upiId: string) => {
    if (!user) return { error: 'Not signed in' };
    const cleanUpi = upiId.trim();
    if (cleanUpi && !/^[\w.\-]{2,}@[a-zA-Z0-9.\-]{2,}$/.test(cleanUpi)) {
      return { error: 'Enter a valid UPI ID (e.g. name@okicici or 9876543210@ybl)' };
    }

    const { error } = await supabase
      .from('profiles')
      .update({ upi_id: cleanUpi || null })
      .eq('id', user.id);

    if (error) {
      if (error.message?.includes('upi_id')) {
        return { error: 'Please run the upi_id SQL column migration in Supabase first.' };
      }
      return { error: error.message };
    }

    await fetchProfile(user.id);
    return {};
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setSession(null);
  };

  const refreshProfile = async () => {
    if (user) {
      await fetchProfile(user.id);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session,
        loading,
        signIn,
        signUp,
        updateUpiId,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
