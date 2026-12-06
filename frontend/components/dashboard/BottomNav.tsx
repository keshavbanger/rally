'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Clock,
  Flag,
  Home,
  LogOut,
  Map,
  Navigation,
  User,
  Users,
  X,
} from 'lucide-react';
import { useGroup } from '@/hooks/useGroup';
import { useGlobalRally } from './GlobalRallyContext';

const SOLO_TABS = [
  { label: 'Home', href: '/dashboard', matchPaths: ['/dashboard'], icon: Home },
  {
    label: 'Activities',
    href: '/dashboard/activities',
    matchPaths: ['/dashboard/activities', '/dashboard/history'],
    icon: Clock,
  },
  {
    label: 'Account',
    href: '/dashboard/settings',
    matchPaths: ['/dashboard/settings'],
    icon: User,
  },
] as const;

const RALLY_TABS = [
  { label: 'Home', href: '/dashboard', matchPaths: ['/dashboard'], icon: Home },
  { label: 'Live Trip', href: '/dashboard/trip', matchPaths: ['/dashboard/trip'], icon: Navigation },
  { label: 'Route', href: '/dashboard/route', matchPaths: ['/dashboard/route'], icon: Map },
  { label: 'Members', href: '/dashboard/members', matchPaths: ['/dashboard/members'], icon: Users },
] as const;

export default function BottomNav() {
  const pathname = usePathname();
  const { group } = useGroup();
  const { actionMode, busy, openModal } = useGlobalRally();

  const hasActiveRally = Boolean(
    group &&
      group.id &&
      group.id !== 'preview' &&
      group.tripStatus !== 'COMPLETED' &&
      group.tripStatus !== 'CANCELLED'
  );

  const tabs = hasActiveRally ? RALLY_TABS : SOLO_TABS;
  const showMobileRallyBar = Boolean(
    hasActiveRally && actionMode && group && pathname !== '/dashboard/trip'
  );

  return (
    <nav
      aria-label="Mobile dashboard navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-black/90 backdrop-blur-xl border-t border-white/[0.08] pb-[calc(env(safe-area-inset-bottom)+0.5rem)]"
    >
      {showMobileRallyBar && actionMode && group && (
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-white/[0.08] bg-[#121215]/95">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500">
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
            className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-60 ${
              actionMode === 'end_trip'
                ? 'bg-[#EF4444] hover:bg-red-500 text-white'
                : actionMode === 'cancel_rally'
                  ? 'bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300'
                  : 'bg-red-950/30 hover:bg-red-950/50 border border-red-500/30 text-[#EF4444]'
            }`}
          >
            {actionMode === 'end_trip' && <Flag className="w-3.5 h-3.5" />}
            {actionMode === 'cancel_rally' && <X className="w-3.5 h-3.5" />}
            {actionMode === 'leave_rally' && <LogOut className="w-3.5 h-3.5" />}
            <span>
              {actionMode === 'end_trip'
                ? 'End Trip'
                : actionMode === 'cancel_rally'
                  ? 'Cancel Rally'
                  : 'Leave Rally'}
            </span>
          </button>
        </div>
      )}

      <div
        className={`grid items-center px-2 pt-2 ${
          hasActiveRally ? 'grid-cols-4' : 'grid-cols-3'
        }`}
      >
        {tabs.map((tab) => {
          const active = tab.matchPaths.some((p) =>
            p === '/dashboard' ? pathname === p : pathname.startsWith(p)
          );
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={
                active
                  ? 'text-white flex flex-col items-center gap-1 text-[10px] font-semibold min-h-[44px] justify-center'
                  : 'text-zinc-500 hover:text-zinc-300 flex flex-col items-center gap-1 text-[10px] font-medium min-h-[44px] justify-center transition-colors'
              }
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
              <span
                className={`w-1 h-1 rounded-full ${
                  active ? 'bg-white' : 'bg-transparent'
                }`}
              />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
