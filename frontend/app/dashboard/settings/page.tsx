'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Camera,
  Car,
  Check,
  ChevronRight,
  Lock,
  LogOut,
  Route as RouteIcon,
  Trash2,
  Volume2,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import Toggle from '@/components/dashboard/Toggle';
import RequireAuth from '@/components/dashboard/RequireAuth';
import ConfirmModal from '@/components/dashboard/ConfirmModal';
import { useGroup } from '@/hooks/useGroup';
import { useSettings } from '@/lib/settings/useSettings';
import { groupService } from '@/lib/group/groupService';
import { supabase } from '@/lib/supabase/client';
import { updateSettingsProfile } from '@/lib/api/auth';
import { playChime } from '@/lib/audio/alertSound';

type VehicleType = 'Motorcycle' | 'Car' | 'Bicycle' | '4x4';
const VEHICLE_TYPES: VehicleType[] = ['Motorcycle', 'Car', 'Bicycle', '4x4'];

function validateNewPassword(password: string, email: string): string | null {
  if (!password) return 'New password is required.';
  if (password !== password.trim()) return 'Password cannot start or end with spaces.';
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least 1 uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must contain at least 1 lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must contain at least 1 number.';
  if (!/[^A-Za-z0-9\s]/.test(password)) {
    return 'Password must contain at least 1 special character.';
  }
  if (email) {
    const prefix = email.split('@')[0].split('+')[0].toLowerCase();
    if (prefix.length >= 3 && password.toLowerCase().includes(prefix)) {
      return 'Password cannot contain your email username.';
    }
  }
  return null;
}

export default function SettingsPage() {
  const router = useRouter();
  const { group } = useGroup();
  const { settings, update } = useSettings();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [userId, setUserId] = useState<string | null>(null);
  const [actualEmail, setActualEmail] = useState(settings.profile.email);
  const [savedProfile, setSavedProfile] = useState({
    fullName: settings.profile.name || 'Rider',
    bio: '',
    avatarUrl: '',
    vehicleType: 'Motorcycle' as VehicleType,
    callsign: '',
  });
  const [fullName, setFullName] = useState(settings.profile.name || 'Rider');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('Motorcycle');
  const [callsign, setCallsign] = useState('');

  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // Password Change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      setUserId(user.id);
      setActualEmail(user.email || '');
      const meta = (user.user_metadata || {}) as Record<string, any>;
      const resolved = {
        fullName: meta.full_name || meta.name || 'Rider',
        bio: meta.bio || '',
        avatarUrl: meta.avatar_url || '',
        vehicleType: (VEHICLE_TYPES.includes(meta.vehicle_type)
          ? meta.vehicle_type
          : 'Motorcycle') as VehicleType,
        callsign: meta.vehicle_callsign || '',
      };
      setSavedProfile(resolved);
      setFullName(resolved.fullName);
      setBio(resolved.bio);
      setAvatarUrl(resolved.avatarUrl);
      setVehicleType(resolved.vehicleType);
      setCallsign(resolved.callsign);
    });
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2600);
  };

  const isProfileDirty =
    fullName.trim() !== savedProfile.fullName ||
    bio.trim() !== savedProfile.bio ||
    vehicleType !== savedProfile.vehicleType ||
    callsign.trim() !== savedProfile.callsign;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarError('Please select a valid image file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('Image size must be under 5 MB.');
      return;
    }

    setAvatarError(null);
    setUploadingAvatar(true);

    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const filePath = `${userId || 'rider'}/${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, { upsert: true });

      if (uploadErr) {
        throw uploadErr;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from('avatars').getPublicUrl(filePath);

      await supabase.auth.updateUser({
        data: { avatar_url: publicUrl },
      });
      await updateSettingsProfile({ avatar_url: publicUrl }).catch(() => {});

      setAvatarUrl(publicUrl);
      setSavedProfile((prev) => ({ ...prev, avatarUrl: publicUrl }));
      showToast('Profile photo updated');
    } catch (err: any) {
      setAvatarError(
        err?.message || 'Unable to upload photo to storage bucket "avatars".'
      );
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async () => {
    const trimmedName = fullName.trim();
    if (!trimmedName) {
      showToast('Display name cannot be empty');
      return;
    }
    setSavingProfile(true);
    try {
      await supabase.auth.updateUser({
        data: {
          full_name: trimmedName,
          bio: bio.trim(),
          vehicle_type: vehicleType,
          vehicle_callsign: callsign.trim(),
        },
      });
      await updateSettingsProfile({
        full_name: trimmedName,
        ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
      }).catch(() => {});

      const nextSaved = {
        fullName: trimmedName,
        bio: bio.trim(),
        avatarUrl,
        vehicleType,
        callsign: callsign.trim(),
      };
      setSavedProfile(nextSaved);
      update({ profile: { ...settings.profile, name: trimmedName } });
      showToast('Profile & vehicle identity saved');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save profile changes');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }
    const policyErr = validateNewPassword(newPassword, actualEmail);
    if (policyErr) {
      setPasswordError(policyErr);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      if (actualEmail) {
        const { error: verifyErr } = await supabase.auth.signInWithPassword({
          email: actualEmail,
          password: currentPassword,
        });
        if (verifyErr) {
          setPasswordError('Current password is incorrect.');
          setSavingPassword(false);
          return;
        }
      }

      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) {
        setPasswordError(updateErr.message || 'Unable to update password.');
        setSavingPassword(false);
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated successfully');
    } catch (err: any) {
      setPasswordError(err?.message || 'Unable to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    groupService.leaveGroup();
    router.push('/login');
  };

  const handleLeaveConvoy = async () => {
    await groupService.leaveGroup();
    showToast('Left convoy');
    router.push('/dashboard');
  };

  const handleDeleteAccount = async () => {
    setShowDeleteModal(false);
    groupService.leaveGroup();
    await supabase.auth.signOut();
    router.push('/login');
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
              Account &amp; Profile
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Identity, security, vehicle setup, and ride preferences
            </p>
          </div>
        </header>

        <div className="max-w-2xl mx-auto px-4 md:px-6 py-6 space-y-6">
          {/* Group 1: Profile Photo, Name & Bio, Vehicle Identity */}
          <section className="space-y-2">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 px-1">
              Rider Profile &amp; Vehicle Identity
            </h2>
            <div className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-5">
              {/* Avatar Upload Picker */}
              <div className="flex items-center gap-4">
                <div className="relative">
                  <div className="w-16 h-16 rounded-full bg-[#18181b] border border-white/[0.12] overflow-hidden flex items-center justify-center text-lg font-semibold text-white">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={fullName || 'Avatar'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{fullName ? fullName.charAt(0).toUpperCase() : 'R'}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    aria-label="Upload profile photo"
                    className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-white text-black border border-black flex items-center justify-center hover:bg-zinc-200 transition-colors disabled:opacity-60"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">{fullName || 'Rider'}</p>
                  <p className="text-xs text-zinc-400 truncate">{actualEmail}</p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAvatar}
                    className="mt-1.5 text-xs font-medium text-[#0EA5E9] hover:underline"
                  >
                    {uploadingAvatar ? 'Uploading photo...' : 'Change profile photo'}
                  </button>
                  {avatarError && (
                    <p className="text-[11px] text-[#EF4444] mt-1">{avatarError}</p>
                  )}
                </div>
              </div>

              {/* Editable Name & Bio */}
              <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-400">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your display name"
                    className="w-full bg-[#18181b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-400">Bio / Rider Note</label>
                  <textarea
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Weekend cruiser, highway pace..."
                    className="w-full bg-[#18181b] border border-white/[0.08] rounded-xl px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30 resize-none"
                  />
                </div>
              </div>

              {/* Vehicle Type & Call-Sign */}
              <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
                  <Car className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Vehicle Type</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {VEHICLE_TYPES.map((vt) => (
                    <button
                      key={vt}
                      type="button"
                      onClick={() => setVehicleType(vt)}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                        vehicleType === vt
                          ? 'bg-white text-black border-white'
                          : 'bg-[#18181b] text-zinc-300 border-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      {vt}
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-400">
                    Vehicle Registration / Call-sign
                  </label>
                  <input
                    type="text"
                    value={callsign}
                    onChange={(e) => setCallsign(e.target.value)}
                    placeholder="e.g. KA-01-RALLY or APEX-1"
                    className="w-full bg-[#18181b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                </div>
              </div>

              {isProfileDirty && (
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={savingProfile}
                  className="w-full min-h-[44px] py-2.5 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-xs font-semibold transition-colors"
                >
                  {savingProfile ? 'Saving Changes...' : 'Save Profile Changes'}
                </button>
              )}
            </div>
          </section>

          {/* Group 2: Security & Password Management */}
          <section className="space-y-2">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 px-1">
              Security &amp; Password
            </h2>
            <form
              onSubmit={handleChangePassword}
              className="bg-[#121215] border border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Lock className="w-4 h-4 text-zinc-400" />
                <span>Change Password</span>
              </div>
              <div className="space-y-2.5">
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current Password"
                  className="w-full bg-[#18181b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New Password (8+ chars, upper, lower, number, symbol)"
                  className="w-full bg-[#18181b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm New Password"
                  className="w-full bg-[#18181b] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                />
              </div>
              {passwordError && <p className="text-xs text-[#EF4444]">{passwordError}</p>}
              <button
                type="submit"
                disabled={savingPassword || (!currentPassword && !newPassword && !confirmPassword)}
                className="w-full min-h-[42px] py-2.5 rounded-xl bg-[#18181b] hover:bg-zinc-800 border border-white/[0.08] text-xs font-semibold text-white disabled:opacity-50 transition-colors"
              >
                {savingPassword ? 'Updating Password...' : 'Update Password'}
              </button>
            </form>
          </section>

          {/* Group 3: Ride & Safety Preferences */}
          <section className="space-y-2">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 px-1">
              Ride Preferences
            </h2>
            <div className="bg-[#121215] border border-white/[0.08] rounded-2xl divide-y divide-white/[0.08]">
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
                    showToast(v ? 'Location sharing enabled' : 'Location sharing paused');
                  }}
                  label="Location Sharing"
                />
              </div>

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

          {/* Group 4: Notifications */}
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

          {/* Group 5: Danger Zone */}
          <section className="space-y-2">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 px-1">
              Danger Zone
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
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl border border-white/[0.08] bg-[#121215] text-xs font-medium text-zinc-400 hover:text-[#EF4444] hover:border-red-500/30 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Account &amp; Data</span>
              </button>
            </div>
          </section>
        </div>

        {showDeleteModal && (
          <ConfirmModal
            icon={Trash2}
            iconColorClass="text-[#EF4444]"
            iconBgClass="bg-red-500/10 border-red-500/30"
            title="Deactivate & Sign Out?"
            description="This leaves any active convoy and clears your local session."
            confirmLabel="Confirm Sign Out"
            confirmClass="bg-[#EF4444] text-white hover:bg-red-500"
            busy={false}
            onCancel={() => setShowDeleteModal(false)}
            onConfirm={handleDeleteAccount}
          />
        )}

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
