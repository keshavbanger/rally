'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Sidebar from '@/components/dashboard/Sidebar';
import BottomNav from '@/components/dashboard/BottomNav';
import RequireAuth from '@/components/dashboard/RequireAuth';
import { GlobalRallyProvider } from '@/components/dashboard/GlobalRallyContext';
import { useGroup } from '@/hooks/useGroup';
import { locationStore } from '@/lib/geo/locationStore';
import { settingsService } from '@/lib/mock/settingsService';

function DashboardLocationLifecycle() {
  const { group } = useGroup();
  const [sharingEnabled, setSharingEnabled] = useState(() => settingsService.get().location.sharing);

  useEffect(() => {
    setSharingEnabled(settingsService.get().location.sharing);
    return settingsService.subscribe((next) => {
      setSharingEnabled(next.location.sharing);
    });
  }, []);

  useEffect(() => {
    const isFinished =
      group?.tripStatus === 'COMPLETED' || group?.tripStatus === 'CANCELLED';
    if (!sharingEnabled || !group || group.paused || isFinished) {
      if (locationStore.getState().isTracking) {
        locationStore.stopTracking();
      }
      return;
    }
    locationStore.startTrackingIfAllowed();
  }, [group, sharingEnabled]);

  return null;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isMapCanvas = pathname === '/dashboard/trip' || pathname === '/dashboard/route';

  return (
    <RequireAuth>
      <GlobalRallyProvider>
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
      </GlobalRallyProvider>
    </RequireAuth>
  );
}
