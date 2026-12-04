'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useDragControls, type PanInfo } from 'framer-motion';
import {
  Check,
  ShieldAlert,
  ShieldCheck,
  Map,
  Users,
  BellRing,
  History,
  Settings,
  Copy,
  Navigation,
  Battery,
  ChevronUp,
  ChevronDown,
  Crown,
  Gauge,
} from 'lucide-react';
import type { Group } from '@/lib/mock/types';
import MeetupRecommender from '@/components/dashboard/MeetupRecommender';
import MeetupReadinessCard from '@/components/dashboard/MeetupReadinessCard';
import DestinationSuggestions from '@/components/dashboard/DestinationSuggestions';

export type SheetSnap = 'peek' | 'half' | 'full';

export type QuickActionId = 'fuel_stop' | 'hazard_flat' | 'quick_break' | 'drop_pin';

const QUICK_ACTIONS: ReadonlyArray<{
  id: QuickActionId;
  emoji: string;
  label: string;
}> = [
  { id: 'fuel_stop', emoji: '⛽', label: 'Need Fuel Stop' },
  { id: 'hazard_flat', emoji: '⚠️', label: 'Hazard / Flat Tyre' },
  { id: 'quick_break', emoji: '☕', label: 'Quick Break (5m)' },
  { id: 'drop_pin', emoji: '📍', label: 'Drop Pin' },
];

interface MobileBottomSheetProps {
  group: Group;
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  isLeader: boolean;
  onMarkArrived: () => void | Promise<void>;
  onStartTrip: () => void | Promise<void>;
  onQuickAction: (action: QuickActionId, label: string, emoji: string) => void;
  actionBusy?: boolean;
  sentQuickAction?: QuickActionId | null;
  onMeetupConfirmed?: (name: string, lat: number, lng: number) => void;
}

const SNAP_HEIGHT_VH: Record<SheetSnap, string> = {
  peek: '124px',
  half: '46dvh',
  full: '85dvh',
};

export default function MobileBottomSheet({
  group,
  snap,
  onSnapChange,
  isLeader,
  onMarkArrived,
  onStartTrip,
  onQuickAction,
  actionBusy = false,
  sentQuickAction = null,
  onMeetupConfirmed,
}: MobileBottomSheetProps) {
  const dragControls = useDragControls();
  const [batteryPct, setBatteryPct] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
    if (nav && typeof nav.getBattery === 'function') {
      nav
        .getBattery()
        .then((bat: any) => {
          if (bat && typeof bat.level === 'number') {
            setBatteryPct(Math.round(bat.level * 100));
          }
        })
        .catch(() => {});
    }
  }, []);

  const currentMember = group.members.find((m) => m.isCurrentUser);
  const hasMeetup = Boolean(group.meetupName && group.meetupLat && group.meetupLng);
  const hasDestination = Boolean(
    group.destination &&
      group.destination !== 'Destination' &&
      group.destinationLat !== 0 &&
      group.destinationLng !== 0
  );
  const isMeetupStage =
    hasMeetup &&
    (group.journeyMode === 'MEETUP_FIRST' || group.sessionStatus === 'MEETUP') &&
    group.sessionStatus !== 'ACTIVE';
  const isCurrentArrived =
    currentMember?.arrivalStatus === 'ARRIVED' || currentMember?.arrivalStatus === 'READY';

  const readyMembersCount = group.members.filter(
    (m) => m.arrivalStatus === 'ARRIVED' || m.arrivalStatus === 'READY'
  ).length;
  const activeAlertsCount = group.alerts.filter((a) => a.status === 'active').length;
  const etaMin = group.trip?.durationMin && group.trip.durationMin > 0 ? group.trip.durationMin : null;

  const targetChipText = hasMeetup
    ? `Gathering at Assembly Hub: ${group.meetupName}`
    : hasDestination
      ? `Destination: ${group.destination}`
      : 'Plan Meetup & Route in Route Planner';

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const { offset, velocity } = info;
    if (velocity.y < -350 || offset.y < -60) {
      onSnapChange(snap === 'peek' ? 'half' : 'full');
    } else if (velocity.y > 350 || offset.y > 60) {
      onSnapChange(snap === 'full' ? 'half' : 'peek');
    }
  };

  const handleCycleSnap = () => {
    if (snap === 'peek') onSnapChange('half');
    else if (snap === 'half') onSnapChange('full');
    else onSnapChange('peek');
  };

  const handleCopyCode = () => {
    if (!group.joinCode || typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(group.joinCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1500);
  };

  const riskBadgeStyle =
    group.risk.level === 'HIGH RISK' || activeAlertsCount > 0
      ? 'bg-[#FF334B]/15 border-[#FF334B]/40 text-[#FF334B]'
      : group.risk.level === 'MODERATE RISK'
        ? 'bg-[#FFB703]/15 border-[#FFB703]/40 text-[#FFB703]'
        : 'bg-[#00E676]/15 border-[#00E676]/40 text-[#00E676]';

  return (
    <motion.section
      aria-label="Convoy ride sheet"
      initial={false}
      animate={{ height: SNAP_HEIGHT_VH[snap] }}
      transition={{ type: 'spring', damping: 32, stiffness: 320 }}
      drag="y"
      dragControls={dragControls}
      dragListener={false}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={0.12}
      onDragEnd={handleDragEnd}
      className="fixed bottom-0 left-0 right-0 z-30 flex flex-col rounded-t-3xl border-t border-white/10 bg-[#0B0F19]/95 backdrop-blur-xl shadow-2xl text-white overflow-hidden pb-[env(safe-area-inset-bottom)]"
    >
      {/* ── Drag Handle & Snap Switcher ───────────────────────────────── */}
      <div
        onPointerDown={(e) => dragControls.start(e)}
        className="shrink-0 pt-2 pb-1.5 px-4 cursor-grab active:cursor-grabbing touch-none select-none"
      >
        <div className="w-12 h-1.5 bg-zinc-600 rounded-full mx-auto mb-2" />
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-tight truncate border ${
                hasMeetup
                  ? 'bg-[#FFB703]/15 border-[#FFB703]/40 text-[#FFB703]'
                  : 'bg-[#00B4D8]/15 border-[#00B4D8]/40 text-[#00B4D8]'
              }`}
            >
              <span className="truncate">{targetChipText}</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {etaMin !== null && (
              <span className="px-2 py-1 rounded-full bg-white/10 text-[11px] font-extrabold tracking-tight text-[#00E676] tabular-nums">
                ETA {etaMin}m
              </span>
            )}
            <button
              type="button"
              onClick={handleCycleSnap}
              aria-label={snap === 'full' ? 'Collapse sheet' : 'Expand sheet'}
              className="min-w-[48px] min-h-[36px] flex items-center justify-center rounded-full bg-white/5 hover:bg-white/10 text-zinc-300"
            >
              {snap === 'full' ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ── Primary Thumb Zone CTA (always visible across Peek / Half / Full) ─ */}
      <div className="shrink-0 px-4 pb-2.5">
        {isMeetupStage && !isCurrentArrived ? (
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void onMarkArrived()}
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#00D26A] hover:bg-[#00E676] active:scale-[0.99] text-black text-sm font-extrabold tracking-tight shadow-lg shadow-[#00D26A]/20 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>I&apos;VE ARRIVED AT MEETUP</span>
          </button>
        ) : isLeader && group.sessionStatus !== 'ACTIVE' ? (
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => void onStartTrip()}
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#19BFFF] hover:bg-[#00B4D8] active:scale-[0.99] text-black text-sm font-extrabold tracking-tight shadow-lg shadow-[#19BFFF]/20 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
          >
            <Navigation className="w-4 h-4 stroke-[2.5]" />
            <span>START CONVOY TRIP →</span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onSnapChange(snap === 'peek' ? 'half' : 'peek')}
              className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-[#00E676] text-black text-xs sm:text-sm font-extrabold tracking-tight flex items-center justify-center gap-1.5"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>{isCurrentArrived ? 'READY TO RIDE' : 'LIVE CONVOY'}</span>
            </button>
            <Link
              href="/dashboard/route"
              className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs sm:text-sm font-extrabold tracking-tight flex items-center justify-center gap-1.5"
            >
              <Map className="w-4 h-4 text-[#00B4D8]" />
              <span>Route Planner</span>
            </Link>
          </div>
        )}
      </div>

      {/* ── Snap 2 & 3 Content (Half + Full) ──────────────────────────── */}
      {snap !== 'peek' && (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-6 space-y-4">
          {/* Staged Route Progress Timeline */}
          <div className="rounded-2xl bg-black/50 border border-white/10 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold mb-2.5">
              <span className="text-[#00E676]">You</span>
              <span className={hasMeetup ? 'text-[#FFB703]' : 'text-zinc-500'}>
                Meetup Hub
              </span>
              <span className={hasDestination ? 'text-[#00B4D8]' : 'text-zinc-500'}>
                Destination
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-full bg-[#00E676] ring-4 ring-[#00E676]/20 shrink-0" />
              <div className="h-1 flex-1 rounded-full bg-gradient-to-r from-[#00E676] to-[#FFB703]" />
              <div
                className={`w-3.5 h-3.5 rounded-full shrink-0 border-2 border-white ${
                  hasMeetup ? 'bg-[#FFB703]' : 'bg-zinc-700'
                }`}
              />
              <div className="h-1 flex-1 rounded-full bg-gradient-to-r from-[#FFB703] to-[#00B4D8]" />
              <div
                className={`w-3.5 h-3.5 rounded-sm rotate-45 shrink-0 border border-white ${
                  hasDestination ? 'bg-[#00B4D8]' : 'bg-zinc-700'
                }`}
              />
            </div>
          </div>

          {/* Group Readiness Avatar Stack & Safety Badge */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex -space-x-2">
                {group.members.slice(0, 5).map((m) => {
                  const arrived =
                    m.arrivalStatus === 'ARRIVED' || m.arrivalStatus === 'READY';
                  return (
                    <div
                      key={m.id}
                      title={`${m.name} (${m.online ? 'Online' : 'Offline'})`}
                      className="relative w-9 h-9 rounded-full bg-zinc-800 border-2 border-[#0B0F19] flex items-center justify-center text-xs font-extrabold text-white"
                    >
                      {(m.name || 'M').charAt(0).toUpperCase()}
                      {arrived && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#00E676] border border-[#0B0F19] flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 text-black stroke-[3]" />
                        </span>
                      )}
                    </div>
                  );
                })}
                {group.members.length > 5 && (
                  <div className="w-9 h-9 rounded-full bg-zinc-800 border-2 border-[#0B0F19] flex items-center justify-center text-[11px] font-bold text-zinc-300">
                    +{group.members.length - 5}
                  </div>
                )}
              </div>
              <div className="text-xs">
                <p className="font-extrabold tracking-tight text-white">
                  {readyMembersCount}/{group.members.length} Ready
                </p>
                <p className="text-[11px] text-zinc-400">
                  {group.trip.distanceKm > 0
                    ? `${group.trip.distanceKm.toFixed(1)} km route`
                    : 'Convoy staging'}
                </p>
              </div>
            </div>

            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-extrabold tracking-tight ${riskBadgeStyle}`}
            >
              {activeAlertsCount > 0 ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>
                {activeAlertsCount > 0
                  ? `${activeAlertsCount} Alert${activeAlertsCount > 1 ? 's' : ''}`
                  : group.risk.level}
              </span>
            </div>
          </div>

          {/* One-Tap Quick Actions Bar */}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
              Convoy Quick Pings
            </p>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {QUICK_ACTIONS.map((qa) => {
                const justSent = sentQuickAction === qa.id;
                return (
                  <button
                    key={qa.id}
                    type="button"
                    onClick={() => onQuickAction(qa.id, qa.label, qa.emoji)}
                    className={`shrink-0 min-h-[48px] px-3.5 py-2.5 rounded-2xl border text-xs font-extrabold tracking-tight flex items-center gap-1.5 transition-all active:scale-95 ${
                      justSent
                        ? 'bg-[#00E676]/20 border-[#00E676] text-[#00E676]'
                        : 'bg-zinc-900 border-white/10 hover:border-white/25 text-white'
                    }`}
                  >
                    <span className="text-sm">{qa.emoji}</span>
                    <span>{justSent ? 'Sent!' : qa.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── Snap 3 Full Sheet Content ─────────────────────────────── */}
          {snap === 'full' && (
            <div className="space-y-4 pt-2 border-t border-white/10">
              {/* Mobile/Tactical Quick Nav Links */}
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {[
                  { label: 'Route Planner', href: '/dashboard/route', icon: Map },
                  { label: 'Members', href: '/dashboard/members', icon: Users },
                  { label: 'Alerts', href: '/dashboard/alerts', icon: BellRing },
                  { label: 'History', href: '/dashboard/history', icon: History },
                  { label: 'Settings', href: '/dashboard/settings', icon: Settings },
                ].map((navItem) => {
                  const Icon = navItem.icon;
                  return (
                    <Link
                      key={navItem.href}
                      href={navItem.href}
                      className="min-h-[48px] px-2.5 py-2 rounded-2xl bg-zinc-900 border border-white/10 hover:border-[#00B4D8]/50 flex flex-col items-center justify-center gap-1 text-[11px] font-bold text-zinc-200"
                    >
                      <Icon className="w-4 h-4 text-[#00B4D8]" />
                      <span className="truncate max-w-full">{navItem.label}</span>
                    </Link>
                  );
                })}
              </div>

              {/* Detailed Member List (Speeds, Battery, Last-Seen) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
                    Convoy Riders ({group.members.length})
                  </h3>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-mono font-bold text-[#00B4D8] flex items-center gap-1.5"
                  >
                    <span>{group.joinCode}</span>
                    {copiedCode ? (
                      <Check className="w-3 h-3 text-[#00E676]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>

                <div className="space-y-2">
                  {group.members.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-2xl bg-zinc-900/90 border border-white/10 flex items-center justify-between gap-2 min-w-0"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative w-10 h-10 rounded-full bg-zinc-800 border border-white/15 flex items-center justify-center text-sm font-extrabold shrink-0">
                          {(m.name || 'M').charAt(0).toUpperCase()}
                          {m.role === 'Leader' && (
                            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#FFB703] text-black flex items-center justify-center">
                              <Crown className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-bold text-white truncate">
                              {m.name} {m.isCurrentUser ? '(You)' : ''}
                            </p>
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                m.online ? 'bg-[#00E676]' : 'bg-zinc-500'
                              }`}
                            />
                          </div>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {m.online ? 'Online' : `Offline · ${m.lastSeen}`} ·{' '}
                            {m.locationAgeLabel || 'Live GPS'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0 text-right">
                        {m.isCurrentUser && batteryPct !== null && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400">
                            <Battery className="w-3.5 h-3.5 text-[#00E676]" />
                            {batteryPct}%
                          </span>
                        )}
                        <div className="px-2.5 py-1 rounded-xl bg-black/60 border border-white/10 text-xs font-extrabold tabular-nums text-[#00E676] flex items-center gap-1">
                          <Gauge className="w-3 h-3" />
                          <span>{m.speedKmh ?? 0} km/h</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Multi-Stop Waypoints Summary if configured */}
              {(group.waypoints?.length ?? 0) > 0 && (
                <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-white/10 space-y-2">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#00B4D8]">
                    Planned Stops ({group.waypoints!.length})
                  </p>
                  <div className="space-y-1.5">
                    {group.waypoints!.map((wp, idx) => (
                      <div key={idx} className="text-xs text-zinc-200 flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#00B4D8]/20 text-[#00B4D8] font-bold text-[10px] flex items-center justify-center shrink-0">
                          {wp.order ?? idx + 1}
                        </span>
                        <span className="truncate">{wp.name || `Stop ${idx + 1}`}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Meetup Coordination, AI Recommendations & Destination Suggestions */}
              {group.id && (
                <div className="space-y-4">
                  <MeetupRecommender
                    groupId={group.id}
                    isLeader={isLeader}
                    currentMeetupName={group.meetupName}
                    onMeetupConfirmed={onMeetupConfirmed}
                  />
                  {group.journeyMode === 'MEETUP_FIRST' && (
                    <MeetupReadinessCard
                      groupId={group.id}
                      isLeader={isLeader}
                      meetupName={group.meetupName}
                    />
                  )}
                  <DestinationSuggestions groupId={group.id} isLeader={isLeader} />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </motion.section>
  );
}
