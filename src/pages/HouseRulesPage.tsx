import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpenCheck,
  CheckCheck,
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  Trash2,
  Users,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  acknowledgeAllHouseRules,
  acknowledgeHouseRule,
  createHouseRule,
  deleteHouseRule,
  deleteQuietNudge,
  fetchHouseRules,
  fetchQuietNudges,
  sendQuietNudge,
  updateHouseRule,
  updateQuietNudgeStatus,
} from '../lib/api';
import { formatDate } from '../lib/format';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import type { HouseRule, QuietNudge, RuleCategory } from '../types/database';

const CATEGORIES: Array<{ value: RuleCategory; label: string }> = [
  { value: 'curfew', label: 'Curfew' },
  { value: 'visitors', label: 'Visitors' },
  { value: 'noise', label: 'Noise & Quiet Hours' },
  { value: 'cleanliness', label: 'Cleanliness' },
  { value: 'payments', label: 'Payments' },
  { value: 'safety', label: 'Safety' },
  { value: 'general', label: 'General' },
];

export function HouseRulesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [rules, setRules] = useState<HouseRule[]>([]);
  const [nudges, setNudges] = useState<QuietNudge[]>([]);
  const [nudgeModalOpen, setNudgeModalOpen] = useState(false);
  const [nudgeFloor, setNudgeFloor] = useState<number>(1);
  const [nudgeReason, setNudgeReason] = useState('Loud music or TV during quiet hours');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  // Admin Create/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<HouseRule | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HouseRule | null>(null);

  const [form, setForm] = useState({
    category: 'curfew' as RuleCategory,
    title: '',
    description: '',
    is_mandatory: true,
    effective_date: new Date().toISOString().slice(0, 10),
  });

  const loadRules = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const [rows, nudgeRows] = await Promise.all([
          fetchHouseRules(user),
          fetchQuietNudges(),
        ]);
        setRules(rows);
        setNudges(nudgeRows);
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load house rules.', 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, showToast]
  );

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  useLiveSync({
    enabled: Boolean(user),
    tables: ['house_rules', 'rule_acknowledgements', 'quiet_nudges'],
    onSync: () => loadRules(true),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      category: 'general',
      title: '',
      description: '',
      is_mandatory: true,
      effective_date: new Date().toISOString().slice(0, 10),
    });
    setModalOpen(true);
  };

  const openEdit = (rule: HouseRule) => {
    setEditing(rule);
    setForm({
      category: rule.category,
      title: rule.title,
      description: rule.description,
      is_mandatory: rule.is_mandatory,
      effective_date: rule.effective_date,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.title.trim().length < 3 || form.description.trim().length < 5) {
      showToast('Enter a clear policy title and description.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateHouseRule(editing.id, form);
        showToast('House rule updated.');
      } else {
        await createHouseRule(form);
        showToast('New house rule published.');
      }
      setModalOpen(false);
      await loadRules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save rule.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteHouseRule(deleteTarget.id);
      showToast('House rule removed.');
      setDeleteTarget(null);
      await loadRules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete rule.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAcknowledgeOne = async (rule: HouseRule) => {
    if (!user) return;
    try {
      await acknowledgeHouseRule(rule.id, user.id);
      showToast(`Acknowledged "${rule.title}".`);
      window.dispatchEvent(new CustomEvent('crimsonstay:alerts-updated'));
      await loadRules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not acknowledge rule.', 'error');
    }
  };

  const handleAcknowledgeAll = async () => {
    if (!user) return;
    const unreadIds = rules.filter((r) => !r.acknowledged_by_me).map((r) => r.id);
    if (unreadIds.length === 0) return;
    setSaving(true);
    try {
      await acknowledgeAllHouseRules(unreadIds, user.id);
      showToast('You have acknowledged all boarding house rules and policies!');
      window.dispatchEvent(new CustomEvent('crimsonstay:alerts-updated'));
      await loadRules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not acknowledge rules.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSendQuietNudge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await sendQuietNudge({
        floor: nudgeFloor,
        reason: nudgeReason,
        submitted_by: user.id,
      });
      showToast(`Anonymous quiet-hours nudge posted for Floor ${nudgeFloor}.`);
      setNudgeModalOpen(false);
      await loadRules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send quiet nudge.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResolveNudge = async (id: string) => {
    try {
      await updateQuietNudgeStatus(id, 'addressed');
      showToast('Quiet-hours nudge marked addressed.');
      await loadRules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update nudge.', 'error');
    }
  };

  const handleDeleteNudge = async (id: string) => {
    try {
      await deleteQuietNudge(id);
      showToast('Quiet-hours log removed.');
      await loadRules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete log.', 'error');
    }
  };

  const activeNudges = nudges.filter((n) => n.status === 'active');

  const totalRules = rules.length;
  const myAckCount = rules.filter((r) => r.acknowledged_by_me).length;
  const ackPercent = totalRules > 0 ? Math.round((myAckCount / totalRules) * 100) : 100;

  const filtered = rules.filter((r) => {
    if (catFilter !== 'all' && r.category !== catFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            Digital House Rules & Policies
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            Official curfew, visitor, cleanliness, noise, payment, and safety guidelines for all
            MoraStay residents.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
          <button
            type="button"
            onClick={() => setNudgeModalOpen(true)}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-[#E5CFCF] bg-white px-4 py-2.5 text-sm font-semibold text-crimson-700 shadow-xs transition hover:bg-crimson-50"
          >
            <VolumeX className="h-4 w-4 shrink-0" />
            {isAdmin
              ? `Quiet Nudges (${activeNudges.length})`
              : 'Silent Quiet Nudge'}
          </button>

          {isAdmin ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-crimson-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-crimson-700"
            >
              <Plus className="h-4 w-4 shrink-0" />
              Add House Rule
            </button>
          ) : (
            myAckCount < totalRules && (
              <button
                type="button"
                disabled={saving}
                onClick={handleAcknowledgeAll}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCheck className="h-4 w-4 shrink-0" />
                Acknowledge All ({totalRules - myAckCount} left)
              </button>
            )
          )}
        </div>
      </div>

      {/* Active Silent Quiet Hours Reminder Strip */}
      {activeNudges.length > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-5 py-3.5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <VolumeX className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-extrabold tracking-wide text-amber-900 uppercase">
                Polite Quiet Hours Reminder • Floor {activeNudges[0].floor}
              </p>
              <p className="text-xs text-amber-900/85">
                {activeNudges[0].reason} — kindly keep hallway and room noise low.
              </p>
            </div>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleResolveNudge(activeNudges[0].id)}
              className="shrink-0 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-amber-800"
            >
              Mark Addressed
            </button>
          )}
        </div>
      )}

      {/* Tenant Acknowledgement Progress Banner */}
      {!isAdmin && totalRules > 0 && (
        <section className="rounded-2xl border border-crimson-200 bg-gradient-to-r from-crimson-50 via-white to-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <BookOpenCheck className="h-5 w-5 text-crimson-700" />
              <div>
                <p className="font-display text-sm font-bold text-[#1F1212]">
                  Resident Policy Acknowledgement
                </p>
                <p className="text-xs text-[#6B4B4B]">
                  {myAckCount === totalRules
                    ? 'Thank you! You have read and acknowledged all boarding house guidelines.'
                    : `You have acknowledged ${myAckCount} of ${totalRules} policies.`}
                </p>
              </div>
            </div>
            <span className="font-display text-lg font-extrabold text-crimson-700">
              {ackPercent}%
            </span>
          </div>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-crimson-100">
            <div
              style={{ width: `${ackPercent}%` }}
              className={`h-full rounded-full transition-all ${
                ackPercent === 100 ? 'bg-emerald-500' : 'bg-crimson-600'
              }`}
            />
          </div>
        </section>
      )}

      {/* Search & Category Filter */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#EFE0E0] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-7">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search curfew, visitors, quiet hours, payments..."
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] py-2 pl-10 pr-3 text-sm outline-none focus:border-crimson-600 focus:bg-white"
          />
        </div>
        <div className="sm:col-span-5">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label="Filter rules by category"
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-2 text-sm text-[#2E1A1A] outline-none focus:border-crimson-600 focus:bg-white"
          >
            <option value="all">All Policy Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Rules List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFC4C4] bg-white p-12 text-center">
          <p className="font-display text-base font-bold text-[#1F1212]">
            No house rules match your filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filtered.map((rule, idx) => (
            <article
              key={rule.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs sm:flex-row sm:items-start"
            >
              <div className="flex items-start gap-3.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-crimson-50 font-display text-sm font-extrabold text-crimson-700">
                  {idx + 1}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={rule.category} />
                    {rule.is_mandatory && (
                      <span className="rounded-full bg-crimson-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                        Mandatory
                      </span>
                    )}
                    <span className="text-[11px] text-[#856262]">
                      Effective {formatDate(rule.effective_date)}
                    </span>
                  </div>
                  <h2 className="mt-1.5 font-display text-base font-bold text-[#1F1212]">
                    {rule.title}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-[#5C3D3D]">
                    {rule.description}
                  </p>
                </div>
              </div>

              {/* Right Actions */}
              <div className="flex shrink-0 items-center gap-2 self-end sm:self-start">
                {isAdmin ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                      <Users className="h-3.5 w-3.5" />
                      {rule.acknowledged_count ?? 0} signed
                    </span>
                    <button
                      type="button"
                      onClick={() => openEdit(rule)}
                      className="rounded-lg border border-[#E8D2D2] p-1.5 text-[#5C3D3D] hover:bg-crimson-50 hover:text-crimson-700"
                      title="Edit rule"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(rule)}
                      className="rounded-lg border border-[#E8D2D2] p-1.5 text-crimson-700 hover:bg-crimson-600 hover:text-white"
                      title="Delete rule"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                ) : rule.acknowledged_by_me ? (
                  <div className="text-right">
                    <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                      <CheckCircle2 className="h-4 w-4" />
                      Acknowledged
                    </span>
                    {rule.acknowledged_at && (
                      <p className="mt-1 text-[10px] text-[#856262]">
                        {formatDate(rule.acknowledged_at)}
                      </p>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleAcknowledgeOne(rule)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-crimson-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-crimson-700"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    I Have Read & Agree
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Admin Add / Edit Rule Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit House Rule' : 'Add Digital House Rule'}
        subtitle="Visible to all boarding house tenants for digital acknowledgement"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Category</label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as RuleCategory })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Effective Date
              </label>
              <input
                type="date"
                value={form.effective_date}
                onChange={(e) => setForm({ ...form, effective_date: e.target.value })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Policy Title *
            </label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Curfew & Gate Lock Policy"
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Policy Details *
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Clearly state guidelines, schedules, and expectations..."
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            />
          </div>

          <label className="flex items-center gap-2 text-sm font-medium text-[#3D2222]">
            <input
              type="checkbox"
              checked={form.is_mandatory}
              onChange={(e) => setForm({ ...form, is_mandatory: e.target.checked })}
              className="h-4 w-4 accent-crimson-600"
            />
            Require tenant acknowledgement
          </label>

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
              {saving ? 'Saving...' : editing ? 'Save Rule' : 'Publish Rule'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Silent Quiet Hours Nudge Modal */}
      <Modal
        open={nudgeModalOpen}
        onClose={() => setNudgeModalOpen(false)}
        title="Silent Quiet Hours Nudge"
        subtitle={
          isAdmin
            ? 'Review polite floor noise reminders and mark them addressed'
            : 'Send a polite, anonymous quiet-hours reminder to a floor without confrontation'
        }
      >
        {isAdmin ? (
          <div className="space-y-3">
            {nudges.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#7C5A5A]">
                No quiet-hours nudges logged.
              </p>
            ) : (
              nudges.map((n) => (
                <div
                  key={n.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] p-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-crimson-100 px-2 py-0.5 text-[10px] font-bold text-crimson-800 uppercase">
                        Floor {n.floor}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          n.status === 'active'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {n.status}
                      </span>
                      <span className="text-[11px] text-[#856262]">
                        {formatDate(n.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-[#1F1212]">{n.reason}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {n.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => handleResolveNudge(n.id)}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        Mark Addressed
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteNudge(n.id)}
                      className="rounded-lg p-1.5 text-crimson-700 hover:bg-crimson-50"
                      title="Delete log"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <form onSubmit={handleSendQuietNudge} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
                Which Floor?
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[1, 2, 3].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setNudgeFloor(f)}
                    className={`rounded-xl py-2 text-xs font-bold transition ${
                      nudgeFloor === f
                        ? 'bg-crimson-600 text-white'
                        : 'border border-[#E5CFCF] bg-[#FCF9F9] text-[#5C3D3D] hover:bg-crimson-50'
                    }`}
                  >
                    Floor {f}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
                Reason
              </label>
              <select
                value={nudgeReason}
                onChange={(e) => setNudgeReason(e.target.value)}
                className="w-full rounded-xl border border-[#E5CFCF] bg-white px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="Loud music or TV during quiet hours">
                  Loud music or TV during quiet hours
                </option>
                <option value="Loud hallway talking during quiet study hours">
                  Loud hallway talking during quiet study hours
                </option>
                <option value="Late-night calls or gaming noise">
                  Late-night calls or gaming noise
                </option>
                <option value="General quiet hours reminder (10 PM – 6 AM)">
                  General quiet hours reminder (10 PM – 6 AM)
                </option>
              </select>
            </div>

            <p className="rounded-xl bg-crimson-50/70 px-3.5 py-2.5 text-xs text-crimson-900">
              Your name is never shown to other tenants — this posts a polite reminder for the
              selected floor and notifies the owner.
            </p>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setNudgeModalOpen(false)}
                className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
              >
                {saving ? 'Sending...' : 'Send Anonymous Nudge'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete House Rule?"
        message={`Remove "${deleteTarget?.title}" and its tenant acknowledgement records?`}
      />
    </div>
  );
}
