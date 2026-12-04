'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Sidebar from '@/components/dashboard/Sidebar';
import BottomNav from '@/components/dashboard/BottomNav';
import SosButton from '@/components/dashboard/SosButton';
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
  const isTacticalCanvas = pathname === '/dashboard' || pathname === '/dashboard/route';

  return (
    <RequireAuth>
      <DashboardLocationLifecycle />
      {isTacticalCanvas ? (
        <div className="h-[100dvh] w-full overflow-hidden overscroll-none bg-black relative">
          {children}
        </div>
      ) : (
        <div className="min-h-[100dvh] bg-background flex">
          <Sidebar />
          <div className="flex-1 min-w-0 pb-16 md:pb-0">{children}</div>
          <SosButton />
          <BottomNav />
        </div>
      )}
    </RequireAuth>
  );
}
