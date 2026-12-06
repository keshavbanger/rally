'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { getCachedAccessToken, useAuth } from '@/lib/auth/AuthProvider';

/**
 * Client-side auth gate that avoids flashing "Checking your session..."
 * whenever a user/cached token or auth cookie already exists.
 */
export default function RequireAuth({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, accessToken, loading: authLoading } = useAuth();
  const redirectedRef = useRef(false);

  const hasSessionCookie =
    typeof document !== 'undefined' && /sb-[a-z0-9-]+-auth-token/i.test(document.cookie);
  const hasOptimisticSession = Boolean(
    user || accessToken || getCachedAccessToken() || hasSessionCookie
  );

  useEffect(() => {
    if (!authLoading && !user && !getCachedAccessToken() && !redirectedRef.current) {
      redirectedRef.current = true;
      const redirect = typeof window !== 'undefined' ? window.location.pathname : '/dashboard';
      router.replace(`/login?redirect=${encodeURIComponent(redirect)}`);
    }
  }, [authLoading, user, router]);

  if (!hasOptimisticSession && (authLoading || (!user && typeof window !== 'undefined'))) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin" />
        <p className="text-sm">Checking your session…</p>
      </div>
    );
  }

  return <>{children}</>;
}
