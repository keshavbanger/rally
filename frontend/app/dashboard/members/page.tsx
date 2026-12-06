'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check,
  Copy,
  Crown,
  LogOut,
  MapPin,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import RequireGroup from '@/components/dashboard/RequireGroup';
import MemberCard from '@/components/dashboard/MemberCard';
import ConfirmModal from '@/components/dashboard/ConfirmModal';
import NotificationCenter from '@/components/dashboard/NotificationCenter';
import TransferLeadershipModal from '@/components/dashboard/TransferLeadershipModal';
import { useLocation } from '@/hooks/useLocation';
import { groupService } from '@/lib/group/groupService';
import type { Group, Member } from '@/lib/mock/types';

function MembersContent({ group }: { group: Group }) {
  const router = useRouter();
  const { location } = useLocation(false);
  const [copied, setCopied] = useState(false);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showRemoveModal, setShowRemoveModal] = useState<{ member: Member | null }>({ member: null });
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState<{ isOpen: boolean; isLeavingFlow: boolean }>({
    isOpen: false,
    isLeavingFlow: false,
  });

  const me = group.members.find((m) => m.isCurrentUser);
  const isLeader = me?.role === 'Leader';
  const onlineCount = group.members.filter((m) => m.online).length;
  const otherMembers = group.members.filter((m) => !m.isCurrentUser);
  const currentCoords =
    me && (me.lat !== 0 || me.lng !== 0)
      ? { lat: me.lat, lng: me.lng }
      : location
        ? { lat: location.latitude, lng: location.longitude }
        : null;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(group.joinCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      console.error('Failed to copy join code', err);
    }
  };

  const handleRemoveMember = async () => {
    if (showRemoveModal.member) {
      await groupService.removeMember(showRemoveModal.member.id);
      setShowRemoveModal({ member: null });
      setSelectedMember(null);
    }
  };

  const handleLeaveRally = async () => {
    setShowLeaveModal(false);
    if (isLeader && otherMembers.length > 0) {
      setShowTransferModal({ isOpen: true, isLeavingFlow: true });
      return;
    }
    await groupService.leaveGroup();
    router.push('/dashboard');
  };

  const handleTransferLeadership = async (newLeaderId: string, leaveAfter: boolean) => {
    await (groupService as any).transferLeadership(newLeaderId);
    setSelectedMember(null);
    if (leaveAfter) {
      await groupService.leaveGroup();
      router.push('/dashboard');
    }
  };

  return (
    <div className="min-h-full bg-black text-white">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-black/85 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-lg md:text-xl font-semibold text-white">
              Convoy Members
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5 truncate">
              {group.name} · {onlineCount} of {group.members.length} online
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={copyCode}
              className="h-9 px-3 rounded-full bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] flex items-center gap-2 text-xs font-mono font-semibold text-white transition-colors"
            >
              <span>{group.joinCode}</span>
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#10B981]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-zinc-400" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowInviteModal(true)}
              className="h-9 px-3.5 rounded-full bg-white hover:bg-zinc-200 text-black text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Invite</span>
            </button>
            <NotificationCenter />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-3xl mx-auto px-4 md:px-6 py-5 space-y-5">
        {/* Member List */}
        <div className="space-y-2.5">
          {group.members.map((member) => (
            <MemberCard
              key={member.id}
              member={member}
              currentCoords={currentCoords}
              onClick={() => setSelectedMember(member)}
            />
          ))}
        </div>

        {/* Convoy Management Footer */}
        <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Convoy Controls</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              {isLeader && otherMembers.length > 0
                ? 'Transfer leadership or leave the convoy.'
                : 'Leave this convoy at any time.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isLeader && otherMembers.length > 0 && (
              <button
                type="button"
                onClick={() => setShowTransferModal({ isOpen: true, isLeavingFlow: false })}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
              >
                <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>Transfer Lead</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLeaveModal(true)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-red-950/30 hover:bg-red-950/50 border border-red-500/30 text-xs font-semibold text-[#EF4444] flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave Convoy</span>
            </button>
          </div>
        </div>
      </div>

      {/* Member Detail Modal */}
      {selectedMember && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setSelectedMember(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#121215] border-t sm:border border-white/[0.08] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-white truncate">
                  {selectedMember.name}
                </h3>
                <p className="text-xs text-zinc-400">
                  {selectedMember.role} · {selectedMember.online ? 'Online' : selectedMember.locationAgeLabel || 'Offline'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                className="w-8 h-8 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#18181b] border border-white/[0.08] p-3">
                <p className="text-[11px] text-zinc-500">Current Speed</p>
                <p className="text-sm font-mono font-semibold text-white mt-0.5">
                  {selectedMember.speedKmh ?? 0} km/h
                </p>
              </div>
              <div className="rounded-xl bg-[#18181b] border border-white/[0.08] p-3">
                <p className="text-[11px] text-zinc-500">Arrival Status</p>
                <p className="text-sm font-semibold text-white mt-0.5">
                  {selectedMember.arrivalStatus === 'READY'
                    ? 'Ready'
                    : selectedMember.arrivalStatus === 'ARRIVED'
                      ? 'Arrived'
                      : 'En Route'}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const targetId = selectedMember.id;
                  setSelectedMember(null);
                  router.push(`/dashboard/trip?focusMember=${encodeURIComponent(targetId)}`);
                }}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Locate on Map</span>
              </button>

              {isLeader && !selectedMember.isCurrentUser && (
                <>
                  <button
                    type="button"
                    onClick={() => handleTransferLeadership(selectedMember.id, false)}
                    className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />
                    <span>Make Leader</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRemoveModal({ member: selectedMember })}
                    className="w-full min-h-[44px] py-2.5 rounded-xl bg-red-950/30 hover:bg-red-950/50 border border-red-500/30 text-[#EF4444] text-xs font-semibold transition-colors"
                  >
                    Remove from Convoy
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Invite Modal */}
      {showInviteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setShowInviteModal(false)}
        >
          <div
            className="bg-[#121215] border border-white/[0.08] rounded-2xl p-5 w-full max-w-md shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Invite Riders</h3>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="w-8 h-8 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Share this 6-character convoy code with riders to join {group.name}.
            </p>
            <div className="flex items-center justify-between gap-3 bg-[#18181b] p-3.5 rounded-xl border border-white/[0.08]">
              <code className="text-lg font-mono font-semibold text-white tracking-wider">
                {group.joinCode}
              </code>
              <button
                type="button"
                onClick={copyCode}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowInviteModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#18181b] border border-white/[0.08] text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Remove Member Confirmation */}
      {showRemoveModal.member && (
        <ConfirmModal
          icon={Users}
          title="Remove member?"
          description={`Remove ${showRemoveModal.member.name} from ${group.name}?`}
          confirmLabel="Remove"
          confirmClass="bg-[#EF4444] text-white hover:bg-red-500"
          busy={false}
          onCancel={() => setShowRemoveModal({ member: null })}
          onConfirm={handleRemoveMember}
        />
      )}

      {/* Leave Convoy Confirmation */}
      {showLeaveModal && (
        <ConfirmModal
          icon={ShieldCheck}
          title="Leave this convoy?"
          description={
            isLeader && otherMembers.length > 0
              ? 'As the leader, you will transfer leadership to another rider before leaving.'
              : "You will no longer share live location or see this convoy's route."
          }
          confirmLabel={
            isLeader && otherMembers.length > 0 ? 'Continue to Transfer' : 'Leave Convoy'
          }
          confirmClass="bg-[#EF4444] text-white hover:bg-red-500"
          busy={false}
          onCancel={() => setShowLeaveModal(false)}
          onConfirm={handleLeaveRally}
        />
      )}

      <TransferLeadershipModal
        isOpen={showTransferModal.isOpen}
        onClose={() => setShowTransferModal({ isOpen: false, isLeavingFlow: false })}
        members={group.members}
        onTransfer={handleTransferLeadership}
        isLeavingFlow={showTransferModal.isLeavingFlow}
      />
    </div>
  );
}

export default function MembersPage() {
  return (
    <RequireGroup>
      {(group) => <MembersContent group={group} />}
    </RequireGroup>
  );
}
