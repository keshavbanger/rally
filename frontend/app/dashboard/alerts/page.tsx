'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  Check,
  Info,
  MapPin,
  ShieldCheck,
  Siren,
  X,
} from 'lucide-react';
import RequireGroup from '@/components/dashboard/RequireGroup';
import { useGroup } from '@/hooks/useGroup';
import { groupService } from '@/lib/group/groupService';
import type { AlertItem, Group } from '@/lib/mock/types';

function timeAgo(dateInput: string | number) {
  const date = new Date(dateInput);
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const SEVERITY_STYLE = {
  info: {
    label: 'Info',
    icon: Info,
    cardClass: 'bg-[#121215] border border-white/[0.08]',
    badgeClass: 'bg-white/[0.06] text-zinc-300 border-white/[0.08]',
    iconClass: 'text-zinc-400',
  },
  warning: {
    label: 'Warning',
    icon: AlertTriangle,
    cardClass: 'bg-amber-950/20 border border-white/[0.08] border-l-4 border-l-[#F59E0B]',
    badgeClass: 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/30',
    iconClass: 'text-[#F59E0B]',
  },
  high: {
    label: 'Alert',
    icon: AlertCircle,
    cardClass: 'bg-amber-950/20 border border-white/[0.08] border-l-4 border-l-[#F59E0B]',
    badgeClass: 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/30',
    iconClass: 'text-[#F59E0B]',
  },
  critical: {
    label: 'Critical',
    icon: BellRing,
    cardClass: 'bg-red-950/20 border border-white/[0.08] border-l-4 border-l-[#EF4444]',
    badgeClass: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/30',
    iconClass: 'text-[#EF4444]',
  },
} as const;

function AlertsContent({ group }: { group: Group }) {
  const router = useRouter();
  const { service } = useGroup();
  const [filter, setFilter] = useState<'all' | 'unread' | 'active' | 'resolved'>('all');
  const [selectedAlert, setSelectedAlert] = useState<AlertItem | null>(null);

  const alerts = group.alerts || [];
  const activeSOS = group.activeSOS || [];
  const unreadCount = alerts.filter((a) => !a.isRead).length;
  const me = group.members.find((m) => m.isCurrentUser);

  const filteredAlerts = alerts
    .filter((a) => {
      if (filter === 'unread') return !a.isRead;
      if (filter === 'active') return a.status === 'active';
      if (filter === 'resolved') return a.status === 'resolved';
      return true;
    })
    .sort(
      (a, b) =>
        new Date(b.time || b.createdAt || 0).getTime() -
        new Date(a.time || a.createdAt || 0).getTime()
    );

  const handleMarkAllRead = () => {
    groupService.markAllAlertsAsRead();
  };

  const handleMarkAsRead = (id: string) => {
    groupService.markAlertAsRead(id);
    if (selectedAlert?.id === id) {
      setSelectedAlert({ ...selectedAlert, isRead: true });
    }
  };

  return (
    <div className="min-h-full bg-black text-white">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-black/85 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-lg md:text-xl font-semibold text-white">
              Convoy Alerts &amp; Safety
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5 truncate">
              {unreadCount > 0 ? `${unreadCount} unread notifications` : 'All notifications read'}
            </p>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="h-9 px-3.5 rounded-full bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] text-xs font-semibold text-white flex items-center gap-1.5 transition-colors shrink-0"
            >
              <Check className="w-3.5 h-3.5 text-[#10B981]" />
              <span>Mark All Read</span>
            </button>
          )}
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 md:px-6 py-5 space-y-5">
        {/* Active SOS Incidents */}
        {activeSOS.length > 0 && (
          <div className="space-y-2.5">
            {activeSOS.map((sos) => {
              const isOwnSOS = Boolean(sos.user_id && sos.user_id === me?.id);
              const senderMember = group.members.find((m) => m.id === sos.user_id);
              const senderName = senderMember?.name || 'Convoy Rider';
              return (
                <div
                  key={sos.id}
                  className="bg-red-950/20 border border-white/[0.08] border-l-4 border-l-[#EF4444] rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Siren className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-white">
                            Emergency SOS · {senderName}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EF4444]/15 border border-[#EF4444]/30 text-[#EF4444]">
                            ACTIVE
                          </span>
                        </div>
                        <p className="text-xs text-zinc-300 mt-1">
                          {sos.message || 'Emergency assistance requested by rider.'}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        if (sos.latitude && sos.longitude && (sos.latitude !== 0 || sos.longitude !== 0)) {
                          router.push(`/dashboard/trip?focusLat=${sos.latitude}&focusLng=${sos.longitude}`);
                        } else if (sos.user_id) {
                          router.push(`/dashboard/trip?focusMember=${encodeURIComponent(sos.user_id)}`);
                        } else {
                          router.push('/dashboard/trip');
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
                    >
                      View on Map
                    </button>
                    {!isOwnSOS && (
                      <button
                        type="button"
                        onClick={() => (service as any).acknowledgeSOS?.(sos.id)}
                        className="px-3 py-1.5 rounded-xl bg-[#18181b] border border-white/[0.08] text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
                      >
                        Acknowledge
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        isOwnSOS
                          ? (service as any).cancelSOS?.(sos.id)
                          : (service as any).resolveSOS?.(sos.id)
                      }
                      className="px-3 py-1.5 rounded-xl bg-[#EF4444] text-white text-xs font-semibold hover:bg-red-500 transition-colors"
                    >
                      {isOwnSOS ? 'Cancel SOS' : 'Mark Resolved'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(['all', 'unread', 'active', 'resolved'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize whitespace-nowrap transition-colors ${
                filter === tab
                  ? 'bg-white text-black'
                  : 'bg-[#121215] border border-white/[0.08] text-zinc-400 hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Timeline Cards */}
        {filteredAlerts.length === 0 ? (
          <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-8 text-center space-y-2">
            <div className="w-11 h-11 rounded-full bg-[#10B981]/10 border border-[#10B981]/30 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-5 h-5 text-[#10B981]" />
            </div>
            <p className="text-sm font-semibold text-white">
              All convoy members are on route and safe.
            </p>
            <p className="text-xs text-zinc-400">
              {filter === 'all'
                ? 'Safety incidents, route deviations, and SOS alerts will appear here.'
                : `No ${filter} alerts right now.`}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredAlerts.map((alert) => {
              const cfg =
                SEVERITY_STYLE[alert.severity as keyof typeof SEVERITY_STYLE] ||
                SEVERITY_STYLE.info;
              const Icon = cfg.icon;
              const isUnread = !alert.isRead;

              return (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => {
                    setSelectedAlert(alert);
                    if (isUnread) handleMarkAsRead(alert.id);
                  }}
                  className={`w-full text-left rounded-2xl p-4 transition-colors hover:brightness-110 ${cfg.cardClass}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${cfg.iconClass}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-white truncate">
                            {alert.message}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${cfg.badgeClass}`}
                          >
                            {cfg.label}
                          </span>
                          {isUnread && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#0EA5E9]" />
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
                          {alert.detail}
                        </p>
                      </div>
                    </div>

                    <span className="text-[11px] text-zinc-500 whitespace-nowrap shrink-0">
                      {timeAgo(alert.time || alert.createdAt || Date.now())}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Alert Detail Modal */}
      {selectedAlert && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setSelectedAlert(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#121215] border-t sm:border border-white/[0.08] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-zinc-400">
                  {timeAgo(selectedAlert.time || selectedAlert.createdAt || Date.now())}
                </p>
                <h3 className="text-base font-semibold text-white mt-0.5">
                  {selectedAlert.message}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAlert(null)}
                className="w-8 h-8 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-zinc-300 leading-relaxed">
              {selectedAlert.detail}
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const targetMemberId = selectedAlert.memberId;
                  setSelectedAlert(null);
                  if (targetMemberId) {
                    router.push(`/dashboard/trip?focusMember=${encodeURIComponent(targetMemberId)}`);
                  } else {
                    router.push('/dashboard/trip');
                  }
                }}
                className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>View on Map</span>
              </button>
              {selectedAlert.status === 'active' && (
                <button
                  type="button"
                  onClick={() => {
                    groupService.resolveAlert(selectedAlert.id);
                    setSelectedAlert(null);
                  }}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/30 text-xs font-semibold text-[#10B981] transition-colors"
                >
                  Resolve
                </button>
              )}
              {!selectedAlert.isRead && (
                <button
                  type="button"
                  onClick={() => handleMarkAsRead(selectedAlert.id)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] text-xs font-semibold text-white transition-colors"
                >
                  Mark Read
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AlertsPage() {
  return (
    <RequireGroup>
      {(group) => <AlertsContent group={group} />}
    </RequireGroup>
  );
}
