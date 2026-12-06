import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  createMaintenanceTicket,
  deleteMaintenanceTicket,
  fetchLeases,
  fetchMaintenanceTickets,
  fetchRoomsWithUtilities,
  updateMaintenanceTicket,
} from '../lib/api';
import {
  analyzeMaintenancePhoto,
  prepareImageForAi,
  type MaintenanceAnalysisResult,
} from '../lib/aiApi';
import { formatDate } from '../lib/format';
import { compressRoomPhoto } from '../lib/roomImages';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import type {
  MaintenanceTicket,
  RoomWithUtilities,
  TicketPriority,
  TicketStatus,
} from '../types/database';

const PROGRESS_STEPS: Array<{ key: TicketStatus; label: string }> = [
  { key: 'open', label: 'Reported' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'closed', label: 'Closed' },
];

function getStepIndex(status: TicketStatus): number {
  const idx = PROGRESS_STEPS.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

export function MaintenancePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [tickets, setTickets] = useState<MaintenanceTicket[]>([]);
  const [rooms, setRooms] = useState<RoomWithUtilities[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  // Tenant Create / Edit Issue Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<MaintenanceTicket | null>(null);
  const [form, setForm] = useState({
    room_id: '',
    title: '',
    description: '',
    priority: 'medium' as TicketPriority,
  });

  // Admin Progress & Proof Update Modal
  const [progressTarget, setProgressTarget] = useState<MaintenanceTicket | null>(null);
  const [progressForm, setProgressForm] = useState({
    status: 'in_progress' as TicketStatus,
    progress_note: '',
    proof_image_url: null as string | null,
  });

  // Full-size Proof Photo Preview
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MaintenanceTicket | null>(null);
  const [analyzingIssue, setAnalyzingIssue] = useState(false);
  const [issueAnalysis, setIssueAnalysis] = useState<MaintenanceAnalysisResult | null>(null);

  const handleAnalyzeIssuePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAnalyzingIssue(true);
    setIssueAnalysis(null);
    try {
      const prepared = await prepareImageForAi(file);
      const selectedRoom = rooms.find((r) => r.id === form.room_id);
      const result = await analyzeMaintenancePhoto({
        imageBase64: prepared.base64,
        mimeType: prepared.mimeType,
        roomNumber: selectedRoom?.room_number,
        notes: form.description || undefined,
      });
      setIssueAnalysis(result);
      setForm((prev) => ({
        ...prev,
        title: result.title || prev.title,
        description: result.description || prev.description,
        priority: result.priority || prev.priority,
      }));
      showToast('Photo analyzed by Gemini AI — ticket fields pre-filled!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not analyze issue photo.', 'error');
    } finally {
      setAnalyzingIssue(false);
    }
  };

  const loadData = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const [ticketRows, roomRows, myLeases] = await Promise.all([
          fetchMaintenanceTickets(user, {
            search,
            status: statusFilter,
            priority: priorityFilter,
          }),
          fetchRoomsWithUtilities(),
          isAdmin ? Promise.resolve([]) : fetchLeases(user),
        ]);
        setTickets(ticketRows);
        if (isAdmin) {
          setRooms(roomRows);
        } else {
          const myRoomIds = new Set(myLeases.map((l) => l.room_id));
          const tenantRooms = roomRows.filter((r) => myRoomIds.has(r.id));
          setRooms(tenantRooms.length > 0 ? tenantRooms : roomRows);
        }
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load tickets.', 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, search, statusFilter, priorityFilter, isAdmin, showToast]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useLiveSync({
    enabled: Boolean(user),
    tables: ['maintenance_tickets', 'rooms', 'leases'],
    onSync: () => loadData(true),
  });

  // Tenant: Create / Edit Ticket
  const openCreate = () => {
    setEditingTicket(null);
    setForm({
      room_id: rooms[0]?.id ?? '',
      title: '',
      description: '',
      priority: 'medium',
    });
    setModalOpen(true);
  };

  const openEdit = (t: MaintenanceTicket) => {
    setEditingTicket(t);
    setForm({
      room_id: t.room_id,
      title: t.title,
      description: t.description,
      priority: t.priority,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isAdmin) return;
    if (form.title.trim().length < 3 || form.description.trim().length < 5) {
      showToast('Please provide a clear title and description.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingTicket) {
        await updateMaintenanceTicket(editingTicket.id, {
          title: form.title.trim(),
          description: form.description.trim(),
          priority: form.priority,
        });
        showToast('Maintenance ticket updated.');
      } else {
        await createMaintenanceTicket({
          room_id: form.room_id,
          reported_by: user.id,
          title: form.title.trim(),
          description: form.description.trim(),
          priority: form.priority,
        });
        showToast('Maintenance request filed.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save ticket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Admin: Open Progress & Proof Modal
  const openProgressModal = (t: MaintenanceTicket) => {
    setProgressTarget(t);
    setProgressForm({
      status: t.status,
      progress_note: t.progress_note ?? '',
      proof_image_url: t.proof_image_url ?? null,
    });
  };

  const handleProofPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressRoomPhoto(file);
      setProgressForm((prev) => ({ ...prev, proof_image_url: compressed }));
      showToast('Proof photo attached!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to attach photo.', 'error');
    }
  };

  const handleSaveProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progressTarget || !isAdmin) return;
    setSaving(true);
    try {
      await updateMaintenanceTicket(progressTarget.id, {
        status: progressForm.status,
        progress_note: progressForm.progress_note.trim() || null,
        proof_image_url: progressForm.proof_image_url,
      });
      showToast('Repair progress & proof updated for the tenant!');
      setProgressTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save progress update.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (t: MaintenanceTicket, status: TicketStatus) => {
    try {
      await updateMaintenanceTicket(t.id, { status });
      showToast(`Ticket marked ${status.replace('_', ' ')}.`);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update ticket.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteMaintenanceTicket(deleteTarget.id);
      showToast('Maintenance ticket deleted.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete ticket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            Maintenance Tickets
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            {isAdmin
              ? 'Update repair status, post progress notes, and attach photo proof for tenants.'
              : 'Report room issues and track live repair progress & owner proof photos.'}
          </p>
        </div>

        {!isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 self-start rounded-xl bg-crimson-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-crimson-700 sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            Report Issue
          </button>
        )}
      </div>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#EFE0E0] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by issue title, description, or room number..."
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] py-2 pl-10 pr-3 text-sm outline-none focus:border-crimson-600 focus:bg-white"
          />
        </div>
        <div className="sm:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter tickets by status"
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-2 text-sm text-[#2E1A1A] outline-none focus:border-crimson-600 focus:bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        <div className="sm:col-span-3">
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Filter tickets by priority"
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-2 text-sm text-[#2E1A1A] outline-none focus:border-crimson-600 focus:bg-white"
          >
            <option value="all">All Priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>
      </div>

      {/* Tickets List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFC4C4] bg-white p-12 text-center">
          <Wrench className="mx-auto h-8 w-8 text-crimson-400" />
          <p className="mt-3 font-display text-base font-bold text-[#1F1212]">
            No maintenance tickets found
          </p>
          <p className="mt-1 text-sm text-[#6B4B4B]">
            Everything looks shipshape, or adjust your active filters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {tickets.map((t) => {
            const canTenantEdit = !isAdmin && t.status === 'open';
            const canDelete = isAdmin || t.status === 'open';
            const currentStep = getStepIndex(t.status);
            const hasOwnerProof = Boolean(t.progress_note || t.proof_image_url);

            return (
              <article
                key={t.id}
                className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-crimson-50 px-2.5 py-0.5 font-display text-xs font-bold text-crimson-800">
                        Room {t.room_number}
                      </span>
                      <StatusBadge value={t.priority} />
                      <StatusBadge value={t.status} />
                    </div>
                    <h3 className="mt-2 font-display text-base font-bold text-[#1F1212]">
                      {t.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-[#5C3D3D]">{t.description}</p>
                    <p className="mt-2.5 text-xs text-[#856262]">
                      Reported by <strong>{t.reporter_name}</strong> on {formatDate(t.created_at)}{' '}
                      • Last updated {formatDate(t.updated_at)}
                    </p>
                  </div>

                  {/* Right Actions */}
                  <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openProgressModal(t)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-crimson-700"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          {hasOwnerProof ? 'Edit Progress / Proof' : 'Post Progress / Proof'}
                        </button>
                        <select
                          value={t.status}
                          onChange={(e) => quickStatus(t, e.target.value as TicketStatus)}
                          aria-label={`Change status for ${t.title}`}
                          className="rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3 py-1.5 text-xs font-semibold text-[#2E1A1A] outline-none focus:border-crimson-600"
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="resolved">Resolved</option>
                          <option value="closed">Closed</option>
                        </select>
                      </div>
                    )}

                    {(canTenantEdit || canDelete) && (
                      <div className="flex items-center gap-1.5">
                        {canTenantEdit && (
                          <button
                            type="button"
                            onClick={() => openEdit(t)}
                            className="rounded-lg border border-[#E8D2D2] p-1.5 text-[#5C3D3D] hover:bg-crimson-50 hover:text-crimson-700"
                            title="Edit ticket"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            className="rounded-lg border border-[#E8D2D2] p-1.5 text-crimson-700 hover:bg-crimson-600 hover:text-white"
                            title="Delete ticket"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 4-Step Visual Repair Progress Bar */}
                <div className="mt-4 border-t border-[#F4E6E6] pt-4">
                  <div className="grid grid-cols-4 gap-2">
                    {PROGRESS_STEPS.map((step, idx) => {
                      const completed = idx <= currentStep;
                      const isCurrent = idx === currentStep;
                      return (
                        <div key={step.key} className="flex flex-col gap-1.5">
                          <div
                            className={`h-1.5 w-full rounded-full transition-colors ${
                              completed
                                ? t.status === 'resolved' || t.status === 'closed'
                                  ? 'bg-emerald-500'
                                  : 'bg-crimson-600'
                                : 'bg-[#F0DFDF]'
                            }`}
                          />
                          <div className="flex items-center gap-1 text-[11px]">
                            <CheckCircle2
                              className={`h-3 w-3 shrink-0 ${
                                completed
                                  ? t.status === 'resolved' || t.status === 'closed'
                                    ? 'text-emerald-600'
                                    : 'text-crimson-600'
                                  : 'text-[#D6B8B8]'
                              }`}
                            />
                            <span
                              className={`truncate font-semibold ${
                                isCurrent
                                  ? 'text-[#1F1212]'
                                  : completed
                                    ? 'text-[#5C3D3D]'
                                    : 'text-[#A08080]'
                              }`}
                            >
                              {step.label}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Owner Progress Note & Proof Photo Section (Visible to Both Tenant & Admin) */}
                {hasOwnerProof && (
                  <div className="mt-4 flex flex-col gap-3 rounded-xl border border-crimson-100 bg-crimson-50/45 p-3.5 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1">
                      <p className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-crimson-800 uppercase">
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        Owner Repair Update & Proof
                      </p>
                      {t.progress_note && (
                        <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-[#3D2222]">
                          {t.progress_note}
                        </p>
                      )}
                      {!t.progress_note && t.proof_image_url && (
                        <p className="mt-1 text-xs text-[#6B4B4B]">
                          Owner attached photo proof of the repair progress.
                        </p>
                      )}
                    </div>

                    {t.proof_image_url && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewPhoto({
                            url: t.proof_image_url!,
                            title: `Room ${t.room_number} — ${t.title}`,
                          })
                        }
                        className="group relative h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-[#E5CFCF] bg-white shadow-xs transition hover:border-crimson-500"
                        title="Click to view full-size repair proof"
                      >
                        <img
                          src={t.proof_image_url}
                          alt={`Repair proof for ${t.title}`}
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                        <span className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-center text-[10px] font-bold text-white">
                          View Proof
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Tenant Create / Edit Ticket Modal */}
      {!isAdmin && (
        <Modal
          open={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setIssueAnalysis(null);
          }}
          title={editingTicket ? 'Edit Maintenance Ticket' : 'Report Maintenance Issue'}
        >
          <form onSubmit={handleSave} className="space-y-4">
            {/* AI Image Analyzer for Maintenance Triage */}
            <div className="rounded-xl border border-crimson-200 bg-[#FFF8F8] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-crimson-600" />
                  <div>
                    <p className="text-xs font-bold text-[#1F1212]">
                      AI Issue Photo Analyzer (Gemini Vision)
                    </p>
                    <p className="text-[11px] text-[#6B4B4B]">
                      Upload a photo of the problem to auto-fill title, priority &amp; safety tip.
                    </p>
                  </div>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-crimson-700">
                  {analyzingIssue ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Analyzing...
                    </>
                  ) : (
                    <>
                      <Camera className="h-3.5 w-3.5" />
                      Analyze Photo
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={analyzingIssue}
                    onChange={handleAnalyzeIssuePhoto}
                    className="hidden"
                  />
                </label>
              </div>
              {issueAnalysis && (
                <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                  <p className="font-bold">
                    Category: {issueAnalysis.category} • Suggested Priority:{' '}
                    <span className="uppercase">{issueAnalysis.priority}</span>
                  </p>
                  <p className="mt-0.5 flex items-start gap-1.5">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                    <span>
                      <strong>Safety Tip:</strong> {issueAnalysis.safety_tip}
                    </span>
                  </p>
                </div>
              )}
            </div>

            {!editingTicket && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Room *</label>
                <select
                  value={form.room_id}
                  onChange={(e) => setForm({ ...form, room_id: e.target.value })}
                  className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                  required
                >
                  <option value="">Select room...</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      Room {r.room_number} (Floor {r.floor} — {r.room_type})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Issue Title *
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g., Leaking shower faucet"
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Detailed Description *
              </label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Describe the location, urgency, and when the issue started..."
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Priority</label>
              <select
                value={form.priority}
                onChange={(e) =>
                  setForm({ ...form, priority: e.target.value as TicketPriority })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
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
                {saving ? 'Saving...' : editingTicket ? 'Update Ticket' : 'Submit Ticket'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Admin Progress Update & Proof Photo Modal */}
      {isAdmin && (
        <Modal
          open={Boolean(progressTarget)}
          onClose={() => setProgressTarget(null)}
          title={
            progressTarget
              ? `Repair Progress — Room ${progressTarget.room_number}`
              : 'Repair Progress'
          }
          subtitle={progressTarget?.title}
        >
          {progressTarget && (
            <form onSubmit={handleSaveProgress} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                  Repair Status *
                </label>
                <select
                  value={progressForm.status}
                  onChange={(e) =>
                    setProgressForm({ ...progressForm, status: e.target.value as TicketStatus })
                  }
                  className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm font-semibold outline-none focus:border-crimson-600"
                >
                  <option value="open">Open — Waiting for repair</option>
                  <option value="in_progress">In Progress — Technician assigned / working</option>
                  <option value="resolved">Resolved — Repair completed</option>
                  <option value="closed">Closed — Confirmed & archived</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                  Progress Update Note (Visible to Tenant)
                </label>
                <textarea
                  rows={3}
                  value={progressForm.progress_note}
                  onChange={(e) =>
                    setProgressForm({ ...progressForm, progress_note: e.target.value })
                  }
                  placeholder="e.g., Electrician replaced the LED tube and starter at 10:30 AM. Tested and working."
                  className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                  Photo Proof of Work / Completed Repair
                </label>
                <div className="rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] p-3">
                  {progressForm.proof_image_url ? (
                    <div className="relative overflow-hidden rounded-lg border border-[#EFE0E0]">
                      <img
                        src={progressForm.proof_image_url}
                        alt="Repair proof preview"
                        className="max-h-52 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setProgressForm((prev) => ({ ...prev, proof_image_url: null }))
                        }
                        className="absolute right-2 top-2 rounded-lg bg-black/65 p-1.5 text-white transition hover:bg-crimson-600"
                        title="Remove photo"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-4 text-center">
                      <ImageIcon className="h-7 w-7 text-crimson-300" />
                      <p className="mt-1.5 text-xs text-[#6B4B4B]">
                        Upload a photo showing ongoing work, parts replaced, or finished repair.
                      </p>
                    </div>
                  )}

                  <div className="mt-3 flex justify-center">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-crimson-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-crimson-700">
                      <Camera className="h-3.5 w-3.5" />
                      {progressForm.proof_image_url ? 'Replace Proof Photo' : 'Upload Proof Photo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleProofPhotoUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setProgressTarget(null)}
                  className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Progress & Proof'}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {/* Full-Size Proof Photo Lightbox */}
      <Modal
        open={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        title="Repair Proof Photo"
        subtitle={previewPhoto?.title}
        maxWidthClass="max-w-2xl"
      >
        {previewPhoto && (
          <div className="overflow-hidden rounded-xl border border-[#EFE0E0] bg-black/5">
            <img
              src={previewPhoto.url}
              alt={previewPhoto.title}
              className="max-h-[70vh] w-full object-contain"
            />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete Maintenance Ticket?"
        message={`Delete "${deleteTarget?.title}"? This action cannot be undone.`}
      />
    </div>
  );
}
