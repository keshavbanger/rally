'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Sidebar from '@/components/dashboard/Sidebar';
import BottomNav from '@/components/dashboard/BottomNav';
import RequireAuth from '@/components/dashboard/RequireAuth';
import { useGroup } from '@/hooks/useGroup';
import { locationStore } from '@/lib/geo/locationStore';

function DashboardLocationLifecycle() {
  const { group } = useGroup();

  useEffect(() => {
    if (!group || group.paused) {
      if (!group && locationStore.getState().isTracking) {
        locationStore.stopTracking();
      }
      return;
    }
    locationStore.startTrackingIfAllowed();
  }, [group]);

  return null;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isMapCanvas = pathname === '/dashboard' || pathname === '/dashboard/route';

  return (
    <RequireAuth>
      <DashboardLocationLifecycle />
      <div className="min-h-[100dvh] bg-black text-white flex flex-col md:flex-row">
        <Sidebar />
        <main
          className={`flex-1 min-w-0 relative bg-black ${
            isMapCanvas
              ? 'h-[100dvh] overflow-hidden overscroll-none'
              : 'pb-24 md:pb-8 overflow-x-hidden'
          }`}
        >
          {children}
        </main>
        <BottomNav />
      </div>
    </RequireAuth>
  );
}
