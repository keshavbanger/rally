/**
 * The WebSocket wire protocol, matching backend/app/websocket/schemas.py
 * exactly — every message either direction is `{"type": "...", "data": {...}}`.
 * Only the message types the backend actually emits are declared here
 * (Phase 13, item 42 — "do not create event types the backend doesn't emit").
 */

// ---- Client -> server -------------------------------------------------

export interface ClientLocationUpdateMessage {
  type: 'location_update';
  data: {
    latitude: number;
    longitude: number;
    accuracy?: number | null;
    speed?: number | null;
    heading?: number | null;
    recorded_at?: string | null;
  };
}

export interface ClientHeartbeatMessage {
  type: 'heartbeat' | 'PING';
}

export interface ClientQuickActionMessage {
  type: 'quick_action';
  data: {
    action: 'fuel_stop' | 'hazard_flat' | 'quick_break' | 'drop_pin';
    label?: string;
    emoji?: string;
    latitude?: number | null;
    longitude?: number | null;
  };
}

export interface ClientChatMessage {
  type: 'chat_message';
  data: {
    text: string;
  };
}

export type ClientMessage =
  | ClientLocationUpdateMessage
  | ClientHeartbeatMessage
  | ClientQuickActionMessage
  | ClientChatMessage;

// ---- Server -> client -------------------------------------------------

export interface TripStateMember {
  user_id: string;
  name: string | null;
  role: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  recorded_at: string | null;
  last_seen_at?: string | null;
  status: 'ONLINE' | 'OFFLINE';
}

export interface ServerTripStateMessage {
  type: 'trip_state';
  data: { trip_id: string; members: TripStateMember[] };
}

export interface ServerLocationUpdateMessage {
  type: 'location_update';
  data: {
    user_id: string;
    latitude: number;
    longitude: number;
    accuracy: number | null;
    speed: number | null;
    heading: number | null;
    recorded_at: string;
    timestamp?: string | null;
    updated_at: string;
  };
  user_id?: string;
  latitude?: number;
  longitude?: number;
  timestamp?: string;
}

export interface ServerLocationAckMessage {
  type: 'location_ack';
  data: { recorded_at: string; accepted: boolean };
}

export interface ServerPresenceUpdateMessage {
  type: 'presence_update';
  data: { user_id: string; status: 'ONLINE' | 'OFFLINE'; last_seen_at?: string | null };
}

export interface ServerTripEndedMessage {
  type: 'trip_ended';
  data: { trip_id: string; status: string };
}

export interface ServerHeartbeatAckMessage {
  type: 'heartbeat_ack';
  data: { server_time: string };
}

export interface ServerIntelligenceEventMessage {
  type: 'intelligence_event';
  data: {
    event_type: string;
    severity: string;
    user_id: string | null;
    related_user_id: string | null;
    detected_at: string;
    resolved_at: string | null;
    metadata: Record<string, unknown>;
  };
}

export interface ServerAlertMessage {
  type: 'alert';
  data: {
    id: string;
    alert_type: string;
    severity: string;
    title: string;
    message: string;
    user_id: string | null;
    created_at: string;
  };
}

export interface ServerAlertUpdatedMessage {
  type: 'alert_updated';
  data: { alert_id: string; status: string };
}

export interface ServerSosMessage {
  type: 'sos';
  data: {
    id: string;
    trip_id: string;
    user_id: string;
    latitude: number;
    longitude: number;
    accuracy: number | null;
    message: string | null;
    status: string;
    triggered_at: string;
  };
}

export interface ServerSosUpdatedMessage {
  type: 'sos_updated';
  data: { sos_id: string; status: string };
}

export interface ServerRouteProgressMessage {
  type: 'route_progress';
  data: {
    trip_id: string;
    route_id: string;
    group_route_fraction: number | null;
    trip_arrived: boolean;
    members: {
      user_id: string;
      route_state: string | null;
      route_fraction: number | null;
      distance_remaining_meters: number | null;
      eta_seconds: number | null;
    }[];
    server_time: string;
  };
}

export interface ServerRouteDeviationMessage {
  type: 'route_deviation';
  data: {
    user_id: string | null;
    distance_from_route_meters: number | null;
    status: 'DEVIATED' | 'BACK_ON_ROUTE';
    detected_at: string;
  };
}

export interface ServerQuickActionMessage {
  type: 'quick_action';
  data: {
    id: string;
    user_id: string;
    action: 'fuel_stop' | 'hazard_flat' | 'quick_break' | 'drop_pin' | string;
    label: string;
    emoji: string;
    latitude?: number | null;
    longitude?: number | null;
    created_at: string;
  };
}

export interface ServerQuickActionAckMessage {
  type: 'quick_action_ack';
  data: { accepted: boolean; action: string; created_at: string };
}

export interface ServerChatMessage {
  type: 'chat_message';
  data: {
    id: string;
    user_id: string;
    text: string;
    created_at: string;
  };
}

export interface ServerChatAckMessage {
  type: 'chat_message_ack';
  data: { id: string; accepted: boolean; created_at: string };
}

export interface ServerSuggestionCreatedMessage {
  type: 'suggestion_created';
  data: {
    id: string;
    group_id: string;
    user_id: string;
    suggested_by: string;
    name: string;
    latitude: number;
    longitude: number;
    created_at: string;
  };
}

export interface ServerErrorMessage {
  type: 'error';
  data: { code: string; message: string };
}

export interface ServerTripStartedMessage {
  type: 'trip_started';
  data?: any;
}

export interface ServerRouteSelectedMessage {
  type: 'route_selected' | 'route_created';
  data?: any;
}

export interface ServerRouteUpdatedMessage {
  type: 'route_updated';
  data: {
    group_id: string;
    destination_name: string;
    latitude: number;
    longitude: number;
    polyline: Array<{ lat: number; lng: number }>;
    waypoints?: Array<{ name?: string; lat: number; lng: number; order?: number }>;
    distance_meters?: number | null;
    duration_seconds?: number | null;
    updated_at?: string;
  };
}

export interface ServerDestinationUpdatedMessage {
  type: 'destination_updated';
  data: {
    group_id: string;
    destination_name: string;
    latitude?: number | null;
    longitude?: number | null;
    updated_at: string;
  };
}

export interface ServerMeetupUpdatedMessage {
  type: 'meetup_updated';
  data: {
    group_id: string;
    meetup_name: string;
    latitude: number;
    longitude: number;
    updated_at: string;
  };
}

export interface ServerReadinessUpdatedMessage {
  type: 'readiness_updated';
  data: {
    group_id: string;
    user_id: string;
    arrival_status: string;
    all_ready: boolean;
    updated_at: string;
  };
}

export interface ServerMembershipEventMessage {
  type: 'member_joined' | 'member_left' | 'member_removed';
  data: {
    group_id: string;
    user_id: string;
  };
}

export type ServerMessage =
  | ServerTripStateMessage
  | ServerLocationUpdateMessage
  | ServerLocationAckMessage
  | ServerPresenceUpdateMessage
  | ServerMembershipEventMessage
  | ServerTripStartedMessage
  | ServerTripEndedMessage
  | ServerHeartbeatAckMessage
  | ServerIntelligenceEventMessage
  | ServerAlertMessage
  | ServerAlertUpdatedMessage
  | ServerSosMessage
  | ServerSosUpdatedMessage
  | ServerRouteProgressMessage
  | ServerRouteDeviationMessage
  | ServerRouteSelectedMessage
  | ServerRouteUpdatedMessage
  | ServerDestinationUpdatedMessage
  | ServerMeetupUpdatedMessage
  | ServerReadinessUpdatedMessage
  | ServerQuickActionMessage
  | ServerQuickActionAckMessage
  | ServerChatMessage
  | ServerChatAckMessage
  | ServerSuggestionCreatedMessage
  | ServerErrorMessage;

export type ConnectionStatus = 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'RECONNECTING' | 'ERROR';
