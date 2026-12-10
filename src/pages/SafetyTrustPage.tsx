import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  Circle,
  MessageSquarePlus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  createSafetyChecklistItem,
  createTenantReview,
  deleteSafetyChecklistItem,
  deleteTenantReview,
  fetchBoardingHouseTrustScore,
  fetchRoomsWithUtilities,
  fetchSafetyChecklist,
  fetchTenantReviews,
  updateSafetyChecklistItem,
} from '../lib/api';
import { formatDate } from '../lib/format';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import type {
  BoardingHouseTrustScore,
  RoomWithUtilities,
  SafetyCategory,
  SafetyChecklistItem,
  TenantReview,
} from '../types/database';

export function SafetyTrustPage({
  onOpenEmergency,
}: {
  onOpenEmergency?: () => void;
} = {}) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [score, setScore] = useState<BoardingHouseTrustScore | null>(null);
  const [checklist, setChecklist] = useState<SafetyChecklistItem[]>([]);
  const [reviews, setReviews] = useState<TenantReview[]>([]);
  const [rooms, setRooms] = useState<RoomWithUtilities[]>([]);
  const [loading, setLoading] = useState(true);

  const [catFilter, setCatFilter] = useState('all');

  // Admin: Add safety item modal
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [safetyForm, setSafetyForm] = useState({
    category: 'fire_safety' as SafetyCategory,
    title: '',
    description: '',
    weight: 10,
    is_verified: true,
  });

  // Tenant: Submit review modal
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewForm, setReviewForm] = useState({
    room_id: '',
    safety_rating: 5,
    cleanliness_rating: 5,
    landlord_responsiveness: 5,
    comment: '',
  });

  const [saving, setSaving] = useState(false);
  const [deleteSafetyTarget, setDeleteSafetyTarget] = useState<SafetyChecklistItem | null>(null);
  const [deleteReviewTarget, setDeleteReviewTarget] = useState<TenantReview | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [scoreData, items, revRows, roomRows] = await Promise.all([
          fetchBoardingHouseTrustScore(),
          fetchSafetyChecklist(),
          fetchTenantReviews(),
          fetchRoomsWithUtilities(),
        ]);
        setScore(scoreData);
        setChecklist(items);
        setReviews(revRows);
        setRooms(roomRows);
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load safety score.', 'error');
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
    tables: [
      'safety_checklist_items',
      'tenant_reviews',
      'room_inspections',
      'maintenance_tickets',
      'rooms',
    ],
    onSync: () => loadData(true),
  });

  const handleToggleVerified = async (item: SafetyChecklistItem) => {
    if (!isAdmin) return;
    try {
      await updateSafetyChecklistItem(item.id, { is_verified: !item.is_verified });
      showToast(
        !item.is_verified
          ? `"${item.title}" marked as verified.`
          : `"${item.title}" marked as pending verification.`
      );
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleCreateSafetyItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!safetyForm.title.trim()) return;
    setSaving(true);
    try {
      await createSafetyChecklistItem(safetyForm);
      showToast('Safety audit item added.');
      setSafetyModalOpen(false);
      setSafetyForm({
        category: 'fire_safety',
        title: '',
        description: '',
        weight: 10,
        is_verified: true,
      });
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add safety item.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !reviewForm.room_id || reviewForm.comment.trim().length < 5) {
      showToast('Select a room and write at least a brief comment.', 'error');
      return;
    }
    setSaving(true);
    try {
      await createTenantReview({
        tenant_id: user.id,
        ...reviewForm,
      });
      showToast('Thank you! Your resident trust review has been published.');
      setReviewModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit review.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSafety = async () => {
    if (!deleteSafetyTarget) return;
    setSaving(true);
    try {
      await deleteSafetyChecklistItem(deleteSafetyTarget.id);
      showToast('Safety audit item removed.');
      setDeleteSafetyTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete item.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReview = async () => {
    if (!deleteReviewTarget) return;
    setSaving(true);
    try {
      await deleteTenantReview(deleteReviewTarget.id);
      showToast('Review deleted.');
      setDeleteReviewTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete review.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !score) {
    return (
      <div className="space-y-6">
        <div className="h-44 animate-pulse rounded-2xl bg-crimson-100/60" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-2xl bg-white" />
          <div className="h-72 animate-pulse rounded-2xl bg-white" />
        </div>
      </div>
    );
  }

  const tier =
    score.composite_trust_score >= 85
      ? { label: 'Verified Safe Residence (Gold)', badge: 'bg-emerald-400/20 text-emerald-100' }
      : score.composite_trust_score >= 70
        ? { label: 'Trusted Boarding House (Silver)', badge: 'bg-amber-400/20 text-amber-100' }
        : { label: 'Under Safety Review', badge: 'bg-white/15 text-rose-100' };

  const filteredChecklist =
    catFilter === 'all' ? checklist : checklist.filter((c) => c.category === catFilter);

  const circumference = 2 * Math.PI * 46;
  const strokeOffset =
    circumference - (Math.min(100, Math.max(0, score.composite_trust_score)) / 100) * circumference;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="min-w-0 max-w-xl">
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            Boarding House Safety & Trust Score
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            Transparent 0–100 trust rating calculated from verified safety audits, room
            inspections, and resident reviews.
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-start gap-2.5 sm:items-end">
          <div className="inline-flex rounded-xl border border-[#ECD6D6] bg-white p-1">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white ${
                isAdmin ? 'bg-crimson-600' : 'bg-[#E11D48]'
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              Trust Score
            </span>
            {onOpenEmergency ? (
              <button
                type="button"
                onClick={onOpenEmergency}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#6B4B4B] transition hover:text-crimson-700"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Emergency Hub
              </button>
            ) : (
              <Link
                to="/emergency"
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#6B4B4B] transition hover:text-crimson-700"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Emergency Hub
              </Link>
            )}
          </div>
          {isAdmin ? (
            <button
              type="button"
              onClick={() => setSafetyModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-crimson-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-crimson-700"
            >
              <Plus className="h-4 w-4" />
              Add Safety Audit Item
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setReviewForm({
                  room_id: rooms[0]?.id ?? '',
                  safety_rating: 5,
                  cleanliness_rating: 5,
                  landlord_responsiveness: 5,
                  comment: '',
                });
                setReviewModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-crimson-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-crimson-700"
            >
              <MessageSquarePlus className="h-4 w-4" />
              Write Resident Review
            </button>
          )}
        </div>
      </div>

      {/* Composite Trust Score Hero Card */}
      <section
        className={`relative flex min-h-[196px] items-center overflow-hidden rounded-2xl p-6 text-white shadow-lg shadow-crimson-950/20 sm:p-8 ${
          isAdmin
            ? 'bg-gradient-to-br from-[#7F1D1D] via-[#6B0F1A] to-[#3B060D]'
            : 'bg-gradient-to-br from-[#E11D48] via-[#BE123C] to-[#881337]'
        }`}
      >
        <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12">
          {/* Circular Gauge */}
          <div className="flex items-center gap-6 lg:col-span-5">
            <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
              <svg className="h-32 w-32 -rotate-90" viewBox="0 0 108 108">
                <circle
                  cx="54"
                  cy="54"
                  r="46"
                  fill="none"
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="10"
                />
                <circle
                  cx="54"
                  cy="54"
                  r="46"
                  fill="none"
                  stroke="#FDA4AF"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-3xl font-extrabold leading-none">
                  {score.composite_trust_score}
                </span>
                <span className="mt-0.5 text-[11px] font-semibold text-rose-200">/ 100</span>
              </div>
            </div>

            <div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ring-1 ring-white/20 ${tier.badge}`}
              >
                <Award className="h-3.5 w-3.5" />
                {tier.label}
              </span>
              <h2 className="mt-2.5 font-display text-xl font-extrabold">
                MoraStay Residence
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-rose-100/85">
                Live composite index combining verified safety compliance, digital room
                inspections, repair responsiveness, and resident reviews.
              </p>
            </div>
          </div>

          {/* 3 Transparent Scoring Pillars */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7">
            <div className="rounded-xl bg-black/25 p-4 ring-1 ring-white/10">
              <p className="text-[11px] font-bold tracking-wide text-rose-200 uppercase">
                Safety Audit (40%)
              </p>
              <p className="mt-1.5 font-display text-2xl font-extrabold">
                {score.safety_checklist_pct}%
              </p>
              <p className="mt-1 text-xs text-rose-100/80">
                {score.verified_items_count}/{score.total_items_count} criteria verified
              </p>
            </div>

            <div className="rounded-xl bg-black/25 p-4 ring-1 ring-white/10">
              <p className="text-[11px] font-bold tracking-wide text-rose-200 uppercase">
                Inspections & Upkeep (30%)
              </p>
              <p className="mt-1.5 font-display text-2xl font-extrabold">
                {score.inspection_pass_pct}%
              </p>
              <p className="mt-1 text-xs text-rose-100/80">
                {score.passed_inspections}/{score.total_inspections} passed •{' '}
                {score.resolved_tickets}/{score.total_tickets} repairs done
              </p>
            </div>

            <div className="rounded-xl bg-black/25 p-4 ring-1 ring-white/10">
              <p className="text-[11px] font-bold tracking-wide text-rose-200 uppercase">
                Tenant Trust (30%)
              </p>
              <p className="mt-1.5 font-display text-2xl font-extrabold">
                {score.avg_rating.toFixed(1)} ★
              </p>
              <p className="mt-1 text-xs text-rose-100/80">
                Based on {score.total_reviews} verified resident review(s)
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Two-Column Content: Safety Checklist + Resident Reviews */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Safety & Compliance Audit Checklist */}
        <section className="space-y-4 rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#1F1212]">
                <ShieldCheck className="h-5 w-5 text-crimson-600" />
                Verified Safety & Compliance Checklist
              </h2>
              <p className="text-xs text-[#6B4B4B]">
                {isAdmin
                  ? 'Click any item status to toggle verification and update the live Trust Score.'
                  : 'Audited safety measures protecting boarding house residents.'}
              </p>
            </div>

            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              aria-label="Filter safety checklist by category"
              className="rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-1.5 text-xs font-semibold text-[#2E1A1A] outline-none focus:border-crimson-600"
            >
              <option value="all">All Categories</option>
              <option value="fire_safety">Fire Safety</option>
              <option value="security">Security</option>
              <option value="sanitation">Sanitation</option>
              <option value="structural">Structural</option>
            </select>
          </div>

          <div className="space-y-2.5">
            {filteredChecklist.map((item) => (
              <div
                key={item.id}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                  item.is_verified
                    ? 'border-emerald-200 bg-emerald-50/40'
                    : 'border-[#EFE0E0] bg-[#FCF9F9]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => handleToggleVerified(item)}
                    className={`mt-0.5 shrink-0 ${
                      isAdmin ? 'cursor-pointer hover:scale-105' : 'cursor-default'
                    }`}
                    title={isAdmin ? 'Toggle verified status' : undefined}
                  >
                    {item.is_verified ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Circle className="h-5 w-5 text-[#B48A8A]" />
                    )}
                  </button>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[#1F1212]">{item.title}</p>
                      <StatusBadge value={item.category} />
                      <span className="text-[11px] font-semibold text-crimson-700">
                        +{item.weight} pts
                      </span>
                    </div>
                    {item.description && (
                      <p className="mt-1 text-xs leading-relaxed text-[#5C3D3D]">
                        {item.description}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-[#856262]">
                      {item.is_verified
                        ? `Verified on ${formatDate(item.verified_at)}`
                        : 'Pending verification'}
                    </p>
                  </div>
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setDeleteSafetyTarget(item)}
                    className="rounded-lg border border-[#E8D2D2] p-1.5 text-crimson-700 hover:bg-crimson-600 hover:text-white"
                    title="Remove safety item"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Verified Tenant Reviews */}
        <section className="space-y-4 rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs lg:col-span-5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#1F1212]">
              Resident Trust Reviews ({reviews.length})
            </h2>
            <p className="text-xs text-[#6B4B4B]">
              Avg Safety {score.avg_safety_rating.toFixed(1)} • Cleanliness{' '}
              {score.avg_cleanliness_rating.toFixed(1)} • Responsiveness{' '}
              {score.avg_responsiveness_rating.toFixed(1)}
            </p>
          </div>

          <div className="space-y-3">
            {reviews.map((rev) => {
              const avg = (
                (rev.safety_rating + rev.cleanliness_rating + rev.landlord_responsiveness) /
                3
              ).toFixed(1);
              const canDelete = isAdmin || rev.tenant_id === user?.id;

              return (
                <article
                  key={rev.id}
                  className="rounded-xl border border-[#F2DFDF] bg-[#FCF9F9] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#1F1212]">{rev.tenant_name}</p>
                      <p className="text-[11px] text-[#7C5A5A]">
                        Room {rev.room_number} • {formatDate(rev.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-crimson-600 px-2.5 py-0.5 text-xs font-bold text-white">
                        <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                        {avg}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteReviewTarget(rev)}
                          className="rounded-lg p-1 text-crimson-700 hover:bg-crimson-100"
                          title="Delete review"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-[#4F3535]">{rev.comment}</p>

                  <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold text-[#6B4B4B]">
                    <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-[#EFE0E0]">
                      Safety: {rev.safety_rating}/5
                    </span>
                    <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-[#EFE0E0]">
                      Cleanliness: {rev.cleanliness_rating}/5
                    </span>
                    <span className="rounded-md bg-white px-2 py-0.5 ring-1 ring-[#EFE0E0]">
                      Landlord: {rev.landlord_responsiveness}/5
                    </span>
                  </div>
                </article>
              );
            })}
            {reviews.length === 0 && (
              <p className="py-8 text-center text-sm text-[#7C5A5A]">
                No resident reviews yet. Be the first to rate your stay!
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Add Safety Checklist Item Modal (Admin) */}
      <Modal
        open={safetyModalOpen}
        onClose={() => setSafetyModalOpen(false)}
        title="Add Safety Audit Criterion"
        subtitle="Adds a weighted safety verification check to the property audit"
      >
        <form onSubmit={handleCreateSafetyItem} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Category</label>
              <select
                value={safetyForm.category}
                onChange={(e) =>
                  setSafetyForm({ ...safetyForm, category: e.target.value as SafetyCategory })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="fire_safety">Fire Safety</option>
                <option value="security">Security</option>
                <option value="sanitation">Sanitation</option>
                <option value="structural">Structural</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Score Weight (1–25 pts)
              </label>
              <input
                type="number"
                min={1}
                max={25}
                value={safetyForm.weight}
                onChange={(e) =>
                  setSafetyForm({ ...safetyForm, weight: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Safety Feature Title *
            </label>
            <input
              type="text"
              value={safetyForm.title}
              onChange={(e) => setSafetyForm({ ...safetyForm, title: e.target.value })}
              placeholder="e.g., First-Aid Kit at Lobby Desk"
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Verification Details
            </label>
            <textarea
              rows={2}
              value={safetyForm.description}
              onChange={(e) => setSafetyForm({ ...safetyForm, description: e.target.value })}
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
            />
          </div>

          <label className="flex items-center gap-2 text-sm font-medium text-[#3D2222]">
            <input
              type="checkbox"
              checked={safetyForm.is_verified}
              onChange={(e) => setSafetyForm({ ...safetyForm, is_verified: e.target.checked })}
              className="h-4 w-4 accent-crimson-600"
            />
            Already inspected and verified
          </label>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setSafetyModalOpen(false)}
              className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Add Criterion'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Submit Resident Review Modal (Tenant) */}
      <Modal
        open={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        title="Rate Boarding House Safety & Trust"
        subtitle="Your honest review directly updates the live Boarding House Trust Score"
      >
        <form onSubmit={handleCreateReview} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Room *</label>
            <select
              value={reviewForm.room_id}
              onChange={(e) => setReviewForm({ ...reviewForm, room_id: e.target.value })}
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            >
              <option value="">Select room...</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  Room {r.room_number} ({r.room_type})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Safety (1–5)
              </label>
              <select
                value={reviewForm.safety_rating}
                onChange={(e) =>
                  setReviewForm({ ...reviewForm, safety_rating: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} ★
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Cleanliness (1–5)
              </label>
              <select
                value={reviewForm.cleanliness_rating}
                onChange={(e) =>
                  setReviewForm({ ...reviewForm, cleanliness_rating: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} ★
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Responsiveness (1–5)
              </label>
              <select
                value={reviewForm.landlord_responsiveness}
                onChange={(e) =>
                  setReviewForm({
                    ...reviewForm,
                    landlord_responsiveness: Number(e.target.value),
                  })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} ★
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Your Experience *
            </label>
            <textarea
              rows={3}
              value={reviewForm.comment}
              onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
              placeholder="Share feedback on neighborhood security, quiet hours, cleanliness, and management..."
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setReviewModalOpen(false)}
              className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
            >
              {saving ? 'Publishing...' : 'Publish Review'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteSafetyTarget)}
        onClose={() => setDeleteSafetyTarget(null)}
        onConfirm={handleDeleteSafety}
        loading={saving}
        title="Remove Safety Audit Item?"
        message={`Delete "${deleteSafetyTarget?.title}" from the property safety checklist?`}
      />

      <ConfirmDialog
        open={Boolean(deleteReviewTarget)}
        onClose={() => setDeleteReviewTarget(null)}
        onConfirm={handleDeleteReview}
        loading={saving}
        title="Delete Resident Review?"
        message="This removes the review and recalculates the live Boarding House Trust Score."
      />
    </div>
  );
}
