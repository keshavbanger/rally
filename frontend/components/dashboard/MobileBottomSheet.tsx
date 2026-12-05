'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Flag,
  LocateFixed,
  MapPin,
  Navigation,
  Route as RouteIcon,
} from 'lucide-react';
import type { Group } from '@/lib/mock/types';
import type { GpsStatus } from '@/hooks/useLocation';
import { calculateDistanceMeters, formatRelativeDistance } from '@/lib/geo/distance';

export type QuickActionKind = 'fuel_stop' | 'hazard_flat' | 'quick_break' | 'drop_pin';

export interface MobileBottomSheetProps {
  group: Group;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  isLeader: boolean;
  currentSpeedKmh: number;
  currentCoords?: { lat: number; lng: number } | null;
  onMarkArrived: () => void | Promise<void>;
  onMarkReady?: () => void | Promise<void>;
  onStartTrip: () => void | Promise<void>;
  onEndTrip?: () => void;
  onQuickAction?: (action: QuickActionKind) => void;
  onFocusMember?: (memberId: string) => void;
  gpsStatus?: GpsStatus;
  isTracking?: boolean;
  onToggleTracking?: () => void;
  actionBusy?: boolean;
  actionError?: string | null;
}

const isReadyOrArrived = (status?: string) => status === 'ARRIVED' || status === 'READY';

export default function MobileBottomSheet({
  group,
  expanded,
  onExpandedChange,
  isLeader,
  currentSpeedKmh,
  currentCoords,
  onMarkArrived,
  onMarkReady,
  onStartTrip,
  onEndTrip,
  onQuickAction,
  onFocusMember,
  gpsStatus,
  isTracking,
  onToggleTracking,
  actionBusy = false,
  actionError = null,
}: MobileBottomSheetProps) {
  const [copiedCode, setCopiedCode] = useState(false);

  const currentMember = group.members.find((m) => m.isCurrentUser);
  const hasMeetup = Boolean(group.meetupName && group.meetupLat && group.meetupLng);
  const hasDestination = Boolean(
    group.destination &&
      group.destination !== 'Destination' &&
      group.destinationLat !== 0 &&
      group.destinationLng !== 0
  );
  const isTripActive = group.tripStatus === 'ACTIVE' || group.sessionStatus === 'ACTIVE';
  const isMeetupStage =
    group.journeyMode === 'MEETUP_FIRST' &&
    !isTripActive &&
    hasMeetup;

  const readyCount = group.members.filter((m) => isReadyOrArrived(m.arrivalStatus)).length;
  const totalCount = group.members.length || 1;
  const readinessPct = Math.min(100, Math.round((readyCount / totalCount) * 100));

  const primaryTitle = isMeetupStage
    ? group.meetupName || 'Meetup Point'
    : hasDestination
      ? group.destination
      : 'No Route Set';

  const myLiveCoords =
    currentCoords && (currentCoords.lat !== 0 || currentCoords.lng !== 0)
      ? currentCoords
      : currentMember && (currentMember.lat !== 0 || currentMember.lng !== 0)
        ? { lat: currentMember.lat, lng: currentMember.lng }
        : null;

  const otherDistances = myLiveCoords
    ? group.members
        .filter((m) => !m.isCurrentUser && (m.lat !== 0 || m.lng !== 0))
        .map((m) => ({
          id: m.id,
          firstName: (m.name || 'Rider').split(' ')[0],
          meters: calculateDistanceMeters(myLiveCoords.lat, myLiveCoords.lng, m.lat, m.lng),
        }))
    : [];

  const farthestOther =
    otherDistances.length > 0
      ? otherDistances.reduce((max, cur) => (cur.meters > max.meters ? cur : max), otherDistances[0])
      : null;

  const separationText = farthestOther
    ? farthestOther.meters < 20
      ? otherDistances.length === 1
        ? `${farthestOther.firstName} · Right with you`
        : 'All riders together'
      : `${farthestOther.firstName} · ${formatRelativeDistance(farthestOther.meters)}`
    : null;

  const stageLabel = isTripActive
    ? 'Live Convoy Ride'
    : isMeetupStage
      ? 'Meetup Assembly'
      : hasDestination
        ? 'Planned Convoy Route'
        : 'Convoy Setup';

  const healthScore = group.groupHealth?.health_score ?? group.risk?.score ?? 100;
  const healthLabel =
    group.groupHealth?.status_label ??
    (group.activeSOS && group.activeSOS.length > 0
      ? 'RISK'
      : healthScore >= 85
        ? 'OPTIMAL'
        : healthScore >= 70
          ? 'STABLE'
          : healthScore >= 50
            ? 'ATTENTION'
            : 'RISK');

  const gpsSummary =
    gpsStatus === 'permission_denied'
      ? 'GPS Denied'
      : gpsStatus === 'unsupported'
        ? 'GPS Unsupported'
        : gpsStatus === 'unavailable'
          ? 'GPS Unavailable'
          : isTracking
            ? 'Sharing GPS'
            : 'GPS Paused';

  const handleCopyCode = () => {
    if (!group.joinCode) return;
    navigator.clipboard?.writeText(group.joinCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const renderPrimaryCTA = () => {
    if (!hasMeetup && !hasDestination) {
      return isLeader ? (
        <Link
          href="/dashboard/route"
          className="w-full min-h-[48px] py-3.5 px-4 rounded-xl bg-white hover:bg-zinc-200 text-black text-sm font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors"
        >
          <MapPin className="w-4 h-4 shrink-0" />
          <span>Plan Route &amp; AI Meetup</span>
        </Link>
      ) : (
        <div className="w-full min-h-[48px] py-3.5 px-4 rounded-xl bg-[#18181b] border border-white/[0.08] text-zinc-400 text-sm font-medium flex items-center justify-center">
          Waiting for Leader to Set Route
        </div>
      );
    }

    if (isMeetupStage && !isReadyOrArrived(currentMember?.arrivalStatus)) {
      return (
        <button
          type="button"
          onClick={onMarkArrived}
          disabled={actionBusy}
          className="w-full min-h-[48px] py-3.5 px-4 rounded-xl bg-[#10B981] hover:bg-emerald-400 disabled:opacity-60 text-black text-sm font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors"
        >
          <Check className="w-4 h-4 stroke-[2.5] shrink-0" />
          <span>{actionBusy ? 'Updating Status...' : "I've Arrived at Meetup"}</span>
        </button>
      );
    }

    if (isMeetupStage && !isLeader && currentMember?.arrivalStatus === 'ARRIVED' && onMarkReady) {
      return (
        <button
          type="button"
          onClick={onMarkReady}
          disabled={actionBusy}
          className="w-full min-h-[48px] py-3.5 px-4 rounded-xl bg-[#0EA5E9] hover:bg-sky-400 disabled:opacity-60 text-black text-sm font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors"
        >
          <Check className="w-4 h-4 stroke-[2.5] shrink-0" />
          <span>{actionBusy ? 'Updating Status...' : 'Mark Ready to Ride'}</span>
        </button>
      );
    }

    if (isLeader && !isTripActive) {
      return (
        <button
          type="button"
          onClick={onStartTrip}
          disabled={actionBusy}
          className="w-full min-h-[48px] py-3.5 px-4 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-sm font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors"
        >
          <Navigation className="w-4 h-4 shrink-0" />
          <span>{actionBusy ? 'Starting Convoy...' : 'Start Convoy Ride ->'}</span>
        </button>
      );
    }

    if (isLeader && isTripActive && onEndTrip) {
      return (
        <div className="grid grid-cols-2 gap-2.5">
          <Link
            href="/dashboard/route"
            className="min-h-[48px] py-3.5 px-3 rounded-xl bg-[#0EA5E9] hover:bg-sky-400 text-black text-sm font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors"
          >
            <RouteIcon className="w-4 h-4 shrink-0" />
            <span>Open Route</span>
          </Link>
          <button
            type="button"
            onClick={onEndTrip}
            disabled={actionBusy}
            className="min-h-[48px] py-3.5 px-3 rounded-xl bg-[#EF4444] hover:bg-red-500 disabled:opacity-60 text-white text-sm font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors"
          >
            <Flag className="w-4 h-4 shrink-0" />
            <span>End Trip</span>
          </button>
        </div>
      );
    }

    return (
      <Link
        href="/dashboard/route"
        className="w-full min-h-[48px] py-3.5 px-4 rounded-xl bg-[#0EA5E9] hover:bg-sky-400 text-black text-sm font-semibold tracking-tight flex items-center justify-center gap-2 transition-colors"
      >
        <RouteIcon className="w-4 h-4 shrink-0" />
        <span>Open Route Planner</span>
      </Link>
    );
  };

  return (
    <section
      aria-label="Convoy Trip Sheet"
      className="absolute bottom-[calc(64px+env(safe-area-inset-bottom))] md:bottom-0 left-0 right-0 z-30 md:max-w-xl md:mx-auto rounded-t-3xl border-t md:border-x border-white/[0.08] bg-[#121215]/95 backdrop-blur-xl text-white shadow-2xl transition-all duration-200"
    >
      {/* Grab Handle */}
      <button
        type="button"
        onClick={() => onExpandedChange(!expanded)}
        aria-label={expanded ? 'Collapse trip sheet' : 'Expand trip sheet'}
        className="w-full pt-2 pb-1 flex items-center justify-center focus:outline-none"
      >
        <span className="w-10 h-1 bg-zinc-700 rounded-full block" />
      </button>

      {/* Main Summary & Single Primary CTA */}
      <div className="px-4 pb-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                isTripActive
                  ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                  : isMeetupStage
                    ? 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[#F59E0B]'
                    : 'bg-white/[0.05] border-white/[0.08] text-white'
              }`}
            >
              {isMeetupStage ? (
                <MapPin className="w-4 h-4" />
              ) : (
                <Navigation className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-medium uppercase tracking-wider ${
                    isTripActive
                      ? 'text-[#10B981]'
                      : isMeetupStage
                        ? 'text-[#F59E0B]'
                        : 'text-zinc-400'
                  }`}
                >
                  {stageLabel}
                </span>
              </div>
              <h2 className="text-base font-semibold text-white truncate">
                {primaryTitle}
              </h2>
              {isMeetupStage && hasDestination && (
                <p className="text-xs text-zinc-400 truncate mt-0.5">
                  Destination: {group.destination}
                </p>
              )}
              {!isMeetupStage && group.trip?.distanceKm > 0 && (
                <p className="text-xs text-zinc-400 truncate mt-0.5 tabular-nums">
                  {group.trip.distanceKm.toFixed(1)} km · ~{group.trip.durationMin} min
                </p>
              )}
              {separationText && (
                <p className="text-xs text-zinc-300 font-medium truncate mt-0.5">
                  {separationText}
                </p>
              )}
            </div>
          </div>

          {/* Right: Readiness/Health + Speed + Expand Chevron */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right">
              <div className="text-xs font-semibold tabular-nums text-white">
                {isTripActive ? `Health ${healthScore}` : `${readyCount}/${totalCount} Ready`}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-zinc-400">
                {currentSpeedKmh} km/h
              </div>
            </div>
            <button
              type="button"
              onClick={() => onExpandedChange(!expanded)}
              aria-label={expanded ? 'Hide details' : 'Show details'}
              className="w-8 h-8 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white transition-colors"
            >
              {expanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {actionError && (
          <div className="rounded-xl bg-red-950/40 border border-red-500/30 px-3 py-2 text-xs text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
            <span className="truncate">{actionError}</span>
          </div>
        )}

        {/* Single Full-Width CTA */}
        <div>{renderPrimaryCTA()}</div>
      </div>

      {/* Expandable Convoy Details */}
      {expanded && (
        <div className="px-4 pb-5 pt-3 border-t border-white/[0.08] max-h-[52dvh] overflow-y-auto space-y-4">
          {/* GPS Sharing + Group Health Row */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[#18181b] border border-white/[0.08] px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-zinc-500">Location Sharing</p>
                <p
                  className={`text-xs font-semibold truncate ${
                    gpsStatus === 'permission_denied' || gpsStatus === 'unavailable'
                      ? 'text-[#EF4444]'
                      : isTracking
                        ? 'text-[#10B981]'
                        : 'text-zinc-300'
                  }`}
                >
                  {gpsSummary}
                </p>
              </div>
              {onToggleTracking && (
                <button
                  type="button"
                  onClick={onToggleTracking}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors shrink-0 ${
                    isTracking
                      ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981] hover:bg-[#10B981]/20'
                      : 'bg-white text-black border-white hover:bg-zinc-200'
                  }`}
                >
                  {isTracking ? 'Pause' : 'Share'}
                </button>
              )}
            </div>

            <Link
              href="/dashboard/trip"
              className="rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] px-3 py-2.5 flex items-center justify-between gap-2 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-[11px] text-zinc-500">Convoy Health</p>
                <p className="text-xs font-semibold text-white truncate tabular-nums">
                  {healthScore}/100 · {healthLabel}
                </p>
              </div>
              <Activity className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
            </Link>
          </div>

          {/* Quick Convoy Pins / Actions */}
          {onQuickAction && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Quick Convoy Signals
              </span>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { id: 'fuel_stop', emoji: '⛽', label: 'Fuel' },
                    { id: 'hazard_flat', emoji: '⚠️', label: 'Hazard' },
                    { id: 'quick_break', emoji: '☕', label: 'Break' },
                    { id: 'drop_pin', emoji: '📍', label: 'Pin' },
                  ] as const
                ).map((qa) => (
                  <button
                    key={qa.id}
                    type="button"
                    onClick={() => onQuickAction(qa.id)}
                    className="rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] py-2 px-1 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-zinc-200 transition-colors active:scale-95"
                  >
                    <span className="text-sm leading-none">{qa.emoji}</span>
                    <span>{qa.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Clean Monochrome Readiness Bar */}
          <div className="rounded-2xl bg-[#18181b] border border-white/[0.08] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-white">
                Readiness: {readinessPct}%
              </span>
              <span className="text-xs text-zinc-400">
                {readyCount} of {totalCount} Members Ready
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#10B981] transition-all duration-300"
                style={{ width: `${readinessPct}%` }}
              />
            </div>
          </div>

          {/* Invite Code + Route Planner Link */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopyCode}
              className="rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-colors"
            >
              <div className="min-w-0">
                <p className="text-[11px] text-zinc-500">Convoy Code</p>
                <p className="text-xs font-mono font-semibold text-white truncate">
                  {group.joinCode}
                </p>
              </div>
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              )}
            </button>

            <Link
              href="/dashboard/route"
              className="rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] px-3 py-2.5 flex items-center justify-between gap-2 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-[11px] text-zinc-500">Navigation</p>
                <p className="text-xs font-semibold text-white truncate">
                  Route &amp; Meetup
                </p>
              </div>
              <RouteIcon className="w-3.5 h-3.5 text-[#0EA5E9] shrink-0" />
            </Link>
          </div>

          {/* Compact Rider Mini-List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Convoy Riders ({group.members.length})
              </span>
              <Link
                href="/dashboard/members"
                className="text-xs font-medium text-zinc-400 hover:text-white transition-colors"
              >
                View All
              </Link>
            </div>
            <div className="space-y-1.5">
              {group.members.map((member) => {
                const isMemberReady = isReadyOrArrived(member.arrivalStatus);
                const badgeText =
                  member.arrivalStatus === 'READY'
                    ? 'Ready'
                    : member.arrivalStatus === 'ARRIVED'
                      ? 'Arrived'
                      : 'En Route';
                const hasCoords = member.lat !== 0 || member.lng !== 0;
                const memberDistMeters =
                  !member.isCurrentUser && myLiveCoords && hasCoords
                    ? calculateDistanceMeters(myLiveCoords.lat, myLiveCoords.lng, member.lat, member.lng)
                    : null;
                return (
                  <div
                    key={member.id}
                    className="rounded-xl bg-[#18181b] border border-white/[0.08] px-3 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          member.online ? 'bg-[#10B981]' : 'bg-zinc-600'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium text-white truncate">
                            {member.name}
                          </span>
                          {member.role === 'Leader' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/[0.06] text-[10px] font-medium text-zinc-300 shrink-0">
                              <Crown className="w-2.5 h-2.5 text-[#F59E0B]" />
                              Lead
                            </span>
                          )}
                        </div>
                        {memberDistMeters != null && (
                          <p className="text-[11px] text-zinc-400 truncate">
                            {formatRelativeDistance(memberDistMeters)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {onFocusMember && hasCoords && (
                        <button
                          type="button"
                          onClick={() => onFocusMember(member.id)}
                          title="Locate rider on map"
                          className="p-1 rounded-md bg-black/40 border border-white/[0.06] text-zinc-400 hover:text-white transition-colors"
                        >
                          <LocateFixed className="w-3 h-3" />
                        </button>
                      )}
                      <span className="text-xs font-mono tabular-nums text-zinc-300 bg-black/40 border border-white/[0.06] px-2 py-0.5 rounded-md">
                        {member.speedKmh} km/h
                      </span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                          isMemberReady
                            ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                            : 'bg-zinc-900 border-white/[0.08] text-zinc-400'
                        }`}
                      >
                        {badgeText}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Leader End / Cancel Rally OR Member Leave Rally Control */}
          {onEndTrip &&
            group.tripStatus !== 'COMPLETED' &&
            group.tripStatus !== 'CANCELLED' && (
              <button
                type="button"
                onClick={onEndTrip}
                disabled={actionBusy}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-red-950/30 hover:bg-red-950/50 border border-red-500/30 text-[#EF4444] text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>
                  {isLeader
                    ? isTripActive
                      ? 'End Trip'
                      : 'Cancel Rally'
                    : 'Leave Rally'}
                </span>
              </button>
            )}
        </div>
      )}
    </section>
  );
}
