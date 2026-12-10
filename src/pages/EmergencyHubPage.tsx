import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  Award,
  Compass,
  Edit3,
  Flame,
  HeartPulse,
  MapPin,
  MessageSquare,
  Phone,
  PhoneCall,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  createEmergencyResource,
  deleteEmergencyResource,
  fetchEmergencyResources,
  fetchOwnerProfiles,
  updateEmergencyResource,
} from '../lib/api';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { UserAvatar } from '../components/UserAvatar';
import type {
  EmergencyResource,
  EmergencyResourceType,
  Profile,
} from '../types/database';

export function EmergencyHubPage({
  onOpenTrust,
}: {
  onOpenTrust?: () => void;
} = {}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [resources, setResources] = useState<EmergencyResource[]>([]);
  const [owners, setOwners] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmergencyResource | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EmergencyResource | null>(null);

  const [form, setForm] = useState({
    resource_type: 'hotline' as EmergencyResourceType,
    title: '',
    contact_number: '',
    location: '',
    description: '',
  });

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [resRows, ownerRows] = await Promise.all([
          fetchEmergencyResources(),
          fetchOwnerProfiles(),
        ]);
        setResources(resRows);
        setOwners(ownerRows);
      } catch (err) {
        if (!silent) {
          showToast(
            err instanceof Error ? err.message : 'Failed to load emergency hub.',
            'error'
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useLiveSync({
    enabled: Boolean(user),
    tables: ['emergency_resources', 'profiles'],
    onSync: () => loadData(true),
  });

  const openCreate = (defaultType: EmergencyResourceType = 'hotline') => {
    setEditing(null);
    setForm({
      resource_type: defaultType,
      title: '',
      contact_number: '',
      location: '',
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (item: EmergencyResource) => {
    setEditing(item);
    setForm({
      resource_type: item.resource_type,
      title: item.title,
      contact_number: item.contact_number ?? '',
      location: item.location ?? '',
      description: item.description,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.description.trim()) {
      showToast('Please enter a title and details.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateEmergencyResource(editing.id, {
          resource_type: form.resource_type,
          title: form.title.trim(),
          contact_number: form.contact_number.trim() || null,
          location: form.location.trim() || null,
          description: form.description.trim(),
        });
        showToast('Emergency entry updated.');
      } else {
        await createEmergencyResource(form);
        showToast('Emergency entry added.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save entry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteEmergencyResource(deleteTarget.id);
      showToast('Emergency entry removed.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove entry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const hotlines = resources.filter((r) => r.resource_type === 'hotline');
  const exits = resources.filter((r) => r.resource_type === 'exit');
  const equipment = resources.filter((r) => r.resource_type === 'equipment');
  const guidance = resources.filter((r) => r.resource_type === 'guidance');

  return (
    <div className="space-y-6">
      {/* Header — Pixel-Matched to Safety & Trust Score */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="min-w-0 max-w-xl">
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            Emergency Information Hub
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            Quick-dial emergency numbers, owner contacts, evacuation exits, safety equipment, and
            crisis protocols.
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-start gap-2.5 sm:items-end">
          <div className="inline-flex rounded-xl border border-[#ECD6D6] bg-white p-1">
            {onOpenTrust ? (
              <button
                type="button"
                onClick={onOpenTrust}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#6B4B4B] transition hover:text-crimson-700"
              >
                <Award className="h-3.5 w-3.5" />
                Trust Score
              </button>
            ) : (
              <Link
                to="/safety-trust"
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#6B4B4B] transition hover:text-crimson-700"
              >
                <Award className="h-3.5 w-3.5" />
                Trust Score
              </Link>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white ${
                isAdmin ? 'bg-crimson-600' : 'bg-[#E11D48]'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Emergency Hub
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="tel:911"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5CFCF] bg-white px-3.5 py-2 text-xs font-bold text-crimson-700 shadow-xs transition hover:bg-crimson-50"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              Call 911
            </a>
            {isAdmin && (
              <button
                type="button"
                onClick={() => openCreate('hotline')}
                className="inline-flex items-center gap-2 rounded-xl bg-crimson-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-crimson-700"
              >
                <Plus className="h-4 w-4" />
                Add Emergency Resource
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Matching Safety Hero Card */}
      <section
        className={`relative flex min-h-[196px] items-center overflow-hidden rounded-2xl p-6 text-white shadow-lg shadow-crimson-950/20 sm:p-8 ${
          isAdmin
            ? 'bg-gradient-to-br from-[#7F1D1D] via-[#6B0F1A] to-[#3B060D]'
            : 'bg-gradient-to-br from-[#E11D48] via-[#BE123C] to-[#881337]'
        }`}
      >
        <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="flex items-center gap-6 lg:col-span-5">
            <div className="flex h-32 w-32 shrink-0 flex-col items-center justify-center rounded-full border-[10px] border-white/15 bg-black/15">
              <ShieldAlert className="h-10 w-10 text-rose-200" />
              <span className="mt-1 text-[10px] font-bold tracking-wider text-rose-200 uppercase">
                24/7 SOS
              </span>
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-100 ring-1 ring-white/20">
                <PhoneCall className="h-3.5 w-3.5" />
                24/7 Resident Safety Directory
              </span>
              <h2 className="mt-2.5 font-display text-xl font-extrabold">
                MoraStay Residence
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-rose-100/85">
                Verified local hotlines, building exits, fire safety gear, and step-by-step
                evacuation procedures.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7">
            <div className="rounded-xl bg-black/25 p-4 ring-1 ring-white/10">
              <p className="text-[11px] font-bold tracking-wide text-rose-200 uppercase">
                Emergency Hotlines
              </p>
              <p className="mt-1.5 font-display text-2xl font-extrabold">{hotlines.length}</p>
              <p className="mt-1 text-xs text-rose-100/80">
                Verified tap-to-call numbers
              </p>
            </div>
            <div className="rounded-xl bg-black/25 p-4 ring-1 ring-white/10">
              <p className="text-[11px] font-bold tracking-wide text-rose-200 uppercase">
                Exits & Gear
              </p>
              <p className="mt-1.5 font-display text-2xl font-extrabold">
                {exits.length + equipment.length}
              </p>
              <p className="mt-1 text-xs text-rose-100/80">
                {exits.length} exits • {equipment.length} equipment points
              </p>
            </div>
            <div className="rounded-xl bg-black/25 p-4 ring-1 ring-white/10">
              <p className="text-[11px] font-bold tracking-wide text-rose-200 uppercase">
                Crisis Protocols
              </p>
              <p className="mt-1.5 font-display text-2xl font-extrabold">{guidance.length}</p>
              <p className="mt-1 text-xs text-rose-100/80">
                Fire, earthquake & typhoon guides
              </p>
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-40 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : (
        <>
          {/* Section 1: Owner / Caretaker Contacts + Emergency Hotlines */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Emergency Hotlines */}
            <section className="space-y-3 rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs lg:col-span-7">
              <div className="flex items-center justify-between border-b border-[#F4E6E6] pb-3">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#1F1212]">
                  <PhoneCall className="h-5 w-5 text-crimson-600" />
                  Emergency Hotlines
                </h2>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openCreate('hotline')}
                    className="text-xs font-bold text-crimson-700 hover:underline"
                  >
                    + Add Hotline
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {hotlines.map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-col justify-between rounded-xl border border-crimson-200 bg-crimson-50/50 p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-display text-sm font-bold text-[#1F1212]">
                          {h.title}
                        </p>
                        {isAdmin && (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(h)}
                              className="rounded p-1 text-[#5C3D3D] hover:bg-white"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(h)}
                              className="rounded p-1 text-crimson-700 hover:bg-white"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      {h.location && (
                        <p className="mt-0.5 text-[11px] font-medium text-[#7C5A5A]">
                          {h.location}
                        </p>
                      )}
                      <p className="mt-1.5 text-xs text-[#5C3D3D]">{h.description}</p>
                    </div>

                    {h.contact_number && (
                      <a
                        href={`tel:${h.contact_number}`}
                        className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-crimson-600 px-3 py-1.5 font-display text-xs font-extrabold text-white transition hover:bg-crimson-700"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        {h.contact_number}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Owner & Caretaker Contacts */}
            <section className="space-y-3 rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs lg:col-span-5">
              <div className="flex items-center justify-between border-b border-[#F4E6E6] pb-3">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#1F1212]">
                  <HeartPulse className="h-5 w-5 text-crimson-600" />
                  Owner & Caretaker Contact
                </h2>
                <Link
                  to="/owner"
                  className="text-xs font-bold text-crimson-700 hover:underline"
                >
                  Full Profile
                </Link>
              </div>

              <div className="space-y-3">
                {owners.map((owner) => (
                  <div
                    key={owner.id}
                    className="rounded-xl border border-[#F0DADA] bg-[#FCF8F8] p-4"
                  >
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        name={owner.full_name}
                        avatarUrl={owner.avatar_url}
                        role="admin"
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold text-[#1F1212]">
                          {owner.full_name}
                        </p>
                        <p className="truncate text-xs text-[#6B4B4B]">
                          {owner.occupation_or_school || 'Property Owner / Caretaker'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 space-y-1.5 text-xs text-[#4A2C2C]">
                      {owner.phone && (
                        <p className="flex items-center gap-2 font-semibold">
                          <Phone className="h-3.5 w-3.5 text-crimson-600" />
                          <a href={`tel:${owner.phone}`} className="hover:underline">
                            {owner.phone}
                          </a>
                        </p>
                      )}
                      {owner.home_address && (
                        <p className="flex items-center gap-2">
                          <MapPin className="h-3.5 w-3.5 text-crimson-600" />
                          {owner.home_address}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex gap-2">
                      {owner.phone && (
                        <a
                          href={`tel:${owner.phone}`}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-crimson-700"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          Call Owner
                        </a>
                      )}
                      {!isAdmin && (
                        <Link
                          to="/messages"
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-crimson-300 bg-white px-3 py-1.5 text-xs font-bold text-crimson-800 hover:bg-crimson-50"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          Message
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Section 2: Emergency Exits & Safety Equipment */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Emergency Exits & Assembly Points */}
            <section className="space-y-3 rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#F4E6E6] pb-3">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#1F1212]">
                  <Compass className="h-5 w-5 text-emerald-600" />
                  Emergency Exits & Assembly Points
                </h2>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openCreate('exit')}
                    className="text-xs font-bold text-crimson-700 hover:underline"
                  >
                    + Add Exit
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {exits.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-bold text-[#1F1212]">
                          {item.title}
                        </p>
                        {item.location && (
                          <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-emerald-800">
                            <MapPin className="h-3.5 w-3.5" />
                            {item.location}
                          </p>
                        )}
                      </div>
                      {isAdmin && (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="rounded p-1 text-[#5C3D3D] hover:bg-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="rounded p-1 text-crimson-700 hover:bg-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#4F3535]">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Available Emergency Equipment */}
            <section className="space-y-3 rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-[#F4E6E6] pb-3">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#1F1212]">
                  <Flame className="h-5 w-5 text-crimson-600" />
                  Available Emergency Equipment
                </h2>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openCreate('equipment')}
                    className="text-xs font-bold text-crimson-700 hover:underline"
                  >
                    + Add Equipment
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {equipment.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#F0DADA] bg-[#FCF8F8] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-bold text-[#1F1212]">
                          {item.title}
                        </p>
                        {item.location && (
                          <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-crimson-700">
                            <MapPin className="h-3.5 w-3.5" />
                            {item.location}
                          </p>
                        )}
                      </div>
                      {isAdmin && (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="rounded p-1 text-[#5C3D3D] hover:bg-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="rounded p-1 text-crimson-700 hover:bg-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#4F3535]">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Section 3: Evacuation & Crisis Guidance */}
          <section className="space-y-4 rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-[#F4E6E6] pb-3">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#1F1212]">
                <AlertOctagon className="h-5 w-5 text-crimson-600" />
                Evacuation & Emergency Guidance
              </h2>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => openCreate('guidance')}
                  className="text-xs font-bold text-crimson-700 hover:underline"
                >
                  + Add Protocol
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {guidance.map((g) => (
                <article
                  key={g.id}
                  className="flex flex-col justify-between rounded-xl border border-[#F0DADA] bg-[#FCF9F9] p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-sm font-extrabold text-crimson-800">
                        {g.title}
                      </h3>
                      {isAdmin && (
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(g)}
                            className="rounded p-1 text-[#5C3D3D] hover:bg-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(g)}
                            className="rounded p-1 text-crimson-700 hover:bg-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-[#4F3535]">
                      {g.description}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}

      {/* Admin Add / Edit Emergency Resource Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Emergency Resource' : 'Add Emergency Information'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Type</label>
            <select
              value={form.resource_type}
              onChange={(e) =>
                setForm({
                  ...form,
                  resource_type: e.target.value as EmergencyResourceType,
                })
              }
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
            >
              <option value="hotline">Emergency Hotline</option>
              <option value="exit">Emergency Exit / Assembly Point</option>
              <option value="equipment">Emergency Equipment</option>
              <option value="guidance">Evacuation Guidance</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Title *</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Red Cross Ambulance or Floor 2 Fire Extinguisher"
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Phone / Hotline (Optional)
              </label>
              <input
                type="text"
                value={form.contact_number}
                onChange={(e) => setForm({ ...form, contact_number: e.target.value })}
                placeholder="e.g., 143 or (02) 8555-0199"
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Location / Floor
              </label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="e.g., Ground Floor Lobby"
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Details / Step-by-Step Instructions *
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Entry'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Remove Emergency Resource?"
        message={`Delete "${deleteTarget?.title}" from the Emergency Information Hub?`}
      />
    </div>
  );
}
