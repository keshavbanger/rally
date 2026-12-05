'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { groupService } from '@/lib/group/groupService';
import { friendlyErrorMessage } from '@/lib/api/errors';
import RequireAuth from '@/components/dashboard/RequireAuth';

type Status = 'idle' | 'loading' | 'invalid' | 'success';

export default function JoinGroupPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || status === 'loading') return;

    setStatus('loading');
    try {
      await groupService.joinGroup(code);
      setStatus('success');
      setTimeout(() => router.push('/dashboard'), 900);
    } catch (err) {
      setStatus('invalid');
      setError(friendlyErrorMessage(err));
    }
  };

  return (
    <RequireAuth>
      <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center px-6 py-12 relative overflow-hidden">
      <div className="w-full max-w-sm relative z-10">
        <Link href="/" className="inline-flex items-center mb-8">
          <img
            src="/assets/new-rally-logo-transparent.png"
            alt="RALLY"
            className="h-7.5 w-auto object-contain opacity-90 hover:opacity-100 transition-opacity"
          />
        </Link>

        {status === 'success' ? (
          <div className="text-center space-y-4 py-6">
            <div className="w-14 h-14 rounded-full bg-[#10B981]/10 border border-[#10B981]/30 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7 text-[#10B981]" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-white">You&apos;re in</h1>
              <p className="text-sm text-zinc-400 mt-1">Taking you to your dashboard…</p>
            </div>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-semibold text-white mb-2">Join a Rally</h1>
            <p className="text-sm text-zinc-400 mb-8">Enter the code shared by your group leader.</p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <input
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase());
                    if (status === 'invalid') setStatus('idle');
                  }}
                  placeholder="RALLY-X7K92"
                  autoComplete="off"
                  autoCapitalize="characters"
                  disabled={status === 'loading'}
                  className={`w-full bg-[#121215] border rounded-2xl px-5 py-5 text-center text-2xl font-mono font-bold tracking-[0.15em] text-white placeholder:text-zinc-600 focus:outline-none transition-colors ${
                    status === 'invalid'
                      ? 'border-[#EF4444]/60 focus:border-[#EF4444]'
                      : 'border-white/[0.08] focus:border-[#0EA5E9]'
                  }`}
                />
                {status === 'invalid' && (
                  <p className="flex items-center gap-1.5 text-xs text-[#EF4444] mt-2 px-1">
                    <XCircle className="w-3.5 h-3.5 shrink-0" /> {error}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={status === 'loading' || !code.trim()}
                className="w-full py-3.5 rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {status === 'loading' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Verifying…
                  </>
                ) : (
                  <>
                    Join Rally <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="text-center mt-8 space-y-3">
              <p className="text-sm text-zinc-400">
                <Link href="/create-group" className="font-semibold text-[#0EA5E9] hover:underline">
                  Create a new Rally instead
                </Link>
              </p>
              <p className="text-sm">
                <Link href="/dashboard" className="font-semibold text-zinc-400 hover:text-white transition-colors">
                  Return to Dashboard
                </Link>
              </p>
            </div>
          </>
        )}
      </div>
    </div>
    </RequireAuth>
  );
}
