'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Copy,
  Check,
  ArrowRight,
  Users,
  Calendar,
  Clock,
  MapPin,
  Search,
  RefreshCw,
  X,
  Loader2,
  Flag,
} from 'lucide-react';
import { buildPreviewGroup } from '@/lib/mock/groupService';
import { rallyGroupService } from '@/lib/realtime/RallyGroupService';
import dynamic from 'next/dynamic';
import { searchDestination, type Destination } from '@/lib/services/geocoding';
import RequireAuth from '@/components/dashboard/RequireAuth';

const LiveMap = dynamic(() => import('@/components/map/LiveMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[360px] flex items-center justify-center bg-zinc-900 text-zinc-400 rounded-2xl">
      Loading live map...
    </div>
  ),
});

const NAME_SUGGESTIONS = [
  'Sunday Morning Convoy',
  'Western Ghats Monsoon Ride',
  'Coastal Highway Cruise',
  'Breakfast Highway Run',
];

const CONVOY_CATEGORIES = [
  { id: 'motorcycle', label: 'Motorcycle Convoy', emoji: '🏍️' },
  { id: 'road_trip', label: 'Road Trip', emoji: '🚗' },
  { id: 'cycling', label: 'Cycling Group', emoji: '🚴' },
  { id: 'offroad', label: '4x4 Off-Road', emoji: '🚙' },
] as const;

function generateRallyJoinCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 5; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `RALLY-${suffix}`;
}

function getDefaultDateString(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatScheduleLabel(dateStr: string, timeStr: string): string {
  if (!dateStr || !timeStr) return 'Flexible schedule';
  try {
    const dt = new Date(`${dateStr}T${timeStr}`);
    if (Number.isNaN(dt.getTime())) return `${dateStr} ${timeStr}`;
    const tomorrowStr = getDefaultDateString();
    const formattedTime = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (dateStr === tomorrowStr) {
      return `Tomorrow at ${formattedTime}`;
    }
    const formattedDate = dt.toLocaleDateString([], { month: 'short', day: 'numeric' });
    return `${formattedDate} at ${formattedTime}`;
  } catch {
    return `${dateStr} ${timeStr}`;
  }
}

export default function CreateGroupPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<(typeof CONVOY_CATEGORIES)[number]['id']>('motorcycle');
  const [journeyMode, setJourneyMode] = useState<'MEETUP_FIRST' | 'DIRECT_DESTINATION'>('MEETUP_FIRST');
  const [departureDate, setDepartureDate] = useState<string>(() => getDefaultDateString());
  const [departureTime, setDepartureTime] = useState<string>('06:30');

  // Optional Stage 1: Initial Assembly Hub / Meetup Point
  const [meetupQuery, setMeetupQuery] = useState('');
  const [selectedMeetup, setSelectedMeetup] = useState<Destination | null>(null);
  const [meetupResults, setMeetupResults] = useState<Destination[]>([]);
  const [searchingMeetup, setSearchingMeetup] = useState(false);

  const [maxMembers, setMaxMembers] = useState(8);
  const [joinCodePreview, setJoinCodePreview] = useState<string>('RALLY-XXXXX');
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    setJoinCodePreview(generateRallyJoinCode());
  }, []);

  useEffect(() => {
    const trimmed = meetupQuery.trim();
    if (!trimmed || (selectedMeetup && trimmed === selectedMeetup.name)) {
      setMeetupResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingMeetup(true);
      try {
        const res = await searchDestination(trimmed);
        setMeetupResults(res);
      } catch {
        setMeetupResults([]);
      } finally {
        setSearchingMeetup(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [meetupQuery, selectedMeetup]);

  const scheduleSummary = useMemo(
    () => formatScheduleLabel(departureDate, departureTime),
    [departureDate, departureTime]
  );

  const handleCopyPreview = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(joinCodePreview);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;

    setSubmitting(true);
    setSubmitError(null);

    let meetupName: string | undefined;
    let meetupLat: number | undefined;
    let meetupLng: number | undefined;

    if (selectedMeetup) {
      meetupName = selectedMeetup.name;
      meetupLat = selectedMeetup.latitude;
      meetupLng = selectedMeetup.longitude;
    } else if (meetupQuery.trim()) {
      meetupName = meetupQuery.trim();
      try {
        const matches = await searchDestination(meetupQuery.trim());
        if (matches.length > 0) {
          meetupLat = matches[0].latitude;
          meetupLng = matches[0].longitude;
        }
      } catch {
        // Optional — leader can set exact pin in Route Planner
      }
    }

    try {
      const departureAt =
        departureDate && departureTime ? `${departureDate}T${departureTime}` : undefined;
      await rallyGroupService.createGroup({
        name: name.trim(),
        maxMembers,
        journeyMode,
        meetupName: journeyMode === 'MEETUP_FIRST' ? meetupName : undefined,
        meetupLat: journeyMode === 'MEETUP_FIRST' ? meetupLat : undefined,
        meetupLng: journeyMode === 'MEETUP_FIRST' ? meetupLng : undefined,
        joinCode: joinCodePreview,
        category,
        departureAt,
      });

      router.push('/dashboard/route');
    } catch (err: any) {
      console.error('Failed to create rally:', err);
      setSubmitError(err?.message || 'Failed to create rally. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const previewGroup = buildPreviewGroup({
    name,
    maxMembers,
    journeyMode,
    meetupName: journeyMode === 'MEETUP_FIRST' ? (selectedMeetup?.name || (meetupQuery.trim() || undefined)) : undefined,
    meetupLat: journeyMode === 'MEETUP_FIRST' ? selectedMeetup?.latitude : undefined,
    meetupLng: journeyMode === 'MEETUP_FIRST' ? selectedMeetup?.longitude : undefined,
    joinCode: joinCodePreview,
  });

  return (
    <RequireAuth>
      <div className="min-h-screen bg-black text-white flex flex-col lg:flex-row">
        <div className="w-full lg:w-[490px] shrink-0 border-r border-white/[0.08] bg-[#09090b] flex flex-col justify-between px-6 sm:px-9 py-8 min-h-screen overflow-y-auto">
          <div>
            <Link href="/" className="inline-flex items-center mb-6">
              <img
                src="/assets/new-rally-logo-transparent.png"
                alt="RALLY"
                className="h-7.5 w-auto object-contain opacity-90 hover:opacity-100 transition-opacity"
              />
            </Link>

            <h1 className="text-2xl font-semibold text-white mb-1.5">Create your Rally</h1>
            <p className="text-sm text-zinc-400 mb-6">
              Set up your convoy and assembly hub, then plan routes together in the Route Planner.
            </p>

            {submitError && (
              <div className="mb-5 p-3 rounded-xl bg-red-950/30 border border-red-500/30 text-red-400 text-xs font-medium">
                {submitError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Rally Name (Required) */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-400">Rally Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Sunday Morning Convoy"
                  required
                  className="w-full bg-[#121215] border border-white/[0.08] rounded-xl px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#0EA5E9] transition-colors"
                />
                <div className="flex flex-wrap gap-1.5">
                  {NAME_SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => setName(suggestion)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                        name === suggestion
                          ? 'border-[#0EA5E9] bg-[#0EA5E9]/15 text-[#0EA5E9]'
                          : 'border-white/[0.08] bg-[#121215] text-zinc-400 hover:text-white hover:border-white/20'
                      }`}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ride / Convoy Category */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-400">Ride / Convoy Category</label>
                <div className="grid grid-cols-2 gap-2">
                  {CONVOY_CATEGORIES.map((cat) => {
                    const active = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`px-3 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center gap-2 transition-all ${
                          active
                            ? 'border-[#0EA5E9] bg-[#0EA5E9]/15 text-white shadow-sm'
                            : 'border-white/[0.08] bg-[#121215] text-zinc-400 hover:bg-[#18181b] hover:text-white'
                        }`}
                      >
                        <span className="text-base leading-none">{cat.emoji}</span>
                        <span>{cat.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Journey Mode */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-400">Journey Mode</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setJourneyMode('MEETUP_FIRST')}
                    className={`px-3 py-2.5 rounded-xl border text-left transition-colors ${
                      journeyMode === 'MEETUP_FIRST'
                        ? 'border-[#F59E0B] bg-[#F59E0B]/10 text-white'
                        : 'border-white/[0.08] bg-[#121215] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <p className="text-xs font-semibold">Meetup Point First</p>
                    <p className="text-[10px] text-zinc-400 mt-0.5">Gather riders before rollout</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setJourneyMode('DIRECT_DESTINATION')}
                    className={`px-3 py-2.5 rounded-xl border text-left transition-colors ${
                      journeyMode === 'DIRECT_DESTINATION'
                        ? 'border-[#0EA5E9] bg-[#0EA5E9]/10 text-white'
                        : 'border-white/[0.08] bg-[#121215] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <p className="text-xs font-semibold">Direct Destination</p>
                    <p className="text-[10px] text-zinc-400 mt-0.5">Head straight to endpoint</p>
                  </button>
                </div>
              </div>

              {/* Departure Schedule */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400">Departure Schedule</label>
                  <span className="text-[11px] font-medium text-[#F59E0B]">{scheduleSummary}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-3.5 pointer-events-none" />
                    <input
                      type="date"
                      value={departureDate}
                      onChange={(e) => setDepartureDate(e.target.value)}
                      className="w-full bg-[#121215] border border-white/[0.08] rounded-xl pl-8 pr-3 py-2.5 text-xs text-white focus:outline-none focus:border-[#0EA5E9]"
                    />
                  </div>
                  <div className="relative">
                    <Clock className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-3.5 pointer-events-none" />
                    <input
                      type="time"
                      value={departureTime}
                      onChange={(e) => setDepartureTime(e.target.value)}
                      className="w-full bg-[#121215] border border-white/[0.08] rounded-xl pl-8 pr-3 py-2.5 text-xs text-white focus:outline-none focus:border-[#0EA5E9]"
                    />
                  </div>
                </div>
              </div>

              {/* Stage 1: Initial Assembly Hub / Meetup Point (Optional, MEETUP_FIRST) */}
              {journeyMode === 'MEETUP_FIRST' && (
              <div className="space-y-1.5 relative">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#F59E0B] flex items-center gap-1.5">
                    <Flag className="w-3.5 h-3.5" />
                    Stage 1: Initial Assembly Hub (Optional)
                  </label>
                  <span className="text-[10px] text-zinc-500">Or use AI Meetup in planner</span>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3.5 top-3.5 pointer-events-none" />
                  <input
                    value={meetupQuery}
                    onChange={(e) => {
                      setMeetupQuery(e.target.value);
                      if (selectedMeetup && e.target.value !== selectedMeetup.name) {
                        setSelectedMeetup(null);
                      }
                    }}
                    placeholder="Where should everyone meet up first?"
                    autoComplete="off"
                    className="w-full bg-[#121215] border border-white/[0.08] rounded-xl pl-9 pr-9 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#F59E0B] transition-colors"
                  />
                  {searchingMeetup ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400 absolute right-3 top-3.5" />
                  ) : meetupQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMeetupQuery('');
                        setSelectedMeetup(null);
                        setMeetupResults([]);
                      }}
                      className="absolute right-3 top-3.5 text-zinc-400 hover:text-white"
                      aria-label="Clear meetup point"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>

                {meetupResults.length > 0 && (
                  <div className="absolute z-20 top-full mt-1.5 w-full bg-[#121215] border border-white/[0.08] rounded-xl overflow-hidden shadow-2xl max-h-48 overflow-y-auto">
                    {meetupResults.map((place, idx) => (
                      <button
                        type="button"
                        key={idx}
                        onClick={() => {
                          setSelectedMeetup(place);
                          setMeetupQuery(place.name);
                          setMeetupResults([]);
                        }}
                        className="w-full text-left px-3.5 py-2.5 text-xs text-white hover:bg-white/[0.06] border-b border-white/[0.06] last:border-0 flex items-start gap-2 transition-colors"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                        <span className="truncate">{place.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              )}

              {/* Group Capacity Slider (2–30, default 8) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-400">Group Capacity</label>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Users className="w-3.5 h-3.5 text-[#0EA5E9]" />
                    {maxMembers} members
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={30}
                  value={maxMembers}
                  onChange={(e) => setMaxMembers(Number(e.target.value))}
                  className="w-full accent-[#0EA5E9] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-zinc-500">
                  <span>2 riders</span>
                  <span>30 riders</span>
                </div>
              </div>

              {/* Live Join Code Preview */}
              <div className="rounded-xl border border-white/[0.08] bg-[#121215] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Join Code Preview
                  </p>
                  <p className="text-lg font-bold tracking-[0.12em] text-[#0EA5E9] font-mono mt-0.5">
                    {joinCodePreview}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setJoinCodePreview(generateRallyJoinCode())}
                    title="Regenerate join code"
                    className="p-2 rounded-lg border border-white/[0.08] bg-[#18181b] text-zinc-400 hover:text-white transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyPreview}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.08] bg-[#18181b] text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !name.trim()}
                className="w-full py-3.5 rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors disabled:opacity-60 flex items-center justify-center gap-2 mt-2"
              >
                <span>{submitting ? 'Creating Rally…' : 'Create Rally & Open Route Planner →'}</span>
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              </button>
            </form>

            <div className="mt-5 text-center">
              <Link href="/dashboard" className="text-sm font-semibold text-zinc-400 hover:text-white transition-colors">
                Return to Dashboard
              </Link>
            </div>
          </div>
        </div>

        <div className="hidden lg:block flex-1 relative p-6 bg-black">
          <div className="h-full rounded-2xl overflow-hidden border border-white/[0.08]">
            <LiveMap
              group={previewGroup}
              customMeetup={
                journeyMode === 'MEETUP_FIRST' && selectedMeetup
                  ? { name: selectedMeetup.name, lat: selectedMeetup.latitude, lng: selectedMeetup.longitude }
                  : null
              }
            />
          </div>
        </div>
      </div>
    </RequireAuth>
  );
}
