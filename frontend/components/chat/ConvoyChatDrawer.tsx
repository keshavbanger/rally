'use client';

import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { useGlobalRally } from '@/components/dashboard/GlobalRallyContext';
import { useLocation } from '@/hooks/useLocation';
import type { QuickActionKind } from '@/components/dashboard/MobileBottomSheet';

const SIGNALS: ReadonlyArray<{
  action: QuickActionKind;
  emoji: string;
  label: string;
  shortLabel: string;
}> = [
  { action: 'fuel_stop', emoji: '⛽', label: 'Need Fuel Stop', shortLabel: '⛽ Need Fuel' },
  { action: 'hazard_flat', emoji: '⚠️', label: 'Hazard / Flat Tyre', shortLabel: '⚠️ Hazard / Flat' },
  { action: 'quick_break', emoji: '☕', label: 'Quick Break (5m)', shortLabel: '☕ Quick Break' },
  { action: 'drop_pin', emoji: '📍', label: 'Drop Pin', shortLabel: '📍 Dropped Pin' },
];

export default function ConvoyChatDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { chatMessages, sendChatMessage, sendQuickSignal, markChatRead } = useGlobalRally();
  const { location } = useLocation(false);
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      markChatRead();
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [open, chatMessages.length, markChatRead]);

  if (!open) return null;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    sendChatMessage(clean);
    setDraft('');
  };

  return (
    <div className="fixed inset-0 z-[1400] flex justify-end items-end sm:items-stretch">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      <aside
        aria-label="Convoy Chat and Signals"
        className="relative z-10 w-full sm:w-[400px] h-[82dvh] sm:h-full rounded-t-3xl sm:rounded-none sm:border-l border-t sm:border-t-0 border-white/[0.08] bg-[#09090b] text-white flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#121215] border border-white/[0.08] flex items-center justify-center">
              <MessageSquare className="w-4 h-4 text-[#0EA5E9]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Convoy Chat &amp; Signals</h2>
              <p className="text-[11px] text-zinc-400">Live updates &amp; tactical pings</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close convoy chat"
            className="w-8 h-8 rounded-full bg-[#121215] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top Section: Quick Tactical Signals */}
        <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#121215] shrink-0">
          <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 mb-2">
            Quick Tactical Signals
          </p>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {SIGNALS.map((sig) => (
              <button
                key={sig.action}
                type="button"
                onClick={() =>
                  sendQuickSignal(sig.action, {
                    latitude: location?.latitude ?? null,
                    longitude: location?.longitude ?? null,
                  })
                }
                className="px-3 py-1.5 rounded-full bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] text-xs font-medium text-white whitespace-nowrap transition-colors shrink-0"
              >
                {sig.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Middle Section: Live Message Stream */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3">
          {chatMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
              <MessageSquare className="w-7 h-7 text-zinc-600" />
              <p className="text-sm font-semibold text-white">No convoy messages yet</p>
              <p className="text-xs text-zinc-400">
                Send a message or tap a quick tactical signal above to alert the group.
              </p>
            </div>
          ) : (
            chatMessages.map((msg) => {
              if (msg.kind === 'system') {
                return (
                  <div key={msg.id} className="flex justify-center">
                    <span className="px-3 py-1 rounded-full bg-[#121215] border border-white/[0.08] text-[11px] text-zinc-300 text-center">
                      {msg.text}
                    </span>
                  </div>
                );
              }

              if (msg.kind === 'signal') {
                return (
                  <div
                    key={msg.id}
                    className="rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[#F59E0B] truncate">
                        {msg.senderName}
                      </p>
                      <p className="text-xs font-medium text-white mt-0.5">{msg.text}</p>
                    </div>
                    <span className="text-[10px] text-zinc-400 shrink-0">{msg.timeLabel}</span>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.isMine ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-1.5 mb-1 px-1">
                    <span className="text-[11px] font-medium text-zinc-400">
                      {msg.isMine ? 'You' : msg.senderName}
                    </span>
                    <span className="text-[10px] text-zinc-600">{msg.timeLabel}</span>
                  </div>
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm leading-snug ${
                      msg.isMine
                        ? 'bg-[#0EA5E9] text-black font-medium rounded-br-sm'
                        : 'bg-[#18181b] border border-white/[0.08] text-white rounded-bl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {/* Bottom Section: Message Input */}
        <form
          onSubmit={handleSend}
          className="p-3 border-t border-white/[0.08] bg-[#09090b] pb-[calc(env(safe-area-inset-bottom)+0.75rem)] flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message convoy riders..."
            maxLength={500}
            className="flex-1 h-11 bg-[#121215] border border-white/[0.08] rounded-xl px-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#0EA5E9]"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Send message"
            className="h-11 px-4 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-40 text-black font-semibold text-xs flex items-center gap-1.5 transition-colors shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </aside>
    </div>
  );
}
