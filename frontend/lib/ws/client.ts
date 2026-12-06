'use client';

import { env } from '@/lib/env';
import type { ClientLocationUpdateMessage, ClientMessage, ConnectionStatus, ServerMessage } from './types';

/**
 * Connects to the backend's live-tracking socket
 * (`WS /api/v1/ws/trips/{trip_id}?token=<supabase_access_token>`),
 * authenticating with the SAME Supabase access token every REST call
 * uses — no separate WebSocket auth scheme (Phase 13, item 12).
 *
 * Reconnect: bounded exponential backoff (1s, 2s, 4s, 8s, capped at
 * MAX_BACKOFF_MS), reset to the base delay after a successful connection.
 * Never retries after a clean, intentional close (trip_ended, or the
 * caller calling .disconnect()).
 */

const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 16000;
const MAX_RECONNECT_ATTEMPTS = 5;
const HEARTBEAT_INTERVAL_MS = 20000;
const PONG_TIMEOUT_MS = 10000;
const ZOMBIE_TIMEOUT_MS = 30000;

type Listener = (message: ServerMessage) => void;
type StatusListener = (status: ConnectionStatus) => void;

export type SocketScope = 'trip' | 'group';

export class TripSocket {
  private scopeId: string;
  private scope: SocketScope;
  private getToken: () => Promise<string | null>;
  private ws: WebSocket | null = null;
  private status: ConnectionStatus = 'DISCONNECTED';
  private pendingMessages: ClientMessage[] = [];
  private listeners = new Set<Listener>();
  private statusListeners = new Set<StatusListener>();
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimer: ReturnType<typeof setTimeout> | null = null;
  private zombieTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionallyClosed = false;
  private lifecycleBound = false;

  constructor(scopeId: string, getToken: () => Promise<string | null>, scope: SocketScope = 'trip') {
    this.scopeId = scopeId;
    this.scope = scope;
    this.getToken = getToken;
  }

  private handleBrowserOnline = (): void => {
    if (this.intentionallyClosed) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.reconnectAttempt = 0;
      void this.open();
    } else {
      this.send({ type: 'heartbeat' });
    }
  };

  private handleVisibilityChange = (): void => {
    if (typeof document === 'undefined' || document.visibilityState !== 'visible' || this.intentionallyClosed) {
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'heartbeat' });
    } else if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.reconnectAttempt = 0;
      void this.open();
    }
  };

  private bindLifecycleListeners(): void {
    if (this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = true;
    window.addEventListener('online', this.handleBrowserOnline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private unbindLifecycleListeners(): void {
    if (!this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = false;
    window.removeEventListener('online', this.handleBrowserOnline);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  onMessage(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  async connect(): Promise<void> {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.intentionallyClosed = false;
    this.reconnectAttempt = 0;
    this.bindLifecycleListeners();
    await this.open();
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    this.unbindLifecycleListeners();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.stopHeartbeat();
    this.ws?.close(1000, 'client disconnect');
    this.ws = null;
    this.setStatus('DISCONNECTED');
  }

  sendLocationUpdate(data: ClientLocationUpdateMessage['data']): void {
    this.send({ type: 'location_update', data });
  }

  sendQuickAction(data: {
    action: 'fuel_stop' | 'hazard_flat' | 'quick_break' | 'drop_pin';
    label?: string;
    emoji?: string;
    latitude?: number | null;
    longitude?: number | null;
  }): void {
    this.send({ type: 'quick_action', data });
  }

  sendChatMessage(text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.send({ type: 'chat_message', data: { text: clean } });
  }

  private send(message: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
      return;
    }
    if (message.type === 'chat_message' || message.type === 'quick_action') {
      this.pendingMessages.push(message);
      if (this.pendingMessages.length > 20) {
        this.pendingMessages.shift();
      }
      if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
        void this.connect();
      }
    }
  }

  private async open(): Promise<void> {
    this.setStatus(this.reconnectAttempt > 0 ? 'RECONNECTING' : 'CONNECTING');

    const token = await this.getToken();
    if (!token) {
      // No session — nothing to authenticate the socket with. Don't spin
      // retrying; the caller's own auth flow (redirect to login on a
      // failed REST call) is what should resolve this, not this socket.
      this.setStatus('ERROR');
      return;
    }

    const path = this.scope === 'group' ? `/api/v1/ws/groups/${this.scopeId}` : `/api/v1/ws/trips/${this.scopeId}`;
    const url = `${env.wsUrl}${path}?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempt = 0;
      this.setStatus('CONNECTED');
      this.send({ type: 'heartbeat' });
      if (this.pendingMessages.length > 0 && ws.readyState === WebSocket.OPEN) {
        const queued = this.pendingMessages.splice(0, this.pendingMessages.length);
        for (const msg of queued) {
          ws.send(JSON.stringify(msg));
        }
      }
      this.startHeartbeat();
      this.resetZombieTimer();
    };

    ws.onmessage = (event) => {
      // Any server frame (LOCATION_UPDATE, PONG, trip_state) confirms the socket is alive
      this.clearPongTimer();
      this.resetZombieTimer();
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === 'trip_ended') {
        this.intentionallyClosed = true; // the trip is over — no point reconnecting
      }
      this.listeners.forEach((listener) => listener(message));
    };

    ws.onerror = () => {
      this.setStatus('ERROR');
      // Ensure half-open/errored sockets close cleanly to trigger reconnect
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close(4002, 'socket error');
        } catch {
          // ignore
        }
      }
    };

    ws.onclose = (event) => {
      this.stopHeartbeat();
      if (this.ws === ws) {
        this.ws = null;
      }
      if (
        this.intentionallyClosed ||
        event.code === 1000 ||
        (event.code >= 4400 && event.code < 4500)
      ) {
        this.intentionallyClosed = true;
        this.setStatus('DISCONNECTED');
        return;
      }
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempt >= MAX_RECONNECT_ATTEMPTS) {
      this.setStatus('ERROR');
      return;
    }
    this.setStatus('RECONNECTING');
    const delay = Math.min(BASE_BACKOFF_MS * 2 ** this.reconnectAttempt, MAX_BACKOFF_MS);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      if (!this.intentionallyClosed) void this.open();
    }, delay);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this.send({ type: 'PING' });
      this.clearPongTimer();
      // If no PONG arrives within 10s, force-close to trigger exponential-backoff reconnect
      this.pongTimer = setTimeout(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.close(4000, 'pong timeout');
        }
      }, PONG_TIMEOUT_MS);
    }, HEARTBEAT_INTERVAL_MS);
  }

  private clearPongTimer(): void {
    if (this.pongTimer) {
      clearTimeout(this.pongTimer);
      this.pongTimer = null;
    }
  }

  private resetZombieTimer(): void {
    this.clearZombieTimer();
    if (this.intentionallyClosed) return;
    this.zombieTimer = setTimeout(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        console.warn('[TripSocket] No server activity for 30s (zombie socket) — reconnecting...');
        this.ws.close(4001, 'zombie timeout');
      }
    }, ZOMBIE_TIMEOUT_MS);
  }

  private clearZombieTimer(): void {
    if (this.zombieTimer) {
      clearTimeout(this.zombieTimer);
      this.zombieTimer = null;
    }
  }

  private stopHeartbeat(): void {
    this.clearPongTimer();
    this.clearZombieTimer();
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    this.statusListeners.forEach((listener) => listener(status));
  }
}
