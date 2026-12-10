import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calculator,
  CheckCircle2,
  AlertTriangle,
  DoorOpen,
  Save,
  Scale,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fetchLeases, fetchRoomsWithUtilities, saveRoomUtilities, updateRoom } from '../lib/api';
import { formatCurrency } from '../lib/format';
import type { RoomWithUtilities } from '../types/database';

interface SavedBudgetPrefs {
  selectedRoomId?: string;
  monthlyIncome?: number;
  livingExpenses?: number;
  leaseMonths?: number;
}

function getBudgetStorageKey(userId: string): string {
  return `morastay_budget_calc_${userId}`;
}

function loadBudgetPrefs(userId?: string): SavedBudgetPrefs {
  if (!userId) return {};
  try {
    const raw = localStorage.getItem(getBudgetStorageKey(userId));
    return raw ? (JSON.parse(raw) as SavedBudgetPrefs) : {};
  } catch {
    return {};
  }
}

function saveBudgetPrefs(userId: string | undefined, patch: SavedBudgetPrefs): void {
  if (!userId) return;
  try {
    const prev = loadBudgetPrefs(userId);
    localStorage.setItem(getBudgetStorageKey(userId), JSON.stringify({ ...prev, ...patch }));
  } catch {
    // ignore storage quota errors
  }
}

export function BudgetCalculatorPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const initialPrefs = loadBudgetPrefs(user?.id);

  const [rooms, setRooms] = useState<RoomWithUtilities[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Selected room
  const [selectedRoomId, setSelectedRoomId] = useState<string>(initialPrefs.selectedRoomId ?? '');

  // Admin editable pricing state for selected room
  const [adminRent, setAdminRent] = useState<number>(5500);
  const [adminUtilFees, setAdminUtilFees] = useState<Record<string, number>>({});

  // Tenant simplified calculator inputs
  const [monthlyIncome, setMonthlyIncome] = useState<number>(
    typeof initialPrefs.monthlyIncome === 'number' ? initialPrefs.monthlyIncome : 20000
  );
  const [livingExpenses, setLivingExpenses] = useState<number>(
    typeof initialPrefs.livingExpenses === 'number' ? initialPrefs.livingExpenses : 7000
  );
  const [leaseMonths, setLeaseMonths] = useState<number>(
    typeof initialPrefs.leaseMonths === 'number' ? initialPrefs.leaseMonths : 12
  );

  // Persist tenant inputs whenever they change
  useEffect(() => {
    if (!user?.id) return;
    saveBudgetPrefs(user.id, { monthlyIncome, livingExpenses, leaseMonths });
  }, [user?.id, monthlyIncome, livingExpenses, leaseMonths]);

  const loadRooms = async (keepSelectedId?: string) => {
    const [roomRows, leaseRows] = await Promise.all([
      fetchRoomsWithUtilities(),
      user && !isAdmin ? fetchLeases(user).catch(() => []) : Promise.resolve([]),
    ]);
    setRooms(roomRows);

    const savedId = keepSelectedId || loadBudgetPrefs(user?.id).selectedRoomId;
    const myActiveLeaseRoomId = leaseRows.find((l) => l.status === 'active')?.room_id;

    const target =
      (savedId && roomRows.find((r) => r.id === savedId)) ||
      (myActiveLeaseRoomId && roomRows.find((r) => r.id === myActiveLeaseRoomId)) ||
      roomRows.find((r) => r.status === 'available') ||
      roomRows[0];

    if (target) {
      setSelectedRoomId(target.id);
      saveBudgetPrefs(user?.id, { selectedRoomId: target.id });
      setAdminRent(target.monthly_rate);
      const map: Record<string, number> = {};
      for (const u of target.utilities) {
        map[u.utility_id] = u.monthly_fee;
      }
      setAdminUtilFees(map);
    }
  };

  useEffect(() => {
    loadRooms().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId) ?? null;

  const handleRoomChange = (roomId: string) => {
    setSelectedRoomId(roomId);
    saveBudgetPrefs(user?.id, { selectedRoomId: roomId });
    const room = rooms.find((r) => r.id === roomId);
    if (room) {
      setAdminRent(room.monthly_rate);
      const map: Record<string, number> = {};
      for (const u of room.utilities) {
        map[u.utility_id] = u.monthly_fee;
      }
      setAdminUtilFees(map);
    }
  };

  const handleAdminSave = async () => {
    if (!isAdmin || !selectedRoom) return;
    if (adminRent <= 0) {
      showToast('Monthly rent must be greater than zero.', 'error');
      return;
    }
    setSaving(true);
    try {
      await updateRoom(selectedRoom.id, { monthly_rate: adminRent });
      if (selectedRoom.utilities.length > 0) {
        await saveRoomUtilities(
          selectedRoom.id,
          selectedRoom.utilities.map((u) => ({
            utility_id: u.utility_id,
            monthly_fee: Math.max(0, Number(adminUtilFees[u.utility_id] ?? u.monthly_fee)),
          }))
        );
      }
      await loadRooms(selectedRoom.id);
      showToast(`Saved updated rates for Room ${selectedRoom.room_number}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save rates.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-80 animate-pulse rounded-2xl bg-white" />;
  }

  // Computed figures
  const baseRent = isAdmin ? adminRent : selectedRoom?.monthly_rate ?? 0;
  const utilitiesTotal = isAdmin
    ? (selectedRoom?.utilities ?? []).reduce(
        (sum, u) => sum + Math.max(0, Number(adminUtilFees[u.utility_id] ?? u.monthly_fee)),
        0
      )
    : selectedRoom?.total_utilities_fee ?? 0;
  const monthlyHousing = baseRent + utilitiesTotal;
  const totalExpenses = monthlyHousing + livingExpenses;
  const monthlySavings = monthlyIncome - totalExpenses;
  const housingPct = monthlyIncome > 0 ? Math.round((monthlyHousing / monthlyIncome) * 100) : 100;
  const moveInCash = baseRent * 2 + utilitiesTotal; // 1 mo advance + 1 mo deposit + 1st mo utilities

  const fitStatus =
    housingPct <= 35 && monthlySavings >= 0
      ? {
          label: 'Comfortable Fit',
          badge: 'bg-emerald-400/20 text-emerald-100',
          icon: CheckCircle2,
        }
      : housingPct <= 50 && monthlySavings >= 0
        ? {
            label: 'Moderate Stretch',
            badge: 'bg-amber-400/20 text-amber-100',
            icon: AlertTriangle,
          }
        : {
            label: 'Over Budget',
            badge: 'bg-white/20 text-rose-100',
            icon: AlertTriangle,
          };

  const FitIcon = fitStatus.icon;
  const availableMatches = rooms
    .filter((r) => r.status === 'available' && r.total_monthly_package <= monthlyIncome * 0.45)
    .sort((a, b) => a.total_monthly_package - b.total_monthly_package)
    .slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Clean Unified Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="max-w-xl">
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            {isAdmin ? 'Room & Budget Pricing' : 'Rental Budget Calculator'}
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            {isAdmin
              ? 'Edit room rent and utility rates shown in the tenant budget calculator and splitter.'
              : 'Estimate your monthly boarding costs, move-in cash, and projected savings.'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#ECD6D6] bg-white p-1">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white">
              <Calculator className="h-3.5 w-3.5" />
              Budget
            </span>
            <Link
              to="/utility-splitter"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#6B4B4B] transition hover:text-crimson-700"
            >
              <Scale className="h-3.5 w-3.5" />
              Utility Splitter
            </Link>
          </div>
        </div>
      </div>

      {/* ADMIN VIEW: Clean & Focused Rate Editor */}
      {isAdmin ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="space-y-5 rounded-2xl border border-[#EFE0E0] bg-white p-6 shadow-xs lg:col-span-7">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
                Select Room to Edit Rates
              </label>
              <select
                value={selectedRoomId}
                onChange={(e) => handleRoomChange(e.target.value)}
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3.5 py-2.5 text-sm font-semibold text-[#1F1212] outline-none focus:border-crimson-600 focus:bg-white"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.room_number} ({r.room_type} • Floor {r.floor}) —{' '}
                    {formatCurrency(r.total_monthly_package)}/mo
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
                Base Monthly Rent (PHP)
              </label>
              <input
                type="number"
                min={100}
                step="50"
                value={adminRent}
                onChange={(e) => setAdminRent(Math.max(0, Number(e.target.value)))}
                className="w-full rounded-xl border border-[#E5CFCF] bg-white px-3.5 py-2.5 font-display text-base font-extrabold text-crimson-700 outline-none focus:border-crimson-600"
              />
            </div>

            <div>
              <p className="mb-2 text-xs font-bold text-[#5C3D3D] uppercase">
                Included Utility Fees (PHP)
              </p>
              <div className="space-y-2">
                {(selectedRoom?.utilities ?? []).map((u) => (
                  <div
                    key={u.utility_id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] px-3.5 py-2"
                  >
                    <span className="text-sm font-medium text-[#2E1A1A]">{u.name}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#7C5A5A]">₱</span>
                      <input
                        type="number"
                        min={0}
                        step="10"
                        value={adminUtilFees[u.utility_id] ?? u.monthly_fee}
                        onChange={(e) =>
                          setAdminUtilFees((prev) => ({
                            ...prev,
                            [u.utility_id]: Math.max(0, Number(e.target.value)),
                          }))
                        }
                        className="w-28 rounded-lg border border-[#E5CFCF] bg-white px-2.5 py-1 text-right font-display text-sm font-bold text-crimson-700 outline-none focus:border-crimson-600"
                      />
                    </div>
                  </div>
                ))}
                {(selectedRoom?.utilities ?? []).length === 0 && (
                  <p className="text-xs text-[#7C5A5A]">
                    No utilities assigned to this room yet. Assign them in Floor Map.
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end border-t border-[#F4E6E6] pt-4">
              <button
                type="button"
                disabled={saving || !selectedRoom}
                onClick={handleAdminSave}
                className="inline-flex items-center gap-2 rounded-xl bg-crimson-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-crimson-700 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : `Save Room ${selectedRoom?.room_number ?? ''} Rates`}
              </button>
            </div>
          </section>

          {/* Clean Live Summary Card for Admin */}
          <aside className="rounded-2xl bg-gradient-to-br from-[#7F1D1D] via-[#6B0F1A] to-[#3B060D] p-6 text-white shadow-lg shadow-crimson-950/20 lg:col-span-5">
            <p className="text-xs font-bold tracking-wider text-rose-200 uppercase">
              Room {selectedRoom?.room_number} • Live Tenant Package
            </p>
            <p className="mt-2 font-display text-4xl font-extrabold">
              {formatCurrency(monthlyHousing)}
              <span className="text-base font-semibold text-rose-200"> / mo</span>
            </p>

            <dl className="mt-6 space-y-3 border-t border-white/15 pt-5 text-sm">
              <div className="flex justify-between">
                <dt className="text-rose-200">Base Monthly Rent</dt>
                <dd className="font-bold">{formatCurrency(baseRent)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-rose-200">Assigned Utilities</dt>
                <dd className="font-bold">{formatCurrency(utilitiesTotal)}</dd>
              </div>
              <div className="flex justify-between border-t border-white/15 pt-3">
                <dt className="text-rose-200">Standard Move-In (1 Adv + 1 Dep)</dt>
                <dd className="font-display font-extrabold">{formatCurrency(moveInCash)}</dd>
              </div>
            </dl>

            <p className="mt-6 rounded-xl bg-black/25 p-3.5 text-xs leading-relaxed text-rose-100/90 ring-1 ring-white/10">
              Any changes saved here immediately update the Tenant Budget Calculator, Utility
              Splitter, and Floor Map pricing.
            </p>
          </aside>
        </div>
      ) : (
        /* TENANT VIEW: Calm, Uncluttered 2-Column Calculator */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: 4 Simple Inputs */}
          <section className="space-y-5 rounded-2xl border border-[#EFE0E0] bg-white p-6 shadow-xs lg:col-span-6">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
                1. Choose a Room
              </label>
              <select
                value={selectedRoomId}
                onChange={(e) => handleRoomChange(e.target.value)}
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3.5 py-2.5 text-sm font-semibold text-[#1F1212] outline-none focus:border-crimson-600 focus:bg-white"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.room_number} ({r.room_type}, Floor {r.floor}) —{' '}
                    {formatCurrency(r.total_monthly_package)}/mo
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
                  2. Monthly Allowance / Income
                </label>
                <input
                  type="number"
                  min={0}
                  step="500"
                  value={monthlyIncome}
                  onChange={(e) => setMonthlyIncome(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-xl border border-[#E5CFCF] px-3.5 py-2.5 text-sm font-bold text-[#1F1212] outline-none focus:border-crimson-600"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
                  3. Food & Daily Expenses
                </label>
                <input
                  type="number"
                  min={0}
                  step="250"
                  value={livingExpenses}
                  onChange={(e) => setLivingExpenses(Math.max(0, Number(e.target.value)))}
                  className="w-full rounded-xl border border-[#E5CFCF] px-3.5 py-2.5 text-sm font-bold text-[#1F1212] outline-none focus:border-crimson-600"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
                4. Lease Duration
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[6, 10, 12].map((mos) => (
                  <button
                    key={mos}
                    type="button"
                    onClick={() => setLeaseMonths(mos)}
                    className={`rounded-xl py-2 text-xs font-bold transition ${
                      leaseMonths === mos
                        ? 'bg-crimson-600 text-white shadow-xs'
                        : 'border border-[#E5CFCF] bg-[#FCF9F9] text-[#5C3D3D] hover:bg-crimson-50'
                    }`}
                  >
                    {mos} Months
                  </button>
                ))}
              </div>
            </div>

            {/* Compact Read-Only Room Pricing Breakdown */}
            {selectedRoom && (
              <div className="rounded-xl border border-[#EFE0E0] bg-[#FAF4F4] p-4">
                <div className="flex items-center justify-between text-xs font-bold text-[#5C3D3D]">
                  <span>Room {selectedRoom.room_number} Package (Set by Owner)</span>
                  <span className="font-display text-sm font-extrabold text-crimson-700">
                    {formatCurrency(monthlyHousing)}/mo
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#6B4B4B]">
                  Base Rent {formatCurrency(baseRent)} + Utilities {formatCurrency(utilitiesTotal)}
                  {selectedRoom.utilities.length > 0 &&
                    ` (${selectedRoom.utilities.map((u) => u.name).join(', ')})`}
                </p>
              </div>
            )}
          </section>

          {/* Right: Single Clean Result Card */}
          <section className="space-y-5 lg:col-span-6">
            <div className="rounded-2xl bg-gradient-to-br from-[#7F1D1D] via-[#6B0F1A] to-[#3B060D] p-6 text-white shadow-lg shadow-crimson-950/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ring-1 ring-white/20 ${fitStatus.badge}`}
                >
                  <FitIcon className="h-3.5 w-3.5" />
                  {fitStatus.label} • {housingPct}% of income
                </span>
                <Link
                  to="/room-map"
                  className="inline-flex items-center gap-1 text-xs font-bold text-rose-200 hover:text-white"
                >
                  <DoorOpen className="h-3.5 w-3.5" />
                  Floor Map
                </Link>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4">
                <div className="rounded-xl bg-black/25 p-4 ring-1 ring-white/10">
                  <p className="text-[11px] font-bold tracking-wide text-rose-200 uppercase">
                    Monthly Savings
                  </p>
                  <p className="mt-1 font-display text-2xl font-extrabold">
                    {formatCurrency(monthlySavings)}
                  </p>
                </div>
                <div className="rounded-xl bg-black/25 p-4 ring-1 ring-white/10">
                  <p className="text-[11px] font-bold tracking-wide text-rose-200 uppercase">
                    Move-In Cash
                  </p>
                  <p className="mt-1 font-display text-2xl font-extrabold">
                    {formatCurrency(moveInCash)}
                  </p>
                </div>
              </div>

              <dl className="mt-5 space-y-2 border-t border-white/15 pt-4 text-xs">
                <div className="flex justify-between">
                  <dt className="text-rose-200">Monthly Rent + Utilities</dt>
                  <dd className="font-bold">{formatCurrency(monthlyHousing)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-rose-200">Food & Daily Expenses</dt>
                  <dd className="font-bold">{formatCurrency(livingExpenses)}</dd>
                </div>
                <div className="flex justify-between border-t border-white/15 pt-2 text-sm">
                  <dt className="font-semibold text-rose-100">
                    {leaseMonths}-Month Housing Total
                  </dt>
                  <dd className="font-display font-extrabold">
                    {formatCurrency(monthlyHousing * leaseMonths)}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Compact Affordable Available Rooms */}
            {availableMatches.length > 0 && (
              <div className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wide text-[#5C3D3D] uppercase">
                    Available Rooms Within Your Budget
                  </p>
                  <Link
                    to="/room-map"
                    className="inline-flex items-center gap-1 text-xs font-bold text-crimson-700 hover:underline"
                  >
                    See Flooor Map <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
                <div className="mt-3 space-y-2">
                  {availableMatches.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => handleRoomChange(r.id)}
                      className="flex w-full items-center justify-between rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] px-3.5 py-2.5 text-left transition hover:border-crimson-300 hover:bg-crimson-50/40"
                    >
                      <div>
                        <p className="font-display text-sm font-bold text-[#1F1212]">
                          Room {r.room_number} • {r.room_type}
                        </p>
                        <p className="text-xs text-[#6B4B4B]">Floor {r.floor}</p>
                      </div>
                      <span className="font-display text-sm font-extrabold text-crimson-700">
                        {formatCurrency(r.total_monthly_package)}/mo
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
