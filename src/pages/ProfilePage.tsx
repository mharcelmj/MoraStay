import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Calendar,
  Camera,
  Eye,
  HeartPulse,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  Save,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { changeOwnPassword, updateOwnProfile } from '../lib/api';
import { formatDate } from '../lib/format';
import { StatusBadge } from '../components/StatusBadge';
import { UserAvatar } from '../components/UserAvatar';

/** Center-crops and compresses an uploaded image to a crisp 256x256 JPEG data URL */
function compressAvatarImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error('Image must be smaller than 8 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unable to process selected image.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas not supported.'));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export function ProfilePage() {
  const { user, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Prefer not to say' | ''>('');
  const [occupationOrSchool, setOccupationOrSchool] = useState('');
  const [homeAddress, setHomeAddress] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [emergencyRelation, setEmergencyRelation] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (user) {
      setAvatarUrl(user.avatar_url ?? null);
      setFullName(user.full_name);
      setPhone(user.phone ?? '');
      setBio(user.bio ?? '');
      setDateOfBirth(user.date_of_birth ?? '');
      setGender(user.gender ?? '');
      setOccupationOrSchool(user.occupation_or_school ?? '');
      setHomeAddress(user.home_address ?? '');
      setEmergencyName(user.emergency_contact_name ?? '');
      setEmergencyPhone(user.emergency_contact_phone ?? '');
      setEmergencyRelation(user.emergency_contact_relation ?? '');
    }
  }, [user]);

  if (!user) return null;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressAvatarImage(file);
      setAvatarUrl(compressed);
      await updateOwnProfile(user.id, {
        full_name: fullName || user.full_name,
        phone,
        avatar_url: compressed,
        bio,
        date_of_birth: dateOfBirth,
        gender,
        occupation_or_school: occupationOrSchool,
        home_address: homeAddress,
        emergency_contact_name: emergencyName,
        emergency_contact_phone: emergencyPhone,
        emergency_contact_relation: emergencyRelation,
      });
      await refreshProfile();
      showToast('Profile picture updated!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload photo.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarUrl(null);
    try {
      await updateOwnProfile(user.id, {
        full_name: fullName || user.full_name,
        phone,
        avatar_url: null,
        bio,
        date_of_birth: dateOfBirth,
        gender,
        occupation_or_school: occupationOrSchool,
        home_address: homeAddress,
        emergency_contact_name: emergencyName,
        emergency_contact_phone: emergencyPhone,
        emergency_contact_relation: emergencyRelation,
      });
      await refreshProfile();
      showToast('Profile picture removed.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove photo.', 'error');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      showToast('Full name must be at least 2 characters.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await updateOwnProfile(user.id, {
        full_name: fullName,
        phone,
        avatar_url: avatarUrl,
        bio,
        date_of_birth: dateOfBirth,
        gender,
        occupation_or_school: occupationOrSchool,
        home_address: homeAddress,
        emergency_contact_name: emergencyName,
        emergency_contact_phone: emergencyPhone,
        emergency_contact_relation: emergencyRelation,
      });
      await refreshProfile();
      showToast('Profile saved successfully.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showToast('New password must be at least 6 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('New password and confirmation do not match.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await changeOwnPassword({
        email: user.email,
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated successfully.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update password.', 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            My Profile & Account Settings
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            Customize your profile photo, personal details, emergency contact, and security
            settings.
          </p>
        </div>
        {user.role === 'admin' && (
          <Link
            to="/owner"
            className="inline-flex items-center gap-2 self-start rounded-xl border border-crimson-300 bg-crimson-50 px-3.5 py-2 text-xs font-bold text-crimson-800 transition hover:bg-crimson-600 hover:text-white sm:self-auto"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview Public Owner Profile
          </Link>
        )}
      </div>

      {/* Hero Profile Banner with Picture Upload */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#8B111C] via-[#A61B29] to-[#6B0F1A] p-6 text-white shadow-md shadow-crimson-950/15">
        <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="relative">
              <UserAvatar
                name={fullName || user.full_name}
                avatarUrl={avatarUrl}
                role={user.role}
                size="xl"
                className="bg-white/15 text-white ring-2 ring-white/30"
              />
              <button
                type="button"
                data-hero-cta="light"
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-white text-crimson-700 shadow-md transition hover:bg-rose-50"
                title="Upload profile picture"
                aria-label="Upload profile picture"
              >
                <Camera className="h-4 w-4" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-xl font-extrabold">
                  {fullName || user.full_name}
                </h2>
                <StatusBadge value={user.role} />
              </div>
              {bio && (
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-rose-100/90">
                  {bio}
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-rose-100/85">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" />
                  {user.email}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  Joined {formatDate(user.created_at)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-hero-cta="light"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#7F1D1D] shadow-xs transition hover:bg-rose-50"
            >
              <Camera className="h-3.5 w-3.5" />
              {avatarUrl ? 'Change Photo' : 'Upload Photo'}
            </button>
            {avatarUrl && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Complete Profile Form */}
        <form
          onSubmit={handleSaveProfile}
          className="space-y-6 rounded-2xl border border-[#EFE0E0] bg-white p-6 shadow-xs lg:col-span-7"
        >
          {/* Section 1: Personal Details */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-[#F4E6E6] pb-2.5">
              <User className="h-4 w-4 text-crimson-600" />
              <h3 className="font-display text-base font-bold text-[#1F1212]">
                Personal Information
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-name"
                  className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
                >
                  Full Name *
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3.5 py-2.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="profile-phone"
                  className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
                >
                  Phone Number
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
                  <input
                    id="profile-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+63 917 000 0000"
                    className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] py-2.5 pl-10 pr-3.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-dob"
                  className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
                >
                  Date of Birth
                </label>
                <input
                  id="profile-dob"
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3.5 py-2.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-gender"
                  className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
                >
                  Gender
                </label>
                <select
                  id="profile-gender"
                  value={gender}
                  onChange={(e) =>
                    setGender(
                      e.target.value as 'Male' | 'Female' | 'Prefer not to say' | ''
                    )
                  }
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3.5 py-2.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white"
                >
                  <option value="">Select gender...</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-bio"
                className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
              >
                About Me / Bio
              </label>
              <textarea
                id="profile-bio"
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell your landlord or fellow residents a little about yourself..."
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3.5 py-2.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
              />
            </div>
          </div>

          {/* Section 2: School / Occupation & Permanent Address */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-[#F4E6E6] pb-2.5">
              <Briefcase className="h-4 w-4 text-crimson-600" />
              <h3 className="font-display text-base font-bold text-[#1F1212]">
                School / Occupation & Home Address
              </h3>
            </div>

            <div>
              <label
                htmlFor="profile-occupation"
                className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
              >
                School & Course / Occupation
              </label>
              <input
                id="profile-occupation"
                type="text"
                value={occupationOrSchool}
                onChange={(e) => setOccupationOrSchool(e.target.value)}
                placeholder="e.g., BS Computer Science — State University or Software Engineer"
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3.5 py-2.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="profile-address"
                className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
              >
                Permanent Home Address
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#9B7373]" />
                <input
                  id="profile-address"
                  type="text"
                  value={homeAddress}
                  onChange={(e) => setHomeAddress(e.target.value)}
                  placeholder="Street, Barangay, City / Province"
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] py-2.5 pl-10 pr-3.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Emergency Contact */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-[#F4E6E6] pb-2.5">
              <HeartPulse className="h-4 w-4 text-crimson-600" />
              <h3 className="font-display text-base font-bold text-[#1F1212]">
                Emergency Contact
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="emg-name"
                  className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
                >
                  Contact Name
                </label>
                <input
                  id="emg-name"
                  type="text"
                  value={emergencyName}
                  onChange={(e) => setEmergencyName(e.target.value)}
                  placeholder="Parent / Guardian"
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3 py-2.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="emg-relation"
                  className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
                >
                  Relationship
                </label>
                <input
                  id="emg-relation"
                  type="text"
                  value={emergencyRelation}
                  onChange={(e) => setEmergencyRelation(e.target.value)}
                  placeholder="e.g., Mother, Spouse"
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3 py-2.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white"
                />
              </div>
              <div>
                <label
                  htmlFor="emg-phone"
                  className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
                >
                  Emergency Phone
                </label>
                <input
                  id="emg-phone"
                  type="tel"
                  value={emergencyPhone}
                  onChange={(e) => setEmergencyPhone(e.target.value)}
                  placeholder="+63 9XX XXX XXXX"
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3 py-2.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end border-t border-[#F4E6E6] pt-4">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 rounded-xl bg-crimson-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-crimson-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {savingProfile ? 'Saving Profile...' : 'Save All Profile Changes'}
            </button>
          </div>
        </form>

        {/* Right: Account Overview & Change Password */}
        <div className="space-y-6 lg:col-span-5">
          {/* Account Info Card */}
          <div className="space-y-3 rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2 border-b border-[#F4E6E6] pb-2.5">
              <ShieldCheck className="h-4 w-4 text-crimson-600" />
              <h3 className="font-display text-sm font-bold text-[#1F1212]">
                Account Identity
              </h3>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-[#7C5A5A] uppercase">
                Login Email
              </p>
              <p className="mt-0.5 break-all text-sm font-semibold text-[#1F1212]">
                {user.email}
              </p>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-crimson-50/70 px-3 py-2 text-xs">
              <span className="font-semibold text-[#5C3D3D]">Role</span>
              <StatusBadge value={user.role} />
            </div>
          </div>

          {/* Security / Change Password Form */}
          <form
            onSubmit={handleChangePassword}
            className="space-y-4 rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs"
          >
            <div className="flex items-center gap-2 border-b border-[#F4E6E6] pb-2.5">
              <KeyRound className="h-4 w-4 text-crimson-600" />
              <h3 className="font-display text-sm font-bold text-[#1F1212]">
                Change Password
              </h3>
            </div>

            <div>
              <label
                htmlFor="current-password"
                className="mb-1 block text-xs font-semibold text-[#5C3D3D]"
              >
                Current Password *
              </label>
              <input
                id="current-password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3 py-2 text-sm outline-none focus:border-crimson-600 focus:bg-white"
                required
              />
            </div>

            <div>
              <label
                htmlFor="new-password"
                className="mb-1 block text-xs font-semibold text-[#5C3D3D]"
              >
                New Password *
              </label>
              <input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min. 6 characters"
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3 py-2 text-sm outline-none focus:border-crimson-600 focus:bg-white"
                required
              />
            </div>

            <div>
              <label
                htmlFor="confirm-new-password"
                className="mb-1 block text-xs font-semibold text-[#5C3D3D]"
              >
                Confirm New Password *
              </label>
              <input
                id="confirm-new-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3 py-2 text-sm outline-none focus:border-crimson-600 focus:bg-white"
                required
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-crimson-300 bg-crimson-50 px-4 py-2 text-sm font-bold text-crimson-800 transition hover:bg-crimson-600 hover:text-white disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" />
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
