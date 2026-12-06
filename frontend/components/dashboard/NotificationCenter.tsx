'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  Info,
  Siren,
  X,
} from 'lucide-react';
import { useGroup } from '@/hooks/useGroup';
import { groupService } from '@/lib/group/groupService';
import * as notificationsApi from '@/lib/api/notifications';
import type { ApiNotification } from '@/lib/api/types';

export default function NotificationCenter() {
  const { group } = useGroup();
  const [open, setOpen] = useState(false);
  const [backendNotifs, setBackendNotifs] = useState<ApiNotification[]>([]);

  const alerts = group?.alerts ?? [];
  const unreadAlerts = alerts.filter((a) => !a.isRead).length;
  const unreadBackend = backendNotifs.filter((n) => !n.read_at).length;
  const unreadCount = unreadAlerts + unreadBackend;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await notificationsApi.listNotifications({ limit: 15 });
        if (!cancelled && res?.items) {
          setBackendNotifs(res.items);
        }
      } catch {
        // non-blocking
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [open, group?.id]);

  const handleMarkAllRead = async () => {
    groupService.markAllAlertsAsRead();
    setBackendNotifs((prev) =>
      prev.map((n) => (n.read_at ? n : { ...n, read_at: new Date().toISOString() }))
    );
    await notificationsApi.markAllNotificationsRead().catch(() => {});
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        title="Notifications"
        className="relative w-9 h-9 rounded-full bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-200 hover:text-white transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#EF4444] text-white text-[10px] font-bold flex items-center justify-center leading-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div className="fixed sm:absolute right-3 sm:right-0 top-14 sm:top-11 z-50 w-[calc(100vw-1.5rem)] sm:w-96 rounded-2xl bg-[#121215] border border-white/[0.08] shadow-2xl overflow-hidden text-white">
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-zinc-300" />
                <h3 className="text-sm font-semibold text-white">Notifications</h3>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-white/[0.08] text-[10px] font-semibold text-zinc-300">
                    {unreadCount} new
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="text-[11px] font-medium text-[#0EA5E9] hover:underline inline-flex items-center gap-1"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Mark read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close notifications"
                  className="p-1 rounded-lg text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="max-h-[65dvh] overflow-y-auto divide-y divide-white/[0.06]">
              {alerts.length === 0 && backendNotifs.length === 0 ? (
                <div className="p-6 text-center space-y-1.5">
                  <p className="text-xs font-semibold text-white">All caught up</p>
                  <p className="text-[11px] text-zinc-400">
                    Convoy alerts, arrival updates, and route suggestions appear here.
                  </p>
                </div>
              ) : (
                <>
                  {alerts.slice(0, 8).map((alert) => {
                    const isCritical = alert.severity === 'critical';
                    const isWarn = alert.severity === 'warning' || alert.severity === 'high';
                    return (
                      <button
                        key={`al-${alert.id}`}
                        type="button"
                        onClick={() => {
                          groupService.markAlertAsRead(alert.id);
                          setOpen(false);
                        }}
                        className={`w-full text-left px-4 py-3 hover:bg-white/[0.04] transition-colors flex items-start gap-3 ${
                          !alert.isRead ? 'bg-white/[0.02]' : ''
                        }`}
                      >
                        <div className="mt-0.5 shrink-0">
                          {isCritical ? (
                            <Siren className="w-4 h-4 text-[#EF4444]" />
                          ) : isWarn ? (
                            <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                          ) : (
                            <Info className="w-4 h-4 text-[#0EA5E9]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-white truncate">
                              {alert.message}
                            </p>
                            {!alert.isRead && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#0EA5E9] shrink-0" />
                            )}
                          </div>
                          {alert.detail && (
                            <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">
                              {alert.detail}
                            </p>
                          )}
                          <p className="text-[10px] text-zinc-500 mt-1">{alert.time}</p>
                        </div>
                      </button>
                    );
                  })}

                  {backendNotifs.slice(0, 8).map((n) => (
                    <button
                      key={`bn-${n.id}`}
                      type="button"
                      onClick={async () => {
                        if (!n.read_at) {
                          setBackendNotifs((prev) =>
                            prev.map((item) =>
                              item.id === n.id
                                ? { ...item, read_at: new Date().toISOString() }
                                : item
                            )
                          );
                          await notificationsApi.markNotificationRead(n.id).catch(() => {});
                        }
                        setOpen(false);
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-white/[0.04] transition-colors flex items-start gap-3 ${
                        !n.read_at ? 'bg-white/[0.02]' : ''
                      }`}
                    >
                      <Check
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          n.read_at ? 'text-zinc-600' : 'text-[#10B981]'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-white truncate">
                            {n.title || 'Convoy Update'}
                          </p>
                          {!n.read_at && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#0EA5E9] shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">
                          {n.message}
                        </p>
                      </div>
                    </button>
                  ))}
                </>
              )}
            </div>

            {group && (
              <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#09090b] flex items-center justify-between text-xs">
                <Link
                  href="/dashboard/alerts"
                  onClick={() => setOpen(false)}
                  className="text-zinc-300 hover:text-white font-medium"
                >
                  View all safety logs
                </Link>
                <Link
                  href="/dashboard/route"
                  onClick={() => setOpen(false)}
                  className="text-[#0EA5E9] hover:underline font-medium"
                >
                  Suggestions
                </Link>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
