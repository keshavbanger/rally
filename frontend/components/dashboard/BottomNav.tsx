'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Navigation, Users, Bell, Clock, User } from 'lucide-react';
import { useGroup } from '@/hooks/useGroup';

const TABS = [
  { label: 'Route', href: '/dashboard', matchPaths: ['/dashboard', '/dashboard/route', '/dashboard/trip'], icon: Navigation },
  { label: 'Members', href: '/dashboard/members', matchPaths: ['/dashboard/members'], icon: Users },
  { label: 'Alerts', href: '/dashboard/alerts', matchPaths: ['/dashboard/alerts'], icon: Bell },
  { label: 'History', href: '/dashboard/history', matchPaths: ['/dashboard/history'], icon: Clock },
  { label: 'Profile', href: '/dashboard/settings', matchPaths: ['/dashboard/settings'], icon: User },
] as const;

export default function BottomNav() {
  const pathname = usePathname();
  const { group } = useGroup();
  const hasUnreadAlerts = Boolean(
    group?.alerts?.some((a) => !a.isRead && a.status === 'active')
  );

  return (
    <nav
      aria-label="Mobile dashboard navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-black/85 backdrop-blur-xl border-t border-white/[0.08] px-2 py-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]"
    >
      <div className="grid grid-cols-5 items-center">
        {TABS.map((tab) => {
          const active = tab.matchPaths.some((p) =>
            p === '/dashboard/history' ? pathname.startsWith(p) : pathname === p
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
              <div className="relative">
                <Icon className="w-5 h-5" />
                {tab.label === 'Alerts' && hasUnreadAlerts && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#EF4444]" />
                )}
              </div>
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
