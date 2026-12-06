'use client';

import React, { Component, useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, useDragControls, type PanInfo } from 'framer-motion';
import {
  Map as MapIcon, Loader2, Navigation, AlertTriangle,
  ArrowRight, ArrowLeft, Check, Plus, X, ChevronDown, ChevronUp,
  MapPin, Flag, Circle, LocateFixed, Layers,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import NotificationCenter from '@/components/dashboard/NotificationCenter';
import RequireGroup from '@/components/dashboard/RequireGroup';
import DestinationSuggestions from '@/components/dashboard/DestinationSuggestions';

const LiveMap = dynamic(() => import('@/components/map/LiveMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[360px] flex items-center justify-center bg-zinc-900 text-zinc-400 rounded-2xl">
      Loading live map...
    </div>
  ),
});
import MeetupReadinessCard from '@/components/dashboard/MeetupReadinessCard';
import MeetupRecommender from '@/components/dashboard/MeetupRecommender';
import type { MeetupCandidateRecommendation } from '@/lib/api/types';
import { searchDestination, Destination } from '@/lib/services/geocoding';
import { calculateRoute, RouteOption } from '@/lib/services/routing';
import { groupService } from '@/lib/group/groupService';
import { useGroup } from '@/hooks/useGroup';
import { useLocation } from '@/hooks/useLocation';
import { useRealtime } from '@/hooks/useRealtime';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Waypoint {
  id: string;
  dest: Destination;
}

// ─── Device location hook (backed by shared LocationStore, no dummy coords) ─

function useDeviceLocation() {
  const { location, error } = useLocation(true);
  const loc = location ? { lat: location.latitude, lng: location.longitude } : null;
  return { loc, error: Boolean(error) };
}

// ─── Search input for a single stop ─────────────────────────────────────────

function StopSearchInput({
  placeholder,
  onSelect,
  disabled,
  value,
  onClear,
}: {
  placeholder: string;
  onSelect: (d: Destination) => void;
  disabled?: boolean;
  value?: string;
  onClear?: () => void;
}) {
  const [query, setQuery] = useState(value ?? '');
  const [suggestions, setSuggestions] = useState<Destination[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (value !== undefined) setQuery(value);
  }, [value]);

  useEffect(() => {
    if (!query.trim() || disabled) {
      setSuggestions([]);
      return;
    }
    const delay = setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await searchDestination(query);
        setSuggestions(results);
      } catch {
        /* ignore */
      } finally {
        setIsSearching(false);
      }
    }, 400);
    return () => clearTimeout(delay);
  }, [query, disabled]);

  const handleSelect = (d: Destination) => {
    setQuery(d.name);
    setSuggestions([]);
    onSelect(d);
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && suggestions.length > 0) handleSelect(suggestions[0]);
        }}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full bg-[#18181b] border border-white/[0.08] rounded-xl pl-4 pr-10 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#0EA5E9] transition-colors disabled:opacity-60"
      />
      {/* Clear / loading indicator */}
      <div className="absolute inset-y-0 right-3 flex items-center gap-1.5">
        {isSearching && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
        {onClear && query && !isSearching && (
          <button
            onClick={() => {
              setQuery('');
              setSuggestions([]);
              onClear();
            }}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {suggestions.length > 0 && (
        <div className="absolute top-full mt-2 left-0 right-0 z-50 bg-[#121215] border border-white/[0.08] rounded-xl shadow-2xl overflow-hidden max-h-52 overflow-y-auto">
          {suggestions.map((s, i) => (
            <button
              key={i}
              onClick={() => handleSelect(s)}
              className="w-full text-left px-4 py-3 text-sm text-white hover:bg-white/[0.06] border-b border-white/[0.06] last:border-0 flex items-start gap-3"
            >
              <MapIcon className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
              <span className="truncate">{s.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Lightweight Error Boundary for isolated cards ───────────────────────────

class CardErrorBoundary extends Component<
  { name: string; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { name: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error(`[RoutePage] Card "${this.props.name}" crashed:`, error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-4 rounded-2xl border border-border bg-card text-xs text-muted-foreground flex items-center justify-between gap-2">
          <span>Unable to display {this.props.name}.</span>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="text-rally-blue hover:underline font-medium shrink-0"
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function RoutePage() {
  const router = useRouter();
  const { group } = useGroup();
  const { lastMessage } = useRealtime();
  const isLeader = Boolean(group?.members?.find((m) => m.isCurrentUser)?.role === 'Leader');
  const { loc: deviceLoc, error: locError } = useDeviceLocation();

  // Starting location (current GPS or manually selected)
  const [manualOrigin, setManualOrigin] = useState<Destination | null>(null);
  const [editingOrigin, setEditingOrigin] = useState(false);

  // The fixed final destination
  const [destination, setDestination] = useState<Destination | null>(null);
  const [destQuery, setDestQuery] = useState('');

  // Intermediate waypoints (stops)
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);

  // Route calculation
  const [isCalculating, setIsCalculating] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeAlternatives, setRouteAlternatives] = useState<RouteOption[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);

  // UI
  const [showAddStop, setShowAddStop] = useState(false);
  const [meetupCandidates, setMeetupCandidates] = useState<MeetupCandidateRecommendation[]>([]);
  const [selectedMeetupId, setSelectedMeetupId] = useState<string | null>(null);
  const [confirmedMeetup, setConfirmedMeetup] = useState<{ name: string; lat: number; lng: number } | null>(null);
  const [sheetSnap, setSheetSnap] = useState<'peek' | 'half' | 'full'>('half');
  const [recenterTrigger, setRecenterTrigger] = useState(0);
  const [layerMode, setLayerMode] = useState<'dark' | 'satellite'>('dark');
  const dragControls = useDragControls();

  // Pre-fill confirmed meetup from group state so leader & members always see the assembly pin
  useEffect(() => {
    if (group?.meetupLat && group?.meetupLng && (group.meetupLat !== 0 || group.meetupLng !== 0)) {
      setConfirmedMeetup({
        name: group.meetupName || 'Meetup Point',
        lat: group.meetupLat,
        lng: group.meetupLng,
      });
    }
  }, [group?.meetupName, group?.meetupLat, group?.meetupLng]);

  // Pre-fill saved group route for non-leader members (or leader returning to planner)
  useEffect(() => {
    if (routeAlternatives.length === 0 && group?.route && group.route.length >= 2) {
      setRouteAlternatives([
        {
          id: 'group-saved-route',
          coordinates: group.route,
          distance: (group.trip?.distanceKm ?? 0) * 1000,
          duration: (group.trip?.durationMin ?? 0) * 60,
          summary: group.destination || 'Planned Route',
          isRecommended: true,
        },
      ]);
      setSelectedRouteId('group-saved-route');
    }
  }, [group?.route, group?.destination, group?.trip?.distanceKm, group?.trip?.durationMin, routeAlternatives.length]);

  // Non-leader members listen to route_updated WebSocket frames and render the leader's route immediately
  useEffect(() => {
    if (!lastMessage || lastMessage.type !== 'route_updated') return;
    const d = lastMessage.data;
    if (!d) return;

    if (d.destination_name && d.latitude && d.longitude) {
      setDestination({ name: d.destination_name, latitude: d.latitude, longitude: d.longitude });
      setDestQuery(d.destination_name);
    }
    if (Array.isArray(d.waypoints)) {
      setWaypoints(
        d.waypoints
          .filter((w) => w.lat != null && w.lng != null)
          .map((w, idx) => ({
            id: `ws-wp-${idx}`,
            dest: { name: w.name || `Stop ${idx + 1}`, latitude: w.lat, longitude: w.lng },
          }))
      );
    }
    if (Array.isArray(d.polyline) && d.polyline.length >= 2) {
      setRouteAlternatives([
        {
          id: 'group-live-route',
          coordinates: d.polyline,
          distance: d.distance_meters ?? 0,
          duration: d.duration_seconds ?? 0,
          summary: d.destination_name || 'Shared Rally Route',
          isRecommended: true,
        },
      ]);
      setSelectedRouteId('group-live-route');
    }
  }, [lastMessage]);

  // Pre-fill destination from group if available (R-2)
  useEffect(() => {
    if (group?.destination && group.destination !== 'Destination' && !destination) {
      if (group.destinationLat && group.destinationLng && (group.destinationLat !== 0 || group.destinationLng !== 0)) {
        setDestination({
          name: group.destination,
          latitude: group.destinationLat,
          longitude: group.destinationLng,
        });
        setDestQuery(group.destination);
      } else {
        setDestQuery(group.destination);
        searchDestination(group.destination).then((results) => {
          if (results.length > 0) {
            setDestination(results[0]);
          }
        }).catch(() => {});
      }
    }
  }, [group?.destination, group?.destinationLat, group?.destinationLng, destination]);

  // ── helpers ──

  const addWaypoint = (dest: Destination) => {
    setWaypoints((prev) => [
      ...prev,
      { id: `wp-${Date.now()}`, dest },
    ]);
    setShowAddStop(false);
  };

  const removeWaypoint = (id: string) => {
    setWaypoints((prev) => prev.filter((w) => w.id !== id));
    // Reset routes if order changed
    setRouteAlternatives([]);
    setSelectedRouteId(null);
  };

  const moveWaypoint = (id: string, dir: 'up' | 'down') => {
    setWaypoints((prev) => {
      const idx = prev.findIndex((w) => w.id === id);
      if (idx < 0) return prev;
      const next = [...prev];
      const swap = dir === 'up' ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= next.length) return prev;
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return next;
    });
    setRouteAlternatives([]);
    setSelectedRouteId(null);
  };

  const effectiveOrigin = manualOrigin
    ? { lat: manualOrigin.latitude, lng: manualOrigin.longitude }
    : deviceLoc;

  const handlePlanRoute = async () => {
    if (!effectiveOrigin) {
      setRouteError('Starting location is unavailable. Enable GPS or enter a starting location manually.');
      return;
    }
    if (!destination) return;

    setIsCalculating(true);
    setRouteError(null);
    setRouteAlternatives([]);
    setSelectedRouteId(null);

    try {
      const intermediates = waypoints.map((w) => ({
        lat: w.dest.latitude,
        lng: w.dest.longitude,
      }));

      const res = await calculateRoute(
        effectiveOrigin,
        { lat: destination.latitude, lng: destination.longitude },
        intermediates.length > 0 ? intermediates : undefined
      );
      setRouteAlternatives(res);
      const recommended = res.find((r) => r.isRecommended) || res[0];
      if (recommended) {
        setSelectedRouteId(recommended.id);
        if (isLeader && group?.id) {
          void groupService.savePlannedRoute(group.id, {
            destinationName: destination.name,
            latitude: destination.latitude,
            longitude: destination.longitude,
            coordinates: recommended.coordinates,
            distance: recommended.distance,
            duration: recommended.duration,
            waypoints: waypoints.map((w, i) => ({
              name: w.dest.name,
              lat: w.dest.latitude,
              lng: w.dest.longitude,
              order: i + 1,
            })),
          });
        }
      }
    } catch (err: any) {
      setRouteError(err.message || "Couldn't calculate a route. Please try again.");
    } finally {
      setIsCalculating(false);
    }
  };

  const handleStartTrip = async () => {
    if (!isLeader) {
      setRouteError('Only the group leader can start the trip and set the route.');
      return;
    }
    const selectedRoute = routeAlternatives.find((r) => r.id === selectedRouteId);
    if (selectedRoute && destination) {
      try {
        await groupService.setTripRoute(
          destination.name,
          destination.latitude,
          destination.longitude,
          selectedRoute.coordinates,
          selectedRoute.distance,
          selectedRoute.duration,
          waypoints.map((w, i) => ({ name: w.dest.name, lat: w.dest.latitude, lng: w.dest.longitude, order: i + 1 }))
        );
        await groupService.startTrip();
        router.push('/dashboard/trip');
      } catch (err: any) {
        setRouteError(err?.message || 'Failed to start trip on server. Please try again.');
      }
    } else {
      setRouteError('Please select a route before starting the trip.');
    }
  };

  const handleReset = () => {
    if (group?.destination && group.destination !== 'Destination') {
      // Preserve official rally destination upon reset
      setDestQuery(group.destination);
      if (group.destinationLat && group.destinationLng) {
        setDestination({
          name: group.destination,
          latitude: group.destinationLat,
          longitude: group.destinationLng,
        });
      }
    } else {
      setDestination(null);
      setDestQuery('');
    }
    setWaypoints([]);
    setRouteAlternatives([]);
    setSelectedRouteId(null);
    setRouteError(null);
  };

  const formatDistance = (meters: number) => {
    if (meters < 1000) return `${meters.toFixed(0)} m`;
    return `${(meters / 1000).toFixed(1)} km`;
  };

  const formatDuration = (seconds: number) => {
    const m = Math.round(seconds / 60);
    if (m < 60) return `~${m} min`;
    const h = Math.floor(m / 60);
    const mRem = m % 60;
    return `~${h} hr ${mRem} min`;
  };

  // All destination points to show on map
  const allMapDestinations = [
    ...waypoints.map((w) => ({ lat: w.dest.latitude, lng: w.dest.longitude, name: w.dest.name })),
    destination ? { lat: destination.latitude, lng: destination.longitude, name: destination.name } : null,
  ].filter(Boolean) as { lat: number; lng: number; name: string }[];

  const primaryDest = destination
    ? { lat: destination.latitude, lng: destination.longitude, name: destination.name }
    : undefined;

  const routeReady = routeAlternatives.length > 0;
  const canPlan = !!destination && !!effectiveOrigin && !isCalculating;

  const renderStatus = () => {
    if (routeReady)
      return (
        <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
          <span className="w-2 h-2 rounded-full bg-emerald-400" /> Routes Ready
        </span>
      );
    if (isCalculating)
      return (
        <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-400">
          <span className="w-2 h-2 rounded-full bg-amber-400" /> Calculating…
        </span>
      );
    if (waypoints.length > 0 && destination)
      return (
        <span className="flex items-center gap-1.5 text-xs font-semibold text-rally-blue">
          <span className="w-2 h-2 rounded-full bg-rally-blue" /> {waypoints.length + 2} stop{waypoints.length > 0 ? 's' : ''} planned
        </span>
      );
    return (
      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <span className="w-2 h-2 rounded-full border border-muted-foreground" /> No Route
      </span>
    );
  };

  const sheetHeight = sheetSnap === 'peek' ? '110px' : sheetSnap === 'half' ? '44dvh' : '78dvh';
  const fabBottomClass =
    sheetSnap === 'peek'
      ? 'bottom-[calc(190px+env(safe-area-inset-bottom))] md:bottom-[128px]'
      : sheetSnap === 'half'
        ? 'bottom-[calc(44dvh+78px+env(safe-area-inset-bottom))] md:bottom-[calc(44dvh+14px)]'
        : 'bottom-[calc(78dvh+78px)] opacity-0 pointer-events-none';

  const handleSheetDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const { offset, velocity } = info;
    if (velocity.y < -350 || offset.y < -60) {
      setSheetSnap((s) => (s === 'peek' ? 'half' : 'full'));
    } else if (velocity.y > 350 || offset.y > 60) {
      setSheetSnap((s) => (s === 'full' ? 'half' : 'peek'));
    }
  };

  return (
    <RequireGroup>
      {(group) => (
        <div className="relative h-[100dvh] w-full overflow-hidden overscroll-none bg-black text-white">
          {/* Layer 0: Full-Screen Edge-to-Edge LiveMap */}
          <div className="absolute inset-0 bottom-[64px] md:bottom-0 w-full z-0">
            <CardErrorBoundary name="Live Map">
              <LiveMap
                group={group}
                hideBuiltInControls
                recenterTrigger={recenterTrigger}
                layerMode={layerMode}
                customDestination={primaryDest}
                customMeetup={confirmedMeetup}
                droppedPins={group.droppedPins}
                waypoints={waypoints.map((w, i) => ({ name: w.dest.name, lat: w.dest.latitude, lng: w.dest.longitude, order: i + 1 }))}
                meetupCandidates={meetupCandidates}
                selectedMeetupId={selectedMeetupId}
                routeAlternatives={routeAlternatives.map((r) => ({
                  id: r.id,
                  coordinates: r.coordinates,
                  selected: r.id === selectedRouteId,
                }))}
                onRouteSelect={(id) => {
                  setSelectedRouteId(id);
                  const chosen = routeAlternatives.find((r) => r.id === id);
                  if (isLeader && group?.id && chosen && destination) {
                    void groupService.savePlannedRoute(group.id, {
                      destinationName: destination.name,
                      latitude: destination.latitude,
                      longitude: destination.longitude,
                      coordinates: chosen.coordinates,
                      distance: chosen.distance,
                      duration: chosen.duration,
                      waypoints: waypoints.map((w, i) => ({
                        name: w.dest.name,
                        lat: w.dest.latitude,
                        lng: w.dest.longitude,
                        order: i + 1,
                      })),
                    });
                  }
                }}
              />
            </CardErrorBoundary>
          </div>

          {/* Layer 10: Floating Top HUD Pill */}
          <header className="absolute top-0 left-0 right-0 z-10 pointer-events-none pt-[env(safe-area-inset-top)]">
            <div className="pointer-events-auto max-w-2xl mx-auto px-3 sm:px-4 pt-3">
              <div className="backdrop-blur-xl bg-black/80 border border-white/[0.08] rounded-full px-3.5 py-2 flex items-center justify-between gap-2 shadow-2xl min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Link
                    href="/dashboard"
                    aria-label="Back to Live Map"
                    className="w-10 h-10 -ml-1 rounded-full hover:bg-white/[0.08] flex items-center justify-center shrink-0 transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4 text-white" />
                  </Link>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h1 className="text-xs sm:text-sm font-semibold text-white truncate">
                        Route Planner
                      </h1>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          isLeader
                            ? 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#F59E0B]'
                            : 'bg-white/[0.06] border-white/[0.08] text-zinc-300'
                        }`}
                      >
                        {isLeader ? '👑 Convoy Leader' : 'Convoy Member'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {group.name}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="hidden sm:block px-3 py-1 rounded-full bg-[#121215] border border-white/[0.08]">
                    {renderStatus()}
                  </div>
                  <NotificationCenter />
                </div>
              </div>
            </div>
          </header>

          {/* Layer 20: Floating Map Controls */}
          <div className={`absolute right-4 z-20 flex flex-col gap-2 transition-all duration-200 ${fabBottomClass}`}>
            <button
              type="button"
              onClick={() => setRecenterTrigger((n) => n + 1)}
              aria-label="Recenter GPS"
              className="w-11 h-11 rounded-full bg-[#121215]/90 hover:bg-[#18181b] text-white border border-white/[0.08] shadow-xl flex items-center justify-center active:scale-95 transition-transform"
            >
              <LocateFixed className="w-4 h-4 text-white" />
            </button>
            <button
              type="button"
              onClick={() => setLayerMode((m) => (m === 'dark' ? 'satellite' : 'dark'))}
              aria-label="Toggle map layer"
              className={`w-11 h-11 rounded-full border shadow-xl flex items-center justify-center active:scale-95 transition-colors ${
                layerMode === 'satellite'
                  ? 'bg-white text-black border-white'
                  : 'bg-[#121215]/90 hover:bg-[#18181b] text-white border-white/[0.08]'
              }`}
            >
              <Layers className="w-4 h-4" />
            </button>
          </div>

          {/* Layer 30: Interactive Swipeable Bottom Sheet */}
          <motion.section
            aria-label="Route planning drawer"
            initial={false}
            animate={{ height: sheetHeight }}
            transition={{ type: 'spring', damping: 32, stiffness: 320 }}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={0.12}
            onDragEnd={handleSheetDragEnd}
            className="absolute bottom-[calc(64px+env(safe-area-inset-bottom))] md:bottom-0 left-0 right-0 z-30 md:max-w-2xl md:mx-auto flex flex-col rounded-t-3xl border-t md:border-x border-white/[0.08] bg-[#121215]/95 backdrop-blur-xl shadow-2xl text-white overflow-hidden"
          >
            {/* Drag Handle & Sheet Summary */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="shrink-0 pt-2 pb-2.5 px-4 cursor-grab active:cursor-grabbing touch-none select-none border-b border-white/[0.08]"
            >
              <div className="w-10 h-1 bg-zinc-700 rounded-full mx-auto mb-2" />
              <div className="flex items-center justify-between gap-3 min-w-0">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    {confirmedMeetup?.name && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                    )}
                    <p className="text-xs sm:text-sm font-semibold text-white truncate">
                      {confirmedMeetup?.name
                        ? `Meetup: ${confirmedMeetup.name}`
                        : destination?.name
                          ? `Destination: ${destination.name}`
                          : 'Set Assembly Meetup & Destination'}
                    </p>
                  </div>
                  {confirmedMeetup?.name && destination?.name && (
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                      Destination: {destination.name}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSheetSnap((s) => (s === 'peek' ? 'half' : s === 'half' ? 'full' : 'half'))
                  }
                  aria-label={sheetSnap === 'full' ? 'Collapse planner' : 'Expand planner'}
                  className="w-8 h-8 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white shrink-0 transition-colors"
                >
                  {sheetSnap === 'full' ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Scrollable Planner Controls */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-4">
              <div className="max-w-3xl mx-auto flex flex-col gap-4">

                {/* Location error */}
                {locError && !deviceLoc && (
                  <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <div className="text-sm">
                      <p className="font-semibold mb-1">Current location unavailable.</p>
                      <p className="opacity-90">Enable location access to plan a route from your current position.</p>
                    </div>
                  </div>
                )}

                {/* Route error */}
                {routeError && (
                  <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <div className="text-sm">
                      <p className="font-semibold mb-1">Route unavailable</p>
                      <p className="opacity-90">{routeError}</p>
                    </div>
                  </div>
                )}

                {/* ── AI Meetup Point Recommendation ──────────────────────────── */}
                {group?.id && (
                  <CardErrorBoundary name="AI Meetup Point">
                    <MeetupRecommender
                      groupId={group.id}
                      isLeader={isLeader}
                      currentMeetupName={confirmedMeetup?.name || group.meetupName}
                      onMeetupConfirmed={(name, lat, lng) => setConfirmedMeetup({ name, lat, lng })}
                      onCandidatesChange={(cands, selId) => {
                        setMeetupCandidates(cands);
                        setSelectedMeetupId(selId);
                      }}
                    />
                  </CardErrorBoundary>
                )}

                {/* ── Meetup Readiness Coordination (MEETUP_FIRST mode) ─────────── */}
                {group?.id && group.journeyMode === 'MEETUP_FIRST' && (
                  <CardErrorBoundary name="Meetup Readiness">
                    <MeetupReadinessCard
                      groupId={group.id}
                      isLeader={isLeader}
                      meetupName={group.meetupName}
                    />
                  </CardErrorBoundary>
                )}

                {/* ── Destination Suggestion System ───────────────────────────── */}
                {group?.id && (
                  <CardErrorBoundary name="Destination Suggestions">
                    <DestinationSuggestions
                      groupId={group.id}
                      isLeader={isLeader}
                      primaryMemberCta={!isLeader}
                      onDestinationApproved={(newDest: string, lat?: number, lng?: number) => {
                        if (lat && lng) {
                          setDestination({ name: newDest, latitude: lat, longitude: lng });
                        }
                        setDestQuery(newDest);
                      }}
                    />
                  </CardErrorBoundary>
                )}

                {/* ── Role-Based Route Planner (Leader) vs Read-Only Route View (Member) ── */}
                {!isLeader && (
                  <div className="rounded-2xl border border-white/[0.08] bg-[#18181b] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">Official Convoy Route</span>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-white/[0.06] text-zinc-400">
                        Leader Controlled
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300">
                      {destination?.name
                        ? `Destination: ${destination.name}`
                        : 'Waiting for the convoy leader to set the official route.'}
                    </p>
                    {waypoints.length > 0 && (
                      <p className="text-[11px] text-zinc-400">
                        Stops: {waypoints.map((w) => w.dest?.name?.split(',')[0]).filter(Boolean).join(' -> ')}
                      </p>
                    )}
                    <p className="text-[11px] text-zinc-500">
                      Use &ldquo;Suggest Alternative Route / Stop&rdquo; above to propose a change to the leader.
                    </p>
                  </div>
                )}

                {/* ── Stop list (Leader only) ──────────────────────────────────────────────── */}
                {isLeader && !routeReady && (
                  <div className="space-y-3">
                    <h2 className="text-[11px] font-medium text-zinc-500 tracking-wider uppercase">
                      Plan your route
                    </h2>

                    {/* Origin (read-only) */}
                    <div className="flex items-center gap-3">
                      <div className="flex flex-col items-center gap-0.5 shrink-0">
                        <div className="w-8 h-8 rounded-full bg-[#10B981]/10 border border-[#10B981]/30 flex items-center justify-center">
                          <Navigation className="w-3.5 h-3.5 text-[#10B981]" />
                        </div>
                        {(waypoints.length > 0 || destination) && (
                          <div className="w-px h-5 bg-white/[0.08]" />
                        )}
                      </div>
                      <div className="flex-1 bg-[#18181b] border border-white/[0.08] rounded-xl px-4 py-3 text-sm">
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <p className="text-[10px] font-medium text-zinc-500 tracking-wider">ORIGIN</p>
                          <button
                            type="button"
                            onClick={() => setEditingOrigin((v) => !v)}
                            className="text-[11px] font-medium text-[#0EA5E9] hover:underline"
                          >
                            {editingOrigin ? 'Use GPS' : manualOrigin ? 'Change' : 'Set manually'}
                          </button>
                        </div>
                        {editingOrigin ? (
                          <StopSearchInput
                            placeholder="Search starting location…"
                            onSelect={(d) => {
                              setManualOrigin(d);
                              setEditingOrigin(false);
                            }}
                            onClear={() => {
                              setManualOrigin(null);
                              setEditingOrigin(false);
                            }}
                          />
                        ) : (
                          <p className="text-white font-medium truncate">
                            {manualOrigin
                              ? manualOrigin.name
                              : deviceLoc
                                ? 'Your current location'
                                : <span className="text-zinc-500">Acquiring GPS…</span>}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Waypoints */}
                    {waypoints.map((wp, idx) => (
                      <div key={wp.id} className="flex items-center gap-3">
                        <div className="flex flex-col items-center gap-0.5 shrink-0">
                          <div className="w-8 h-8 rounded-full bg-[#0EA5E9]/10 border border-[#0EA5E9]/30 flex items-center justify-center">
                            <Circle className="w-3 h-3 text-[#0EA5E9] fill-[#0EA5E9]/30" />
                          </div>
                          <div className="w-px h-5 bg-white/[0.08]" />
                        </div>
                        <div className="flex-1 bg-[#18181b] border border-white/[0.08] rounded-xl px-4 py-3 text-sm">
                          <p className="text-[10px] font-medium text-zinc-500 tracking-wider mb-0.5">STOP {idx + 1}</p>
                          <p className="text-white font-medium truncate">{wp.dest.name}</p>
                        </div>
                        <div className="flex flex-col gap-1 shrink-0">
                          <button
                            onClick={() => moveWaypoint(wp.id, 'up')}
                            disabled={idx === 0}
                            className="p-1 rounded-lg hover:bg-white/[0.06] text-zinc-400 disabled:opacity-30 transition-colors"
                            title="Move up"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => moveWaypoint(wp.id, 'down')}
                            disabled={idx === waypoints.length - 1}
                            className="p-1 rounded-lg hover:bg-white/[0.06] text-zinc-400 disabled:opacity-30 transition-colors"
                            title="Move down"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => removeWaypoint(wp.id)}
                            className="p-1 rounded-lg hover:bg-red-500/10 text-zinc-400 hover:text-red-400 transition-colors"
                            title="Remove stop"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}

                    {/* Destination */}
                    <div className="flex items-center gap-3">
                      <div className="flex flex-col items-center gap-0.5 shrink-0">
                        <div className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center">
                          <Flag className="w-3.5 h-3.5 text-white" />
                        </div>
                      </div>
                      <div className="flex-1 relative">
                        {destination ? (
                          <div className="bg-[#18181b] border border-white/[0.08] rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[10px] font-medium text-zinc-500 tracking-wider mb-0.5">DESTINATION</p>
                              <p className="text-white font-medium truncate">{destination.name}</p>
                            </div>
                            <button
                              onClick={() => { setDestination(null); setDestQuery(''); setRouteAlternatives([]); setSelectedRouteId(null); }}
                              className="shrink-0 text-zinc-400 hover:text-white transition-colors"
                              title="Clear destination"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <StopSearchInput
                            placeholder="Search destination…"
                            onSelect={(d) => { setDestination(d); setDestQuery(d.name); }}
                            value={destQuery}
                            onClear={() => { setDestination(null); setDestQuery(''); }}
                          />
                        )}
                      </div>
                    </div>

                    {/* Add stop button */}
                    {showAddStop ? (
                      <div className="ml-11 space-y-2">
                        <StopSearchInput
                          placeholder="Search a stop to add…"
                          onSelect={addWaypoint}
                          onClear={() => setShowAddStop(false)}
                        />
                      </div>
                    ) : (
                      <button
                        onClick={() => setShowAddStop(true)}
                        className="ml-11 flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors py-1"
                      >
                        <Plus className="w-4 h-4" />
                        Add a stop
                      </button>
                    )}

                    {/* Plan Route button */}
                    {destination && (
                      <div className="flex gap-3 pt-2">
                        <button
                          onClick={handlePlanRoute}
                          disabled={!canPlan}
                          className="flex-1 py-3.5 rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          {isCalculating ? (
                            <><Loader2 className="w-4 h-4 animate-spin" /> Calculating…</>
                          ) : (
                            <>
                              <MapPin className="w-4 h-4" />
                              Plan Route{waypoints.length > 0 ? ` (${waypoints.length + 2} stops)` : ''}
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* ── Calculating spinner ────────────────────────────────────── */}
                {isCalculating && (
                  <div className="p-6 rounded-xl border border-white/[0.08] bg-[#18181b] flex flex-col items-center justify-center text-center gap-4">
                    <Loader2 className="w-7 h-7 animate-spin text-[#0EA5E9]" />
                    <div>
                      <p className="text-sm font-semibold text-white">Finding the best routes…</p>
                      {waypoints.length > 0 && (
                        <p className="text-xs text-zinc-400 mt-1">
                          Via {waypoints.length} stop{waypoints.length > 1 ? 's' : ''}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* ── Route alternatives (Leader edits; Members view synced route) */}
                {routeReady && (
                  <div className="space-y-4">

                    {/* Summary bar */}
                    <div className="p-3 rounded-xl border border-white/[0.08] bg-[#18181b] text-xs text-zinc-400 flex flex-wrap gap-x-4 gap-y-1">
                      <span className="flex items-center gap-1.5">
                        <Navigation className="w-3.5 h-3.5 text-[#10B981]" /> Your location
                      </span>
                      {waypoints.map((wp, i) => (
                        <span key={wp.id} className="flex items-center gap-1.5">
                          <Circle className="w-3 h-3 text-[#0EA5E9] fill-[#0EA5E9]/30" /> Stop {i + 1}: {wp.dest?.name?.split(',')[0] ?? 'Stop'}
                        </span>
                      ))}
                      <span className="flex items-center gap-1.5">
                        <Flag className="w-3.5 h-3.5 text-white" /> {destination?.name?.split(',')[0] ?? 'Destination'}
                      </span>
                    </div>

                    <h2 className="text-[11px] font-medium text-zinc-500 tracking-wider uppercase">
                      Route Options
                    </h2>

                    <div className="space-y-3">
                      {routeAlternatives.map((route) => {
                        const isSelected = selectedRouteId === route.id;
                        return (
                          <button
                            key={route.id}
                            disabled={!isLeader}
                            onClick={() => {
                              if (!isLeader) return;
                              setSelectedRouteId(route.id);
                              if (isLeader && group?.id && destination) {
                                void groupService.savePlannedRoute(group.id, {
                                  destinationName: destination.name,
                                  latitude: destination.latitude,
                                  longitude: destination.longitude,
                                  coordinates: route.coordinates,
                                  distance: route.distance,
                                  duration: route.duration,
                                  waypoints: waypoints.map((w, i) => ({
                                    name: w.dest.name,
                                    lat: w.dest.latitude,
                                    lng: w.dest.longitude,
                                    order: i + 1,
                                  })),
                                });
                              }
                            }}
                            className={`w-full text-left p-4 rounded-2xl border transition-colors relative flex flex-col gap-2.5 ${
                              isSelected
                                ? 'bg-[#0EA5E9]/10 border-[#0EA5E9]'
                                : 'bg-[#18181b] border-white/[0.08] hover:border-white/20'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              {route.isRecommended ? (
                                <span className="text-[10px] font-semibold tracking-wider uppercase flex items-center gap-1.5 text-[#10B981]">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" /> Recommended
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold tracking-wider uppercase text-zinc-500">
                                  Alternative
                                </span>
                              )}
                              {isSelected ? (
                                <span className="flex items-center gap-1 text-xs font-semibold text-[#0EA5E9]">
                                  <Check className="w-3.5 h-3.5" /> Selected
                                </span>
                              ) : (
                                <span className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs font-medium text-zinc-400">
                                  Select
                                </span>
                              )}
                            </div>

                            <div className="flex items-end justify-between gap-4">
                              <div>
                                <p className="text-lg font-semibold text-white">
                                  {formatDistance(route.distance)}
                                </p>
                                <p className="text-xs text-zinc-400 mt-0.5">
                                  {route.isRecommended ? 'Fastest' : 'Alternative route'}
                                  {waypoints.length > 0 && ` · via ${waypoints.length} stop${waypoints.length > 1 ? 's' : ''}`}
                                </p>
                              </div>
                              <p className={`text-xl font-semibold tabular-nums ${isSelected ? 'text-[#0EA5E9]' : 'text-white'}`}>
                                {formatDuration(route.duration)}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex gap-3 pt-2">
                      {isLeader && (
                        <button
                          onClick={handleReset}
                          className="min-h-[48px] px-4 py-3.5 rounded-xl bg-[#18181b] border border-white/[0.08] text-white text-sm font-semibold hover:bg-zinc-800 transition-colors"
                        >
                          Change
                        </button>
                      )}
                      {isLeader ? (
                        <button
                          onClick={handleStartTrip}
                          disabled={!selectedRouteId}
                          className="min-h-[48px] flex-1 py-3.5 rounded-xl bg-[#0EA5E9] text-black text-sm font-semibold hover:bg-sky-400 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                          Set Convoy Route &amp; Start Trip <ArrowRight className="w-4 h-4" />
                        </button>
                      ) : (
                        <Link
                          href="/dashboard/trip"
                          className="min-h-[48px] flex-1 py-3.5 rounded-xl bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors flex items-center justify-center gap-2"
                        >
                          View on Live Map <ArrowRight className="w-4 h-4" />
                        </Link>
                      )}
                    </div>
                  </div>
                )}

              </div>
            </div>
          </motion.section>
        </div>
      )}
    </RequireGroup>
  );
}
