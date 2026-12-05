'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, Loader2, Route, Clock, Users, BellRing,
  Navigation2, UsersRound, Octagon, Siren, CheckCircle2,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import RiskRing from '@/components/dashboard/RiskRing';
import { fetchTripDetails } from '@/lib/history/tripSummary';
import type { LocationResponse, ApiAlert } from '@/lib/api/types';
import type { TripSummary } from '@/lib/mock/types';

const RouteReplayMap = dynamic(() => import('@/components/map/RouteReplayMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[360px] flex items-center justify-center bg-[#121215] text-zinc-400 rounded-2xl">
      Loading route replay map...
    </div>
  ),
});

export default function TripDetailsPage() {
  const { id } = useParams();
  const [trip, setTrip] = useState<TripSummary | null | undefined>(undefined);
  const [recordedLocations, setRecordedLocations] = useState<LocationResponse[]>([]);
  const [tripAlerts, setTripAlerts] = useState<ApiAlert[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function loadTrip() {
      if (typeof id !== 'string') return;
      try {
        const details = await fetchTripDetails(id);
        if (cancelled) return;
        setTrip(details.summary);
        setRecordedLocations(details.locations);
        setTripAlerts(details.alerts);
      } catch (err) {
        console.warn('Could not fetch trip details from backend:', err);
        if (!cancelled) setTrip(null);
      }
    }

    loadTrip();
    return () => { cancelled = true; };
  }, [id]);

  if (trip === undefined) {
    return (
      <div className="min-h-full bg-black flex flex-col items-center justify-center gap-3 text-zinc-400 p-6">
        <Loader2 className="w-6 h-6 animate-spin text-white" />
        <p className="text-sm">Loading trip details…</p>
      </div>
    );
  }

  if (trip === null) {
    return (
      <div className="min-h-full bg-black text-white flex flex-col items-center justify-center gap-4 px-6 text-center max-w-md mx-auto">
        <h1 className="text-xl font-semibold text-white">Trip not found</h1>
        <p className="text-sm text-zinc-400">
          You don&apos;t have access to this trip, or it doesn&apos;t exist.
        </p>
        <Link
          href="/dashboard/history"
          className="px-5 py-2.5 rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors"
        >
          Back to Trip History
        </Link>
      </div>
    );
  }

  const durationStr =
    trip.durationMin != null
      ? (() => {
          const h = Math.floor(trip.durationMin! / 60);
          const m = trip.durationMin! % 60;
          return h > 0 ? `${h}h ${m}m` : `${m} min`;
        })()
      : 'N/A';

  const fmt = (val: number | null | undefined, suffix = '') =>
    val != null ? `${val}${suffix}` : 'N/A';

  const stats = [
    { label: 'Distance',          value: trip.distanceKm != null ? `${trip.distanceKm} km` : 'N/A', icon: Route },
    { label: 'Duration',          value: durationStr, icon: Clock },
    { label: 'Members',           value: fmt(trip.membersCount), icon: Users },
    { label: 'Alerts',            value: fmt(trip.alertsCount), icon: BellRing },
    { label: 'Route deviations',  value: fmt(trip.routeDeviations), icon: Navigation2 },
    { label: 'Separation events', value: fmt(trip.separationEvents), icon: UsersRound },
    { label: 'Unexpected stops',  value: fmt(trip.unexpectedStops), icon: Octagon },
    { label: 'SOS triggered',     value: fmt(trip.sosCount), icon: Siren },
  ];

  return (
    <div className="min-h-full bg-black text-white">
      <header className="sticky top-0 z-20 bg-black/85 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-4xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/dashboard/history"
              aria-label="Back to Trip History"
              className="w-9 h-9 rounded-full bg-[#121215] border border-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-semibold text-white truncate">{trip.groupName}</h1>
              <p className="text-xs text-zinc-400 truncate">
                {trip.date}{trip.destination ? ` · ${trip.destination}` : ''}
              </p>
            </div>
          </div>
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#10B981] bg-[#10B981]/10 border border-[#10B981]/30 px-2.5 py-1 rounded-full shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" /> Completed
          </span>
        </div>
      </header>

      <div className="p-4 md:p-6 space-y-5 max-w-4xl mx-auto w-full">
        {/* Stats grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {stats.map((s) => (
            <div key={s.label} className="rounded-2xl border border-white/[0.08] bg-[#121215] p-4">
              <s.icon className="w-4 h-4 text-zinc-400 mb-2" />
              <p className="text-lg font-semibold text-white leading-none tabular-nums">{s.value}</p>
              <p className="text-[11px] text-zinc-400 mt-1.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Safety score */}
        {trip.safetyScore != null && (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-6 flex flex-col items-center text-center">
            <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider mb-4">
              Safety Score
            </p>
            <RiskRing
              risk={{ score: trip.safetyScore, level: trip.riskLevel ?? 'LOW RISK' }}
              size={112}
            />
            <p
              className="text-sm font-semibold tracking-wide mt-4"
              style={{
                color:
                  trip.riskLevel === 'LOW RISK'
                    ? '#10B981'
                    : trip.riskLevel === 'MODERATE RISK'
                    ? '#F59E0B'
                    : '#EF4444',
              }}
            >
              {trip.riskLevel ?? '—'}
            </p>
          </div>
        )}

        {/* Route map & GPS Replay */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <p className="text-[11px] font-medium text-zinc-500 tracking-wider uppercase">
              Route &amp; GPS Replay
            </p>
            {recordedLocations.length > 0 && (
              <span className="text-[11px] font-mono text-[#10B981] bg-[#10B981]/10 border border-[#10B981]/30 px-2 py-0.5 rounded-md">
                {recordedLocations.length} GPS samples
              </span>
            )}
          </div>
          {(trip.route && trip.route.length > 0) || recordedLocations.length > 0 ? (
            <div className="h-[360px] sm:h-[440px] rounded-xl overflow-hidden border border-white/[0.08]">
              <RouteReplayMap
                summary={trip}
                recordedLocations={recordedLocations}
                plannedRoute={trip.route}
                alerts={tripAlerts}
              />
            </div>
          ) : (
            <div className="h-[280px] rounded-xl border border-white/[0.08] bg-[#18181b] flex items-center justify-center text-zinc-400 text-sm font-medium">
              Route and GPS location data unavailable for this trip.
            </div>
          )}
        </div>

        {/* Key events + Insights */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-5">
            <h2 className="text-sm font-semibold text-white mb-4">Key Events</h2>
            {trip.keyEvents.length > 0 ? (
              <div className="space-y-4">
                {trip.keyEvents.map((event, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <div className="flex flex-col items-center pt-1">
                      <span className="w-2 h-2 rounded-full bg-[#0EA5E9] shrink-0" />
                      {i < trip.keyEvents.length - 1 && (
                        <span className="w-px flex-1 bg-white/[0.1] mt-1" style={{ minHeight: 16 }} />
                      )}
                    </div>
                    <div className="min-w-0 pb-1">
                      <p className="text-sm text-white">{event.label}</p>
                      <p className="text-[11px] text-zinc-400 font-mono">{event.time}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-zinc-400">No notable timeline events recorded.</p>
            )}
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-5">
            <h2 className="text-sm font-semibold text-white mb-4">Insights</h2>
            {trip.insights.length > 0 ? (
              <div className="space-y-3">
                {trip.insights.map((insight, i) => (
                  <p
                    key={i}
                    className="text-sm text-zinc-300 leading-relaxed pl-3 border-l-2 border-[#0EA5E9]/40"
                  >
                    {insight}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-sm text-zinc-400">
                Analytics will appear here once enough trip data has been collected.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
