'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Flag, LogOut, X, CheckCircle2 } from 'lucide-react';
import { useGroup } from '@/hooks/useGroup';
import { rallyGroupService } from '@/lib/realtime/RallyGroupService';
import { locationStore } from '@/lib/geo/locationStore';
import { friendlyErrorMessage } from '@/lib/api/errors';
import ConfirmModal from './ConfirmModal';

export type GlobalRallyActionMode = 'end_trip' | 'cancel_rally' | 'leave_rally' | null;

interface GlobalRallyContextValue {
  actionMode: GlobalRallyActionMode;
  busy: boolean;
  openModal: (mode: Exclude<GlobalRallyActionMode, null>) => void;
}

const GlobalRallyContext = createContext<GlobalRallyContextValue>({
  actionMode: null,
  busy: false,
  openModal: () => {},
});

export function useGlobalRally() {
  return useContext(GlobalRallyContext);
}

export function GlobalRallyProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { group, service } = useGroup();
  const [modalMode, setModalMode] = useState<GlobalRallyActionMode>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ status: string; message: string } | null>(null);

  const me = group?.members.find((m) => m.isCurrentUser);
  const isLeader = Boolean(me?.role?.toLowerCase() === 'leader');
  const isTripActive = Boolean(
    group && (group.tripStatus === 'ACTIVE' || group.sessionStatus === 'ACTIVE')
  );
  const isTripFinished = Boolean(
    group && (group.tripStatus === 'COMPLETED' || group.tripStatus === 'CANCELLED')
  );

  const actionMode: GlobalRallyActionMode =
    !group || isTripFinished
      ? null
      : isLeader
        ? isTripActive
          ? 'end_trip'
          : 'cancel_rally'
        : 'leave_rally';

  useEffect(() => {
    const unsubscribe = rallyGroupService.subscribeMessages((msg) => {
      if (msg.type === 'trip_ended') {
        locationStore.stopTracking();
        const status = String((msg.data as { status?: string } | undefined)?.status || 'COMPLETED').toUpperCase();
        setNotice({
          status,
          message:
            status === 'CANCELLED'
              ? 'Rally was cancelled by the leader. Live tracking stopped.'
              : 'Rally ended by the leader. Live tracking stopped and trip saved to Trip History.',
        });
      }
    });
    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 9000);
    return () => clearTimeout(timer);
  }, [notice]);

  const openModal = useCallback((mode: Exclude<GlobalRallyActionMode, null>) => {
    setError(null);
    setModalMode(mode);
  }, []);

  const handleConfirm = async () => {
    if (!modalMode) return;
    setBusy(true);
    setError(null);
    try {
      if (modalMode === 'end_trip') {
        const summary = await service.endTrip();
        locationStore.stopTracking();
        setModalMode(null);
        setBusy(false);
        if (summary?.id && summary.id !== 'completed') {
          router.push(`/dashboard/trip-summary?id=${summary.id}`);
        } else {
          router.push('/dashboard/history');
        }
        return;
      }

      if (modalMode === 'cancel_rally') {
        await rallyGroupService.cancelRally();
        locationStore.stopTracking();
        setModalMode(null);
        setBusy(false);
        router.push('/dashboard');
        return;
      }

      if (modalMode === 'leave_rally') {
        service.leaveGroup();
        locationStore.stopTracking();
        setModalMode(null);
        setBusy(false);
        router.push('/dashboard');
      }
    } catch (err) {
      setBusy(false);
      setError(friendlyErrorMessage(err));
    }
  };

  return (
    <GlobalRallyContext.Provider value={{ actionMode, busy, openModal }}>
      {notice && (
        <div
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[1800] w-[calc(100%-2rem)] max-w-md rounded-2xl border border-white/[0.12] bg-[#121215]/95 backdrop-blur-xl px-4 py-3 shadow-2xl flex items-start gap-3 text-white"
        >
          <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white">{notice.message}</p>
            {notice.status === 'COMPLETED' && (
              <Link
                href="/dashboard/history"
                onClick={() => setNotice(null)}
                className="inline-block mt-1 text-[11px] font-semibold text-[#0EA5E9] hover:underline"
              >
                View Trip History -&gt;
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="text-zinc-500 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {children}

      {modalMode === 'end_trip' && (
        <ConfirmModal
          icon={Flag}
          iconColorClass="text-[#EF4444]"
          iconBgClass="bg-red-500/10 border-red-500/30"
          title="End Trip for Everyone?"
          description="This will immediately end the rally for all members, stop live location tracking, notify all participants, and save the trip to Trip History."
          confirmLabel="End Trip"
          busyLabel="Ending Trip..."
          confirmClass="bg-[#EF4444] text-white hover:bg-red-500"
          busy={busy}
          error={error}
          onCancel={() => !busy && setModalMode(null)}
          onConfirm={handleConfirm}
        />
      )}

      {modalMode === 'cancel_rally' && (
        <ConfirmModal
          icon={X}
          iconColorClass="text-[#F59E0B]"
          iconBgClass="bg-amber-500/10 border-amber-500/30"
          title="Cancel Rally?"
          description="This will cancel the planned rally for all members before the trip starts and stop live location sharing."
          confirmLabel="Cancel Rally"
          busyLabel="Cancelling..."
          confirmClass="bg-[#EF4444] text-white hover:bg-red-500"
          busy={busy}
          error={error}
          onCancel={() => !busy && setModalMode(null)}
          onConfirm={handleConfirm}
        />
      )}

      {modalMode === 'leave_rally' && (
        <ConfirmModal
          icon={LogOut}
          iconColorClass="text-[#EF4444]"
          iconBgClass="bg-red-500/10 border-red-500/30"
          title="Leave Rally?"
          description="You will leave this rally individually and stop sharing your live location. Other members will continue."
          confirmLabel="Leave Rally"
          busyLabel="Leaving..."
          confirmClass="bg-[#EF4444] text-white hover:bg-red-500"
          busy={busy}
          error={error}
          onCancel={() => !busy && setModalMode(null)}
          onConfirm={handleConfirm}
        />
      )}
    </GlobalRallyContext.Provider>
  );
}
