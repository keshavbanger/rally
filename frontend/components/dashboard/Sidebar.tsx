'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ChevronDown,
  Clock,
  Flag,
  Home,
  LogOut,
  Map,
  Navigation,
  Settings,
  User,
  Users,
  X,
} from 'lucide-react';
import { useGroup } from '@/hooks/useGroup';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useGlobalRally } from './GlobalRallyContext';

const SOLO_NAV = [
  { label: 'Home', href: '/dashboard', icon: Home },
  { label: 'Activities', href: '/dashboard/activities', icon: Clock },
  { label: 'Account', href: '/dashboard/settings', icon: User },
] as const;

const RALLY_PRIMARY_NAV = [
  { label: 'Home', href: '/dashboard', icon: Home },
  { label: 'Live Trip', href: '/dashboard/trip', icon: Navigation },
  { label: 'Route', href: '/dashboard/route', icon: Map },
  { label: 'Members', href: '/dashboard/members', icon: Users },
] as const;

const RALLY_SECONDARY_NAV = [
  { label: 'Activities', href: '/dashboard/activities', icon: Clock },
  { label: 'Account', href: '/dashboard/settings', icon: User },
] as const;

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { group } = useGroup();
  const { user, signOut } = useAuth();
  const { actionMode, busy, openModal } = useGlobalRally();
  const me = group?.members.find((m) => m.isCurrentUser);
  const [profileOpen, setProfileOpen] = useState(false);

  const hasActiveRally = Boolean(
    group &&
      group.id &&
      group.id !== 'preview' &&
      group.tripStatus !== 'COMPLETED' &&
      group.tripStatus !== 'CANCELLED'
  );

  const actualName =
    me?.name || user?.user_metadata?.full_name || user?.user_metadata?.name || 'User';
  const actualEmail = user?.email || '';

  const handleLogout = async () => {
    await signOut();
    router.push('/login');
  };

  const renderNavLink = (item: { label: string; href: string; icon: any }) => {
    const active =
      item.href === '/dashboard/activities'
        ? pathname.startsWith('/dashboard/activities') || pathname.startsWith('/dashboard/history')
        : pathname === item.href;
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
          active
            ? 'bg-white/[0.08] text-white font-semibold border border-white/[0.08]'
            : 'text-zinc-400 hover:text-white hover:bg-white/[0.04] font-medium border border-transparent'
        }`}
      >
        <span className="flex items-center gap-3">
          <Icon className="w-4 h-4 shrink-0" />
          <span>{item.label}</span>
        </span>
      </Link>
    );
  };

  return (
    <aside className="hidden md:flex flex-col w-64 shrink-0 h-[100dvh] sticky top-0 border-r border-white/[0.08] bg-[#09090b] text-white z-40">
      <Link href="/dashboard" className="flex items-center px-5 h-16 border-b border-white/[0.08]">
        <img
          src="/assets/new-rally-logo-transparent.png"
          alt="RALLY"
          className="h-7 w-auto object-contain opacity-95 hover:opacity-100 transition-opacity"
        />
      </Link>

      <nav className="flex-1 px-3 py-5 space-y-4 overflow-y-auto">
        {hasActiveRally ? (
          <>
            <div className="space-y-1">
              <p className="px-3.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Active Convoy
              </p>
              {RALLY_PRIMARY_NAV.map(renderNavLink)}
            </div>
            <div className="pt-3 border-t border-white/[0.08] space-y-1">
              <p className="px-3.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Personal
              </p>
              {RALLY_SECONDARY_NAV.map(renderNavLink)}
            </div>
          </>
        ) : (
          <div className="space-y-1">{SOLO_NAV.map(renderNavLink)}</div>
        )}
      </nav>

      {hasActiveRally && actionMode && group && (
        <div className="px-3 pb-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#121215] p-3 space-y-2.5">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                {actionMode === 'end_trip'
                  ? 'Active Rally'
                  : actionMode === 'cancel_rally'
                    ? 'Planned Rally'
                    : 'Joined Rally'}
              </p>
              <p className="text-xs font-semibold text-white truncate">{group.name}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => openModal(actionMode)}
              className={`w-full min-h-[38px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${
                actionMode === 'end_trip'
                  ? 'bg-[#EF4444] hover:bg-red-500 text-white'
                  : actionMode === 'cancel_rally'
                    ? 'bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300'
                    : 'bg-red-950/30 hover:bg-red-950/50 border border-red-500/30 text-[#EF4444]'
              }`}
            >
              {actionMode === 'end_trip' && <Flag className="w-3.5 h-3.5 shrink-0" />}
              {actionMode === 'cancel_rally' && <X className="w-3.5 h-3.5 shrink-0" />}
              {actionMode === 'leave_rally' && <LogOut className="w-3.5 h-3.5 shrink-0" />}
              <span>
                {actionMode === 'end_trip'
                  ? 'End Trip'
                  : actionMode === 'cancel_rally'
                    ? 'Cancel Rally'
                    : 'Leave Rally'}
              </span>
            </button>
          </div>
        </div>
      )}

      <div className="p-3 border-t border-white/[0.08] relative">
        {profileOpen && (
          <div className="absolute bottom-full left-3 right-3 mb-2 rounded-xl bg-[#121215] border border-white/[0.08] p-1.5 shadow-2xl space-y-0.5">
            <Link
              href="/dashboard/settings"
              onClick={() => setProfileOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Account &amp; Preferences</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#EF4444] hover:bg-red-500/10 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setProfileOpen((v) => !v)}
          className="w-full flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-white/[0.05] transition-colors text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-xs font-semibold text-white shrink-0">
              {actualName ? actualName.charAt(0).toUpperCase() : 'U'}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{actualName}</p>
              <p className="text-[11px] text-zinc-500 truncate">{actualEmail}</p>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform ${
              profileOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>
    </aside>
  );
}
