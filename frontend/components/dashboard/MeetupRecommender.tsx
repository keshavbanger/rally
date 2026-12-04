'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  MapPin,
  Clock,
  ShieldCheck,
  Navigation,
  Users,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import * as groupsApi from '@/lib/api/groups';
import type {
  MeetupCandidateRecommendation,
  MeetupRecommendationResponse,
} from '@/lib/api/types';
import { searchDestination, type Destination } from '@/lib/services/geocoding';
import { rallyGroupService } from '@/lib/realtime/RallyGroupService';

interface MeetupRecommenderProps {
  groupId: string;
  isLeader: boolean;
  currentMeetupName?: string | null;
  onCandidatesChange?: (
    candidates: MeetupCandidateRecommendation[],
    selectedId: string | null
  ) => void;
  onMeetupConfirmed?: (name: string, lat: number, lng: number) => void;
}

function formatDuration(seconds: number | null | undefined): string {
  const safeSeconds = seconds != null && Number.isFinite(seconds) ? seconds : 60;
  const mins = Math.max(1, Math.round(safeSeconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function formatDistance(meters: number | null | undefined): string {
  const safeMeters = meters != null && Number.isFinite(meters) ? meters : 0;
  if (safeMeters < 1000) return `${Math.round(safeMeters)} m`;
  return `${(safeMeters / 1000).toFixed(1)} km`;
}

export default function MeetupRecommender({
  groupId,
  isLeader,
  currentMeetupName,
  onCandidatesChange,
  onMeetupConfirmed,
}: MeetupRecommenderProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<MeetupRecommendationResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Manual fallback search
  const [manualMode, setManualMode] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [manualResults, setManualResults] = useState<Destination[]>([]);
  const [searchingManual, setSearchingManual] = useState(false);
  const [selectedManual, setSelectedManual] = useState<Destination | null>(null);

  const fetchRecommendations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await groupsApi.getMeetupRecommendations(groupId);
      setData(res);
      if (res.status === 'READY' && res.recommendations.length > 0) {
        const best = res.recommendations.find((r) => r.is_best) ?? res.recommendations[0];
        setSelectedId((prev) => (prev && res.recommendations.some((r) => r.id === prev) ? prev : best.id));
        onCandidatesChange?.(res.recommendations, best.id);
      } else {
        onCandidatesChange?.([], null);
      }
      if (res.status === 'NO_SUITABLE_LOCATION') {
        setManualMode(true);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to compute meetup recommendations.');
    } finally {
      setLoading(false);
    }
  }, [groupId, onCandidatesChange]);

  // Auto-refresh while waiting for all members' locations when WebSocket events arrive
  useEffect(() => {
    if (!open || !isLeader) return;
    const unsub = rallyGroupService.subscribeMessages((msg) => {
      if (
        data?.status === 'WAITING_FOR_LOCATIONS' &&
        (msg.type === 'location_update' ||
          msg.type === 'member_joined' ||
          msg.type === 'member_left' ||
          msg.type === 'member_removed')
      ) {
        void fetchRecommendations();
      }
    });
    return unsub;
  }, [open, isLeader, data?.status, fetchRecommendations]);

  useEffect(() => {
    if (!manualMode || !manualQuery.trim()) {
      setManualResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingManual(true);
      try {
        const places = await searchDestination(manualQuery.trim());
        setManualResults(places);
      } catch {
        setManualResults([]);
      } finally {
        setSearchingManual(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [manualMode, manualQuery]);

  const handleOpen = () => {
    setOpen(true);
    void fetchRecommendations();
  };

  const handleCancel = async () => {
    setOpen(false);
    setManualMode(false);
    setSelectedManual(null);
    onCandidatesChange?.([], null);
    try {
      await groupsApi.cancelMeetupCreation(groupId);
    } catch {
      // non-blocking
    }
  };

  const handleSelectCandidate = (id: string) => {
    setSelectedId(id);
    setSelectedManual(null);
    setManualMode(false);
    if (data?.recommendations) {
      onCandidatesChange?.(data.recommendations, id);
    }
  };

  const handleConfirm = async () => {
    if (confirming) return;
    const chosenCandidate = data?.recommendations.find((r) => r.id === selectedId);
    const target = selectedManual
      ? {
          name: selectedManual.name,
          address: selectedManual.name,
          latitude: selectedManual.latitude,
          longitude: selectedManual.longitude,
          is_manual: true,
        }
      : chosenCandidate
        ? {
            name: chosenCandidate.name,
            address: chosenCandidate.address,
            latitude: chosenCandidate.latitude,
            longitude: chosenCandidate.longitude,
            ai_explanation: chosenCandidate.ai_explanation,
            is_manual: false,
          }
        : null;

    if (!target) return;

    setConfirming(true);
    setError(null);
    try {
      const tripId = rallyGroupService.getTripId();
      await groupsApi.confirmMeetup(groupId, {
        ...target,
        trip_id: tripId,
      });
      await rallyGroupService.refresh(true);
      onMeetupConfirmed?.(target.name, target.latitude, target.longitude);
      onCandidatesChange?.([], null);
      setOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to confirm meetup location.');
    } finally {
      setConfirming(false);
    }
  };

  if (!isLeader) {
    if (!currentMeetupName) return null;
    return (
      <div className="rounded-2xl border border-[#F59E0B]/30 bg-[#121215] p-4 flex items-center gap-3 text-white">
        <div className="w-8 h-8 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 flex items-center justify-center shrink-0">
          <MapPin className="w-4 h-4 text-[#F59E0B]" />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#F59E0B]">
            Confirmed Meetup Point
          </p>
          <p className="text-sm font-semibold text-white truncate">{currentMeetupName}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-4 space-y-4 text-white">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#18181b] border border-white/[0.08] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#0EA5E9]" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white">Meetup Point</h3>
            {currentMeetupName && !open && (
              <p className="text-xs text-zinc-400 truncate">
                Current: <span className="text-[#F59E0B] font-medium">{currentMeetupName}</span>
              </p>
            )}
          </div>
        </div>
        {!open ? (
          <button
            type="button"
            onClick={handleOpen}
            className="px-3.5 py-2 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors shrink-0"
          >
            {currentMeetupName ? 'Change Meetup' : 'Set Meetup'}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCancel}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors"
            title="Cancel meetup creation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && (
        <div className="space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-950/30 border border-red-500/30 text-red-400 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading && !data && (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#0EA5E9]" />
              <span>Collecting member locations &amp; computing routes…</span>
            </div>
          )}

          {/* WAITING FOR MEMBER LOCATIONS */}
          {data?.status === 'WAITING_FOR_LOCATIONS' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs space-y-1">
                <p className="font-semibold text-[#F59E0B] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Waiting for {data.missing_members_count} member{data.missing_members_count !== 1 ? 's' : ''}
                </p>
                <p className="text-zinc-400">
                  {data.ready_members_count} of {data.total_active_members} active members have shared a valid location.
                </p>
              </div>

              <div className="space-y-1.5">
                {(data.member_locations || []).map((m) => (
                  <div
                    key={m.user_id}
                    className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-[#18181b] border border-white/[0.08]"
                  >
                    <span className="font-medium text-white truncate">{m.name}</span>
                    <span
                      className={
                        m.status === 'VALID'
                          ? 'text-[#10B981] font-semibold'
                          : m.status === 'STALE'
                            ? 'text-[#F59E0B] font-semibold'
                            : 'text-[#EF4444] font-semibold'
                      }
                    >
                      {m.status === 'VALID'
                        ? 'Location Ready'
                        : m.status === 'STALE'
                          ? 'Location Stale'
                          : m.status === 'INACCURATE'
                            ? 'Low Accuracy'
                            : 'Waiting for GPS'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void fetchRecommendations()}
                  disabled={loading}
                  className="flex-1 py-2.5 rounded-xl bg-[#18181b] border border-white/[0.08] text-xs font-semibold text-white hover:bg-zinc-800 transition-colors flex items-center justify-center gap-1.5"
                >
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Re-check Locations
                </button>
                <button
                  type="button"
                  onClick={() => setManualMode((v) => !v)}
                  className="px-3.5 py-2.5 rounded-xl bg-[#18181b] border border-white/[0.08] text-xs font-semibold text-zinc-300 hover:text-white transition-colors"
                >
                  Pick Manually
                </button>
              </div>
            </div>
          )}

          {/* TOP 3 AI RECOMMENDATIONS */}
          {data?.status === 'READY' && data.recommendations.length > 0 && !manualMode && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#10B981] font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  All {data.total_active_members} locations verified
                </span>
                <button
                  type="button"
                  onClick={() => setManualMode(true)}
                  className="text-[#0EA5E9] hover:underline font-medium"
                >
                  Choose manually
                </button>
              </div>

              <div className="space-y-2.5">
                {data.recommendations.map((rec, idx) => {
                  const isSelected = selectedId === rec.id;
                  return (
                    <button
                      type="button"
                      key={rec.id}
                      onClick={() => handleSelectCandidate(rec.id)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors space-y-2 ${
                        isSelected
                          ? 'border-[#0EA5E9] bg-[#0EA5E9]/10'
                          : 'border-white/[0.08] bg-[#18181b] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-white">
                              #{idx + 1} {rec.name}
                            </span>
                            {rec.is_best && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30">
                                BEST OVERALL
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">{rec.address}</p>
                        </div>
                        <span className="text-xs font-semibold text-[#0EA5E9] shrink-0 tabular-nums">
                          {Math.round(rec.suitability_score ?? 80)}/100
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-zinc-400 flex-wrap">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Total {formatDuration(rec.total_travel_time_seconds)}
                        </span>
                        <span className="flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" /> Safety {rec.safety_score != null ? rec.safety_score.toFixed(1) : '8.0'}
                        </span>
                        <span className="flex items-center gap-1">
                          <Navigation className="w-3 h-3" /> Access {rec.accessibility_score != null ? rec.accessibility_score.toFixed(1) : '8.0'}
                        </span>
                      </div>

                      <p className="text-[11px] text-zinc-300 leading-relaxed bg-black/40 p-2.5 rounded-lg border border-white/[0.06]">
                        {rec.ai_explanation}
                      </p>

                      {(rec.member_travel?.length ?? 0) > 0 && (
                        <div className="grid grid-cols-1 gap-1 pt-1 border-t border-white/[0.06]">
                          {(rec.member_travel || []).map((mt) => (
                            <div key={mt.user_id} className="flex items-center justify-between text-[11px] text-zinc-400">
                              <span className="truncate">{mt.name}</span>
                              <span className="font-mono">
                                {formatDistance(mt.distance_meters)} · {formatDuration(mt.duration_seconds)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* MANUAL PICKER FALLBACK */}
          {manualMode && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">Search a meetup place manually</span>
                {data?.status === 'READY' && data.recommendations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualMode(false);
                      setSelectedManual(null);
                    }}
                    className="text-[#0EA5E9] hover:underline font-medium"
                  >
                    Back to suggestions
                  </button>
                )}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-3" />
                <input
                  value={manualQuery}
                  onChange={(e) => setManualQuery(e.target.value)}
                  placeholder="Search cafe, park, landmark…"
                  className="w-full bg-[#18181b] border border-white/[0.08] rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#0EA5E9]"
                />
              </div>
              {searchingManual && (
                <p className="text-[11px] text-zinc-400">Searching places…</p>
              )}
              {manualResults.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1 border border-white/[0.08] rounded-xl p-1.5 bg-[#18181b]">
                  {manualResults.map((place, i) => (
                    <button
                      type="button"
                      key={i}
                      onClick={() => {
                        setSelectedManual(place);
                        setManualQuery(place.name);
                        setManualResults([]);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs hover:bg-white/[0.06] text-white truncate"
                    >
                      {place.name}
                    </button>
                  ))}
                </div>
              )}
              {selectedManual && (
                <p className="text-xs text-[#10B981] font-medium">
                  Selected: {selectedManual.name}
                </p>
              )}
            </div>
          )}

          {/* CONFIRM / CANCEL ACTIONS */}
          {(selectedId || selectedManual) && (
            <div className="flex items-center gap-2 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={handleConfirm}
                disabled={confirming}
                className="flex-1 py-2.5 rounded-xl bg-[#10B981] text-black text-xs font-semibold hover:bg-emerald-400 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {confirming && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm Meetup Point
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={confirming}
                className="px-4 py-2.5 rounded-xl bg-[#18181b] border border-white/[0.08] text-xs font-semibold text-zinc-300 hover:text-white transition-colors"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

