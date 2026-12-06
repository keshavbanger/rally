'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CheckCircle2,
  Flag,
  LogOut,
  Siren,
  X,
} from 'lucide-react';
import { useGroup } from '@/hooks/useGroup';
import { rallyGroupService } from '@/lib/realtime/RallyGroupService';
import { locationStore } from '@/lib/geo/locationStore';
import { friendlyErrorMessage } from '@/lib/api/errors';
import { triggerAlertSound } from '@/lib/audio/alertSound';
import ConfirmModal from './ConfirmModal';
import ConvoyChatDrawer from '@/components/chat/ConvoyChatDrawer';
import type { QuickActionKind } from './MobileBottomSheet';

export type GlobalRallyActionMode = 'end_trip' | 'cancel_rally' | 'leave_rally' | null;

export interface ConvoyChatEntry {
  id: string;
  kind: 'chat' | 'signal' | 'system';
  senderId?: string;
  senderName: string;
  text: string;
  timeLabel: string;
  isMine?: boolean;
}

interface ToastNotice {
  id: string;
  tone: 'info' | 'ok' | 'warning' | 'critical';
  message: string;
  linkHref?: string;
  linkLabel?: string;
}

interface GlobalRallyContextValue {
  actionMode: GlobalRallyActionMode;
  busy: boolean;
  openModal: (mode: Exclude<GlobalRallyActionMode, null>) => void;
  chatMessages: ConvoyChatEntry[];
  unreadChatCount: number;
  chatOpen: boolean;
  setChatOpen: (open: boolean) => void;
  markChatRead: () => void;
  sendChatMessage: (text: string) => void;
  sendQuickSignal: (
    action: QuickActionKind,
    coords?: { latitude?: number | null; longitude?: number | null }
  ) => void;
}

const SIGNAL_META: Record<QuickActionKind, { label: string; emoji: string }> = {
  fuel_stop: { label: 'Need Fuel Stop', emoji: '⛽' },
  hazard_flat: { label: 'Hazard / Flat Tyre', emoji: '⚠️' },
  quick_break: { label: 'Quick Break (5m)', emoji: '☕' },
  drop_pin: { label: 'Dropped Pin', emoji: '📍' },
};

function formatNowLabel(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return 'Now';
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

const GlobalRallyContext = createContext<GlobalRallyContextValue>({
  actionMode: null,
  busy: false,
  openModal: () => {},
  chatMessages: [],
  unreadChatCount: 0,
  chatOpen: false,
  setChatOpen: () => {},
  markChatRead: () => {},
  sendChatMessage: () => {},
  sendQuickSignal: () => {},
});

export function useGlobalRally() {
  return useContext(GlobalRallyContext);
}

export function GlobalRallyProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { group, service } = useGroup();
  const [modalMode, setModalMode] = useState<GlobalRallyActionMode>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<ToastNotice | null>(null);

  const [chatMessages, setChatMessages] = useState<ConvoyChatEntry[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);

  const groupRef = useRef(group);
  const chatOpenRef = useRef(chatOpen);
  groupRef.current = group;
  chatOpenRef.current = chatOpen;

  const me = group?.members.find((m) => m.isCurrentUser);
  const isLeader = Boolean(me?.role?.toLowerCase() === 'leader');
  const isTripActive = Boolean(
    group && (group.tripStatus === 'ACTIVE' || group.sessionStatus === 'ACTIVE')
  );
  const isTripFinished = Boolean(
    group && (group.tripStatus === 'COMPLETED' || group.tripStatus === 'CANCELLED')
  );

  const actionMode: GlobalRallyActionMode =
    !group || isTripFinished
      ? null
      : isLeader
        ? isTripActive
          ? 'end_trip'
          : 'cancel_rally'
        : 'leave_rally';

  const appendChatEntry = useCallback((entry: ConvoyChatEntry, countAsUnread = true) => {
    setChatMessages((prev) => [...prev.slice(-99), entry]);
    if (countAsUnread && !chatOpenRef.current && entry.kind !== 'system' && !entry.isMine) {
      setUnreadChatCount((c) => c + 1);
    }
  }, []);

  const showToast = useCallback((toast: Omit<ToastNotice, 'id'>) => {
    setNotice({ ...toast, id: `${Date.now()}-${Math.random()}` });
  }, []);

  useEffect(() => {
    const resolveMemberName = (uid?: string | null): string => {
      if (!uid) return 'Convoy Rider';
      const match = groupRef.current?.members.find((m) => m.id === uid);
      return match?.name || 'Convoy Rider';
    };

    const unsubscribe = rallyGroupService.subscribeMessages((msg) => {
      const g = groupRef.current;
      const currentUser = g?.members.find((m) => m.isCurrentUser);
      const leaderUser = currentUser?.role?.toLowerCase() === 'leader';

      if (msg.type === 'trip_ended') {
        locationStore.stopTracking();
        const status = String(
          (msg.data as { status?: string } | undefined)?.status || 'COMPLETED'
        ).toUpperCase();
        showToast({
          tone: status === 'CANCELLED' ? 'warning' : 'ok',
          message:
            status === 'CANCELLED'
              ? 'Rally was cancelled by the leader. Live tracking stopped.'
              : 'Rally ended by the leader. Trip saved to Activities.',
          linkHref: status === 'COMPLETED' ? '/dashboard/activities' : undefined,
          linkLabel: status === 'COMPLETED' ? 'View Activities ->' : undefined,
        });
        return;
      }

      if (msg.type === 'meetup_updated') {
        const meetupName = msg.data?.meetup_name || 'Meetup Point';
        showToast({
          tone: 'warning',
          message: `Meetup location set to: ${meetupName}`,
          linkHref: '/dashboard/trip',
          linkLabel: 'View Map ->',
        });
        appendChatEntry(
          {
            id: `sys-meetup-${Date.now()}`,
            kind: 'system',
            senderName: 'System',
            text: `Meetup location set to ${meetupName}`,
            timeLabel: formatNowLabel(msg.data?.updated_at),
          },
          false
        );
        return;
      }

      if (msg.type === 'readiness_updated') {
        const who = resolveMemberName(msg.data?.user_id);
        const isMe = currentUser && msg.data?.user_id === currentUser.id;
        if (!isMe && (msg.data?.arrival_status === 'ARRIVED' || msg.data?.arrival_status === 'READY')) {
          const verb =
            msg.data.arrival_status === 'ARRIVED'
              ? 'has arrived at the Meetup Point'
              : 'is Ready to Ride';
          showToast({
            tone: 'ok',
            message: `${who} ${verb}`,
          });
          appendChatEntry(
            {
              id: `sys-ready-${Date.now()}`,
              kind: 'system',
              senderName: 'System',
              text: `${who} ${verb}`,
              timeLabel: formatNowLabel(msg.data?.updated_at),
            },
            false
          );
        }
        return;
      }

      if (msg.type === 'member_joined') {
        const who = resolveMemberName(msg.data?.user_id);
        const isMe = currentUser && msg.data?.user_id === currentUser.id;
        if (!isMe) {
          showToast({
            tone: 'info',
            message: `${who} joined the convoy`,
          });
          appendChatEntry(
            {
              id: `sys-join-${Date.now()}`,
              kind: 'system',
              senderName: 'System',
              text: `${who} joined the convoy`,
              timeLabel: formatNowLabel(),
            },
            false
          );
        }
        return;
      }

      if (msg.type === 'route_updated') {
        appendChatEntry(
          {
            id: `sys-route-${Date.now()}`,
            kind: 'system',
            senderName: 'System',
            text: `Convoy route updated -> ${msg.data?.destination_name || 'Destination'}`,
            timeLabel: formatNowLabel(msg.data?.updated_at),
          },
          false
        );
        return;
      }

      if (msg.type === 'suggestion_created') {
        const who = msg.data?.suggested_by || resolveMemberName(msg.data?.user_id);
        const placeName = msg.data?.name || 'Stop';
        if (leaderUser) {
          showToast({
            tone: 'info',
            message: `${who} suggested a stop: ${placeName}. Review?`,
            linkHref: '/dashboard/route',
            linkLabel: 'Review ->',
          });
        }
        appendChatEntry(
          {
            id: `sys-sug-${msg.data?.id || Date.now()}`,
            kind: 'system',
            senderName: 'System',
            text: `${who} suggested destination: ${placeName}`,
            timeLabel: formatNowLabel(msg.data?.created_at),
          },
          false
        );
        return;
      }

      if (msg.type === 'sos') {
        const who = resolveMemberName(msg.data?.user_id);
        const isMe = currentUser && msg.data?.user_id === currentUser.id;
        if (!isMe) {
          triggerAlertSound(`sos-${msg.data?.id || Date.now()}`, 'EMERGENCY');
          showToast({
            tone: 'critical',
            message: `EMERGENCY SOS from ${who}${msg.data?.message ? `: ${msg.data.message}` : '!'}`,
            linkHref: '/dashboard/trip',
            linkLabel: 'Open Live Map ->',
          });
        }
        return;
      }

      if (msg.type === 'quick_action') {
        const d = msg.data;
        if (!d) return;
        const who = resolveMemberName(d.user_id);
        const isMe = Boolean(currentUser && d.user_id === currentUser.id);
        if (!isMe) {
          appendChatEntry({
            id: d.id || `qa-${Date.now()}`,
            kind: 'signal',
            senderId: d.user_id,
            senderName: who,
            text: `${d.emoji || '📍'} ${d.label || 'Signal'}`,
            timeLabel: formatNowLabel(d.created_at),
            isMine: false,
          });
        }
        return;
      }

      if (msg.type === 'chat_message') {
        const d = msg.data;
        if (!d?.text) return;
        const isMe = Boolean(currentUser && d.user_id === currentUser.id);
        if (isMe) return;
        appendChatEntry({
          id: d.id || `chat-${Date.now()}`,
          kind: 'chat',
          senderId: d.user_id,
          senderName: resolveMemberName(d.user_id),
          text: d.text,
          timeLabel: formatNowLabel(d.created_at),
          isMine: false,
        });
      }
    });

    return () => {
      unsubscribe();
    };
  }, [appendChatEntry, showToast]);

  useEffect(() => {
    if (!notice) return;
    const timeoutMs = notice.tone === 'critical' ? 12000 : 6500;
    const timer = setTimeout(() => setNotice(null), timeoutMs);
    return () => clearTimeout(timer);
  }, [notice]);

  const markChatRead = useCallback(() => {
    setUnreadChatCount(0);
  }, []);

  const sendChatMessage = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const currentUser = groupRef.current?.members.find((m) => m.isCurrentUser);
      rallyGroupService.sendChatMessage(clean);
      appendChatEntry(
        {
          id: `local-chat-${Date.now()}`,
          kind: 'chat',
          senderId: currentUser?.id,
          senderName: currentUser?.name || 'You',
          text: clean,
          timeLabel: formatNowLabel(),
          isMine: true,
        },
        false
      );
    },
    [appendChatEntry]
  );

  const sendQuickSignal = useCallback(
    (
      action: QuickActionKind,
      coords?: { latitude?: number | null; longitude?: number | null }
    ) => {
      const meta = SIGNAL_META[action];
      const currentUser = groupRef.current?.members.find((m) => m.isCurrentUser);
      rallyGroupService.sendQuickAction(action, {
        label: meta.label,
        emoji: meta.emoji,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
      });
      appendChatEntry(
        {
          id: `local-sig-${Date.now()}`,
          kind: 'signal',
          senderId: currentUser?.id,
          senderName: currentUser?.name || 'You',
          text: `${meta.emoji} ${meta.label}`,
          timeLabel: formatNowLabel(),
          isMine: true,
        },
        false
      );
    },
    [appendChatEntry]
  );

  const openModal = useCallback((mode: Exclude<GlobalRallyActionMode, null>) => {
    setError(null);
    setModalMode(mode);
  }, []);

  const handleConfirm = async () => {
    if (!modalMode) return;
    setBusy(true);
    setError(null);
    try {
      if (modalMode === 'end_trip') {
        const summary = await service.endTrip();
        locationStore.stopTracking();
        setModalMode(null);
        setBusy(false);
        if (summary?.id && summary.id !== 'completed') {
          router.push(`/dashboard/trip-summary?id=${summary.id}`);
        } else {
          router.push('/dashboard/activities');
        }
        return;
      }

      if (modalMode === 'cancel_rally') {
        await rallyGroupService.cancelRally();
        locationStore.stopTracking();
        setModalMode(null);
        setBusy(false);
        router.push('/dashboard');
        return;
      }

      if (modalMode === 'leave_rally') {
        service.leaveGroup();
        locationStore.stopTracking();
        setModalMode(null);
        setBusy(false);
        router.push('/dashboard');
      }
    } catch (err) {
      setBusy(false);
      setError(friendlyErrorMessage(err));
    }
  };

  return (
    <GlobalRallyContext.Provider
      value={{
        actionMode,
        busy,
        openModal,
        chatMessages,
        unreadChatCount,
        chatOpen,
        setChatOpen,
        markChatRead,
        sendChatMessage,
        sendQuickSignal,
      }}
    >
      {notice && (
        <div
          role="status"
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[1800] w-[calc(100%-2rem)] max-w-md rounded-2xl backdrop-blur-xl px-4 py-3 shadow-2xl flex items-start gap-3 text-white border ${
            notice.tone === 'critical'
              ? 'bg-red-950/95 border-red-500/60'
              : notice.tone === 'warning'
                ? 'bg-[#121215]/95 border-[#F59E0B]/40'
                : 'bg-[#121215]/95 border-white/[0.12]'
          }`}
        >
          {notice.tone === 'critical' ? (
            <Siren className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5 animate-pulse" />
          ) : notice.tone === 'ok' ? (
            <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
          ) : (
            <Bell className="w-5 h-5 text-[#0EA5E9] shrink-0 mt-0.5" />
          )}

          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white">{notice.message}</p>
            {notice.linkHref && notice.linkLabel && (
              <Link
                href={notice.linkHref}
                onClick={() => setNotice(null)}
                className="inline-block mt-1 text-[11px] font-semibold text-[#0EA5E9] hover:underline"
              >
                {notice.linkLabel}
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="text-zinc-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {children}

      <ConvoyChatDrawer open={chatOpen} onClose={() => setChatOpen(false)} />

      {modalMode === 'end_trip' && (
        <ConfirmModal
          icon={Flag}
          iconColorClass="text-[#EF4444]"
          iconBgClass="bg-red-500/10 border-red-500/30"
          title="End Trip for Everyone?"
          description="This will immediately end the rally for all members, stop live location tracking, notify all participants, and save the trip to Activities."
          confirmLabel="End Trip"
          busyLabel="Ending Trip..."
          confirmClass="bg-[#EF4444] text-white hover:bg-red-500"
          busy={busy}
          error={error}
          onCancel={() => !busy && setModalMode(null)}
          onConfirm={handleConfirm}
        />
      )}

      {modalMode === 'cancel_rally' && (
        <ConfirmModal
          icon={X}
          iconColorClass="text-[#F59E0B]"
          iconBgClass="bg-amber-500/10 border-amber-500/30"
          title="Cancel Rally?"
          description="This will cancel the planned rally for all members before the trip starts and stop live location sharing."
          confirmLabel="Cancel Rally"
          busyLabel="Cancelling..."
          confirmClass="bg-[#EF4444] text-white hover:bg-red-500"
          busy={busy}
          error={error}
          onCancel={() => !busy && setModalMode(null)}
          onConfirm={handleConfirm}
        />
      )}

      {modalMode === 'leave_rally' && (
        <ConfirmModal
          icon={LogOut}
          iconColorClass="text-[#EF4444]"
          iconBgClass="bg-red-500/10 border-red-500/30"
          title="Leave Rally?"
          description="You will leave this rally individually and stop sharing your live location. Other members will continue."
          confirmLabel="Leave Rally"
          busyLabel="Leaving..."
          confirmClass="bg-[#EF4444] text-white hover:bg-red-500"
          busy={busy}
          error={error}
          onCancel={() => !busy && setModalMode(null)}
          onConfirm={handleConfirm}
        />
      )}
    </GlobalRallyContext.Provider>
  );
}
