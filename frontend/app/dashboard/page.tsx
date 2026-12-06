'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  Clock,
  Compass,
  Copy,
  LocateFixed,
  MapPin,
  MessageSquare,
  Navigation,
  Plus,
  Route as RouteIcon,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useGroup } from '@/hooks/useGroup';
import { useLocation } from '@/hooks/useLocation';
import { locationStore } from '@/lib/geo/locationStore';
import { settingsService } from '@/lib/mock/settingsService';
import { useRealtime } from '@/hooks/useRealtime';
import * as groupsApi from '@/lib/api/groups';
import * as notificationsApi from '@/lib/api/notifications';
import * as tripsApi from '@/lib/api/trips';
import type { ApiNotification, TripHistoryItem } from '@/lib/api/types';
import NotificationCenter from '@/components/dashboard/NotificationCenter';
import { useGlobalRally } from '@/components/dashboard/GlobalRallyContext';
import SOSBanner from '@/components/dashboard/SOSBanner';

const LiveMap = dynamic(() => import('@/components/map/LiveMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[260px] flex items-center justify-center bg-[#18181b] text-zinc-400 text-sm">
      Loading map preview...
    </div>
  ),
});

export default function DashboardPage() {
  const { user } = useAuth();
  const { group, loading, service } = useGroup();
  const { setChatOpen, unreadChatCount } = useGlobalRally();
  const { location, isTracking, gpsStatus } = useLocation(true);
  const { connectionStatus } = useRealtime();

  const [totalGroups, setTotalGroups] = useState<number | null>(null);
  const [completedTripsCount, setCompletedTripsCount] = useState<number | null>(null);
  const [recentTrips, setRecentTrips] = useState<TripHistoryItem[]>([]);
  const [recentNotifications, setRecentNotifications] = useState<ApiNotification[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [recenterTrigger, setRecenterTrigger] = useState(0);

  useEffect(() => {
    if (!location && settingsService.get().location.sharing) {
      locationStore.requestPreviewLocation();
    }
  }, [location]);

  useEffect(() => {
    let cancelled = false;
    async function loadOverviewStats() {
      const [myGroups, historyRes, notifRes] = await Promise.all([
        groupsApi.listMyGroups().catch(() => null),
        tripsApi.getTripsHistory({ limit: 20 }).catch(() => tripsApi.listMyTripHistory({ limit: 20 }).catch(() => null)),
        notificationsApi.listNotifications({ limit: 8 }).catch(() => null),
      ]);
      if (cancelled) return;
      if (Array.isArray(myGroups)) {
        setTotalGroups(myGroups.length);
      }
      if (historyRes) {
        const items = historyRes.items ?? [];
        const completed = items.filter((t) => !t.status || t.status === 'COMPLETED');
        setCompletedTripsCount(historyRes.total ?? completed.length);
        setRecentTrips(items.slice(0, 5));
      }
      if (notifRes?.items) {
        setRecentNotifications(notifRes.items);
      }
    }
    void loadOverviewStats();
    return () => {
      cancelled = true;
    };
  }, [group?.id, group?.tripStatus]);

  const currentMember = group?.members.find((m) => m.isCurrentUser);
  const isLeader = currentMember?.role === 'Leader';
  const displayName =
    currentMember?.name ||
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email?.split('@')[0] ||
    'Rider';

  const onlineCount = useMemo(
    () => (group?.members ?? []).filter((m) => m.online).length,
    [group?.members]
  );
  const totalMembers = group?.members?.length ?? 0;

  const isTripActive = group?.tripStatus === 'ACTIVE' || group?.sessionStatus === 'ACTIVE';
  const activeTripsCount = group && isTripActive ? 1 : 0;

  const activeAlerts = useMemo(
    () => (group?.alerts ?? []).filter((a) => a.status === 'active'),
    [group?.alerts]
  );
  const unreadAlertsCount = useMemo(
    () => (group?.alerts ?? []).filter((a) => !a.isRead).length,
    [group?.alerts]
  );
  const activeSosCount = group?.activeSOS?.length ?? 0;

  const dashboardSnapshot = (service as any).getLastDashboard?.() ?? null;
  const healthScore = group?.groupHealth?.health_score ?? group?.risk?.score ?? null;
  const healthLabel =
    group?.groupHealth?.status_label ??
    (activeSosCount > 0
      ? 'RISK'
      : healthScore != null
        ? healthScore >= 85
          ? 'OPTIMAL'
          : healthScore >= 70
            ? 'STABLE'
            : healthScore >= 50
              ? 'ATTENTION'
              : 'RISK'
        : null);

  const etaMinutes =
    dashboardSnapshot?.route?.eta_seconds != null
      ? Math.round(dashboardSnapshot.route.eta_seconds / 60)
      : group?.trip?.durationMin && group.trip.durationMin > 0
        ? group.trip.durationMin
        : null;

  const distanceKm =
    dashboardSnapshot?.route?.distance_meters != null
      ? Number((dashboardSnapshot.route.distance_meters / 1000).toFixed(1))
      : group?.trip?.distanceKm && group.trip.distanceKm > 0
        ? Number(group.trip.distanceKm.toFixed(1))
        : null;

  const gpsStatusLabel =
    gpsStatus === 'permission_denied'
      ? 'GPS Denied'
      : gpsStatus === 'unavailable'
        ? 'GPS Unavailable'
        : isTracking
          ? 'GPS Sharing Live'
          : 'GPS Paused';

  const formatActivityTime = (iso: string) => {
    const ms = Date.now() - new Date(iso).getTime();
    if (!Number.isFinite(ms) || ms < 0) return 'Just now';
    const sec = Math.round(ms / 1000);
    if (sec < 60) return 'Just now';
    const min = Math.round(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.round(min / 60);
    if (hr < 24) return `${hr}h ago`;
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const recentActivity = useMemo(() => {
    const items: Array<{ id: string; title: string; detail: string; time: string; tone: 'info' | 'warning' | 'critical' | 'ok' }> = [];

    for (const sos of group?.activeSOS ?? []) {
      const sender = group?.members.find((m) => m.id === sos.user_id);
      items.push({
        id: `sos-${sos.id}`,
        title: `Emergency SOS · ${sender?.name || 'Rider'}`,
        detail: sos.message || 'Assistance requested',
        time: sos.created_at ? formatActivityTime(sos.created_at) : 'Active',
        tone: 'critical',
      });
    }

    for (const a of (group?.alerts ?? []).slice(0, 3)) {
      items.push({
        id: `alert-${a.id}`,
        title: a.message,
        detail: a.detail,
        time: a.time,
        tone: a.severity === 'critical' ? 'critical' : a.severity === 'warning' || a.severity === 'high' ? 'warning' : 'info',
      });
    }

    for (const n of recentNotifications) {
      if (!n) continue;
      const sev = String(n.severity || '').toUpperCase();
      items.push({
        id: `notif-${n.id}`,
        title: String(n.title || 'Rally Update'),
        detail: String(n.message || ''),
        time: n.created_at ? formatActivityTime(n.created_at) : 'Recent',
        tone:
          sev === 'CRITICAL'
            ? 'critical'
            : sev === 'WARNING' || sev === 'HIGH'
              ? 'warning'
              : n.type === 'TRIP_COMPLETED'
                ? 'ok'
                : 'info',
      });
    }

    for (const t of recentTrips) {
      if (!t) continue;
      if (items.length >= 5) break;
      const tripIdStr = String(t.trip_id || '');
      const alreadyMentioned = tripIdStr ? items.some((i) => i.id.includes(tripIdStr)) : false;
      if (alreadyMentioned) continue;
      items.push({
        id: `trip-${tripIdStr || items.length}`,
        title: t.destination_name || t.name || 'Rally Trip',
        detail: `${t.member_count ?? 0} rider${t.member_count === 1 ? '' : 's'} · ${t.status || 'COMPLETED'}`,
        time: t.ended_at
          ? formatActivityTime(t.ended_at)
          : t.started_at
            ? formatActivityTime(t.started_at)
            : 'Recent',
        tone: t.status === 'COMPLETED' ? 'ok' : t.status === 'CANCELLED' ? 'warning' : 'info',
      });
    }

    return items.slice(0, 5);
  }, [group?.activeSOS, group?.alerts, group?.members, recentNotifications, recentTrips]);

  const handleCopyCode = () => {
    if (!group?.joinCode) return;
    navigator.clipboard?.writeText(group.joinCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div className="min-h-full bg-black text-white">
      {/* Top Header */}
      <header className="sticky top-0 z-20 bg-black/85 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Overview
            </p>
            <h1 className="text-lg md:text-xl font-semibold text-white truncate">
              Welcome back, {displayName}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <span
              className={`px-3 py-1.5 rounded-full border text-xs font-medium flex items-center gap-1.5 ${
                gpsStatus === 'permission_denied' || gpsStatus === 'unavailable'
                  ? 'bg-red-950/30 border-red-500/30 text-[#EF4444]'
                  : isTracking
                    ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                    : 'bg-[#121215] border-white/[0.08] text-zinc-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  gpsStatus === 'permission_denied' || gpsStatus === 'unavailable'
                    ? 'bg-[#EF4444]'
                    : isTracking
                      ? 'bg-[#10B981]'
                      : 'bg-zinc-500'
                }`}
              />
              {gpsStatusLabel}
            </span>

            <span className="hidden sm:inline-flex px-3 py-1.5 rounded-full bg-[#121215] border border-white/[0.08] text-xs font-medium text-zinc-300 items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  connectionStatus === 'CONNECTED' ? 'bg-[#10B981]' : 'bg-zinc-500'
                }`}
              />
              {connectionStatus === 'CONNECTED' ? 'Sync Live' : 'Standby'}
            </span>

            {group && (
              <button
                type="button"
                onClick={() => setChatOpen(true)}
                aria-label="Open convoy chat"
                className="relative h-9 px-3 rounded-full bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] flex items-center gap-1.5 text-xs font-medium text-white transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#0EA5E9]" />
                <span className="hidden sm:inline">Convoy Chat</span>
                {unreadChatCount > 0 && (
                  <span className="min-w-[16px] h-4 px-1 rounded-full bg-[#0EA5E9] text-black text-[10px] font-bold flex items-center justify-center">
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
              </button>
            )}

            <NotificationCenter />

            {/* Mobile quick link to Activities */}
            <Link
              href="/dashboard/activities"
              aria-label="Activities"
              className="md:hidden w-9 h-9 rounded-full bg-[#121215] border border-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white"
            >
              <Clock className="w-4 h-4" />
            </Link>
            <Link
              href="/dashboard/settings"
              aria-label="Account & Profile"
              className="md:hidden w-9 h-9 rounded-full bg-[#121215] border border-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white"
            >
              <Settings className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 space-y-6">
        {/* Active SOS Banner */}
        {group?.activeSOS && group.activeSOS.length > 0 && (
          <SOSBanner
            activeSOS={group.activeSOS}
            currentUserId={currentMember?.id ?? ''}
            onAcknowledge={(id) => (service as any).acknowledgeSOS?.(id)}
            onResolve={(id) => (service as any).resolveSOS?.(id)}
            onCancel={(id) => (service as any).cancelSOS?.(id)}
          />
        )}

        {/* Quick Actions */}
        <section className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/create-group"
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Create Rally</span>
          </Link>
          <Link
            href="/join-group"
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Users className="w-4 h-4 text-zinc-400" />
            <span>Join Rally</span>
          </Link>
          {group && (
            <>
              <Link
                href="/dashboard/trip"
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/30 text-[#10B981] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Navigation className="w-4 h-4" />
                <span>Open Live Trip</span>
              </Link>
              <Link
                href="/dashboard/route"
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0EA5E9]/15 hover:bg-[#0EA5E9]/25 border border-[#0EA5E9]/30 text-[#0EA5E9] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <RouteIcon className="w-4 h-4" />
                <span>Route Planner</span>
              </Link>
            </>
          )}
        </section>

        {/* Overview Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="rounded-2xl bg-[#121215] border border-white/[0.08] p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-zinc-400">Active Trips</p>
              <p className="text-2xl font-semibold text-white mt-1 tabular-nums">
                {loading ? '—' : activeTripsCount}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 flex items-center justify-center text-[#10B981]">
              <Navigation className="w-5 h-5" />
            </div>
          </div>

          <div className="rounded-2xl bg-[#121215] border border-white/[0.08] p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-zinc-400">Total Groups</p>
              <p className="text-2xl font-semibold text-white mt-1 tabular-nums">
                {totalGroups ?? (group ? 1 : '—')}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#0EA5E9]/10 border border-[#0EA5E9]/30 flex items-center justify-center text-[#0EA5E9]">
              <Users className="w-5 h-5" />
            </div>
          </div>

          <Link
            href="/dashboard/history"
            className="rounded-2xl bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] p-4 flex items-center justify-between transition-colors"
          >
            <div>
              <p className="text-xs text-zinc-400">Completed Trips</p>
              <p className="text-2xl font-semibold text-white mt-1 tabular-nums">
                {completedTripsCount ?? '—'}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-zinc-300">
              <Clock className="w-5 h-5" />
            </div>
          </Link>
        </section>

        {/* Main Grid: Active Rally + Quick Map Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Active Rally Card */}
          <section className="lg:col-span-5 rounded-2xl bg-[#121215] border border-white/[0.08] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Active Rally
                </span>
                {group && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      isTripActive
                        ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                        : 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[#F59E0B]'
                    }`}
                  >
                    {isTripActive ? 'ACTIVE' : group.sessionStatus || 'CREATED'}
                  </span>
                )}
              </div>

              {group ? (
                <div className="space-y-3.5">
                  <div>
                    <h2 className="text-lg font-semibold text-white truncate">{group.name}</h2>
                    <p className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 text-[#0EA5E9] shrink-0" />
                      <span>
                        {group.destination && group.destination !== 'Destination'
                          ? group.destination
                          : 'Destination not set yet'}
                      </span>
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-[#18181b] border border-white/[0.08] p-3">
                      <p className="text-[11px] text-zinc-500">Members</p>
                      <p className="text-sm font-semibold text-white mt-0.5 tabular-nums">
                        {onlineCount}/{totalMembers} online
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] p-3 text-left flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] text-zinc-500">Join Code</p>
                        <p className="text-sm font-mono font-semibold text-white truncate mt-0.5">
                          {group.joinCode}
                        </p>
                      </div>
                      {copiedCode ? (
                        <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      )}
                    </button>
                  </div>

                  {group.meetupName && (
                    <div className="rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 px-3 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#F59E0B]">
                          Confirmed Meetup
                        </p>
                        <p className="text-xs font-medium text-white truncate">{group.meetupName}</p>
                      </div>
                      <MapPin className="w-4 h-4 text-[#F59E0B] shrink-0" />
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-6 text-center space-y-2">
                  <div className="w-11 h-11 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center mx-auto">
                    <Compass className="w-5 h-5 text-zinc-400" />
                  </div>
                  <p className="text-sm font-semibold text-white">No active rally</p>
                  <p className="text-xs text-zinc-400">
                    Create a rally or join one with an invitation code to coordinate live.
                  </p>
                </div>
              )}
            </div>

            {group && (
              <div className="flex items-center gap-2 pt-1">
                <Link
                  href="/dashboard/trip"
                  className="flex-1 py-2.5 px-3 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Live Trip</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href="/dashboard/members"
                  className="py-2.5 px-3.5 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] text-white text-xs font-semibold transition-colors"
                >
                  Members
                </Link>
              </div>
            )}
          </section>

          {/* Quick Map Preview */}
          <section className="lg:col-span-7 rounded-2xl bg-[#121215] border border-white/[0.08] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white">Quick Map Preview</span>
                {group && (
                  <span className="text-[11px] text-zinc-400">
                    · {onlineCount} active
                  </span>
                )}
              </div>
              <Link
                href={group ? '/dashboard/trip' : '/dashboard/route'}
                className="text-xs font-medium text-[#0EA5E9] hover:underline flex items-center gap-1"
              >
                <span>{group ? 'Open Live Trip' : 'Plan Route'}</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="h-[260px] sm:h-[300px] w-full relative">
              <LiveMap
                group={group ?? undefined}
                alerts={group?.alerts}
                droppedPins={group?.droppedPins}
                recenterTrigger={recenterTrigger}
                hideBuiltInControls
              />
              <button
                type="button"
                onClick={() => {
                  locationStore.requestPreviewLocation();
                  setRecenterTrigger((n) => n + 1);
                }}
                aria-label="Center on my location"
                title="Center on my location"
                className="absolute bottom-3 right-3 z-10 w-9 h-9 rounded-full bg-black/80 hover:bg-zinc-900 border border-white/[0.14] text-white flex items-center justify-center shadow-lg transition-colors"
              >
                <LocateFixed className="w-4 h-4 text-[#10B981]" />
              </button>
              {!location && gpsStatus === 'permission_denied' && (
                <div className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded-full bg-black/80 border border-amber-500/30 text-[11px] text-amber-300">
                  Location permission blocked in browser
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Bottom 3-Column Section: AI Insights, Recent Activity, Safety Overview */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* AI Insights (Read-only intelligence — never auto-generates AI meetup on dashboard) */}
          <section className="rounded-2xl bg-[#121215] border border-white/[0.08] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0EA5E9]" />
                <h2 className="text-sm font-semibold text-white">AI Insights</h2>
              </div>
              {healthLabel && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#18181b] border border-white/[0.08] text-zinc-300">
                  {healthLabel}
                </span>
              )}
            </div>

            {group ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl bg-[#18181b] border border-white/[0.08] p-3 space-y-1">
                  <p className="text-[11px] text-zinc-500">Meetup Intelligence</p>
                  {group.meetupName ? (
                    <p className="text-white font-medium">
                      Assembly set at <span className="text-[#F59E0B]">{group.meetupName}</span>
                    </p>
                  ) : (
                    <p className="text-zinc-300">
                      {isLeader
                        ? 'Open Route Planner to generate AI meetup points from live member locations.'
                        : 'Waiting for the leader to confirm a meetup point.'}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-[#18181b] border border-white/[0.08] p-3">
                    <p className="text-[11px] text-zinc-500">Route ETA</p>
                    <p className="text-sm font-semibold text-white mt-0.5 tabular-nums">
                      {etaMinutes != null ? `~${etaMinutes} min` : 'Not planned'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#18181b] border border-white/[0.08] p-3">
                    <p className="text-[11px] text-zinc-500">Distance</p>
                    <p className="text-sm font-semibold text-white mt-0.5 tabular-nums">
                      {distanceKm != null ? `${distanceKm} km` : '—'}
                    </p>
                  </div>
                </div>

                {healthScore != null && (
                  <div className="rounded-xl bg-[#18181b] border border-white/[0.08] p-3 flex items-center justify-between">
                    <span className="text-zinc-400 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-[#10B981]" />
                      Convoy Health Score
                    </span>
                    <span className="font-mono font-semibold text-white">{healthScore}/100</span>
                  </div>
                )}

                <Link
                  href="/dashboard/route"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0EA5E9] hover:underline"
                >
                  <span>Open Route &amp; Meetup Planner</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            ) : (
              <p className="text-xs text-zinc-400">
                Join or create a rally to view live ETA, route intelligence, and meetup readiness.
              </p>
            )}
          </section>

          {/* Recent Activity */}
          <section className="rounded-2xl bg-[#121215] border border-white/[0.08] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Recent Activity</h2>
              {group && (
                <Link href="/dashboard/members" className="text-xs text-zinc-400 hover:text-white">
                  Members
                </Link>
              )}
            </div>

            {recentActivity.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No recent rally activity yet. Member updates and trip events will appear here.
              </p>
            ) : (
              <div className="space-y-2.5">
                {recentActivity.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#18181b] border border-white/[0.08] px-3 py-2.5 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{item.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">{item.detail}</p>
                    </div>
                    <span
                      className={`text-[10px] font-medium whitespace-nowrap shrink-0 ${
                        item.tone === 'critical'
                          ? 'text-[#EF4444]'
                          : item.tone === 'warning'
                            ? 'text-[#F59E0B]'
                            : item.tone === 'ok'
                              ? 'text-[#10B981]'
                              : 'text-zinc-500'
                      }`}
                    >
                      {item.time}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Safety Overview */}
          <section className="rounded-2xl bg-[#121215] border border-white/[0.08] p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {activeSosCount > 0 ? (
                    <ShieldAlert className="w-4 h-4 text-[#EF4444]" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                  )}
                  <h2 className="text-sm font-semibold text-white">Safety Overview</h2>
                </div>
                <Link href="/dashboard/alerts" className="text-xs text-[#0EA5E9] hover:underline">
                  View Alerts
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div
                  className={`rounded-xl border p-3 ${
                    activeSosCount > 0
                      ? 'bg-red-950/30 border-red-500/30'
                      : 'bg-[#18181b] border-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <Siren className={`w-3.5 h-3.5 ${activeSosCount > 0 ? 'text-[#EF4444]' : 'text-zinc-400'}`} />
                    <span>Unresolved SOS</span>
                  </div>
                  <p
                    className={`text-xl font-semibold mt-1 tabular-nums ${
                      activeSosCount > 0 ? 'text-[#EF4444]' : 'text-white'
                    }`}
                  >
                    {activeSosCount}
                  </p>
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    unreadAlertsCount > 0 || activeAlerts.length > 0
                      ? 'bg-amber-950/20 border-[#F59E0B]/30'
                      : 'bg-[#18181b] border-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <Bell className={`w-3.5 h-3.5 ${activeAlerts.length > 0 ? 'text-[#F59E0B]' : 'text-zinc-400'}`} />
                    <span>Unread Alerts</span>
                  </div>
                  <p className="text-xl font-semibold text-white mt-1 tabular-nums">
                    {unreadAlertsCount || activeAlerts.length}
                  </p>
                </div>
              </div>

              <p className="text-xs text-zinc-400">
                {activeSosCount > 0
                  ? `${activeSosCount} active emergency SOS alert${activeSosCount > 1 ? 's' : ''} require attention.`
                  : activeAlerts.length > 0
                    ? `${activeAlerts.length} active safety alert${activeAlerts.length > 1 ? 's' : ''} in your convoy.`
                    : 'All convoy riders are currently safe with no unresolved incidents.'}
              </p>
            </div>

            <Link
              href={activeSosCount > 0 || activeAlerts.length > 0 ? '/dashboard/alerts' : '/dashboard/trip'}
              className="w-full py-2.5 px-3 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
            >
              {activeSosCount > 0 ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444]" />
                  <span>Respond to SOS</span>
                </>
              ) : (
                <>
                  <span>Open Live Trip &amp; SOS</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
