'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  Compass,
  Loader2,
  Search,
  Users,
} from 'lucide-react';
import * as tripsApi from '@/lib/api/trips';
import type { TripSummary } from '@/lib/mock/types';

type TripHistoryEntry = TripSummary & {
  _status?: string;
  _hasRoute?: boolean;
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
  const kmh = Math.round((distanceKm / durationMin) * 60);
  return `${kmh} km/h`;
}

export default function TripHistoryPage() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'All' | 'Completed' | 'Cancelled'>('All');
  const [allTrips, setAllTrips] = useState<TripHistoryEntry[] | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function loadTrips() {
      setFetchError(null);
      try {
        const remote = await tripsApi
          .getTripsHistory({ limit: 50 })
          .catch(() => tripsApi.listMyTripHistory({ limit: 50 }));
        if (cancelled) return;

        const remoteItems = remote?.items || [];
        const trips: TripHistoryEntry[] = remoteItems.map((t) => {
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
            _hasRoute: !!t.route || routeWaypoints.length > 0,
          };
        });

        trips.sort((a, b) => b.completedAt - a.completedAt);
        setAllTrips(trips);
      } catch (err: any) {
        console.warn('Could not fetch trip history:', err);
        if (!cancelled) {
          setFetchError(err?.message || 'Unable to load trip history.');
          setAllTrips([]);
        }
      }
    }
    loadTrips();
    return () => {
      cancelled = true;
    };
  }, [retryCount]);

  if (allTrips === null) {
    if (fetchError) {
      return (
        <div className="min-h-full bg-black text-white flex flex-col items-center justify-center gap-4 text-center p-6">
          <p className="text-sm font-semibold text-[#EF4444]">{fetchError}</p>
          <button
            type="button"
            onClick={() => {
              setAllTrips(null);
              setRetryCount((c) => c + 1);
            }}
            className="px-4 py-2 rounded-xl bg-[#121215] border border-white/[0.08] text-xs font-semibold text-white hover:bg-[#18181b] transition-colors"
          >
            Retry
          </button>
        </div>
      );
    }

    return (
      <div className="min-h-full bg-black text-zinc-400 flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="w-5 h-5 animate-spin text-white" />
        <p className="text-sm">Loading past trips...</p>
      </div>
    );
  }

  const filtered = allTrips.filter((trip) => {
    const q = search.trim().toLowerCase();
    if (
      q &&
      !trip.groupName.toLowerCase().includes(q) &&
      !trip.destination.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (filter === 'Completed') {
      return !trip._status || trip._status === 'COMPLETED';
    }
    if (filter === 'Cancelled') {
      return trip._status === 'CANCELLED';
    }
    return true;
  });

  return (
    <div className="min-h-full bg-black text-white">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-black/85 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg md:text-xl font-semibold text-white">
              Past Trips
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              {allTrips.length} {allTrips.length === 1 ? 'ride' : 'rides'} recorded
            </p>
          </div>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 md:px-6 py-5 space-y-5">
        {/* Search & Filter Row */}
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

          <div className="flex items-center gap-1.5 shrink-0">
            {(['All', 'Completed', 'Cancelled'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`h-10 px-3.5 rounded-xl text-xs font-semibold transition-colors ${
                  filter === tab
                    ? 'bg-white text-black'
                    : 'bg-[#121215] border border-white/[0.08] text-zinc-400 hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {/* Receipt Cards */}
        {filtered.length === 0 ? (
          <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-8 text-center space-y-2">
            <div className="w-11 h-11 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center mx-auto">
              <Compass className="w-5 h-5 text-zinc-400" />
            </div>
            <p className="text-sm font-semibold text-white">No trips found</p>
            <p className="text-xs text-zinc-400">
              Completed convoy rides and route logs will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((trip) => {
              const isCancelled = trip._status === 'CANCELLED';
              const durationStr = formatDuration(trip.durationMin);
              const avgSpeed = computeAvgSpeed(trip.distanceKm, trip.durationMin);

              return (
                <Link
                  key={trip.id}
                  href={`/dashboard/history/${trip.id}`}
                  className="block bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] rounded-2xl p-4 space-y-3 transition-colors"
                >
                  {/* Top: Date/Time + Duration + Status */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs text-zinc-400">
                      <span className="font-medium text-white">{trip.date}</span>
                      {trip._startedLabel && (
                        <span className="text-zinc-500"> · {trip._startedLabel}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-mono text-zinc-300">
                        {durationStr}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          isCancelled
                            ? 'bg-red-950/30 border-red-500/30 text-[#EF4444]'
                            : 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                        }`}
                      >
                        {isCancelled ? 'Cancelled' : 'Completed'}
                      </span>
                    </div>
                  </div>

                  {/* Middle: Route Dot Timeline */}
                  <div className="flex items-stretch gap-3">
                    <div className="flex flex-col items-center py-1 shrink-0">
                      <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                      <span className="w-px flex-1 bg-white/[0.12] my-1" />
                      <span className="w-2 h-2 rounded-full bg-white" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div>
                        <p className="text-[11px] text-zinc-500">Convoy Origin</p>
                        <p className="text-sm font-medium text-white truncate">
                          {trip.groupName}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-zinc-500">Destination</p>
                        <p className="text-sm font-semibold text-white truncate">
                          {trip.destination}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center text-zinc-500 shrink-0">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>

                  {/* Bottom Metrics Row */}
                  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3 text-xs text-zinc-400">
                    <div className="flex items-center gap-4 tabular-nums">
                      <span>
                        <strong className="text-white font-semibold">
                          {trip.distanceKm != null ? `${trip.distanceKm} km` : '--'}
                        </strong>{' '}
                        dist
                      </span>
                      <span>
                        <strong className="text-white font-semibold">{avgSpeed}</strong> avg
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
