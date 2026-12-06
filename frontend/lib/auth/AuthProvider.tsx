'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase/client';
import { sanitizeEmail } from '@/lib/validation';
import { settingsService } from '@/lib/mock/settingsService';
import { rallyGroupService } from '@/lib/realtime/RallyGroupService';

/** Discriminated outcome for signUpWithPassword so the UI can react
 * precisely to each scenario without guessing. */
export type SignUpOutcome =
  | { status: 'confirm_email' }           // New user; Supabase sent a confirmation email
  | { status: 'session_ready' }           // Email-confirm OFF; user is already signed in
  | { status: 'duplicate'; error: string }// Already registered (Supabase error path)
  | { status: 'error'; error: string };   // Any other error (network, weak password, etc.)

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  /** True until the very first session check (localStorage restore)
   * completes — consumers use this to avoid flashing a "logged out" UI
   * before Supabase has had a chance to restore an existing session. */
  loading: boolean;
  accessToken: string | null;
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>;
  signUpWithPassword: (email: string, password: string, fullName?: string) => Promise<SignUpOutcome>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

let memoryAccessToken: string | null = null;

function hasBrowserSessionCookie(): boolean {
  if (typeof document === 'undefined') return false;
  return /sb-[a-z0-9-]+-auth-token/i.test(document.cookie);
}

/**
 * Synchronous 0ms token getter backed by an in-memory cache synced via
 * onAuthStateChange and signInWithPassword/signOut.
 */
export function getCachedAccessToken(): string | null {
  return memoryAccessToken;
}

export function setCachedAccessToken(token: string | null): void {
  memoryAccessToken = token;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return !hasBrowserSessionCookie();
    }
    return false;
  });

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      memoryAccessToken = data.session?.access_token ?? null;
      setSession(data.session);
      setLoading(false);
      if (data.session) {
        settingsService.syncWithBackend().catch(() => {});
        rallyGroupService.ensureInitialized();
      }
    });

    // Fires on sign-in, sign-out, AND every automatic token refresh — keeps
    // both React context and memoryAccessToken synchronized in 0ms.
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!active) return;
      memoryAccessToken = newSession?.access_token ?? null;
      setSession(newSession);
      setLoading(false);
      if (newSession) {
        settingsService.syncWithBackend().catch(() => {});
        rallyGroupService.ensureInitialized();
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const signInWithPassword = useCallback(async (rawEmail: string, password: string) => {
    const email = sanitizeEmail(rawEmail);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    // Update context state directly from the response rather than waiting
    // on onAuthStateChange above — supabase-js dispatches that listener via
    // a deferred setTimeout(0), so a caller that awaits this and then
    // immediately navigates (see app/(auth)/login/page.tsx) can otherwise
    // land on a protected page before the listener ever fires, and
    // RequireAuth bounces them straight back to /login having seen a
    // stale null session.
    if (!error) {
      memoryAccessToken = data.session?.access_token ?? null;
      setSession(data.session);
      settingsService.syncWithBackend().catch(() => {});
      rallyGroupService.ensureInitialized();
      return { error: null };
    }
    // Anti-enumeration: never expose whether the account exists or is unconfirmed
    const msg = (error.message ?? '').toLowerCase();
    if (msg.includes('rate limit') || msg.includes('too many')) {
      return { error: 'Too many login attempts. Please wait a moment and try again.' };
    }
    if (msg.includes('network') || msg.includes('fetch') || msg.includes('failed to fetch')) {
      return { error: 'Could not reach the server. Check your connection and try again.' };
    }
    return { error: 'Invalid email or password.' };
  }, []);

  const signUpWithPassword = useCallback(async (rawEmail: string, password: string, fullName?: string): Promise<SignUpOutcome> => {
    const email = sanitizeEmail(rawEmail);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: fullName ? { data: { full_name: fullName } } : undefined,
    });

    if (error) {
      // Supabase GoTrue returns HTTP 422 for BOTH duplicate emails AND validation
      // rejections (e.g., invalid email format like "123@123", weak password).
      // Only treat as 'duplicate' when the message or error code explicitly
      // indicates an already-registered user.
      const msg = error.message ?? '';
      const lower = msg.toLowerCase();
      const errCode = (error as { code?: string }).code ?? '';
      const isDuplicate =
        errCode === 'user_already_exists' ||
        lower.includes('already registered') ||
        lower.includes('already been registered') ||
        lower.includes('user already exists') ||
        (error.status === 422 && lower.includes('already'));
      return isDuplicate
        ? { status: 'duplicate', error: msg }
        : { status: 'error', error: msg };
    }

    // When email-confirm is ON and the address is already registered, GoTrue
    // returns HTTP 200 with a synthetic user whose `identities` array is empty
    // (no real identity was created). Treat this the same as a new user waiting
    // for confirmation — don't leak that the address exists.
    const identities = data.user?.identities ?? [];
    if (data.session) {
      // Email-confirm is OFF; user is immediately signed in.
      memoryAccessToken = data.session.access_token;
      setSession(data.session);
      return { status: 'session_ready' };
    }
    // Either a genuine new user or an existing user with email-confirm on.
    // Both cases: tell the user to check their inbox.
    if (identities.length === 0 && !data.session) {
      // Existing user with email-confirm on — GoTrue sent a "sign in" link,
      // not a confirmation link. Safe to show the same "check your email"
      // message (does not confirm or deny the address was already registered).
    }
    return { status: 'confirm_email' };
  }, []);

  const signOut = useCallback(async () => {
    memoryAccessToken = null;
    try {
      await rallyGroupService.teardown();
    } catch {
      // non-blocking
    }
    await supabase.auth.signOut();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      accessToken: session?.access_token ?? null,
      signInWithPassword,
      signUpWithPassword,
      signOut,
    }),
    [session, loading, signInWithPassword, signUpWithPassword, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>.');
  return ctx;
}

/** Returns a stable getter the WebSocket client / anything outside React
 * render can call for the CURRENT token on demand, without re-rendering
 * every time it changes. */
export async function getCurrentAccessToken(): Promise<string | null> {
  if (memoryAccessToken) return memoryAccessToken;
  const { data } = await supabase.auth.getSession();
  memoryAccessToken = data.session?.access_token ?? null;
  return memoryAccessToken;
}
