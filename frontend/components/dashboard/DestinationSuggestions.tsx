'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { MapPin, Check, X, MessageSquare, Plus, Clock, AlertCircle } from 'lucide-react';
import * as groupsApi from '@/lib/api/groups';
import type { ApiDestinationSuggestion } from '@/lib/api/types';
import { searchDestination, Destination } from '@/lib/services/geocoding';

interface DestinationSuggestionsProps {
  groupId: string;
  isLeader: boolean;
  onDestinationApproved?: (newDestination: string, lat?: number, lng?: number) => void;
  primaryMemberCta?: boolean;
}

export default function DestinationSuggestions({
  groupId,
  isLeader,
  onDestinationApproved,
  primaryMemberCta = false,
}: DestinationSuggestionsProps) {
  const [suggestions, setSuggestions] = useState<ApiDestinationSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Destination[]>([]);
  const [searching, setSearching] = useState(false);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const loadSuggestions = useCallback(async () => {
    try {
      const data = await groupsApi.listSuggestions(groupId);
      setSuggestions(Array.isArray(data) ? data : []);
    } catch (err) {
      console.warn('Failed to load destination suggestions:', err);
    }
  }, [groupId]);

  useEffect(() => {
    loadSuggestions();
    const interval = setInterval(loadSuggestions, 10000);
    return () => clearInterval(interval);
  }, [loadSuggestions]);

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (!query.trim()) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const results = await searchDestination(query);
      setSearchResults(results);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSuggest = async (dest: Destination) => {
    setActionError(null);
    setLoading(true);
    try {
      await groupsApi.suggestDestination(groupId, {
        name: dest.name,
        destination_name: dest.name,
        latitude: dest.latitude,
        longitude: dest.longitude,
      });
      setShowModal(false);
      setSearchQuery('');
      setSearchResults([]);
      await loadSuggestions();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to submit destination suggestion.');
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (sugg: ApiDestinationSuggestion) => {
    setActionError(null);
    try {
      await groupsApi.approveSuggestion(groupId, sugg.id);
      await loadSuggestions();
      if (onDestinationApproved) {
        onDestinationApproved(sugg.destination_name || sugg.name || '', sugg.latitude, sugg.longitude);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Failed to approve suggestion.');
    }
  };

  const handleReject = async (suggId: string) => {
    if (!rejectionReason.trim()) {
      setActionError('Please provide a reason for rejecting the destination.');
      return;
    }
    setActionError(null);
    try {
      await groupsApi.rejectSuggestion(groupId, suggId, rejectionReason.trim());
      setRejectingId(null);
      setRejectionReason('');
      await loadSuggestions();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to reject suggestion.');
    }
  };

  const safeSuggestions = Array.isArray(suggestions) ? suggestions : [];
  const pendingSuggestions = safeSuggestions.filter((s) => s.status === 'PENDING');

  return (
    <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4 space-y-3 text-white">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="w-4 h-4 text-[#0EA5E9] shrink-0" />
          <h3 className="font-semibold text-white text-sm">Destination Suggestions</h3>
          {pendingSuggestions.length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#0EA5E9]/15 text-[#0EA5E9] border border-[#0EA5E9]/30">
              {pendingSuggestions.length} pending
            </span>
          )}
        </div>
        {!primaryMemberCta && (
          <button
            onClick={() => setShowModal(true)}
            className="px-3 py-1.5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Suggest
          </button>
        )}
      </div>

      {primaryMemberCta && !isLeader && (
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-white text-black text-xs sm:text-sm font-semibold hover:bg-zinc-200 transition-colors flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" />
          <span>Suggest Alternative Route / Stop</span>
        </button>
      )}

      {actionError && (
        <div className="p-3 rounded-xl bg-red-950/30 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {safeSuggestions.length === 0 ? (
        <p className="text-xs text-zinc-400 py-1">
          No destination suggestions yet. Members can propose alternative endpoints here.
        </p>
      ) : (
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {safeSuggestions.map((s) => (
            <div
              key={s.id}
              className={`p-3 rounded-xl border transition-colors ${
                s.status === 'APPROVED'
                  ? 'bg-[#10B981]/10 border-[#10B981]/30'
                  : s.status === 'REJECTED'
                  ? 'bg-[#18181b]/60 border-white/[0.06] opacity-70'
                  : 'bg-[#18181b] border-white/[0.08] hover:border-white/20'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-xs sm:text-sm text-white truncate">
                      {s.destination_name || s.name || 'Unnamed destination'}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        s.status === 'APPROVED'
                          ? 'bg-[#10B981]/15 border-[#10B981]/30 text-[#10B981]'
                          : s.status === 'REJECTED'
                          ? 'bg-red-500/15 border-red-500/30 text-red-400'
                          : 'bg-[#F59E0B]/15 border-[#F59E0B]/30 text-[#F59E0B]'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                  {s.rejection_reason && (
                    <p className="text-[11px] text-red-400/90 mt-1">
                      Reason: {s.rejection_reason}
                    </p>
                  )}
                </div>

                {isLeader && s.status === 'PENDING' && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleApprove(s)}
                      title="Approve destination"
                      className="px-2.5 py-1 rounded-lg bg-[#10B981] text-black text-xs font-semibold hover:bg-emerald-400 transition-colors flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      Approve
                    </button>
                    <button
                      onClick={() => {
                        setRejectingId(s.id);
                        setRejectionReason('');
                      }}
                      title="Reject destination"
                      className="px-2 py-1 rounded-lg border border-white/[0.08] bg-[#121215] text-xs text-zinc-400 hover:bg-red-500/15 hover:text-red-400 transition-colors flex items-center gap-1"
                    >
                      <X className="w-3 h-3" />
                      Reject
                    </button>
                  </div>
                )}
              </div>

              {rejectingId === s.id && (
                <div className="mt-3 pt-3 border-t border-white/[0.08] flex flex-col gap-2">
                  <input
                    type="text"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Enter rejection reason (e.g., Road inaccessible)..."
                    className="w-full bg-[#121215] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#0EA5E9]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => setRejectingId(null)}
                      className="px-2.5 py-1 rounded-lg text-xs text-zinc-400 hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => handleReject(s.id)}
                      className="px-3 py-1 rounded-lg bg-[#EF4444] text-white text-xs font-semibold hover:bg-red-500"
                    >
                      Confirm Rejection
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-5 w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h4 className="font-semibold text-white text-sm sm:text-base">
                Suggest Alternative Destination
              </h4>
              <button
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-lg bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-400 mb-3">
              Search and propose an alternative endpoint. The convoy leader can approve or reject your suggestion.
            </p>

            <div className="relative mb-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search place or landmark..."
                className="w-full bg-[#18181b] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#0EA5E9]"
              />
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1 mb-4">
              {searching && <p className="text-xs text-zinc-400 text-center py-2">Searching...</p>}
              {!searching && searchResults.length === 0 && searchQuery && (
                <p className="text-xs text-zinc-400 text-center py-2">No matching locations found.</p>
              )}
              {searchResults.map((dest, i) => (
                <button
                  key={i}
                  onClick={() => handleSuggest(dest)}
                  disabled={loading}
                  className="w-full text-left p-2.5 rounded-xl hover:bg-white/[0.06] transition-colors border border-transparent hover:border-white/[0.08] text-xs flex items-center justify-between gap-2"
                >
                  <span className="font-medium text-white truncate">{dest.name}</span>
                  <span className="text-[11px] text-zinc-400 shrink-0">Select</span>
                </button>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-xl bg-[#18181b] border border-white/[0.08] text-xs font-semibold text-zinc-300 hover:text-white transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
