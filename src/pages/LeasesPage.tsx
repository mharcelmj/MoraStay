import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  DoorOpen,
  Edit3,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  createLease,
  deleteLease,
  fetchLeases,
  fetchProfiles,
  fetchRoomsWithUtilities,
  updateLease,
} from '../lib/api';
import { formatCurrency, formatDate, getTodayIsoDate } from '../lib/format';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import type { Lease, LeaseStatus, Profile, RoomWithUtilities } from '../types/database';

export function LeasesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [leases, setLeases] = useState<Lease[]>([]);
  const [rooms, setRooms] = useState<RoomWithUtilities[]>([]);
  const [tenants, setTenants] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingLease, setEditingLease] = useState<Lease | null>(null);
  const [form, setForm] = useState({
    tenant_id: '',
    room_id: '',
    start_date: '2026-12-01',
    end_date: '2027-11-30',
    monthly_rent: 5500,
    security_deposit: 5500,
    status: 'pending' as LeaseStatus,
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Lease | null>(null);
  const [endTarget, setEndTarget] = useState<Lease | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const [leaseRows, roomRows, profileRows] = await Promise.all([
          fetchLeases(user, { search, status: statusFilter }),
          fetchRoomsWithUtilities(),
          isAdmin ? fetchProfiles() : Promise.resolve([]),
        ]);
        setLeases(leaseRows);
        setRooms(roomRows);
        setTenants(profileRows.filter((p) => p.role === 'tenant'));
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load leases.', 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, search, statusFilter, isAdmin, showToast]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useLiveSync({
    enabled: Boolean(user),
    tables: ['leases', 'rooms', 'profiles'],
    onSync: () => loadData(true),
  });

  const getDefaultLeaseEndDate = (startIso: string) => {
    const d = new Date(`${startIso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return startIso;
    d.setFullYear(d.getFullYear() + 1);
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  };

  const openCreate = () => {
    const firstRoom = rooms.find((r) => r.status === 'available') ?? rooms[0];
    const startDate = getTodayIsoDate();
    setEditingLease(null);
    setForm({
      tenant_id: isAdmin ? tenants[0]?.id ?? '' : user?.id ?? '',
      room_id: firstRoom?.id ?? '',
      start_date: startDate,
      end_date: getDefaultLeaseEndDate(startDate),
      monthly_rent: firstRoom?.monthly_rate ?? 5500,
      security_deposit: firstRoom?.monthly_rate ?? 5500,
      status: isAdmin ? 'active' : 'pending',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (lease: Lease) => {
    setEditingLease(lease);
    setForm({
      tenant_id: lease.tenant_id,
      room_id: lease.room_id,
      start_date: lease.start_date,
      end_date: lease.end_date,
      monthly_rent: lease.monthly_rent,
      security_deposit: lease.security_deposit,
      status: lease.status,
      notes: lease.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleRoomSelect = (roomId: string) => {
    const r = rooms.find((x) => x.id === roomId);
    setForm((prev) => ({
      ...prev,
      room_id: roomId,
      monthly_rent: r ? r.monthly_rate : prev.monthly_rent,
      security_deposit: r ? r.monthly_rate : prev.security_deposit,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.room_id || !form.tenant_id) {
      showToast('Select both a room and tenant.', 'error');
      return;
    }
    if (form.end_date <= form.start_date) {
      showToast('Lease end date must be after the start date.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingLease) {
        await updateLease(editingLease.id, {
          room_id: form.room_id,
          start_date: form.start_date,
          end_date: form.end_date,
          monthly_rent: form.monthly_rent,
          security_deposit: form.security_deposit,
          status: isAdmin ? form.status : editingLease.status,
          notes: form.notes,
        });
        showToast('Lease agreement updated.');
      } else {
        await createLease({
          ...form,
          status: isAdmin ? form.status : 'pending',
        });
        showToast(
          isAdmin ? 'Lease contract created.' : 'Lease request submitted for admin approval.'
        );
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save lease.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const quickStatusChange = async (lease: Lease, status: LeaseStatus, msg: string) => {
    try {
      await updateLease(lease.id, { status });
      showToast(msg);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  };

  const handleRenewOneYear = async (lease: Lease) => {
    try {
      const end = new Date(`${lease.end_date}T00:00:00`);
      if (Number.isNaN(end.getTime())) {
        showToast('Invalid current end date on this lease.', 'error');
        return;
      }
      end.setFullYear(end.getFullYear() + 1);
      const nextEnd = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(
        end.getDate()
      ).padStart(2, '0')}`;
      await updateLease(lease.id, { end_date: nextEnd });
      showToast(`Lease renewed! New end date for Room ${lease.room_number}: ${formatDate(nextEnd)}.`);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to renew lease.', 'error');
    }
  };

  const handleConfirmEndLease = async () => {
    if (!endTarget) return;
    setSaving(true);
    try {
      await updateLease(endTarget.id, { status: 'ended' });
      showToast(
        `Lease ended. Room ${endTarget.room_number} occupancy status has been synced automatically.`
      );
      setEndTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to end lease.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteLease(deleteTarget.id);
      showToast('Lease record deleted.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cannot delete lease.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            {isAdmin ? 'Lease Agreements' : 'My Lease Agreements'}
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            {isAdmin
              ? 'Approve pending requests or manage active contracts. Approving a lease automatically marks its room occupied.'
              : 'Track your boarding house contracts or request a new lease.'}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 self-start rounded-xl bg-crimson-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-crimson-700 sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          {isAdmin ? 'New Lease Contract' : 'Request New Lease'}
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#EFE0E0] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-8">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by tenant name, room number, or contract notes..."
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] py-2 pl-10 pr-3 text-sm outline-none focus:border-crimson-600 focus:bg-white"
          />
        </div>
        <div className="sm:col-span-4">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter leases by status"
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-2 text-sm text-[#2E1A1A] outline-none focus:border-crimson-600 focus:bg-white"
          >
            <option value="all">All Lease Statuses</option>
            <option value="pending">Pending</option>
            <option value="active">Active</option>
            <option value="ended">Ended</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Leases Table */}
      <div className="overflow-hidden rounded-2xl border border-[#EFE0E0] bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="border-b border-[#EFE0E0] bg-crimson-50/70 text-xs font-bold tracking-wide text-crimson-900 uppercase">
              <tr>
                <th className="px-5 py-3.5">Tenant</th>
                <th className="px-5 py-3.5">Room</th>
                <th className="px-5 py-3.5">Term</th>
                <th className="px-5 py-3.5">Monthly Rent</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F4E6E6]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-[#7C5A5A]">
                    Loading leases...
                  </td>
                </tr>
              ) : leases.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-[#7C5A5A]">
                    No lease records match your filters.
                  </td>
                </tr>
              ) : (
                leases.map((lease) => (
                  <tr key={lease.id} className="hover:bg-crimson-50/30">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#1F1212]">{lease.tenant_name}</p>
                      <p className="text-xs text-[#6B4B4B]">{lease.tenant_email}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="font-display font-bold text-[#1F1212]">
                        Room {lease.room_number}
                      </span>
                      {lease.room_type && (
                        <p className="text-xs text-[#6B4B4B]">{lease.room_type}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#4F3535]">
                      {formatDate(lease.start_date)} → {formatDate(lease.end_date)}
                      {lease.notes && (
                        <p className="mt-0.5 max-w-xs truncate text-[#856262]">
                          {lease.notes}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-display font-bold text-crimson-700">
                        {formatCurrency(lease.monthly_rent)}
                      </p>
                      <p className="text-[11px] text-[#7C5A5A]">
                        Deposit: {formatCurrency(lease.security_deposit)}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge value={lease.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {isAdmin && lease.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() =>
                              quickStatusChange(
                                lease,
                                'active',
                                `Lease approved! Room ${lease.room_number} is now occupied.`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            title="Approve lease"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve
                          </button>
                        )}
                        {isAdmin && lease.status === 'active' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRenewOneYear(lease)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                              title="Extend lease end date by 1 year"
                            >
                              <CalendarPlus className="h-3.5 w-3.5" />
                              Renew
                            </button>
                            <button
                              type="button"
                              onClick={() => setEndTarget(lease)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                              title="End lease and free room"
                            >
                              <DoorOpen className="h-3.5 w-3.5" />
                              End
                            </button>
                          </>
                        )}
                        {!isAdmin && lease.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() =>
                              quickStatusChange(lease, 'cancelled', 'Lease request cancelled.')
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-crimson-300 px-2.5 py-1.5 text-xs font-semibold text-crimson-700 hover:bg-crimson-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        )}
                        {(isAdmin || lease.status === 'pending') && (
                          <button
                            type="button"
                            onClick={() => openEdit(lease)}
                            className="rounded-lg border border-[#E8D2D2] p-1.5 text-[#5C3D3D] hover:bg-crimson-50 hover:text-crimson-700"
                            title="Edit lease"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(lease)}
                            className="rounded-lg border border-[#E8D2D2] p-1.5 text-crimson-700 hover:bg-crimson-600 hover:text-white"
                            title="Delete lease"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Lease Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingLease
            ? `Edit Lease — Room ${editingLease.room_number}`
            : isAdmin
              ? 'Create Lease Contract'
              : 'Request Boarding Room Lease'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          {isAdmin && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Tenant *
              </label>
              <select
                value={form.tenant_id}
                disabled={Boolean(editingLease)}
                onChange={(e) => setForm({ ...form, tenant_id: e.target.value })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600 disabled:bg-stone-100"
                required
              >
                <option value="">Select tenant...</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name} ({t.email})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Room *
            </label>
            <select
              value={form.room_id}
              onChange={(e) => handleRoomSelect(e.target.value)}
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            >
              <option value="">Select room...</option>
              {rooms
                .filter((r) => isAdmin || r.status === 'available' || r.id === form.room_id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.room_number} ({r.room_type}, Floor {r.floor}) —{' '}
                    {formatCurrency(r.monthly_rate)}/mo [{r.status}]
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Start Date *
              </label>
              <input
                type="date"
                value={form.start_date}
                onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                End Date *
              </label>
              <input
                type="date"
                value={form.end_date}
                min={form.start_date}
                onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Monthly Rent (PHP)
              </label>
              <input
                type="number"
                min={100}
                value={form.monthly_rent}
                readOnly={!isAdmin}
                onChange={(e) => setForm({ ...form, monthly_rent: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none read-only:bg-stone-50 focus:border-crimson-600"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Security Deposit (PHP)
              </label>
              <input
                type="number"
                min={0}
                value={form.security_deposit}
                readOnly={!isAdmin}
                onChange={(e) =>
                  setForm({ ...form, security_deposit: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none read-only:bg-stone-50 focus:border-crimson-600"
                required
              />
            </div>
          </div>

          {isAdmin && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Contract Status
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as LeaseStatus })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="pending">Pending</option>
                <option value="active">Active</option>
                <option value="ended">Ended</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Contract Notes
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
              {saving ? 'Saving...' : editingLease ? 'Save Changes' : 'Submit Lease'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(endTarget)}
        onClose={() => setEndTarget(null)}
        onConfirm={handleConfirmEndLease}
        loading={saving}
        title={`End Lease for Room ${endTarget?.room_number ?? ''}?`}
        message={`Mark ${endTarget?.tenant_name ?? 'this tenant'}'s lease as Ended? If no other active lease occupies Room ${endTarget?.room_number ?? ''}, the room will automatically switch back to Available.`}
        confirmLabel="End Lease"
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete Lease Record?"
        message="Leases that already have monthly invoices attached cannot be deleted."
      />
    </div>
  );
}
