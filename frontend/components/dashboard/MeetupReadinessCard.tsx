'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Flag, CheckCircle, Clock, AlertCircle, Users, Check } from 'lucide-react';
import * as groupsApi from '@/lib/api/groups';
import type { ArrivalStatus } from '@/lib/api/types';

interface MeetupReadinessCardProps {
  groupId: string;
  isLeader: boolean;
  meetupName?: string | null;
  onReadinessChanged?: () => void;
}

export default function MeetupReadinessCard({
  groupId,
  isLeader,
  meetupName,
  onReadinessChanged,
}: MeetupReadinessCardProps) {
  const [readiness, setReadiness] = useState<{
    total_members: number;
    ready_members: number;
    arrived_members: number;
    all_ready: boolean;
    readiness_percentage: number;
  } | null>(null);
  const [myStatus, setMyStatus] = useState<ArrivalStatus>('NOT_ARRIVED');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchReadiness = useCallback(async () => {
    try {
      const data = await groupsApi.getReadiness(groupId);
      setReadiness(data);
    } catch (err) {
      console.warn('Failed to fetch readiness status:', err);
    }
  }, [groupId]);

  useEffect(() => {
    fetchReadiness();
    const interval = setInterval(fetchReadiness, 5000);
    return () => clearInterval(interval);
  }, [fetchReadiness]);

  const handleStatusChange = async (status: ArrivalStatus) => {
    setLoading(true);
    setError(null);
    try {
      await groupsApi.updateReadiness(groupId, status);
      setMyStatus(status);
      await fetchReadiness();
      if (onReadinessChanged) onReadinessChanged();
    } catch (err: any) {
      setError(err?.message || 'Failed to update readiness status.');
    } finally {
      setLoading(false);
    }
  };

  const percentage = readiness
    ? (readiness.readiness_percentage ??
        (readiness.total_members > 0
          ? Math.round((readiness.ready_members / readiness.total_members) * 100)
          : 0))
    : 0;
  const isAllReady = readiness
    ? (readiness.all_ready ??
        (readiness.ready_members === readiness.total_members && readiness.total_members > 0))
    : false;
  const clampedPercentage = Math.max(0, Math.min(100, percentage));

  return (
    <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4 space-y-3.5 text-white">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 flex items-center justify-center shrink-0">
            <Flag className="w-4 h-4 text-[#F59E0B]" />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-white text-sm">Meetup Readiness</h3>
            {meetupName && (
              <p className="text-xs text-zinc-400 truncate mt-0.5">
                Assembly: <span className="font-medium text-white">{meetupName}</span>
              </p>
            )}
          </div>
        </div>

        {readiness && (
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border ${
              isAllReady
                ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                : 'bg-[#F59E0B]/10 border-[#F59E0B]/30 text-[#F59E0B]'
            }`}
          >
            {isAllReady ? 'All Ready' : `${readiness.ready_members} / ${readiness.total_members} Ready`}
          </span>
        )}
      </div>

      {readiness && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
            <span className="font-semibold text-white">Readiness: {clampedPercentage}%</span>
            <span className="text-zinc-400">
              {readiness.ready_members} of {readiness.total_members} Members Ready
            </span>
          </div>
          <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#10B981] transition-all duration-300 rounded-full"
              style={{ width: `${clampedPercentage}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="p-2.5 rounded-xl bg-red-950/30 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="border-t border-white/[0.08] pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <span className="text-xs text-zinc-400">Update arrival status</span>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => handleStatusChange('ARRIVED')}
            disabled={loading}
            className={`flex-1 sm:flex-none min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
              myStatus === 'ARRIVED'
                ? 'bg-[#F59E0B]/15 border-[#F59E0B] text-[#F59E0B]'
                : 'border-white/[0.08] bg-[#18181b] text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            I&apos;ve Arrived
          </button>
          <button
            type="button"
            onClick={() => handleStatusChange('READY')}
            disabled={loading}
            className={`flex-1 sm:flex-none min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
              myStatus === 'READY'
                ? 'bg-[#10B981] border-[#10B981] text-black'
                : 'border-white/[0.08] bg-[#18181b] text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            Ready to Ride
          </button>
        </div>
      </div>
    </div>
  );
}
