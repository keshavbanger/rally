'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ChevronRight, LogOut, Route as RouteIcon, Volume2, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import Toggle from '@/components/dashboard/Toggle';
import RequireAuth from '@/components/dashboard/RequireAuth';
import TransferLeadershipModal from '@/components/dashboard/TransferLeadershipModal';
import { useGroup } from '@/hooks/useGroup';
import { useSettings } from '@/lib/settings/useSettings';
import { groupService } from '@/lib/group/groupService';
import { locationStore } from '@/lib/geo/locationStore';
import { supabase } from '@/lib/supabase';
import { updateMe } from '@/lib/api/auth';
import { playChime } from '@/lib/audio/alertSound';

export default function SettingsPage() {
  const router = useRouter();
  const { group } = useGroup();
  const { settings, update } = useSettings();

  const [actualName, setActualName] = useState(settings.profile.name);
  const [actualEmail, setActualEmail] = useState(settings.profile.email);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editError, setEditError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);

  const me = group?.members.find((m) => m.isCurrentUser);
  const isLeader = me?.role === 'Leader';
  const otherMembers = group?.members.filter((m) => !m.isCurrentUser) ?? [];

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        setActualEmail(user.email || '');
        setActualName(user.user_metadata?.full_name || user.user_metadata?.name || 'Rider');
      }
    });
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2600);
  };

  const handleLogout = async () => {
    locationStore.stopTracking();
    await supabase.auth.signOut();
    if (!(isLeader && otherMembers.length > 0)) {
      groupService.leaveGroup();
    } else {
      await (groupService as any).teardown?.();
    }
    router.push('/login');
  };

  const handleLeaveConvoy = async () => {
    if (isLeader && otherMembers.length > 0) {
      setShowTransferModal(true);
      return;
    }
    await groupService.leaveGroup();
    showToast('Left convoy');
    router.push('/dashboard');
  };

  const handleTransferLeadership = async (newLeaderId: string, leaveAfter: boolean) => {
    await (groupService as any).transferLeadership(newLeaderId);
    if (leaveAfter) {
      await groupService.leaveGroup();
      showToast('Leadership transferred & left convoy');
      router.push('/dashboard');
    } else {
      showToast('Leadership transferred');
    }
  };

  const handleSaveProfile = async () => {
    const trimmed = editName.trim();
    if (!trimmed) {
      setEditError('Display name cannot be empty.');
      return;
    }
    if (trimmed.length > 50) {
      setEditError('Display name is too long.');
      return;
    }
    setEditError('');
    setIsSaving(true);

    const { error } = await supabase.auth.updateUser({
      data: { full_name: trimmed },
    });

    try {
      await updateMe({ full_name: trimmed });
    } catch (apiErr) {
      console.warn('Backend profile update deferred:', apiErr);
    }

    setIsSaving(false);

    if (error) {
      setEditError('Unable to save changes. Please try again.');
    } else {
      setActualName(trimmed);
      update({ profile: { ...settings.profile, name: trimmed } });
      setIsEditModalOpen(false);
      showToast('Profile updated');
    }
  };

  const handleLocationManage = () => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        () => showToast('Location permission granted'),
        () => showToast('Location permission denied or unavailable')
      );
    } else {
      showToast('Geolocation not supported by this browser');
    }
  };

  return (
    <RequireAuth>
      <div className="min-h-full bg-black text-white">
        {/* Header */}
        <header className="sticky top-0 z-20 bg-black/85 backdrop-blur-xl border-b border-white/[0.08]">
          <div className="max-w-2xl mx-auto px-4 md:px-6 py-4">
            <h1 className="text-lg md:text-xl font-semibold text-white">
              Account &amp; Settings
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Profile, ride safety, and convoy preferences
            </p>
          </div>
        </header>

        <div className="max-w-2xl mx-auto px-4 md:px-6 py-6 space-y-6">
          {/* Group 1: Profile Card */}
          <section className="space-y-2">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 px-1">
              Profile
            </h2>
            <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-full bg-[#18181b] border border-white/[0.08] text-white font-semibold flex items-center justify-center text-base shrink-0">
                  {actualName ? actualName.charAt(0).toUpperCase() : 'R'}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{actualName}</p>
                  <p className="text-xs text-zinc-400 truncate">{actualEmail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditName(actualName);
                  setEditError('');
                  setIsEditModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] text-xs font-semibold text-white transition-colors shrink-0"
              >
                Edit
              </button>
            </div>
          </section>

          {/* Group 2: Ride & Safety Preferences */}
          <section className="space-y-2">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 px-1">
              Ride Preferences
            </h2>
            <div className="bg-[#121215] border border-white/[0.08] rounded-2xl divide-y divide-white/[0.08]">
              {/* Active Convoy Mode */}
              {group && (
                <Link
                  href="/dashboard/route"
                  className="p-4 flex items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">Journey Mode</p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {group.journeyMode === 'MEETUP_FIRST'
                        ? 'Meetup First -> Convoy Ride'
                        : 'Direct to Destination'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-zinc-400 shrink-0">
                    <RouteIcon className="w-3.5 h-3.5 text-[#0EA5E9]" />
                    <span>Planner</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </Link>
              )}

              {/* Location Sharing */}
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-white">Location Sharing</p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {settings.location.sharing
                      ? 'Sharing live GPS with your active convoy'
                      : 'Live GPS paused'}
                  </p>
                </div>
                <Toggle
                  checked={settings.location.sharing}
                  onChange={(v) => {
                    update({ location: { ...settings.location, sharing: v } });
                    if (v) {
                      locationStore.startTracking();
                    } else {
                      locationStore.stopTracking();
                    }
                    showToast(v ? 'Location sharing enabled' : 'Location sharing paused');
                  }}
                  label="Location Sharing"
                />
              </div>

              {/* GPS Permission */}
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-white">GPS Access</p>
                  <p className="text-xs text-zinc-400 mt-0.5">Verify browser location permission</p>
                </div>
                <button
                  type="button"
                  onClick={handleLocationManage}
                  className="px-3.5 py-1.5 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] text-xs font-semibold text-white transition-colors shrink-0"
                >
                  Check GPS
                </button>
              </div>

              {/* Alert Sensitivity */}
              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">Alert Sensitivity</p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Deviation &amp; separation alert responsiveness
                  </p>
                </div>
                <div className="flex bg-[#18181b] border border-white/[0.08] rounded-xl p-1 shrink-0">
                  {(['low', 'medium', 'high'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => {
                        update({ safety: { ...settings.safety, alertSensitivity: lvl } });
                        showToast(`Sensitivity set to ${lvl}`);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                        settings.safety.alertSensitivity === lvl
                          ? 'bg-white text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Separation Threshold */}
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">Separation Threshold</p>
                    <p className="text-xs text-zinc-400 mt-0.5">Max gap before separation alert</p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-white bg-[#18181b] border border-white/[0.08] px-2.5 py-1 rounded-lg">
                    {settings.safety.separationThresholdM} m
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={500}
                  step={25}
                  value={settings.safety.separationThresholdM}
                  onChange={(e) =>
                    update({
                      safety: {
                        ...settings.safety,
                        separationThresholdM: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-[#0EA5E9]"
                />
              </div>

              {/* Route Deviation Threshold */}
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">Off-Route Threshold</p>
                    <p className="text-xs text-zinc-400 mt-0.5">Distance from route before warning</p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-white bg-[#18181b] border border-white/[0.08] px-2.5 py-1 rounded-lg">
                    {settings.safety.routeDeviationThresholdM} m
                  </span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={300}
                  step={10}
                  value={settings.safety.routeDeviationThresholdM}
                  onChange={(e) =>
                    update({
                      safety: {
                        ...settings.safety,
                        routeDeviationThresholdM: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-[#0EA5E9]"
                />
              </div>

              {/* Units */}
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-white">Distance Units</p>
                  <p className="text-xs text-zinc-400 mt-0.5">Speed &amp; distance display</p>
                </div>
                <div className="flex bg-[#18181b] border border-white/[0.08] rounded-xl p-1">
                  {(['Metric', 'Imperial'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => {
                        update({ appearance: { ...settings.appearance, units: u } });
                        showToast(`Units set to ${u}`);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        settings.appearance.units === u
                          ? 'bg-white text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Notifications Section */}
          <section className="space-y-2">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 px-1">
              Notifications
            </h2>
            <div className="bg-[#121215] border border-white/[0.08] rounded-2xl divide-y divide-white/[0.08]">
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-white">Safety Alerts</p>
                  <p className="text-xs text-zinc-400 mt-0.5">Separation and off-route notifications</p>
                </div>
                <Toggle
                  checked={settings.notifications.alerts}
                  onChange={(v) => {
                    update({ notifications: { ...settings.notifications, alerts: v } });
                    showToast('Preferences saved');
                  }}
                  label="Safety Alerts"
                />
              </div>

              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-white">Emergency SOS Alerts</p>
                  <p className="text-xs text-zinc-400 mt-0.5">Immediate warnings for convoy SOS</p>
                </div>
                <Toggle
                  checked={settings.notifications.sos}
                  onChange={(v) => {
                    update({ notifications: { ...settings.notifications, sos: v } });
                    showToast('Preferences saved');
                  }}
                  label="SOS Alerts"
                />
              </div>

              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-white">Audible Chimes</p>
                    <button
                      type="button"
                      onClick={() => {
                        playChime();
                        showToast('Played test chime');
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0EA5E9] hover:underline"
                    >
                      <Volume2 className="w-3 h-3" /> Test
                    </button>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">Sound cues for convoy events</p>
                </div>
                <Toggle
                  checked={settings.notifications.soundAlerts ?? true}
                  onChange={(v) => {
                    update({ notifications: { ...settings.notifications, soundAlerts: v } });
                    showToast(v ? 'Sound alerts enabled' : 'Sound alerts muted');
                  }}
                  label="Audible Chimes"
                />
              </div>
            </div>
          </section>

          {/* Group 3: Danger Zone */}
          <section className="space-y-2">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 px-1">
              Session
            </h2>
            <div className="space-y-2.5">
              {group && (
                <button
                  type="button"
                  onClick={handleLeaveConvoy}
                  className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#121215] hover:bg-[#18181b] border border-white/[0.08] text-sm font-semibold text-zinc-300 hover:text-white transition-colors"
                >
                  Leave Active Convoy ({group.name})
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border border-red-500/30 bg-red-950/20 text-[#EF4444] text-sm font-semibold hover:bg-red-950/40 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Log Out</span>
              </button>
            </div>
          </section>
        </div>

        {/* Edit Profile Modal */}
        {isEditModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={() => setIsEditModalOpen(false)}
          >
            <div
              className="w-full max-w-md bg-[#121215] border border-white/[0.08] rounded-2xl p-5 space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-white">Edit Profile</h3>
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-[#18181b] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-400">Display Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-[#18181b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-white/30"
                />
                {editError && <p className="text-xs text-[#EF4444]">{editError}</p>}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#18181b] border border-white/[0.08] text-xs font-semibold text-zinc-300 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={isSaving}
                  className="flex-1 py-2.5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50 transition-colors"
                >
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Transfer Leadership Modal (when leader tries to leave with other riders) */}
        {group && (
          <TransferLeadershipModal
            isOpen={showTransferModal}
            onClose={() => setShowTransferModal(false)}
            members={group.members}
            onTransfer={handleTransferLeadership}
            isLeavingFlow={true}
          />
        )}

        {/* Toast Portal */}
        {toastMessage &&
          typeof document !== 'undefined' &&
          createPortal(
            <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full bg-[#121215] border border-white/[0.12] text-xs font-semibold text-white shadow-2xl flex items-center gap-2">
              <Check className="w-3.5 h-3.5 text-[#10B981]" />
              <span>{toastMessage}</span>
            </div>,
            document.body
          )}
      </div>
    </RequireAuth>
  );
}
