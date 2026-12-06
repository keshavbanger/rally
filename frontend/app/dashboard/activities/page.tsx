'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  Compass,
  Loader2,
  Navigation,
  Search,
  Users,
} from 'lucide-react';
import { useGroup } from '@/hooks/useGroup';
import NotificationCenter from '@/components/dashboard/NotificationCenter';
import * as tripsApi from '@/lib/api/trips';
import type { TripSummary } from '@/lib/mock/types';

type ActivityTrip = TripSummary & {
  _status?: string;
  _startedLabel?: string;
};

function formatDuration(minutes: number | null): string {
  if (minutes == null || minutes <= 0) return '--';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function computeAvgSpeed(distanceKm: number | null, durationMin: number | null): string {
  if (distanceKm == null || durationMin == null || durationMin <= 0) return '--';
  return `${Math.round((distanceKm / durationMin) * 60)} km/h`;
}

function MiniRouteThumb({ points }: { points: Array<{ lat: number; lng: number }> }) {
  if (!points || points.length < 2) {
    return (
      <div className="w-16 h-12 rounded-xl bg-[#18181b] border border-white/[0.08] flex items-center justify-center shrink-0">
        <Navigation className="w-4 h-4 text-zinc-500" />
      </div>
    );
  }
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const spanLat = Math.max(0.0001, maxLat - minLat);
  const spanLng = Math.max(0.0001, maxLng - minLng);

  const svgPoints = points
    .slice(0, 40)
    .map((p) => {
      const x = 6 + ((p.lng - minLng) / spanLng) * 52;
      const y = 42 - ((p.lat - minLat) / spanLat) * 36;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="w-16 h-12 rounded-xl bg-[#09090b] border border-white/[0.08] flex items-center justify-center shrink-0 overflow-hidden">
      <svg viewBox="0 0 64 48" className="w-full h-full">
        <polyline
          fill="none"
          stroke="#0EA5E9"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={svgPoints}
        />
      </svg>
    </div>
  );
}

export default function ActivitiesPage() {
  const { group } = useGroup();
  const [tab, setTab] = useState<'all' | 'active' | 'completed'>('all');
  const [search, setSearch] = useState('');
  const [trips, setTrips] = useState<ActivityTrip[] | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const hasActiveRally = Boolean(
    group &&
      group.id &&
      group.id !== 'preview' &&
      group.tripStatus !== 'COMPLETED' &&
      group.tripStatus !== 'CANCELLED'
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setFetchError(null);
      try {
        const res = await tripsApi
          .getTripsHistory({ limit: 50 })
          .catch(() => tripsApi.listMyTripHistory({ limit: 50 }));
        if (cancelled) return;

        const mapped: ActivityTrip[] = (res?.items || []).map((t) => {
          const started = t.started_at ? new Date(t.started_at) : new Date();
          const distanceKm =
            t.distance != null
              ? Number(t.distance.toFixed(1))
              : t.distance_meters != null
                ? Number((t.distance_meters / 1000).toFixed(1))
                : null;
          const durationMin =
            t.duration != null
              ? t.duration
              : t.started_at && t.ended_at
                ? Math.round(
                    (new Date(t.ended_at).getTime() - new Date(t.started_at).getTime()) / 60000
                  )
                : null;
          const routeWaypoints =
            t.route?.coordinates?.map(([lng, lat]: number[]) => ({ lat, lng })) || [];
          const destName = t.destination_name || t.name || t.route?.name || 'Destination';

          return {
            id: String(t.trip_id),
            groupName: t.name || 'Convoy Ride',
            destination: destName,
            date: started.toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            }),
            _startedLabel: started.toLocaleTimeString('en-US', {
              hour: 'numeric',
              minute: '2-digit',
            }),
            completedAt: t.ended_at ? new Date(t.ended_at).getTime() : started.getTime(),
            distanceKm,
            durationMin,
            membersCount: t.member_count || 1,
            alertsCount: null,
            routeDeviations: null,
            separationEvents: null,
            unexpectedStops: null,
            sosCount: null,
            safetyScore: t.safety_score ?? null,
            riskLevel:
              t.safety_score != null
                ? t.safety_score >= 80
                  ? 'LOW RISK'
                  : 'MODERATE RISK'
                : null,
            route: routeWaypoints,
            destinationLat: t.route?.destination_latitude ?? 0,
            destinationLng: t.route?.destination_longitude ?? 0,
            alertPoints: [],
            deviationPoint: null,
            keyEvents: [],
            insights: [],
            _status: t.status,
          };
        });
        mapped.sort((a, b) => b.completedAt - a.completedAt);
        setTrips(mapped);
      } catch (err: any) {
        if (!cancelled) {
          setFetchError(err?.message || 'Unable to load activities.');
          setTrips([]);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [retryCount]);

  const filteredTrips = (trips ?? []).filter((trip) => {
    const q = search.trim().toLowerCase();
    if (
      q &&
      !trip.groupName.toLowerCase().includes(q) &&
      !trip.destination.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (tab === 'active') return trip._status === 'ACTIVE' || trip._status === 'CREATED';
    if (tab === 'completed') return !trip._status || trip._status === 'COMPLETED';
    return true;
  });

  const showLiveGroupCard =
    hasActiveRally &&
    group &&
    (tab === 'all' || tab === 'active') &&
    (!search.trim() ||
      group.name.toLowerCase().includes(search.trim().toLowerCase()) ||
      (group.destination || '').toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="min-h-full bg-black text-white">
      <header className="sticky top-0 z-20 bg-black/85 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg md:text-xl font-semibold text-white">Activities</h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Ongoing convoys and completed ride receipts
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!hasActiveRally && (
              <Link
                href="/create-group"
                className="h-9 px-3.5 rounded-full bg-white text-black text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-200 transition-colors"
              >
                Create Rally
              </Link>
            )}
            <NotificationCenter />
          </div>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 md:px-6 py-5 space-y-5">
        {/* Search + Filter Pills */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search convoy or destination..."
              className="w-full h-10 bg-[#121215] border border-white/[0.08] rounded-xl pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'active', label: 'Active Convoys' },
                { id: 'completed', label: 'Completed' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-10 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  tab === item.id
                    ? 'bg-white text-black'
                    : 'bg-[#121215] border border-white/[0.08] text-zinc-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Active Minimized Convoy Card */}
        {showLiveGroupCard && group && (
          <Link
            href="/dashboard/trip"
            className="block bg-[#121215] hover:bg-[#18181b] border border-[#10B981]/30 rounded-2xl p-4 space-y-3 transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
                <span className="text-xs font-semibold text-[#10B981]">
                  {group.tripStatus === 'ACTIVE' ? 'Ongoing Live Convoy' : 'Active Lobby'}
                </span>
              </div>
              <span className="text-xs font-mono text-zinc-300">Code: {group.joinCode}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <MiniRouteThumb points={group.route || []} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{group.name}</p>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                    {group.destination && group.destination !== 'Destination'
                      ? `Destination: ${group.destination}`
                      : group.meetupName
                        ? `Meetup: ${group.meetupName}`
                        : 'Open Live Map'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white shrink-0">
                <span>Resume</span>
                <ChevronRight className="w-4 h-4 text-zinc-400" />
              </div>
            </div>
          </Link>
        )}

        {/* History Loading / Error / Empty / List */}
        {trips === null ? (
          <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-8 flex flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="w-5 h-5 animate-spin text-white" />
            <p className="text-sm">Loading ride activities...</p>
          </div>
        ) : fetchError ? (
          <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-[#EF4444]">{fetchError}</p>
            <button
              type="button"
              onClick={() => {
                setTrips(null);
                setRetryCount((c) => c + 1);
              }}
              className="px-4 py-2 rounded-xl bg-[#18181b] border border-white/[0.08] text-xs font-semibold text-white hover:bg-zinc-800"
            >
              Retry
            </button>
          </div>
        ) : filteredTrips.length === 0 && !showLiveGroupCard ? (
          <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-8 text-center space-y-2">
            <div className="w-11 h-11 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center mx-auto">
              <Compass className="w-5 h-5 text-zinc-400" />
            </div>
            <p className="text-sm font-semibold text-white">No activities found</p>
            <p className="text-xs text-zinc-400">
              Start or join a rally to track your active and completed rides here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTrips.map((trip) => {
              const isCancelled = trip._status === 'CANCELLED';
              const isActiveRow = trip._status === 'ACTIVE' || trip._status === 'CREATED';
              return (
                <Link
                  key={trip.id}
                  href={`/dashboard/history/${trip.id}`}
                  className="block bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] rounded-2xl p-4 space-y-3 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs text-zinc-400">
                      <span className="font-medium text-white">{trip.date}</span>
                      {trip._startedLabel && (
                        <span className="text-zinc-500"> · {trip._startedLabel}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-mono text-zinc-300">
                        {formatDuration(trip.durationMin)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          isCancelled
                            ? 'bg-red-950/30 border-red-500/30 text-[#EF4444]'
                            : isActiveRow
                              ? 'bg-[#0EA5E9]/10 border-[#0EA5E9]/30 text-[#0EA5E9]'
                              : 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                        }`}
                      >
                        {isCancelled ? 'Cancelled' : isActiveRow ? 'Active' : 'Completed'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <MiniRouteThumb points={trip.route || []} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-semibold text-white truncate">
                        {trip.groupName}
                      </p>
                      <p className="text-xs text-zinc-400 truncate">
                        Destination: {trip.destination}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                  </div>

                  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3 text-xs text-zinc-400">
                    <div className="flex items-center gap-4 tabular-nums">
                      <span>
                        <strong className="text-white font-semibold">
                          {trip.distanceKm != null ? `${trip.distanceKm} km` : '--'}
                        </strong>{' '}
                        dist
                      </span>
                      <span>
                        <strong className="text-white font-semibold">
                          {computeAvgSpeed(trip.distanceKm, trip.durationMin)}
                        </strong>{' '}
                        avg
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-zinc-300">
                      <Users className="w-3.5 h-3.5 text-zinc-500" />
                      {trip.membersCount} {trip.membersCount === 1 ? 'rider' : 'riders'}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
