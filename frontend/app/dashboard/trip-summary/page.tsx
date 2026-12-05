'use client';

import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState, Suspense } from 'react';
import { Route, Clock, Users, BellRing, Navigation2, UsersRound, Octagon, Siren, CheckCircle2, Loader2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import RiskRing from '@/components/dashboard/RiskRing';
import * as tripsApi from '@/lib/api/trips';
import { fetchTripDetails } from '@/lib/history/tripSummary';
import type { ApiAlert, LocationResponse } from '@/lib/api/types';
import type { TripSummary } from '@/lib/mock/types';

const RouteReplayMap = dynamic(() => import('@/components/map/RouteReplayMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[360px] flex items-center justify-center bg-[#121215] text-zinc-400 rounded-2xl">
      Loading route replay map...
    </div>
  ),
});

function TripSummaryContent() {
  const searchParams = useSearchParams();
  const id = searchParams.get('id');
  const [summary, setSummary] = useState<TripSummary | null>(null);
  const [recordedLocations, setRecordedLocations] = useState<LocationResponse[]>([]);
  const [tripAlerts, setTripAlerts] = useState<ApiAlert[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function loadSummary() {
      let targetTripId = id;
      if (!targetTripId) {
        try {
          const history = await tripsApi.getTripsHistory({ limit: 1 }).catch(() => tripsApi.listMyTripHistory({ limit: 1 }));
          targetTripId = history?.items?.[0]?.trip_id ? String(history.items[0].trip_id) : null;
        } catch {
          targetTripId = null;
        }
      }

      if (targetTripId) {
        try {
          const details = await fetchTripDetails(targetTripId);
          if (!cancelled) {
            setSummary(details.summary);
            setRecordedLocations(details.locations);
            setTripAlerts(details.alerts);
            setLoading(false);
          }
          return;
        } catch (err) {
          console.warn('Could not fetch trip summary from backend:', err);
        }
      }

      if (!cancelled) {
        setSummary(null);
        setLoading(false);
      }
    }
    loadSummary();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-full bg-black flex flex-col items-center justify-center gap-3 text-zinc-400 p-6">
        <Loader2 className="w-6 h-6 animate-spin text-white" />
        <p className="text-sm">Loading trip summary…</p>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="min-h-full bg-black text-white flex flex-col items-center justify-center gap-4 px-6 text-center p-6">
        <h1 className="text-xl font-semibold text-white">No trip to summarize yet</h1>
        <p className="text-sm text-zinc-400 max-w-sm">Complete a Rally trip to see its summary here.</p>
        <Link href="/dashboard" className="px-5 py-2.5 rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const durationValue = summary.durationMin != null
    ? `${Math.floor(summary.durationMin / 60)}h ${summary.durationMin % 60}m`
    : 'N/A';

  const stats = [
    { label: 'Distance', value: summary.distanceKm != null ? `${summary.distanceKm} km` : 'N/A', icon: Route },
    { label: 'Duration', value: durationValue, icon: Clock },
    { label: 'Members', value: `${summary.membersCount}`, icon: Users },
    { label: 'Alerts', value: summary.alertsCount != null ? `${summary.alertsCount}` : 'N/A', icon: BellRing },
    { label: 'Route deviations', value: summary.routeDeviations != null ? `${summary.routeDeviations}` : 'N/A', icon: Navigation2 },
    { label: 'Separation events', value: summary.separationEvents != null ? `${summary.separationEvents}` : 'N/A', icon: UsersRound },
    { label: 'Unexpected stops', value: summary.unexpectedStops != null ? `${summary.unexpectedStops}` : 'N/A', icon: Octagon },
    { label: 'SOS', value: summary.sosCount != null ? `${summary.sosCount}` : 'N/A', icon: Siren },
  ];

  return (
    <div className="min-h-full bg-black text-white">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 md:py-14 space-y-7">
        <div className="text-center">
          <div className="w-14 h-14 rounded-full bg-[#10B981]/10 border border-[#10B981]/30 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-7 h-7 text-[#10B981]" />
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold text-white">Trip Complete</h1>
          <p className="text-sm text-zinc-400 mt-1.5">Here&apos;s how your Rally went.</p>
          <p className="text-xs text-zinc-500 mt-1">{summary.groupName} · {summary.destination} · {summary.date}</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {stats.map((s) => (
            <div key={s.label} className="rounded-2xl border border-white/[0.08] bg-[#121215] p-4">
              <s.icon className="w-4 h-4 text-zinc-400 mb-2" />
              <p className="text-lg font-semibold text-white leading-none tabular-nums">{s.value}</p>
              <p className="text-[11px] text-zinc-400 mt-1.5">{s.label}</p>
            </div>
          ))}
        </div>

        {summary.safetyScore != null && (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-6 flex flex-col items-center text-center">
            <p className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider mb-4">Safety Score</p>
            <RiskRing risk={{ score: summary.safetyScore, level: summary.riskLevel ?? 'LOW RISK' }} size={120} />
            <p
              className="text-sm font-semibold tracking-wide mt-4"
              style={{
                color:
                  summary.riskLevel === 'LOW RISK' ? '#10B981' : summary.riskLevel === 'MODERATE RISK' ? '#F59E0B' : '#EF4444',
              }}
            >
              {summary.riskLevel ?? '—'}
            </p>
          </div>
        )}

        <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-4 sm:p-5">
          <h2 className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider mb-3">Route Replay</h2>
          <div className="h-[340px] rounded-xl overflow-hidden border border-white/[0.08]">
            <RouteReplayMap
              summary={summary}
              recordedLocations={recordedLocations}
              plannedRoute={summary.route}
              alerts={tripAlerts}
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-5">
            <h2 className="text-sm font-semibold text-white mb-4">Key Events</h2>
            {summary.keyEvents.length > 0 ? (
              <div className="space-y-4">
                {summary.keyEvents.map((event, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <div className="flex flex-col items-center pt-1">
                      <span className="w-2 h-2 rounded-full bg-[#0EA5E9] shrink-0" />
                      {i < summary.keyEvents.length - 1 && <span className="w-px flex-1 bg-white/[0.1] mt-1" style={{ minHeight: 16 }} />}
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
            {summary.insights.length > 0 ? (
              <div className="space-y-3">
                {summary.insights.map((insight, i) => (
                  <p key={i} className="text-sm text-zinc-300 leading-relaxed pl-3 border-l-2 border-[#0EA5E9]/40">
                    {insight}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-sm text-zinc-400">Insights will appear once enough ride telemetry is available.</p>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            href={`/dashboard/history/${summary.id}`}
            className="w-full sm:w-auto text-center px-6 py-3 rounded-xl bg-[#121215] border border-white/[0.08] text-white text-sm font-semibold hover:bg-[#18181b] transition-colors"
          >
            View Full Trip
          </Link>
          <Link
            href="/dashboard"
            className="w-full sm:w-auto text-center px-6 py-3 rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function TripSummaryPage() {
  return (
    <Suspense fallback={<div className="min-h-full bg-black flex items-center justify-center p-6"><p className="text-zinc-400 text-sm">Loading...</p></div>}>
      <TripSummaryContent />
    </Suspense>
  );
}
