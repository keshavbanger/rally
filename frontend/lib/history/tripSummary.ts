/**
 * Builds the mock-shaped `TripSummary` for a SPECIFIC (usually already-
 * completed) trip, purely from real backend data — used by the trip
 * summary page when it's opened with a trip id (from history, or right
 * after ending a trip). Mirrors what RallyGroupService.buildTripSummary
 * does for the trip a live session just ended, but works for any trip id
 * the caller has permission to view, independent of any live session
 * state (Phase 13, item 29/30).
 */

import { getTrip } from '@/lib/api/trips';
import { getGroup } from '@/lib/api/groups';
import { getTripAnalytics, getTripInsights, getTripRisk, getTripTimeline } from '@/lib/api/analytics';
import { getRoute } from '@/lib/api/routes';
import { listTripAlerts } from '@/lib/api/alerts';
import { getLocationHistory } from '@/lib/api/locations';
import type { RiskAssessment, TripEvent, TripSummary } from '@/lib/mock/types';
import type { ApiAlert, LocationResponse, RiskLevel, TimelineEvent } from '@/lib/api/types';

function riskLevelFromBackend(level: RiskLevel): RiskAssessment['level'] {
  if (level === 'LOW') return 'LOW RISK';
  if (level === 'MEDIUM') return 'MODERATE RISK';
  return 'HIGH RISK';
}

function riskLevelFromScore(score: number): RiskAssessment['level'] {
  if (score >= 80) return 'LOW RISK';
  if (score >= 50) return 'MODERATE RISK';
  return 'HIGH RISK';
}

function humanizeEventType(type: string): string {
  return type
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function toTripEvent(event: TimelineEvent): TripEvent {
  const label =
    typeof event.data?.title === 'string'
      ? event.data.title
      : typeof event.data?.message === 'string'
        ? event.data.message
        : humanizeEventType(event.type);
  return {
    label,
    time: new Date(event.timestamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
  };
}

export async function fetchTripDetails(tripId: string): Promise<{
  summary: TripSummary;
  alerts: ApiAlert[];
  locations: LocationResponse[];
}> {
  const trip = await getTrip(tripId);

  const [group, analytics, insights, timeline, routeEnvelope, risk, alerts, locations] = await Promise.all([
    getGroup(trip.group_id).catch(() => null),
    getTripAnalytics(tripId).catch(() => null),
    getTripInsights(tripId).catch(() => null),
    getTripTimeline(tripId).catch(() => null),
    getRoute(tripId).catch(() => null),
    getTripRisk(tripId).catch(() => null),
    listTripAlerts(tripId).catch(() => [] as ApiAlert[]),
    getLocationHistory(tripId, { limit: 1000 }).catch(() => [] as LocationResponse[]),
  ]);

  const route = routeEnvelope?.route ?? null;
  const stats = insights?.statistics ?? null;
  const dateSource = trip.ended_at ?? trip.started_at ?? trip.created_at;

  const rawMeters = stats?.distance_meters ?? analytics?.distance_traveled_meters;
  const distanceKm =
    rawMeters != null
      ? Number((rawMeters / 1000).toFixed(1))
      : trip.distance != null
        ? Number((trip.distance / 1000).toFixed(1))
        : null;

  const rawSec = stats?.duration_seconds ?? analytics?.duration_seconds;
  const durationMin =
    rawSec != null
      ? Math.round(rawSec / 60)
      : trip.duration != null
        ? Math.round(trip.duration / 60)
        : null;

  const safeAlerts = Array.isArray(alerts) ? alerts : [];
  const separationEvents = safeAlerts.filter((a) =>
    a.alert_type === 'GROUP_SEPARATION' || a.alert_type === 'FALLING_BEHIND' || a.alert_type === 'ISOLATED_MEMBER'
  ).length;
  const unexpectedStops = safeAlerts.filter((a) => a.alert_type === 'UNEXPECTED_STOP').length;

  const safetyScore = risk?.score ?? trip.safety_score ?? null;
  const riskLevel = risk
    ? riskLevelFromBackend(risk.level)
    : safetyScore != null
      ? riskLevelFromScore(safetyScore)
      : null;

  const summary: TripSummary = {
    id: trip.id,
    groupName: group?.name ?? trip.destination_name ?? 'Convoy Trip',
    destination: group?.destination_name ?? trip.destination_name ?? 'Destination',
    date: new Date(dateSource).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    completedAt: trip.ended_at ? new Date(trip.ended_at).getTime() : Date.now(),
    distanceKm,
    durationMin,
    membersCount: stats?.member_count ?? analytics?.member_count ?? 1,
    alertsCount: stats?.alerts ?? analytics?.alerts_count ?? (safeAlerts.length > 0 ? safeAlerts.length : 0),
    routeDeviations: stats?.route_deviations ?? analytics?.route_deviations ?? 0,
    separationEvents,
    unexpectedStops,
    sosCount: stats?.sos ?? analytics?.sos_count ?? 0,
    safetyScore,
    riskLevel,
    route: route ? route.coordinates.map(([lon, lat]) => ({ lat, lng: lon })) : [],
    destinationLat: route?.destination_latitude ?? group?.destination_latitude ?? 0,
    destinationLng: route?.destination_longitude ?? group?.destination_longitude ?? 0,
    alertPoints: [],
    deviationPoint: null,
    keyEvents: timeline?.events.map(toTripEvent) ?? [],
    insights: insights?.highlights ?? [],
  };

  return {
    summary,
    alerts: safeAlerts,
    locations: Array.isArray(locations) ? locations : [],
  };
}

export async function fetchTripSummary(tripId: string): Promise<TripSummary> {
  const { summary } = await fetchTripDetails(tripId);
  return summary;
}
