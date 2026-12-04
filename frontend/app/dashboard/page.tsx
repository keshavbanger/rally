'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  Siren,
  AlertTriangle,
  LocateFixed,
  Layers,
  Menu,
  X,
  Map,
  Users,
  BellRing,
  History,
  Settings,
  ArrowRight,
  Compass,
} from 'lucide-react';
import { useGroup } from '@/hooks/useGroup';
import { useLocation } from '@/hooks/useLocation';
import { useRealtime } from '@/hooks/useRealtime';
import { friendlyErrorMessage } from '@/lib/api/errors';
import ConfirmModal from '@/components/dashboard/ConfirmModal';
import SOSBanner from '@/components/dashboard/SOSBanner';
import MobileBottomSheet, {
  type QuickActionId,
  type SheetSnap,
} from '@/components/dashboard/MobileBottomSheet';

const LiveMap = dynamic(() => import('@/components/map/LiveMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-black text-zinc-400">
      Loading tactical map...
    </div>
  ),
});

interface DroppedPin {
  id: string;
  label: string;
  emoji?: string;
  userName?: string;
  lat: number;
  lng: number;
}

interface QuickPingBanner {
  id: string;
  emoji: string;
  label: string;
  userName: string;
}

export default function DashboardPage() {
  const { group, loading, service } = useGroup();
  const { location } = useLocation(true);
  const { lastMessage, connectionStatus } = useRealtime();

  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('peek');
  const [recenterTrigger, setRecenterTrigger] = useState(0);
  const [layerMode, setLayerMode] = useState<'dark' | 'satellite'>('dark');
  const [menuOpen, setMenuOpen] = useState(false);

  const [actionBusy, setActionBusy] = useState(false);
  const [sentQuickAction, setSentQuickAction] = useState<QuickActionId | null>(null);
  const [droppedPins, setDroppedPins] = useState<DroppedPin[]>([]);
  const [pingBanner, setPingBanner] = useState<QuickPingBanner | null>(null);

  // Emergency SOS modal state
  const [sosOpen, setSosOpen] = useState(false);
  const [sosSending, setSosSending] = useState(false);
  const [sosSent, setSosSent] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);

  const currentMember = group?.members.find((m) => m.isCurrentUser);
  const isLeader = currentMember?.role === 'Leader';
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

  // Listen to incoming convoy quick_action pings
  useEffect(() => {
    if (!lastMessage || (lastMessage as any).type !== 'quick_action') return;
    const d = (lastMessage as any).data;
    if (!d) return;
    const sender = group?.members.find((m) => m.id === d.user_id);
    const senderName = sender?.name || 'Convoy Rider';

    setPingBanner({
      id: d.id || String(Date.now()),
      emoji: d.emoji || '📍',
      label: d.label || 'Convoy Ping',
      userName: senderName,
    });
    const timer = setTimeout(() => setPingBanner(null), 6000);

    if (d.latitude != null && d.longitude != null && Number.isFinite(Number(d.latitude)) && Number.isFinite(Number(d.longitude))) {
      setDroppedPins((prev) => [
        ...prev.slice(-14),
        {
          id: d.id || String(Date.now()),
          label: d.label || 'Pin',
          emoji: d.emoji || '📍',
          userName: senderName,
          lat: Number(d.latitude),
          lng: Number(d.longitude),
        },
      ]);
    }
    return () => clearTimeout(timer);
  }, [lastMessage, group?.members]);

  const handleMarkArrived = async () => {
    if (!group) return;
    setActionBusy(true);
    try {
      await service.updateReadiness?.('ARRIVED');
    } catch (err) {
      console.warn('Failed to update readiness:', err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleStartTrip = async () => {
    setActionBusy(true);
    try {
      await service.startTrip();
    } catch (err) {
      console.warn('Failed to start trip:', err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickAction = (action: QuickActionId, label: string, emoji: string) => {
    const lat = location?.latitude ?? (currentMember?.lat && currentMember.lat !== 0 ? currentMember.lat : null);
    const lng = location?.longitude ?? (currentMember?.lng && currentMember.lng !== 0 ? currentMember.lng : null);

    (service as any).sendQuickAction?.(action, {
      label,
      emoji,
      latitude: lat,
      longitude: lng,
    });

    setSentQuickAction(action);
    setTimeout(() => setSentQuickAction((prev) => (prev === action ? null : prev)), 1800);

    if ((action === 'drop_pin' || action === 'hazard_flat') && lat && lng) {
      setDroppedPins((prev) => [
        ...prev.slice(-14),
        {
          id: `local-${Date.now()}`,
          label,
          emoji,
          userName: currentMember?.name || 'You',
          lat,
          lng,
        },
      ]);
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

  const fabBottomClass =
    sheetSnap === 'peek'
      ? 'bottom-[140px]'
      : sheetSnap === 'half'
        ? 'bottom-[calc(46dvh+16px)]'
        : 'bottom-[calc(85dvh+12px)] opacity-0 pointer-events-none';

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden overscroll-none bg-[#000000] text-white select-none">
      {/* ── Layer 0: Full-Screen Edge-to-Edge LiveMap Canvas ─────────────── */}
      <div className="fixed inset-0 w-full h-full z-0">
        <LiveMap
          group={group ?? undefined}
          hideBuiltInControls
          recenterTrigger={recenterTrigger}
          layerMode={layerMode}
          droppedPins={droppedPins}
        />
      </div>

      {/* ── Layer 10: Floating Glassmorphism Top Pill HUD ────────────────── */}
      <header className="fixed top-0 left-0 right-0 z-10 pointer-events-none pt-[env(safe-area-inset-top)]">
        <div className="pointer-events-auto backdrop-blur-md bg-black/75 border border-white/10 rounded-full px-3 sm:px-4 py-2 mx-3 sm:mx-4 mt-3 flex items-center justify-between gap-2 shadow-2xl min-w-0">
          {/* Left: Menu + Group Name + Live Radar Dot + Rider Count */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              className="w-11 h-11 -ml-1 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
            >
              <Menu className="w-5 h-5 text-white" />
            </button>
            <button
              type="button"
              onClick={() => group && setSheetSnap(sheetSnap === 'full' ? 'half' : 'full')}
              className="min-w-0 text-left flex-1 py-1"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                      connectionStatus === 'CONNECTED' ? 'bg-[#00E676]' : 'bg-[#FFB703]'
                    }`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                      connectionStatus === 'CONNECTED' ? 'bg-[#00E676]' : 'bg-[#FFB703]'
                    }`}
                  />
                </span>
                <span className="text-xs sm:text-sm font-extrabold tracking-tight text-white truncate">
                  {group ? group.name : 'RALLY Live'}
                </span>
              </div>
              <p className="text-[11px] font-semibold text-zinc-300 truncate">
                {group ? `Riders: ${onlineCount}/${totalCount} online` : 'No active convoy'}
              </p>
            </button>
          </div>

          {/* Center/Right: Live Speed Pill + Emergency SOS Pill */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="px-2.5 sm:px-3 py-1.5 rounded-full bg-[#0B0F19] border border-white/15 text-xs font-extrabold tracking-tight tabular-nums text-[#00E676]">
              {currentSpeedKmh} <span className="text-[10px] text-zinc-400 font-bold">km/h</span>
            </div>
            {group && (
              <button
                type="button"
                onClick={() => setSosOpen(true)}
                aria-label="Send emergency SOS"
                className="min-w-[48px] min-h-[48px] rounded-full bg-red-600 hover:bg-red-500 text-white px-3 py-2 shadow-lg shadow-red-600/40 animate-pulse flex items-center justify-center gap-1 text-xs font-extrabold tracking-tight"
              >
                <Siren className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">SOS</span>
              </button>
            )}
          </div>
        </div>

        {/* Active SOS / Convoy Quick Ping Banners */}
        {group?.activeSOS && group.activeSOS.length > 0 && (
          <div className="pointer-events-auto mx-3 sm:mx-4 mt-2">
            <SOSBanner
              activeSOS={group.activeSOS}
              currentUserId={currentMember?.id ?? ''}
              onAcknowledge={(id) => (service as any).acknowledgeSOS?.(id)}
              onResolve={(id) => (service as any).resolveSOS?.(id)}
              onCancel={(id) => (service as any).cancelSOS?.(id)}
            />
          </div>
        )}

        {pingBanner && (
          <div className="pointer-events-auto mx-4 mt-2 px-4 py-2.5 rounded-2xl bg-[#0B0F19]/95 border border-[#FFB703]/50 shadow-xl flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-base">{pingBanner.emoji}</span>
              <span className="font-extrabold text-white truncate">{pingBanner.userName}:</span>
              <span className="font-semibold text-[#FFB703] truncate">{pingBanner.label}</span>
            </div>
            <button
              type="button"
              onClick={() => setPingBanner(null)}
              className="text-zinc-400 hover:text-white p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </header>

      {/* ── Layer 20: Floating Map Controls (Bottom-Right above Sheet) ───── */}
      <div
        className={`fixed right-4 z-20 flex flex-col gap-2.5 transition-all duration-300 ${
          group ? fabBottomClass : 'bottom-[210px]'
        }`}
      >
        <button
          type="button"
          onClick={() => setRecenterTrigger((n) => n + 1)}
          aria-label="Recenter GPS"
          title="Recenter GPS"
          className="w-12 h-12 rounded-full bg-zinc-900/90 hover:bg-zinc-800 text-white border border-white/15 shadow-xl flex items-center justify-center active:scale-95 transition-transform"
        >
          <LocateFixed className="w-5 h-5 text-[#00E676]" />
        </button>
        <button
          type="button"
          onClick={() => setLayerMode((m) => (m === 'dark' ? 'satellite' : 'dark'))}
          aria-label="Toggle map layer"
          title={layerMode === 'dark' ? 'Switch to Satellite' : 'Switch to Tactical Dark'}
          className={`w-12 h-12 rounded-full border shadow-xl flex items-center justify-center active:scale-95 transition-all ${
            layerMode === 'satellite'
              ? 'bg-[#00B4D8] text-black border-white'
              : 'bg-zinc-900/90 hover:bg-zinc-800 text-white border-white/15'
          }`}
        >
          <Layers className="w-5 h-5" />
        </button>
      </div>

      {/* ── Layer 30: Interactive Mobile Bottom Sheet OR Empty Rally Card ── */}
      {!loading && group && (
        <MobileBottomSheet
          group={group}
          snap={sheetSnap}
          onSnapChange={setSheetSnap}
          isLeader={isLeader}
          onMarkArrived={handleMarkArrived}
          onStartTrip={handleStartTrip}
          onQuickAction={handleQuickAction}
          actionBusy={actionBusy}
          sentQuickAction={sentQuickAction}
        />
      )}

      {!loading && !group && (
        <section className="fixed bottom-0 left-0 right-0 z-30 rounded-t-3xl border-t border-white/10 bg-[#0B0F19]/95 backdrop-blur-xl px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] shadow-2xl">
          <div className="w-12 h-1.5 bg-zinc-600 rounded-full mx-auto mb-3.5" />
          <div className="max-w-lg mx-auto space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#00B4D8]/15 border border-[#00B4D8]/30 flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5 text-[#00B4D8]" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-extrabold tracking-tight text-white">
                  Ready to roll?
                </h2>
                <p className="text-xs text-zinc-400">
                  Start a convoy or join your riding group with a 6-character code.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Link
                href="/create-group"
                className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#00D26A] hover:bg-[#00E676] text-black text-sm font-extrabold tracking-tight flex items-center justify-center gap-2 transition-colors"
              >
                <span>Create a Rally</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </Link>
              <Link
                href="/join-group"
                className="min-h-[48px] px-4 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-white text-sm font-extrabold tracking-tight flex items-center justify-center gap-2 transition-colors"
              >
                <span>Join with Code</span>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ── Slide-out Quick Navigation Drawer (from Top Pill Menu) ──────── */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMenuOpen(false)}
          />
          <nav className="relative w-72 max-w-[82vw] h-full bg-[#0B0F19] border-r border-white/10 p-5 flex flex-col justify-between z-10">
            <div>
              <div className="flex items-center justify-between mb-6">
                <img
                  src="/assets/new-rally-logo-transparent.png"
                  alt="RALLY"
                  className="h-7 w-auto object-contain"
                />
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-1.5">
                {[
                  { label: 'Live Tactical Map', href: '/dashboard', icon: Compass },
                  { label: 'Route Planner', href: '/dashboard/route', icon: Map },
                  { label: 'Members', href: '/dashboard/members', icon: Users },
                  { label: 'Alerts', href: '/dashboard/alerts', icon: BellRing },
                  { label: 'Trip History', href: '/dashboard/history', icon: History },
                  { label: 'Settings', href: '/dashboard/settings', icon: Settings },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      className="min-h-[48px] px-3.5 py-2.5 rounded-xl hover:bg-white/10 text-sm font-bold text-zinc-200 flex items-center gap-3 transition-colors"
                    >
                      <Icon className="w-4 h-4 text-[#00B4D8]" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
            <div className="pt-4 border-t border-white/10 text-[11px] text-zinc-400">
              {group ? `Convoy Code: ${group.joinCode}` : 'Not in an active convoy'}
            </div>
          </nav>
        </div>
      )}

      {/* ── Emergency SOS Confirmation Modal ─────────────────────────────── */}
      {sosOpen && (
        <ConfirmModal
          icon={sosError ? AlertTriangle : Siren}
          iconColorClass="text-red-400"
          iconBgClass="bg-red-500/10 border-red-500/30"
          title={sosError ? 'SOS could not be sent' : 'Send Emergency Alert?'}
          description={sosError ?? 'Your current location will be shared with all group members.'}
          confirmLabel={sosError ? 'Retry' : 'Send SOS'}
          busyLabel="Sending…"
          confirmClass="bg-red-600 text-white hover:bg-red-500"
          busy={sosSending}
          onCancel={() => {
            setSosOpen(false);
            setSosError(null);
          }}
          onConfirm={handleSendSOS}
          success={sosSent}
          successContent={
            <div className="flex flex-col items-center text-center gap-3 py-4">
              <div className="w-12 h-12 rounded-full bg-emerald-400/10 border border-emerald-400/30 flex items-center justify-center">
                <Siren className="w-6 h-6 text-emerald-400" />
              </div>
              <p className="text-sm font-semibold text-white">SOS sent to your group</p>
            </div>
          }
        />
      )}
    </div>
  );
}
