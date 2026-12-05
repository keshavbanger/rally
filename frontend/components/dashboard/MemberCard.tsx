'use client';

import { Crown, Navigation } from 'lucide-react';
import { calculateDistanceMeters, formatRelativeDistance } from '@/lib/geo/distance';
import type { Member } from '@/lib/mock/types';

interface MemberCardProps {
  member: Member;
  currentCoords?: { lat: number; lng: number } | null;
  onClick: () => void;
}

export default function MemberCard({ member, currentCoords, onClick }: MemberCardProps) {
  const isReady = member.arrivalStatus === 'ARRIVED' || member.arrivalStatus === 'READY';
  const badgeText =
    member.arrivalStatus === 'READY'
      ? 'Ready'
      : member.arrivalStatus === 'ARRIVED'
        ? 'Arrived'
        : 'En Route';
  const initials =
    member.name
      .split(' ')
      .map((p) => p[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?';

  const hasMemberCoords = member.lat !== 0 || member.lng !== 0;
  const hasCurrentCoords =
    Boolean(currentCoords) && (currentCoords!.lat !== 0 || currentCoords!.lng !== 0);

  const liveDistanceMeters =
    !member.isCurrentUser && hasMemberCoords && hasCurrentCoords
      ? calculateDistanceMeters(currentCoords!.lat, currentCoords!.lng, member.lat, member.lng)
      : member.distanceFromGroupM != null && member.distanceFromGroupM > 0
        ? Math.round(member.distanceFromGroupM)
        : null;

  const distanceLabel = member.isCurrentUser
    ? 'Your location'
    : !member.locationSharing
      ? 'Location paused'
      : member.isLocationStale
        ? 'Stale GPS'
        : liveDistanceMeters != null
          ? formatRelativeDistance(liveDistanceMeters)
          : hasMemberCoords
            ? 'Live GPS'
            : 'Waiting for GPS';

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] rounded-2xl p-4 flex items-center justify-between gap-3 transition-colors"
    >
      {/* Left: Avatar + Name + Role/Distance */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="relative w-10 h-10 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center shrink-0 text-xs font-semibold text-white">
          {member.role === 'Leader' ? (
            <Crown className="w-4 h-4 text-[#F59E0B]" />
          ) : (
            <span>{initials}</span>
          )}
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#121215] ${
              member.online ? 'bg-[#10B981]' : 'bg-zinc-600'
            }`}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-semibold text-white truncate">
              {member.name}
            </span>
            {member.isCurrentUser && (
              <span className="text-[11px] font-medium text-zinc-400 shrink-0">
                (You)
              </span>
            )}
            {member.role === 'Leader' && (
              <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] font-medium text-zinc-300 shrink-0">
                Leader
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-zinc-400 mt-0.5 truncate">
            <span className="inline-flex items-center gap-1 shrink-0">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  member.online ? 'bg-[#10B981]' : 'bg-zinc-600'
                }`}
              />
              {member.online ? 'Online' : member.lastSeen || 'Offline'}
            </span>
            <span className="text-zinc-600">·</span>
            <span
              className={
                member.isLocationStale
                  ? 'text-[#F59E0B] truncate'
                  : 'text-zinc-300 font-medium truncate'
              }
            >
              {distanceLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Right: Speed Chip & Arrival Status */}
      <div className="flex flex-col items-end gap-1.5 shrink-0">
        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/50 border border-white/[0.06] text-xs font-mono tabular-nums text-white">
          <Navigation className="w-3 h-3 text-zinc-400" />
          <span>{member.speedKmh ?? 0} km/h</span>
        </div>
        <span
          className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
            isReady
              ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
              : 'bg-[#18181b] border-white/[0.08] text-zinc-400'
          }`}
        >
          {badgeText}
        </span>
      </div>
    </button>
  );
}
