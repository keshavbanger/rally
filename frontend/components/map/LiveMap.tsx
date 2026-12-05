'use client';

/**
 * LiveMap – Google Maps implementation for RALLY.
 *
 * Props are intentionally identical to the old Leaflet LiveMap so every
 * existing caller (route/page.tsx, trip/page.tsx, etc.) keeps working
 * without any changes.
 *
 * When NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is not set the component shows a
 * clear, user-friendly "configure your API key" banner instead of crashing.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';

const OsmLiveMap = dynamic(() => import('./OsmLiveMap'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[420px] rounded-2xl border border-border bg-[#0A0A0A] flex flex-col items-center justify-center text-muted-foreground gap-3">
      <div className="w-8 h-8 border-2 border-rally-blue border-t-transparent rounded-full animate-spin" />
      <p className="text-sm font-medium">Initializing live map…</p>
    </div>
  ),
});
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useMap,
  InfoWindow,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import { LocateFixed, Plus, Minus, Maximize, Route as RouteIcon, AlertTriangle, MapPin } from 'lucide-react';
import type { AlertItem, Group } from '@/lib/mock/types';
import type { MeetupCandidateRecommendation } from '@/lib/api/types';
import { STATUS_STYLE } from '@/components/dashboard/status';
import { calculateDistanceMeters, formatRelativeDistance } from '@/lib/geo/distance';
import { hasGoogleMapsKey, GOOGLE_MAPS_API_KEY } from '@/lib/services/googleMaps';
import { calculateRoute } from '@/lib/services/routing';
import { rallyGroupService } from '@/lib/realtime/RallyGroupService';
import type { ConnectionStatus, ServerMessage } from '@/lib/ws/types';
import { useLocation } from '@/hooks/useLocation';

// Guard against Google Maps JS API v3.67 internal Promise race calling
// IntersectionObserver.observe(null/undefined) during React mount/unmount.
if (typeof window !== 'undefined' && typeof window.IntersectionObserver !== 'undefined') {
  const proto = window.IntersectionObserver.prototype as any;
  if (!proto.__rallyPatched) {
    const origObserve = proto.observe;
    proto.observe = function (target: unknown) {
      if (!(target instanceof Element)) return;
      return origObserve.call(this, target);
    };
    proto.__rallyPatched = true;
  }
}

// ─── Types ───────────────────────────────────────────────────────────────────

interface RouteAlt {
  id: string;
  coordinates: { lat: number; lng: number }[];
  selected: boolean;
}

interface LiveMapProps {
  group?: Group;
  showStart?: boolean;
  alerts?: AlertItem[];
  route?: Array<{ lat: number; lng: number }> | Array<[number, number]> | null;
  routeAlternatives?: RouteAlt[];
  onRouteSelect?: (id: string) => void;
  customDestination?: { lat: number; lng: number; name: string };
  customMeetup?: { name: string; lat: number; lng: number } | null;
  waypoints?: Array<{ name?: string; lat: number; lng: number; order?: number }>;
  meetupCandidates?: MeetupCandidateRecommendation[];
  selectedMeetupId?: string | null;
  /** When true or when route is null/absent, shows a prompt/button ("Set Destination") */
  showNoRoutePrompt?: boolean;
  onSetDestination?: () => void;
  hideBuiltInControls?: boolean;
  recenterTrigger?: number;
  layerMode?: 'dark' | 'satellite';
  droppedPins?: Array<{ id: string; label: string; emoji?: string; userName?: string; lat: number; lng: number }>;
  focusLocation?: { lat: number; lng: number; zoom?: number; key?: string | number } | null;
}

// ─── Helpers & Clean Dark Map Styles ─────────────────────────────────────────

const CLEAN_DARK_MAP_STYLES: google.maps.MapTypeStyle[] = [
  { elementType: 'geometry', stylers: [{ color: '#18181b' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#18181b' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#a1a1aa' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#27272a' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3f3f46' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#09090b' }] },
];

function useDeviceLocation(): google.maps.LatLngLiteral | null {
  const { location } = useLocation(false);
  return useMemo(
    () => (location ? { lat: location.latitude, lng: location.longitude } : null),
    [location]
  );
}

// ─── Inner map content (needs to be a child of <APIProvider>) ────────────────

function MapContent({
  group,
  showStart,
  alerts,
  route,
  routeAlternatives,
  onRouteSelect,
  customDestination,
  customMeetup,
  waypoints,
  meetupCandidates,
  selectedMeetupId,
  deviceLoc,
  showNoRoutePrompt,
  onSetDestination,
  hideBuiltInControls,
  recenterTrigger,
  layerMode = 'dark',
  droppedPins,
  focusLocation,
}: LiveMapProps & { deviceLoc: google.maps.LatLngLiteral | null }) {
  const router = useRouter();
  const map = useMap();
  const [showRoute, setShowRoute] = useState(true);
  const [activePopup, setActivePopup] = useState<string | null>(null);
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const [fallbackConvoyRoute, setFallbackConvoyRoute] = useState<{ lat: number; lng: number }[]>([]);
  const [leg1MeetupRoute, setLeg1MeetupRoute] = useState<{ lat: number; lng: number }[]>([]);

  // ── Real-time member locations & socket connection ────────────────────────
  const [livePositions, setLivePositions] = useState<
    Map<string, { lat: number; lng: number; speedKmh?: number; headingDeg?: number; updatedAt: number }>
  >(() => {
    const init = new Map<string, { lat: number; lng: number; speedKmh?: number; headingDeg?: number; updatedAt: number }>();
    if (group?.members) {
      for (const m of group.members) {
        if (m.lat && m.lng && (m.lat !== 0 || m.lng !== 0)) {
          init.set(m.id, {
            lat: m.lat,
            lng: m.lng,
            speedKmh: m.speedKmh,
            headingDeg: m.headingDeg,
            updatedAt: Date.now(),
          });
        }
      }
    }
    return init;
  });
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('DISCONNECTED');

  // Sync member coordinates from group.members whenever group updates (e.g. reconnect/refresh/initial load)
  useEffect(() => {
    if (!group?.members) return;
    setLivePositions((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const m of group.members) {
        const lat = Number(m.lat);
        const lng = Number(m.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
          const existing = next.get(m.id);
          if (!existing || existing.lat !== lat || existing.lng !== lng) {
            next.set(m.id, {
              lat,
              lng,
              speedKmh: m.speedKmh,
              headingDeg: m.headingDeg,
              updatedAt: existing?.updatedAt ?? Date.now(),
            });
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [group?.members]);

  useEffect(() => {
    const unsubStatus = rallyGroupService.subscribeConnectionStatus((status) => {
      setConnectionStatus(status);
    });

    const unsubMessages = rallyGroupService.subscribeMessages((msg: ServerMessage) => {
      try {
        const msgType = (msg as any).type as string;
        if (msgType === 'trip_state') {
          const members = (msg as any).data?.members || [];
          setLivePositions((prev) => {
            const next = new Map(prev);
            for (const m of members) {
              const lat = Number(m.latitude);
              const lng = Number(m.longitude);
              if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
                const rawSpd = m.speed_m_s ?? m.speed;
                next.set(m.user_id, {
                  lat,
                  lng,
                  speedKmh: rawSpd != null && Number.isFinite(Number(rawSpd)) ? Math.round(Number(rawSpd) * 3.6) : undefined,
                  headingDeg: m.heading != null && Number.isFinite(Number(m.heading)) ? Number(m.heading) : undefined,
                  updatedAt: Date.now(),
                });
              }
            }
            return next;
          });
        } else if (msgType === 'location_update' || msgType === 'LOCATION_UPDATE') {
          const payload: any = (msg as any).data || msg;
          const userId = payload.user_id || payload.userId;
          if (!userId) return;

          const lat = Number(payload.latitude);
          const lng = Number(payload.longitude);

          // Gracefully validate coordinates (ignore NaN, Inf, Null Island (0,0), out of bounds)
          if (
            !Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            (lat === 0 && lng === 0) ||
            lat < -90 ||
            lat > 90 ||
            lng < -180 ||
            lng > 180
          ) {
            return;
          }

          const rawSpd = payload.speed_m_s ?? payload.speed;
          const rawSpeed = rawSpd != null ? Number(rawSpd) : undefined;
          const rawHeading = payload.heading != null ? Number(payload.heading) : undefined;

          setLivePositions((prev) => {
            const next = new Map(prev);
            next.set(userId, {
              lat,
              lng,
              speedKmh: rawSpeed != null && Number.isFinite(rawSpeed) ? Math.round(rawSpeed * 3.6) : undefined,
              headingDeg: rawHeading != null && Number.isFinite(rawHeading) ? rawHeading : undefined,
              updatedAt: Date.now(),
            });
            return next;
          });
        }
      } catch (err) {
        console.warn('LiveMap: Failed to parse incoming WebSocket location update:', err);
      }
    });

    return () => {
      unsubStatus();
      unsubMessages();
    };
  }, []);

  // Consolidate explicit/group routes, then fallback to calculated road route
  const baseRouteAlts = useMemo<RouteAlt[]>(() => {
    if (routeAlternatives && routeAlternatives.length > 0) {
      return routeAlternatives;
    }
    if (route && Array.isArray(route) && route.length > 0) {
      const coords: google.maps.LatLngLiteral[] = route.map((pt: any) => {
        if (Array.isArray(pt)) {
          return { lat: pt[0], lng: pt[1] };
        }
        return { lat: pt.lat, lng: pt.lng };
      });
      return [{ id: 'active', coordinates: coords, selected: true }];
    }
    if (group?.route && group.route.length > 0) {
      return [{ id: 'active', coordinates: group.route, selected: true }];
    }
    return [];
  }, [routeAlternatives, route, group?.route]);

  const effectiveRouteAlts = useMemo<RouteAlt[]>(() => {
    if (baseRouteAlts.length > 0) return baseRouteAlts;
    if (fallbackConvoyRoute.length > 0) {
      return [{ id: 'fallback-road-route', coordinates: fallbackConvoyRoute, selected: true }];
    }
    return [];
  }, [baseRouteAlts, fallbackConvoyRoute]);

  const hasRoute = effectiveRouteAlts.length > 0 || leg1MeetupRoute.length > 0;
  const isRouteNull = route === null && !hasRoute;
  const shouldShowNoRoutePrompt = isRouteNull || Boolean(showNoRoutePrompt && !hasRoute);

  const handleSetDestination = () => {
    if (onSetDestination) {
      onSetDestination();
    } else {
      router.push('/dashboard/route');
    }
  };

  // Merge live WebSocket positions onto group members and filter out invalid/uninitialized markers
  const effectiveMembers = useMemo(() => {
    if (!group?.members) return [];
    return group.members
      .map((m) => {
        const live = livePositions.get(m.id);
        if (live) {
          return {
            ...m,
            lat: live.lat,
            lng: live.lng,
            speedKmh: live.speedKmh ?? m.speedKmh,
            headingDeg: live.headingDeg ?? m.headingDeg,
          };
        }
        return m;
      })
      .filter(
        (m) =>
          Number.isFinite(m.lat) &&
          Number.isFinite(m.lng) &&
          (m.lat !== 0 || m.lng !== 0) &&
          m.lat >= -90 &&
          m.lat <= 90 &&
          m.lng >= -180 &&
          m.lng <= 180
      );
  }, [group?.members, livePositions]);

  const validMembers = effectiveMembers;

  const destLat = customDestination ? customDestination.lat : (group?.destinationLat ?? 0);
  const destLng = customDestination ? customDestination.lng : (group?.destinationLng ?? 0);
  const destName = customDestination ? customDestination.name : (group?.destination ?? 'Destination');
  const hasDestination = (destLat !== 0 || destLng !== 0) && Number.isFinite(destLat) && Number.isFinite(destLng);

  const meetupLat = customMeetup?.lat || group?.meetupLat || 0;
  const meetupLng = customMeetup?.lng || group?.meetupLng || 0;
  const meetupName = customMeetup?.name || group?.meetupName || 'Meetup Point';
  const hasMeetup = Number.isFinite(meetupLat) && Number.isFinite(meetupLng) && meetupLat !== 0 && meetupLng !== 0;

  // Automatic fallback road routing (for members without saved polyline + Two-Stage Leg 1 GPS -> Meetup)
  useEffect(() => {
    const me = effectiveMembers.find((m) => m.isCurrentUser);
    const gpsOrigin = deviceLoc
      ? { lat: deviceLoc.lat, lng: deviceLoc.lng }
      : (me && me.lat !== 0 && me.lng !== 0
          ? { lat: me.lat, lng: me.lng }
          : (validMembers[0] ? { lat: validMembers[0].lat, lng: validMembers[0].lng } : null));

    let cancelled = false;

    if (hasMeetup && gpsOrigin) {
      calculateRoute(gpsOrigin, { lat: meetupLat, lng: meetupLng })
        .then((opts) => {
          if (!cancelled && opts.length > 0) {
            const best = opts.find((o) => o.isRecommended) || opts[0];
            setLeg1MeetupRoute(best.coordinates);
          }
        })
        .catch(() => {});
    } else {
      setLeg1MeetupRoute([]);
    }

    if (baseRouteAlts.length === 0 && hasDestination) {
      const convoyOrigin = hasMeetup ? { lat: meetupLat, lng: meetupLng } : gpsOrigin;
      if (convoyOrigin && (convoyOrigin.lat !== 0 || convoyOrigin.lng !== 0)) {
        const effectiveWps = waypoints && waypoints.length > 0 ? waypoints : (group?.waypoints ?? []);
        const intermediates = effectiveWps
          .filter((w) => w.lat && w.lng && (w.lat !== 0 || w.lng !== 0))
          .map((w) => ({ lat: w.lat, lng: w.lng }));
        calculateRoute(
          convoyOrigin,
          { lat: destLat, lng: destLng },
          intermediates.length > 0 ? intermediates : undefined
        )
          .then((opts) => {
            if (!cancelled && opts.length > 0) {
              const best = opts.find((o) => o.isRecommended) || opts[0];
              setFallbackConvoyRoute(best.coordinates);
            }
          })
          .catch(() => {});
      }
    } else {
      setFallbackConvoyRoute([]);
    }

    return () => {
      cancelled = true;
    };
  }, [baseRouteAlts.length, hasDestination, destLat, destLng, hasMeetup, meetupLat, meetupLng, deviceLoc, effectiveMembers, validMembers, waypoints, group?.waypoints]);

  // Centre: prefer device location, then group members, then destination
  const hasRealCenter = Boolean(deviceLoc || validMembers.length > 0 || hasDestination);
  const center: google.maps.LatLngLiteral = useMemo(() =>
    deviceLoc ??
    (validMembers.length
      ? {
          lat: validMembers.reduce((s, m) => s + m.lat, 0) / validMembers.length,
          lng: validMembers.reduce((s, m) => s + m.lng, 0) / validMembers.length,
        }
      : hasDestination
      ? { lat: destLat, lng: destLng }
      : { lat: 20.5937, lng: 78.9629 }),
    [deviceLoc, validMembers, hasDestination, destLat, destLng]
  );

  const onRouteSelectRef = useRef(onRouteSelect);
  onRouteSelectRef.current = onRouteSelect;
  const lastFittedRouteRef = useRef<string>('');

  // ── Draw route polylines ──────────────────────────────────────────────────

  useEffect(() => {
    if (!map) return;

    // Clear old polylines
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!showRoute || (!effectiveRouteAlts.length && !leg1MeetupRoute.length)) return;

    // Two-Stage Hierarchy: Leg 1 (Your GPS -> Meetup) in amber/gold with white directional arrowheads
    if (hasMeetup && leg1MeetupRoute.length >= 2) {
      const leg1Line = new google.maps.Polyline({
        path: leg1MeetupRoute,
        strokeColor: '#FFB703',
        strokeOpacity: 0.9,
        strokeWeight: 4.5,
        icons: [
          {
            icon: {
              path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
              scale: 3,
              fillColor: '#FFFFFF',
              fillOpacity: 1,
              strokeColor: '#FFFFFF',
              strokeWeight: 1.5,
            },
            offset: '20px',
            repeat: '48px',
          },
        ],
        zIndex: 4,
        map,
      });
      polylinesRef.current.push(leg1Line);
    }

    // Leg 2 (Meetup / Convoy -> Final Destination) in electric cyan/blue
    effectiveRouteAlts.forEach((alt) => {
      const line = new google.maps.Polyline({
        path:         alt.coordinates,
        strokeColor:  alt.selected ? '#00B4D8' : '#6B7280',
        strokeWeight: alt.selected ? 5 : 4,
        strokeOpacity: alt.selected ? 1 : 0.6,
        zIndex: alt.selected ? 3 : 2,
        map,
      });
      line.addListener('click', () => onRouteSelectRef.current?.(alt.id));
      polylinesRef.current.push(line);
    });

    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, effectiveRouteAlts, leg1MeetupRoute, hasMeetup, showRoute]);

  // ── Fit bounds whenever route geometry actually changes ───────────────────

  const routeSignature = useMemo(() => {
    return effectiveRouteAlts.map((a) => `${a.id}:${a.coordinates.length}:${a.coordinates[0]?.lat},${a.coordinates[0]?.lng}:${a.coordinates[a.coordinates.length - 1]?.lat}`).join(';');
  }, [effectiveRouteAlts]);

  useEffect(() => {
    if (!map || !effectiveRouteAlts.length) return;
    if (lastFittedRouteRef.current === routeSignature) return;
    lastFittedRouteRef.current = routeSignature;

    const bounds = new google.maps.LatLngBounds();
    effectiveRouteAlts.forEach((alt) => alt.coordinates.forEach((c) => bounds.extend(c)));
    if (deviceLoc) bounds.extend(deviceLoc);
    if (hasDestination) bounds.extend({ lat: destLat, lng: destLng });
    if (hasMeetup) bounds.extend({ lat: meetupLat, lng: meetupLng });
    if (!bounds.isEmpty()) map.fitBounds(bounds, 60);
  }, [map, effectiveRouteAlts, routeSignature, deviceLoc, hasDestination, destLat, destLng, hasMeetup, meetupLat, meetupLng]);

  // ── Dynamic auto-bounds camera fit for active convoy & objectives ─────────

  const lastAutoBoundsKeyRef = useRef<string>('');
  const activeBoundsKey = useMemo(() => {
    const memberCount = validMembers.length;
    return [
      memberCount,
      hasMeetup ? `${meetupLat.toFixed(3)},${meetupLng.toFixed(3)}` : '0',
      hasDestination ? `${destLat.toFixed(3)},${destLng.toFixed(3)}` : '0',
    ].join('|');
  }, [validMembers.length, hasMeetup, meetupLat, meetupLng, hasDestination, destLat, destLng]);

  useEffect(() => {
    if (!map) return;
    if (effectiveRouteAlts.length > 0 && lastFittedRouteRef.current) return;
    if (lastAutoBoundsKeyRef.current === activeBoundsKey) return;

    const bounds = new google.maps.LatLngBounds();
    let points = 0;
    validMembers.forEach((m) => {
      if (m.lat && m.lng && (m.lat !== 0 || m.lng !== 0)) {
        bounds.extend({ lat: m.lat, lng: m.lng });
        points++;
      }
    });
    if (hasMeetup) {
      bounds.extend({ lat: meetupLat, lng: meetupLng });
      points++;
    }
    if (hasDestination) {
      bounds.extend({ lat: destLat, lng: destLng });
      points++;
    }
    if (deviceLoc && points === 0) {
      bounds.extend(deviceLoc);
      points++;
    }

    lastAutoBoundsKeyRef.current = activeBoundsKey;

    if (points >= 2 && !bounds.isEmpty() && bounds.getNorthEast()?.toString() !== bounds.getSouthWest()?.toString()) {
      map.fitBounds(bounds, { top: 75, bottom: 185, left: 40, right: 40 });
    } else if (points === 1) {
      map.setCenter(bounds.getCenter());
      map.setZoom(15);
    } else {
      map.setCenter(center);
      map.setZoom(hasRealCenter ? 15 : 5);
    }
  }, [map, activeBoundsKey, validMembers, hasMeetup, meetupLat, meetupLng, hasDestination, destLat, destLng, deviceLoc, effectiveRouteAlts.length, center, hasRealCenter]);

  // ── Auto-pan to device location the first time GPS resolves ──────────────

  const didCentreRef = useRef(false);
  useEffect(() => {
    if (!map || !deviceLoc || didCentreRef.current) return;
    // Only do this if there are no group members with live positions yet,
    // so we don't override a multi-member bounds fit.
    const hasLiveMembers = validMembers.some((m) => m.lat !== 0 && m.lng !== 0);
    if (!hasLiveMembers) {
      map.panTo(deviceLoc);
      map.setZoom(16);
      didCentreRef.current = true;
    }
  }, [map, deviceLoc, validMembers]);

  // ── Control handlers ─────────────────────────────────────────────────────

  const handleLocateMe = useCallback(() => {
    if (!map) return;
    const me = effectiveMembers.find((m) => m.isCurrentUser);
    if (me && me.lat !== 0 && me.lng !== 0) {
      map.panTo({ lat: me.lat, lng: me.lng });
      map.setZoom(16);
    } else if (deviceLoc) {
      map.panTo(deviceLoc);
      map.setZoom(16);
    }
  }, [map, effectiveMembers, deviceLoc]);

  useEffect(() => {
    if (recenterTrigger && recenterTrigger > 0) {
      handleLocateMe();
    }
  }, [recenterTrigger, handleLocateMe]);

  useEffect(() => {
    if (!map || !focusLocation) return;
    if (Number.isFinite(focusLocation.lat) && Number.isFinite(focusLocation.lng)) {
      map.panTo({ lat: focusLocation.lat, lng: focusLocation.lng });
      map.setZoom(focusLocation.zoom ?? 16);
    }
  }, [map, focusLocation]);

  useEffect(() => {
    if (!map) return;
    map.setMapTypeId(layerMode === 'satellite' ? 'hybrid' : 'roadmap');
  }, [map, layerMode]);

  const handleFitGroup = useCallback(() => {
    if (!map) return;
    const bounds = new google.maps.LatLngBounds();
    validMembers.forEach((m) => bounds.extend({ lat: m.lat, lng: m.lng }));
    if (hasDestination) bounds.extend({ lat: destLat, lng: destLng });
    if (hasMeetup) bounds.extend({ lat: meetupLat, lng: meetupLng });
    if (deviceLoc) bounds.extend(deviceLoc);
    effectiveRouteAlts.forEach((alt) => alt.coordinates.forEach((c) => bounds.extend(c)));
    if (!bounds.isEmpty()) map.fitBounds(bounds, 60);
    else { map.setCenter(center); map.setZoom(15); }
  }, [map, validMembers, hasDestination, destLat, destLng, hasMeetup, meetupLat, meetupLng, deviceLoc, effectiveRouteAlts, center]);

  // Show current-user marker
  const currentMember = effectiveMembers.find((m) => m.isCurrentUser);
  const currentUserMarkers: { id: string; lat: number; lng: number; name: string; status: string; online?: boolean; isCurrentUser: boolean; speedKmh?: number; headingDeg?: number }[] = (() => {
    if (currentMember && currentMember.lat !== 0 && currentMember.lng !== 0) {
      return [currentMember];
    }
    if (deviceLoc) {
      return [{
        id: currentMember?.id ?? 'me',
        lat: deviceLoc.lat,
        lng: deviceLoc.lng,
        name: currentMember?.name ?? 'You',
        status: 'safe',
        online: true,
        isCurrentUser: true,
      }];
    }
    return [];
  })();

  return (
    <>
      {/* ── Map ─────────────────────────────────────────────────────────── */}
      <GoogleMap
        defaultCenter={center}
        defaultZoom={hasRealCenter ? 15 : 5}
        mapId="rally-live-map"
        disableDefaultUI
        clickableIcons={false}
        gestureHandling="greedy"
        style={{ width: '100%', height: '100%' }}
        styles={layerMode === 'dark' ? CLEAN_DARK_MAP_STYLES : undefined}
        colorScheme="DARK"
      />

      {/* ── Disconnected / Reconnecting notification banner ──────────────── */}
      {connectionStatus === 'RECONNECTING' && (
        <div className="absolute top-4 left-4 z-[1000] px-3 py-1.5 rounded-full bg-[#0A0A0A]/90 border border-amber-500/40 text-amber-300 text-xs font-medium flex items-center gap-2 backdrop-blur shadow-md pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          <span>Reconnecting live tracking...</span>
        </div>
      )}

      {/* ── Stage 2: Final Destination marker ────────────────────────────── */}
      {map && hasDestination && (
        <AdvancedMarker
          position={{ lat: destLat, lng: destLng }}
          onClick={() => setActivePopup('dest')}
        >
          <div className="relative flex flex-col items-center cursor-pointer">
            <div className="mb-1.5 px-2 py-0.5 rounded-md bg-black/90 border border-[#19BFFF]/60 text-[#19BFFF] text-[10px] font-bold tracking-wide whitespace-nowrap shadow-md">
              🏁 STAGE 2: FINAL DESTINATION
            </div>
            <div className="w-8 h-8 rounded-lg bg-[#19BFFF] border-2 border-white flex items-center justify-center shadow-[0_0_16px_rgba(25,191,255,0.85)]">
              <span className="text-sm">🏁</span>
            </div>
            <div className="mt-1 px-2 py-0.5 rounded bg-black/85 text-white text-[10px] font-semibold whitespace-nowrap border border-white/15">
              {destName}
            </div>
          </div>
          {activePopup === 'dest' && (
            <InfoWindow onClose={() => setActivePopup(null)} position={{ lat: destLat, lng: destLng }}>
              <div className="bg-zinc-950 text-white space-y-0.5 min-w-[140px]">
                <div className="text-xs font-semibold text-white">{destName}</div>
                <div className="text-[11px] font-medium text-[#0EA5E9]">Final Destination</div>
              </div>
            </InfoWindow>
          )}
        </AdvancedMarker>
      )}

      {/* ── Stage 1: Meetup Point Marker (Assembly Hub) ─────────────────── */}
      {map && hasMeetup && (
        <AdvancedMarker
          position={{ lat: meetupLat, lng: meetupLng }}
          onClick={() => setActivePopup('meetup')}
        >
          <div className="relative flex flex-col items-center cursor-pointer group">
            <div className="mb-1.5 px-2.5 py-1 rounded-md bg-black/95 border border-amber-500/70 text-[10px] font-extrabold whitespace-nowrap shadow-lg text-center">
              <div className="text-amber-400 tracking-wide">STAGE 1: MEETUP</div>
              <div className="text-[#F59E0B] font-bold">{meetupName}</div>
            </div>
            <div className="relative flex items-center justify-center">
              <span className="absolute inline-flex h-10 w-10 rounded-full bg-amber-400/40 animate-ping duration-1000" />
              <div className="relative w-9 h-9 rounded-full bg-amber-500 border-2 border-white flex items-center justify-center shadow-[0_0_18px_rgba(245,158,11,0.85)]">
                <MapPin className="w-4 h-4 text-black" />
              </div>
            </div>
          </div>
          {activePopup === 'meetup' && (
            <InfoWindow onClose={() => setActivePopup(null)} position={{ lat: meetupLat, lng: meetupLng }}>
              <div className="bg-zinc-950 text-white space-y-1 max-w-[220px]">
                <div className="text-xs font-semibold text-white">{meetupName}</div>
                <div className="text-[11px] text-[#F59E0B]">
                  Assembly Hub: Members gather and mark Ready before rolling out.
                </div>
              </div>
            </InfoWindow>
          )}
        </AdvancedMarker>
      )}

      {/* ── AI Meetup Candidate Markers ──────────────────────────────── */}
      {map && (meetupCandidates ?? []).map((cand, idx) => {
        const isSel = cand.id === selectedMeetupId;
        return (
          <AdvancedMarker
            key={`cand-${cand.id}`}
            position={{ lat: cand.latitude, lng: cand.longitude }}
            onClick={() => setActivePopup(`cand-${cand.id}`)}
          >
            <div className="relative flex items-center justify-center cursor-pointer">
              <div
                className={`w-7 h-7 rounded-full font-bold text-xs flex items-center justify-center border-2 border-white shadow-lg ${
                  isSel ? 'bg-emerald-400 text-black scale-110' : 'bg-amber-400 text-black'
                }`}
              >
                {idx + 1}
              </div>
            </div>
            {activePopup === `cand-${cand.id}` && (
              <InfoWindow onClose={() => setActivePopup(null)} position={{ lat: cand.latitude, lng: cand.longitude }}>
                <div className="bg-zinc-950 text-white space-y-0.5 max-w-[200px]">
                  <div className="text-xs font-semibold text-white">#{idx + 1} {cand.name}</div>
                  <div className="text-[11px] text-zinc-400">{cand.address}</div>
                </div>
              </InfoWindow>
            )}
          </AdvancedMarker>
        );
      })}

      {/* ── Start marker (route planning) ───────────────────────────────── */}
      {map && showStart && group && group.route.length > 0 && (
        <AdvancedMarker position={{ lat: group.route[0].lat, lng: group.route[0].lng }}>
          <div style={{ width: 16, height: 16, borderRadius: '50%', background: '#34D399', border: '2px solid white', boxShadow: '0 0 10px rgba(52,211,153,0.8)' }} />
        </AdvancedMarker>
      )}

      {/* ── Waypoint / Stop Markers ──────────────────────────────────── */}
      {map && (waypoints ?? group?.waypoints ?? []).map((wp, idx) => {
        if (!wp.lat || !wp.lng || (wp.lat === 0 && wp.lng === 0)) return null;
        const stopNum = wp.order ?? (idx + 1);
        return (
          <AdvancedMarker
            key={`stop-${idx}`}
            position={{ lat: wp.lat, lng: wp.lng }}
            onClick={() => setActivePopup(`stop-${idx}`)}
          >
            <div className="relative flex items-center justify-center cursor-pointer group">
              <div className="w-7 h-7 rounded-full bg-rally-blue text-black font-bold text-xs flex items-center justify-center border-2 border-white shadow-[0_0_12px_rgba(0,194,255,0.8)]">
                {stopNum}
              </div>
              <div className="absolute -bottom-6 bg-black/90 text-rally-blue text-[10px] font-bold px-2 py-0.5 rounded border border-rally-blue/40 whitespace-nowrap shadow-md">
                Stop {stopNum}: {(wp.name || 'Stop').split(',')[0]}
              </div>
            </div>
            {activePopup === `stop-${idx}` && (
              <InfoWindow onClose={() => setActivePopup(null)} position={{ lat: wp.lat, lng: wp.lng }}>
                <div className="bg-zinc-950 text-white space-y-0.5">
                  <div className="text-xs font-semibold text-white">Stop {stopNum}: {wp.name || 'Intermediate Stop'}</div>
                  <div className="text-[11px] text-[#0EA5E9]">Waypoint</div>
                </div>
              </InfoWindow>
            )}
          </AdvancedMarker>
        );
      })}

      {/* ── Alert markers ───────────────────────────────────────────────── */}
      {map && alerts?.map((a) => {
        const m = effectiveMembers.find((mem) => mem.id === a.memberId);
        if (!m) return null;
        return (
          <AdvancedMarker
            key={a.id}
            position={{ lat: m.lat + 0.0008, lng: m.lng + 0.0008 }}
            onClick={() => setActivePopup(`alert-${a.id}`)}
          >
            <div style={{ width: 22, height: 22, borderRadius: 6, background: '#F59E0B', border: '2px solid #0A0A0A', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0A0A0A', fontSize: 13, fontWeight: 900, boxShadow: '0 0 8px rgba(245,158,11,0.7)' }}>!</div>
            {activePopup === `alert-${a.id}` && (
              <InfoWindow onClose={() => setActivePopup(null)} position={{ lat: m.lat + 0.0008, lng: m.lng + 0.0008 }}>
                <div className="bg-zinc-950 text-white space-y-0.5 max-w-[200px]">
                  <div className="text-xs font-semibold text-[#F59E0B]">{a.message}</div>
                  <div className="text-[11px] text-zinc-400">{a.detail}</div>
                </div>
              </InfoWindow>
            )}
          </AdvancedMarker>
        );
      })}

      {/* ── Convoy Dropped Pins ─────────────────────────────────────────── */}
      {map && (droppedPins ?? []).map((pin) => (
        <AdvancedMarker
          key={`pin-${pin.id}`}
          position={{ lat: pin.lat, lng: pin.lng }}
          onClick={() => setActivePopup(`pin-${pin.id}`)}
        >
          <div className="relative flex flex-col items-center cursor-pointer">
            <div className="mb-1 px-2 py-0.5 rounded-full bg-black/90 border border-[#FFB703]/60 text-[#FFB703] text-[10px] font-bold whitespace-nowrap shadow-md">
              {pin.label}
            </div>
            <div className="w-7 h-7 rounded-full bg-[#FFB703] border-2 border-white flex items-center justify-center text-xs text-black font-bold shadow-lg">
              P
            </div>
          </div>
          {activePopup === `pin-${pin.id}` && (
            <InfoWindow onClose={() => setActivePopup(null)} position={{ lat: pin.lat, lng: pin.lng }}>
              <div className="bg-zinc-950 text-white space-y-0.5">
                <div className="text-xs font-semibold text-white">{pin.label}</div>
                {pin.userName && <div className="text-[11px] text-zinc-400">Dropped by {pin.userName}</div>}
              </div>
            </InfoWindow>
          )}
        </AdvancedMarker>
      ))}

      {/* ── Member markers (Vehicle Puck + Heading Chevron + Distance Badge) */}
      {map && [...currentUserMarkers, ...effectiveMembers.filter((m) => !m.isCurrentUser)].map((m: any) => {
        const style = STATUS_STYLE[m.status as keyof typeof STATUS_STYLE] || STATUS_STYLE.safe;
        const initial = (m.name || 'Y').charAt(0).toUpperCase();
        const headingDeg = typeof m.headingDeg === 'number' && Number.isFinite(m.headingDeg) ? m.headingDeg : 0;
        const isLeaderRole = m.role === 'Leader';
        const speedKmh = typeof m.speedKmh === 'number' && Number.isFinite(m.speedKmh) ? Math.max(0, Math.round(m.speedKmh)) : 0;
        const myCoords =
          currentMember && (currentMember.lat !== 0 || currentMember.lng !== 0)
            ? { lat: currentMember.lat, lng: currentMember.lng }
            : deviceLoc;

        if (m.isCurrentUser) {
          // Distinct pulsing vehicle puck for the current user
          return (
            <AdvancedMarker
              key={m.id}
              position={{ lat: m.lat, lng: m.lng }}
              onClick={() => setActivePopup(`member-${m.id}`)}
            >
              <div style={{ position: 'relative', width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{
                  position: 'absolute', width: '100%', height: '100%',
                  borderRadius: '50%', background: '#00E676', opacity: 0.25,
                  animation: 'pulse 2s ease-in-out infinite',
                }} />
                {/* Directional heading chevron */}
                <div style={{
                  position: 'absolute', inset: -4,
                  transform: `rotate(${headingDeg}deg)`,
                  transition: 'transform 0.3s ease-out',
                  display: 'flex', justifyContent: 'center', pointerEvents: 'none',
                }}>
                  <div style={{
                    width: 0, height: 0,
                    borderLeft: '6px solid transparent',
                    borderRight: '6px solid transparent',
                    borderBottom: '10px solid #00E676',
                  }} />
                </div>
                {/* Inner vehicle puck */}
                <div style={{
                  width: 32, height: 32, borderRadius: '50%',
                  background: '#00E676',
                  border: `3px solid ${isLeaderRole ? '#FFB703' : '#fff'}`,
                  boxShadow: `0 0 16px ${isLeaderRole ? 'rgba(255,183,3,0.9)' : 'rgba(0,230,118,0.9)'}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#000', fontSize: 11, fontWeight: 900,
                }}>
                  {initial}
                </div>
                <div className="absolute -bottom-5 bg-black/90 border border-[#10B981]/50 text-[#10B981] text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full shadow-md whitespace-nowrap">
                  YOU · {speedKmh} km/h
                </div>
              </div>
              {activePopup === `member-${m.id}` && (
                <InfoWindow onClose={() => setActivePopup(null)} position={{ lat: m.lat, lng: m.lng }}>
                  <div className="bg-zinc-950 text-white space-y-0.5 min-w-[140px]">
                    <div className="text-xs font-semibold text-white">
                      {m.name || 'You'} <span className="text-zinc-400 font-normal text-[10px]">(You)</span>
                    </div>
                    <div className="text-[11px] font-medium text-[#10B981]">
                      Live GPS · {speedKmh} km/h
                    </div>
                  </div>
                </InfoWindow>
              )}
            </AdvancedMarker>
          );
        }
        const isMemberOffline = !m.online || m.status === 'offline';
        const isMemberStale = !isMemberOffline && (m.status === 'stale' || Boolean(m.isLocationStale));
        const displayFirst = (m.name || 'Member').split(' ')[0];
        const puckColor = isLeaderRole ? '#FFB703' : style.hex;
        const distanceMeters =
          myCoords && (m.lat !== 0 || m.lng !== 0)
            ? calculateDistanceMeters(myCoords.lat, myCoords.lng, m.lat, m.lng)
            : null;
        const relativeDistLabel = distanceMeters != null ? formatRelativeDistance(distanceMeters) : null;
        const markerBadgeText = isMemberOffline
          ? `${displayFirst} · Offline`
          : relativeDistLabel
            ? `${displayFirst} · ${relativeDistLabel}`
            : speedKmh > 0
              ? `${displayFirst} · ${speedKmh} km/h`
              : displayFirst;

        return (
          <AdvancedMarker
            key={m.id}
            position={{ lat: m.lat, lng: m.lng }}
            onClick={() => setActivePopup(`member-${m.id}`)}
          >
            <div
              style={{
                position: 'relative',
                width: 40,
                height: 40,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'transform 0.3s cubic-bezier(0.25, 1, 0.5, 1)',
                opacity: isMemberOffline ? 0.78 : 1,
              }}
            >
              {!isMemberOffline && (
                <>
                  <div style={{ position: 'absolute', width: '100%', height: '100%', borderRadius: '50%', background: puckColor, opacity: isMemberStale ? 0.15 : 0.3 }} />
                  <div style={{
                    position: 'absolute', inset: -3,
                    transform: `rotate(${headingDeg}deg)`,
                    transition: 'transform 0.3s ease-out',
                    display: 'flex', justifyContent: 'center', pointerEvents: 'none',
                  }}>
                    <div style={{
                      width: 0, height: 0,
                      borderLeft: '5px solid transparent',
                      borderRight: '5px solid transparent',
                      borderBottom: `8px solid ${puckColor}`,
                    }} />
                  </div>
                </>
              )}
              <div style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                background: isMemberOffline ? '#1E293B' : '#0B0F19',
                border: `2.5px ${isMemberOffline || isMemberStale ? 'dashed' : 'solid'} ${isMemberOffline ? '#94A3B8' : puckColor}`,
                color: isMemberOffline ? '#94A3B8' : '#fff',
                fontSize: 11,
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: isMemberOffline ? 'none' : `0 0 12px ${puckColor}`,
              }}>
                {initial}
              </div>
              <div className="absolute -bottom-5 bg-black/90 border border-white/20 text-white text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full shadow-md whitespace-nowrap">
                {markerBadgeText}
              </div>
            </div>
            {activePopup === `member-${m.id}` && (
              <InfoWindow onClose={() => setActivePopup(null)} position={{ lat: m.lat, lng: m.lng }}>
                <div className="bg-zinc-950 text-white space-y-0.5 min-w-[150px]">
                  <div className="text-xs font-semibold text-white">
                    {m.name || 'Member'}
                  </div>
                  <div className="text-[11px] text-zinc-300">
                    {isMemberOffline
                      ? `Offline · Last seen ${m.lastSeen || 'Recently'}`
                      : `${speedKmh} km/h${relativeDistLabel ? ` · ${relativeDistLabel}` : ''}`}
                  </div>
                  <div className={`text-[10px] ${isMemberStale ? 'text-[#F59E0B]' : 'text-zinc-400'}`}>
                    GPS: {m.locationAgeLabel || (isMemberStale ? 'Stale' : 'Live')}
                  </div>
                </div>
              </InfoWindow>
            )}
          </AdvancedMarker>
        );
      })}

      {/* ── No-route prompt / button ─────────────────────────────────────── */}
      {shouldShowNoRoutePrompt && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-[1000] flex items-center gap-2">
          <button
            type="button"
            onClick={handleSetDestination}
            className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#0A0A0A]/95 hover:bg-[#1A1A1A] active:scale-95 backdrop-blur border border-white/20 text-xs font-semibold text-white shadow-xl transition-all cursor-pointer pointer-events-auto"
            title="Set Destination"
            aria-label="Set Destination"
          >
            <MapPin className="w-3.5 h-3.5 text-rally-blue shrink-0" />
            <span>Set Destination</span>
          </button>
        </div>
      )}

      {/* ── Floating map controls ───────────────────────────────────────── */}
      {!hideBuiltInControls && (
      <div className="absolute top-4 right-4 z-[1000] flex flex-col gap-2">
        <MapControlButton onClick={handleLocateMe} label="Recenter">
          <LocateFixed className="w-4 h-4" />
        </MapControlButton>
        <div className="flex flex-col rounded-xl overflow-hidden border border-border bg-card/90 backdrop-blur">
          <button
            onClick={() => map?.setZoom((map.getZoom() ?? 15) + 1)}
            aria-label="Zoom in"
            className="w-9 h-9 flex items-center justify-center text-foreground hover:bg-muted transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>
          <div className="h-px bg-border" />
          <button
            onClick={() => map?.setZoom((map.getZoom() ?? 15) - 1)}
            aria-label="Zoom out"
            className="w-9 h-9 flex items-center justify-center text-foreground hover:bg-muted transition-colors"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>
        <MapControlButton onClick={handleFitGroup} label="Fit group">
          <Maximize className="w-4 h-4" />
        </MapControlButton>
        <MapControlButton onClick={() => setShowRoute((v) => !v)} label="Toggle route" active={showRoute}>
          <RouteIcon className="w-4 h-4" />
        </MapControlButton>
      </div>
      )}
    </>
  );
}

function GoogleAuthWatcher({ onAuthFailure }: { onAuthFailure: () => void }) {
  const status = useApiLoadingStatus();
  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) {
      onAuthFailure();
    }
  }, [status, onAuthFailure]);
  return null;
}

// ─── Root export ──────────────────────────────────────────────────────────────

class GoogleMapErrorBoundary extends React.Component<
  { onError: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { onError: () => void; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.warn('Google Maps render error, falling back to OpenStreetMap:', error);
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export default function LiveMap(props: LiveMapProps) {
  const deviceLoc = useDeviceLocation();
  const [googleAuthFailed, setGoogleAuthFailed] = useState(false);

  useEffect(() => {
    const prevGmAuthFailure = (window as any).gm_authFailure;
    (window as any).gm_authFailure = () => {
      console.warn('Google Maps authentication failure (ApiNotActivatedMapError / InvalidKey). Falling back to OpenStreetMap.');
      setGoogleAuthFailed(true);
      if (typeof prevGmAuthFailure === 'function') {
        try {
          prevGmAuthFailure();
        } catch (_) {}
      }
    };

    return () => {
      (window as any).gm_authFailure = prevGmAuthFailure;
    };
  }, []);

  // ── Silently render OpenStreetMap when Google Maps key is missing or failed auth ────
  if (!hasGoogleMapsKey() || googleAuthFailed) {
    return <OsmLiveMap {...props} deviceLoc={deviceLoc} />;
  }

  return (
    <div
      className={`relative w-full h-full overflow-hidden ${
        props.hideBuiltInControls
          ? 'min-h-full'
          : 'min-h-[420px] rounded-2xl border border-border'
      }`}
    >
      <GoogleMapErrorBoundary onError={() => setGoogleAuthFailed(true)}>
        <APIProvider
          apiKey={GOOGLE_MAPS_API_KEY}
          version="quarterly"
          libraries={['places', 'geometry']}
          onError={() => setGoogleAuthFailed(true)}
        >
          <GoogleAuthWatcher onAuthFailure={() => setGoogleAuthFailed(true)} />
          <MapContent {...props} deviceLoc={deviceLoc} />
        </APIProvider>
      </GoogleMapErrorBoundary>
    </div>
  );
}

// ─── Shared control button ────────────────────────────────────────────────────

function MapControlButton({
  onClick, label, children, active,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`w-9 h-9 rounded-xl flex items-center justify-center border backdrop-blur transition-colors ${
        active
          ? 'bg-rally-blue/20 border-rally-blue/50 text-rally-blue'
          : 'bg-card/90 border-border text-foreground hover:bg-muted'
      }`}
    >
      {children}
    </button>
  );
}
