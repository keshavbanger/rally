'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  AlertTriangle,
  ArrowRight,
  Compass,
  Flag,
  Layers,
  LocateFixed,
  MessageSquare,
  Siren,
} from 'lucide-react';
import { useGroup } from '@/hooks/useGroup';
import { useLocation } from '@/hooks/useLocation';
import { useRealtime } from '@/hooks/useRealtime';
import { friendlyErrorMessage } from '@/lib/api/errors';
import { settingsService } from '@/lib/mock/settingsService';
import ConfirmModal from '@/components/dashboard/ConfirmModal';
import NotificationCenter from '@/components/dashboard/NotificationCenter';
import { useGlobalRally } from '@/components/dashboard/GlobalRallyContext';
import SOSBanner from '@/components/dashboard/SOSBanner';
import MobileBottomSheet, { type QuickActionKind } from '@/components/dashboard/MobileBottomSheet';

const LiveMap = dynamic(() => import('@/components/map/LiveMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-black text-zinc-400 text-sm">
      Loading map...
    </div>
  ),
});

export default function LiveTripPage() {
  const router = useRouter();
  const { group, loading, service } = useGroup();
  const { location, isTracking, gpsStatus, startTracking, stopTracking } = useLocation(true);
  const { connectionStatus } = useRealtime();

  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [recenterTrigger, setRecenterTrigger] = useState(0);
  const [layerMode, setLayerMode] = useState<'dark' | 'satellite'>('dark');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [focusLocation, setFocusLocation] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    key?: string | number;
  } | null>(null);

  const { actionMode, openModal, setChatOpen, unreadChatCount } = useGlobalRally();

  // Emergency SOS modal state
  const [sosOpen, setSosOpen] = useState(false);
  const [sosSending, setSosSending] = useState(false);
  const [sosSent, setSosSent] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);

  const currentMember = group?.members.find((m) => m.isCurrentUser);
  const isLeader = currentMember?.role === 'Leader';

  // Support ?focusMember=<id> or ?focusLat=<lat>&focusLng=<lng> deep links
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const focusMemberId = params.get('focusMember');
    const focusLat = params.get('focusLat');
    const focusLng = params.get('focusLng');

    if (focusMemberId && group?.members) {
      const target = group.members.find((m) => m.id === focusMemberId);
      if (target && (target.lat !== 0 || target.lng !== 0)) {
        setFocusLocation({ lat: target.lat, lng: target.lng, zoom: 16, key: `member-${focusMemberId}` });
        window.history.replaceState({}, '', '/dashboard/trip');
      }
    } else if (focusLat && focusLng) {
      const lat = Number(focusLat);
      const lng = Number(focusLng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
        setFocusLocation({ lat, lng, zoom: 16, key: `coords-${lat}-${lng}` });
        window.history.replaceState({}, '', '/dashboard/trip');
      }
    }
  }, [group?.members]);

  const onlineCount = useMemo(
    () => (group?.members ?? []).filter((m) => m.online).length,
    [group?.members]
  );
  const totalCount = group?.members?.length ?? 0;

  const currentSpeedKmh = useMemo(() => {
    if (location?.speed != null && Number.isFinite(location.speed)) {
      return Math.max(0, Math.round(location.speed * 3.6));
    }
    return currentMember?.speedKmh ?? 0;
  }, [location?.speed, currentMember?.speedKmh]);

  const handleMarkArrived = async () => {
    if (!group) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await service.updateReadiness?.('ARRIVED');
    } catch (err) {
      setActionError(friendlyErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkReady = async () => {
    if (!group) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await service.updateReadiness?.('READY');
    } catch (err) {
      setActionError(friendlyErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleStartTrip = async () => {
    setActionBusy(true);
    setActionError(null);
    try {
      await service.startTrip();
    } catch (err) {
      setActionError(friendlyErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickAction = (action: QuickActionKind) => {
    const lat = location?.latitude ?? (currentMember?.lat && currentMember.lat !== 0 ? currentMember.lat : null);
    const lng = location?.longitude ?? (currentMember?.lng && currentMember.lng !== 0 ? currentMember.lng : null);
    (service as any).sendQuickAction?.(action, { latitude: lat, longitude: lng });
  };

  const handleFocusMember = (memberId: string) => {
    const target = group?.members.find((m) => m.id === memberId);
    if (target && (target.lat !== 0 || target.lng !== 0)) {
      setFocusLocation({ lat: target.lat, lng: target.lng, zoom: 16, key: `${memberId}-${Date.now()}` });
      setSheetExpanded(false);
    }
  };

  const handleToggleTracking = () => {
    if (isTracking) {
      settingsService.update({
        location: { ...settingsService.get().location, sharing: false },
      });
      stopTracking();
    } else {
      settingsService.update({
        location: { ...settingsService.get().location, sharing: true },
      });
      startTracking();
    }
  };

  const handleSendSOS = async () => {
    setSosSending(true);
    setSosError(null);
    try {
      await service.sendSOS();
      setSosSending(false);
      setSosSent(true);
      setTimeout(() => {
        setSosOpen(false);
        setSosSent(false);
      }, 1400);
    } catch (err) {
      setSosSending(false);
      setSosError(friendlyErrorMessage(err));
    }
  };

  const gpsWarning =
    gpsStatus === 'permission_denied'
      ? 'GPS denied'
      : gpsStatus === 'unavailable'
        ? 'GPS unavailable'
        : !isTracking
          ? 'Sharing paused'
          : null;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden overscroll-none bg-black text-white select-none">
      {/* Layer 0: Full-Screen Edge-to-Edge LiveMap */}
      <div className="absolute inset-0 bottom-[64px] md:bottom-0 w-full z-0">
        <LiveMap
          group={group ?? undefined}
          alerts={group?.alerts}
          droppedPins={group?.droppedPins}
          focusLocation={focusLocation}
          hideBuiltInControls
          recenterTrigger={recenterTrigger}
          layerMode={layerMode}
        />
      </div>

      {/* Layer 10: Floating Minimal Pill HUD */}
      <header className="absolute top-0 left-0 right-0 z-10 pointer-events-none pt-[env(safe-area-inset-top)]">
        <div className="pointer-events-auto max-w-2xl mx-auto px-3 sm:px-4 pt-3">
          <div className="backdrop-blur-xl bg-black/80 border border-white/[0.08] rounded-full px-4 py-2 flex items-center justify-between gap-3 shadow-2xl min-w-0">
            {/* Left: Status Dot + Group Name + Online Riders */}
            <button
              type="button"
              onClick={() => group && setSheetExpanded((prev) => !prev)}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left py-0.5"
            >
              <span className="relative flex h-2 w-2 shrink-0">
                {connectionStatus === 'CONNECTED' && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    connectionStatus === 'CONNECTED' ? 'bg-[#10B981]' : 'bg-zinc-500'
                  }`}
                />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white truncate">
                  {group ? group.name : 'Live Trip'}
                </p>
                <p className="text-[11px] text-zinc-400 truncate">
                  {group
                    ? `${onlineCount} of ${totalCount} online${gpsWarning ? ` · ${gpsWarning}` : ''}`
                    : gpsWarning || 'No active convoy'}
                </p>
              </div>
            </button>

            {/* Right: Speed Chip + Chat + Notifications + SOS Button */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="px-2.5 py-1 rounded-full bg-[#121215] border border-white/[0.08] text-xs font-mono font-semibold tabular-nums text-white">
                {currentSpeedKmh} <span className="text-[11px] text-zinc-400 font-sans">km/h</span>
              </div>
              {group && (
                <button
                  type="button"
                  onClick={() => setChatOpen(true)}
                  aria-label="Open convoy chat"
                  className="relative h-9 px-2.5 sm:px-3 rounded-full bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] text-xs font-medium text-white flex items-center gap-1.5 transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#0EA5E9]" />
                  <span className="hidden sm:inline">Chat</span>
                  {unreadChatCount > 0 && (
                    <span className="min-w-[16px] h-4 px-1 rounded-full bg-[#0EA5E9] text-black text-[10px] font-bold flex items-center justify-center">
                      {unreadChatCount > 9 ? '9+' : unreadChatCount}
                    </span>
                  )}
                </button>
              )}
              <NotificationCenter />
              {group && (
                <button
                  type="button"
                  onClick={() => setSosOpen(true)}
                  aria-label="Send emergency SOS"
                  className="h-9 px-3 rounded-full bg-[#EF4444] hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg transition-colors"
                >
                  <Siren className="w-3.5 h-3.5 shrink-0" />
                  <span>SOS</span>
                </button>
              )}
            </div>
          </div>

          {/* Active SOS Banner */}
          {group?.activeSOS && group.activeSOS.length > 0 && (
            <div className="pointer-events-auto mt-2">
              <SOSBanner
                activeSOS={group.activeSOS}
                currentUserId={currentMember?.id ?? ''}
                onAcknowledge={(id) => (service as any).acknowledgeSOS?.(id)}
                onResolve={(id) => (service as any).resolveSOS?.(id)}
                onCancel={(id) => (service as any).cancelSOS?.(id)}
              />
            </div>
          )}
        </div>
      </header>

      {/* Layer 20: Floating Map Controls */}
      <div
        className={`absolute right-4 z-20 flex flex-col gap-2 transition-all duration-200 ${
          group
            ? sheetExpanded
              ? 'opacity-0 pointer-events-none bottom-[calc(230px+env(safe-area-inset-bottom))]'
              : 'bottom-[calc(225px+env(safe-area-inset-bottom))] md:bottom-[175px]'
            : 'bottom-[calc(250px+env(safe-area-inset-bottom))] md:bottom-[195px]'
        }`}
      >
        <button
          type="button"
          onClick={() => setRecenterTrigger((n) => n + 1)}
          aria-label="Recenter GPS"
          title="Recenter GPS"
          className="w-11 h-11 rounded-full bg-[#121215]/90 hover:bg-[#18181b] text-white border border-white/[0.08] shadow-xl flex items-center justify-center active:scale-95 transition-transform"
        >
          <LocateFixed className="w-4 h-4 text-white" />
        </button>
        <button
          type="button"
          onClick={() => setLayerMode((m) => (m === 'dark' ? 'satellite' : 'dark'))}
          aria-label="Toggle map layer"
          title={layerMode === 'dark' ? 'Switch to Satellite' : 'Switch to Map'}
          className={`w-11 h-11 rounded-full border shadow-xl flex items-center justify-center active:scale-95 transition-colors ${
            layerMode === 'satellite'
              ? 'bg-white text-black border-white'
              : 'bg-[#121215]/90 hover:bg-[#18181b] text-white border-white/[0.08]'
          }`}
        >
          <Layers className="w-4 h-4" />
        </button>
      </div>

      {/* Layer 30: Interactive Mobile Bottom Sheet OR No-Convoy Setup Card */}
      {!loading && group && (
        <MobileBottomSheet
          group={group}
          expanded={sheetExpanded}
          onExpandedChange={setSheetExpanded}
          isLeader={isLeader}
          currentSpeedKmh={currentSpeedKmh}
          currentCoords={
            location
              ? { lat: location.latitude, lng: location.longitude }
              : currentMember && (currentMember.lat !== 0 || currentMember.lng !== 0)
                ? { lat: currentMember.lat, lng: currentMember.lng }
                : null
          }
          onMarkArrived={handleMarkArrived}
          onMarkReady={handleMarkReady}
          onStartTrip={handleStartTrip}
          onEndTrip={() => actionMode && openModal(actionMode)}
          onQuickAction={handleQuickAction}
          onFocusMember={handleFocusMember}
          gpsStatus={gpsStatus}
          isTracking={isTracking}
          onToggleTracking={handleToggleTracking}
          actionBusy={actionBusy}
          actionError={actionError}
        />
      )}

      {!loading && !group && (
        <section className="absolute bottom-[calc(64px+env(safe-area-inset-bottom))] md:bottom-0 left-0 right-0 z-30 md:max-w-xl md:mx-auto rounded-t-3xl border-t md:border-x border-white/[0.08] bg-[#121215]/95 backdrop-blur-xl px-5 pt-3 pb-5 shadow-2xl">
          <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto mb-3.5" />
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#18181b] border border-white/[0.08] flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-white">
                  No Active Convoy
                </h2>
                <p className="text-xs text-zinc-400">
                  Create a new rally group or join an active convoy to start live tracking.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Link
                href="/create-group"
                className="min-h-[48px] px-4 py-3 rounded-xl bg-white hover:bg-zinc-200 text-black text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <span>Create a Rally</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/join-group"
                className="min-h-[48px] px-4 py-3 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <span>Join with Code</span>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Emergency SOS Confirmation Modal */}
      {sosOpen && (
        <ConfirmModal
          icon={sosError ? AlertTriangle : Siren}
          iconColorClass="text-[#EF4444]"
          iconBgClass="bg-red-500/10 border-red-500/30"
          title={sosError ? 'SOS could not be sent' : 'Send Emergency Alert?'}
          description={
            sosError ?? 'Your current location will be shared with all convoy members.'
          }
          confirmLabel={sosError ? 'Retry' : 'Send SOS'}
          busyLabel="Sending..."
          confirmClass="bg-[#EF4444] text-white hover:bg-red-500"
          busy={sosSending}
          onCancel={() => {
            setSosOpen(false);
            setSosError(null);
          }}
          onConfirm={handleSendSOS}
          success={sosSent}
          successContent={
            <div className="flex flex-col items-center text-center gap-3 py-4">
              <div className="w-12 h-12 rounded-full bg-[#10B981]/10 border border-[#10B981]/30 flex items-center justify-center">
                <Siren className="w-6 h-6 text-[#10B981]" />
              </div>
              <p className="text-sm font-semibold text-white">
                SOS sent to your convoy
              </p>
            </div>
          }
        />
      )}
    </div>
  );
}
