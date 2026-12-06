import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  ClipboardCheck,
  Droplets,
  Edit3,
  Loader2,
  Plus,
  Search,
  Sofa,
  Sparkles,
  Star,
  Trash2,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  createRoomInspection,
  deleteRoomInspection,
  fetchLeases,
  fetchRoomInspections,
  fetchRoomsWithUtilities,
  updateRoomInspection,
} from '../lib/api';
import {
  analyzeInspectionPhoto,
  prepareImageForAi,
  type InspectionAnalysisResult,
} from '../lib/aiApi';
import { formatDate } from '../lib/format';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import type {
  ConditionGrade,
  InspectionStatus,
  InspectionType,
  Lease,
  RoomInspection,
  RoomWithUtilities,
} from '../types/database';

export function InspectionsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [inspections, setInspections] = useState<RoomInspection[]>([]);
  const [rooms, setRooms] = useState<RoomWithUtilities[]>([]);
  const [leases, setLeases] = useState<Lease[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RoomInspection | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<RoomInspection | null>(null);
  const [analyzingRoom, setAnalyzingRoom] = useState(false);
  const [roomScan, setRoomScan] = useState<InspectionAnalysisResult | null>(null);

  const handleAnalyzeRoomPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAnalyzingRoom(true);
    setRoomScan(null);
    try {
      const prepared = await prepareImageForAi(file);
      const selectedRoom = rooms.find((r) => r.id === form.room_id);
      const result = await analyzeInspectionPhoto({
        imageBase64: prepared.base64,
        mimeType: prepared.mimeType,
        roomNumber: selectedRoom?.room_number,
      });
      setRoomScan(result);
      setForm((prev) => ({
        ...prev,
        cleanliness_rating:
          result.cleanliness_rating >= 1 && result.cleanliness_rating <= 5
            ? Math.round(result.cleanliness_rating)
            : prev.cleanliness_rating,
        plumbing_condition: result.plumbing_condition || prev.plumbing_condition,
        electrical_condition: result.electrical_condition || prev.electrical_condition,
        furniture_condition: result.furniture_condition || prev.furniture_condition,
        overall_status: result.overall_status || prev.overall_status,
        notes: result.notes || prev.notes,
      }));
      showToast('Room photo analyzed by Gemini AI — review suggested grades before saving.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not analyze room photo.', 'error');
    } finally {
      setAnalyzingRoom(false);
    }
  };

  const [form, setForm] = useState({
    room_id: '',
    lease_id: '',
    inspection_type: 'move_in' as InspectionType,
    inspection_date: new Date().toISOString().slice(0, 10),
    cleanliness_rating: 5,
    plumbing_condition: 'good' as ConditionGrade,
    electrical_condition: 'good' as ConditionGrade,
    furniture_condition: 'good' as ConditionGrade,
    overall_status: 'passed' as InspectionStatus,
    notes: '',
  });

  const loadData = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const [inspRows, roomRows, leaseRows] = await Promise.all([
          fetchRoomInspections({ search, type: typeFilter, status: statusFilter }),
          fetchRoomsWithUtilities(),
          fetchLeases(user),
        ]);
        setInspections(inspRows);
        setRooms(roomRows);
        setLeases(leaseRows);
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load inspections.', 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, search, typeFilter, statusFilter, showToast]
  );

  useLiveSync({
    enabled: Boolean(user),
    tables: ['room_inspections', 'rooms', 'leases'],
    onSync: () => loadData(true),
  });

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      room_id: rooms[0]?.id ?? '',
      lease_id: '',
      inspection_type: 'routine',
      inspection_date: new Date().toISOString().slice(0, 10),
      cleanliness_rating: 5,
      plumbing_condition: 'good',
      electrical_condition: 'good',
      furniture_condition: 'good',
      overall_status: 'passed',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (insp: RoomInspection) => {
    setEditing(insp);
    setForm({
      room_id: insp.room_id,
      lease_id: insp.lease_id ?? '',
      inspection_type: insp.inspection_type,
      inspection_date: insp.inspection_date,
      cleanliness_rating: insp.cleanliness_rating,
      plumbing_condition: insp.plumbing_condition,
      electrical_condition: insp.electrical_condition,
      furniture_condition: insp.furniture_condition,
      overall_status: insp.overall_status,
      notes: insp.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !form.room_id) return;
    setSaving(true);
    try {
      if (editing) {
        await updateRoomInspection(editing.id, {
          inspection_type: form.inspection_type,
          inspection_date: form.inspection_date,
          cleanliness_rating: form.cleanliness_rating,
          plumbing_condition: form.plumbing_condition,
          electrical_condition: form.electrical_condition,
          furniture_condition: form.furniture_condition,
          overall_status: form.overall_status,
          notes: form.notes,
        });
        showToast('Digital room inspection record updated.');
      } else {
        await createRoomInspection({
          room_id: form.room_id,
          lease_id: form.lease_id || null,
          inspector_id: user.id,
          inspection_type: form.inspection_type,
          inspection_date: form.inspection_date,
          cleanliness_rating: form.cleanliness_rating,
          plumbing_condition: form.plumbing_condition,
          electrical_condition: form.electrical_condition,
          furniture_condition: form.furniture_condition,
          overall_status: form.overall_status,
          notes: form.notes,
        });
        showToast('Digital room inspection logged.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save inspection.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteRoomInspection(deleteTarget.id);
      showToast('Inspection record deleted.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const totalCount = inspections.length;
  const passedCount = inspections.filter((i) => i.overall_status === 'passed').length;
  const passRate = totalCount > 0 ? Math.round((passedCount / totalCount) * 100) : 0;
  const latestInspectionDate = inspections[0]?.inspection_date ?? null;

  const matchingLeasesForSelectedRoom = leases.filter((l) => l.room_id === form.room_id);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            Digital Room Inspections
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            {isAdmin
              ? 'Log and manage move-in, routine, and move-out room condition inspections.'
              : 'View-only log of move-in, routine, and move-out room inspections conducted by the owner.'}
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 self-start rounded-xl bg-crimson-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-crimson-700 sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            Log Room Inspection
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#EFE0E0] bg-white p-4">
          <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
            Documented Inspections
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-[#1F1212]">
            {totalCount}
          </p>
          <p className="mt-0.5 text-xs text-[#6B4B4B]">
            Move-in, routine & move-out condition logs
          </p>
        </div>
        <div className="rounded-2xl border border-[#EFE0E0] bg-white p-4">
          <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
            Inspection Pass Rate
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-emerald-700">
            {passRate}%
          </p>
          <p className="mt-0.5 text-xs text-[#6B4B4B]">
            {passedCount} of {totalCount} records passed cleanly
          </p>
        </div>
        <div className="rounded-2xl border border-[#EFE0E0] bg-white p-4">
          <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
            Latest Inspection
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-crimson-700">
            {latestInspectionDate ? formatDate(latestInspectionDate) : '—'}
          </p>
          <p className="mt-0.5 text-xs text-[#6B4B4B]">
            Most recent room check recorded by owner
          </p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#EFE0E0] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by room number, tenant, inspector, or notes..."
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] py-2 pl-10 pr-3 text-sm outline-none focus:border-crimson-600 focus:bg-white"
          />
        </div>
        <div className="sm:col-span-3">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by inspection type"
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-2 text-sm text-[#2E1A1A] outline-none focus:border-crimson-600 focus:bg-white"
          >
            <option value="all">All Types</option>
            <option value="move_in">Move-In</option>
            <option value="routine">Routine</option>
            <option value="move_out">Move-Out</option>
          </select>
        </div>
        <div className="sm:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by overall result"
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-2 text-sm text-[#2E1A1A] outline-none focus:border-crimson-600 focus:bg-white"
          >
            <option value="all">All Results</option>
            <option value="passed">Passed</option>
            <option value="minor_issues">Minor Issues</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      {/* Inspection Condition Cards */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : inspections.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFC4C4] bg-white p-12 text-center">
          <ClipboardCheck className="mx-auto h-8 w-8 text-crimson-400" />
          <p className="mt-3 font-display text-base font-bold text-[#1F1212]">
            No inspection records match your filters
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {inspections.map((insp) => (
            <article
              key={insp.id}
              className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs transition hover:border-crimson-200"
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-crimson-700 px-2.5 py-0.5 font-display text-xs font-bold text-white">
                      Room {insp.room_number}
                    </span>
                    <StatusBadge value={insp.inspection_type} />
                    <StatusBadge value={insp.overall_status} />
                  </div>
                  <p className="text-xs text-[#6B4B4B]">
                    Inspected on <strong>{formatDate(insp.inspection_date)}</strong> by{' '}
                    <strong>{insp.inspector_name}</strong>
                    {insp.tenant_name ? ` • Lease Tenant: ${insp.tenant_name}` : ''}
                  </p>
                </div>

                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(insp)}
                      className="rounded-lg border border-[#E8D2D2] p-1.5 text-[#5C3D3D] hover:bg-crimson-50 hover:text-crimson-700"
                      title="Edit inspection"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(insp)}
                      className="rounded-lg border border-[#E8D2D2] p-1.5 text-crimson-700 hover:bg-crimson-600 hover:text-white"
                      title="Delete inspection"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

                {/* Structured Condition Checklist Grid */}
                <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#FCF8F8] p-3.5 sm:grid-cols-4">
                  <div>
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-[#7C5A5A]">
                      <Sparkles className="h-3 w-3 text-crimson-600" /> Cleanliness
                    </p>
                    <div className="mt-1 flex items-center gap-0.5 text-amber-500">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`h-3.5 w-3.5 ${
                            n <= insp.cleanliness_rating
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-stone-300'
                          }`}
                        />
                      ))}
                      <span className="ml-1 text-xs font-bold text-[#1F1212]">
                        {insp.cleanliness_rating}/5
                      </span>
                    </div>
                  </div>

                  <div>
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-[#7C5A5A]">
                      <Droplets className="h-3 w-3 text-crimson-600" /> Plumbing
                    </p>
                    <div className="mt-1">
                      <StatusBadge value={insp.plumbing_condition} />
                    </div>
                  </div>

                  <div>
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-[#7C5A5A]">
                      <Zap className="h-3 w-3 text-crimson-600" /> Electrical
                    </p>
                    <div className="mt-1">
                      <StatusBadge value={insp.electrical_condition} />
                    </div>
                  </div>

                  <div>
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-[#7C5A5A]">
                      <Sofa className="h-3 w-3 text-crimson-600" /> Furniture
                    </p>
                    <div className="mt-1">
                      <StatusBadge value={insp.furniture_condition} />
                    </div>
                  </div>
                </div>

                {insp.notes && (
                  <p className="mt-3 text-sm leading-relaxed text-[#4F3535]">
                    <span className="font-semibold text-[#1F1212]">Inspector Notes: </span>
                    {insp.notes}
                  </p>
                )}
              </article>
          ))}
        </div>
      )}

      {/* Create / Edit Inspection Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setRoomScan(null);
        }}
        title={editing ? `Edit Inspection — Room ${editing.room_number}` : 'Log Digital Room Inspection'}
        subtitle="Creates a timestamped room condition report for landlord and tenant records"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {/* AI Room Condition Photo Analyzer (Gemini Vision) */}
          <div className="rounded-xl border border-crimson-200 bg-[#FFF8F8] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-crimson-600" />
                <div>
                  <p className="text-xs font-bold text-[#1F1212]">
                    AI Room Inspection Analyzer (Gemini Vision)
                  </p>
                  <p className="text-[11px] text-[#6B4B4B]">
                    Upload a room photo to draft cleanliness, condition grades &amp; inspection notes.
                  </p>
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-crimson-700">
                {analyzingRoom ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Camera className="h-3.5 w-3.5" />
                    Analyze Room Photo
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  disabled={analyzingRoom}
                  onChange={handleAnalyzeRoomPhoto}
                  className="hidden"
                />
              </label>
            </div>
            {roomScan && (
              <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-900">
                <strong>AI Draft Ready:</strong> {roomScan.summary}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Room *</label>
              <select
                value={form.room_id}
                disabled={Boolean(editing)}
                onChange={(e) => setForm({ ...form, room_id: e.target.value, lease_id: '' })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600 disabled:bg-stone-100"
                required
              >
                <option value="">Select room...</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.room_number} ({r.room_type}, Floor {r.floor})
                  </option>
                ))}
              </select>
            </div>

            {!editing && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                  Link to Lease (Optional)
                </label>
                <select
                  value={form.lease_id}
                  onChange={(e) => setForm({ ...form, lease_id: e.target.value })}
                  className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                >
                  <option value="">General room audit (no lease)</option>
                  {matchingLeasesForSelectedRoom.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.tenant_name} ({l.status})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Inspection Type
              </label>
              <select
                value={form.inspection_type}
                onChange={(e) =>
                  setForm({ ...form, inspection_type: e.target.value as InspectionType })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="move_in">Move-In</option>
                <option value="routine">Routine</option>
                <option value="move_out">Move-Out</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Date *</label>
              <input
                type="date"
                value={form.inspection_date}
                onChange={(e) => setForm({ ...form, inspection_date: e.target.value })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Cleanliness (1–5)
              </label>
              <select
                value={form.cleanliness_rating}
                onChange={(e) =>
                  setForm({ ...form, cleanliness_rating: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value={5}>5 — Spotless</option>
                <option value={4}>4 — Very Good</option>
                <option value={3}>3 — Acceptable</option>
                <option value={2}>2 — Needs Cleaning</option>
                <option value={1}>1 — Poor</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Plumbing</label>
              <select
                value={form.plumbing_condition}
                onChange={(e) =>
                  setForm({ ...form, plumbing_condition: e.target.value as ConditionGrade })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs Repair</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Electrical
              </label>
              <select
                value={form.electrical_condition}
                onChange={(e) =>
                  setForm({ ...form, electrical_condition: e.target.value as ConditionGrade })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs Repair</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Furniture</label>
              <select
                value={form.furniture_condition}
                onChange={(e) =>
                  setForm({ ...form, furniture_condition: e.target.value as ConditionGrade })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs Repair</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Overall Inspection Result
            </label>
            <select
              value={form.overall_status}
              onChange={(e) =>
                setForm({ ...form, overall_status: e.target.value as InspectionStatus })
              }
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
            >
              <option value="passed">Passed</option>
              <option value="minor_issues">Minor Issues</option>
              <option value="failed">Failed (Requires Repair)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Documented Condition Notes
            </label>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Detail walls, fixtures, locks, meter readings, or items needing follow-up..."
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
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
              {saving ? 'Saving...' : editing ? 'Update Report' : 'Save Inspection'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete Inspection Record?"
        message={`Permanently delete this ${deleteTarget?.inspection_type.replace('_', '-')} condition record for Room ${deleteTarget?.room_number}?`}
      />
    </div>
  );
}
