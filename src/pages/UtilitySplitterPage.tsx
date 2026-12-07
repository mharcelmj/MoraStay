import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calculator, Check, Copy, Lock, Save, Scale, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchRoomsWithUtilities, fetchUtilities, saveRoomUtilities } from '../lib/api';
import { formatCurrency } from '../lib/format';
import { useToast } from '../context/ToastContext';
import type { RoomWithUtilities } from '../types/database';

type SplitRule = 'equal' | 'days_stayed' | 'usage_weight';

interface SharedExpenseItem {
  id: string;
  label: string;
  amount: number;
}

interface BoarderInput {
  id: string;
  name: string;
  daysStayed: number;
  usageWeight: number;
}

const DEFAULT_BOARDERS: BoarderInput[] = [
  { id: 'b-1', name: 'Boarder 1', daysStayed: 30, usageWeight: 1 },
  { id: 'b-2', name: 'Boarder 2', daysStayed: 30, usageWeight: 1 },
  { id: 'b-3', name: 'Boarder 3', daysStayed: 25, usageWeight: 1.25 },
  { id: 'b-4', name: 'Boarder 4', daysStayed: 30, usageWeight: 1 },
];

const SPLITTER_STORAGE_PREFIX = 'morastay_utility_splitter_';

function loadSavedSplitterRoom(userId?: string): string {
  if (!userId) return '';
  try {
    return localStorage.getItem(`${SPLITTER_STORAGE_PREFIX}${userId}`) ?? '';
  } catch {
    return '';
  }
}

function saveSplitterRoom(userId: string | undefined, roomId: string): void {
  if (!userId) return;
  try {
    localStorage.setItem(`${SPLITTER_STORAGE_PREFIX}${userId}`, roomId);
  } catch {
    // ignore storage quota errors
  }
}

export function UtilitySplitterPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [sharedRooms, setSharedRooms] = useState<RoomWithUtilities[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>(() =>
    loadSavedSplitterRoom(user?.id)
  );
  const [boarderCount, setBoarderCount] = useState<number>(2);
  const [splitRule, setSplitRule] = useState<SplitRule>('equal');
  const [expenses, setExpenses] = useState<SharedExpenseItem[]>([]);
  const [boarders, setBoarders] = useState<BoarderInput[]>(DEFAULT_BOARDERS);
  const [copied, setCopied] = useState(false);
  const [savingRates, setSavingRates] = useState(false);

  const loadSharedData = async (keepRoomId?: string) => {
    const [allRooms, catalogUtils] = await Promise.all([
      fetchRoomsWithUtilities(),
      fetchUtilities(),
    ]);
    const multi = allRooms.filter((r) => r.capacity >= 2);
    setSharedRooms(multi);

    const savedId = keepRoomId || loadSavedSplitterRoom(user?.id);
    const target =
      (savedId && multi.find((r) => r.id === savedId)) || multi[0] || allRooms[0];

    if (target) {
      setSelectedRoomId(target.id);
      saveSplitterRoom(user?.id, target.id);
      setBoarderCount(Math.min(4, Math.max(2, target.capacity)));
      if (target.utilities.length > 0) {
        setExpenses(
          target.utilities.map((u) => ({
            id: u.utility_id,
            label: u.name,
            amount: u.monthly_fee,
          }))
        );
        return;
      }
    }

    if (catalogUtils.length > 0) {
      setExpenses(
        catalogUtils
          .filter((u) => u.is_active)
          .map((u) => ({
            id: u.id,
            label: u.name,
            amount: Number(u.default_monthly_fee),
          }))
      );
    }
  };

  useEffect(() => {
    loadSharedData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleLoadSharedRoom = (roomId: string) => {
    setSelectedRoomId(roomId);
    saveSplitterRoom(user?.id, roomId);
    const room = sharedRooms.find((r) => r.id === roomId);
    if (!room) return;
    setBoarderCount(Math.min(4, Math.max(2, room.capacity)));
    setExpenses(
      room.utilities.map((u) => ({
        id: u.utility_id,
        label: u.name,
        amount: u.monthly_fee,
      }))
    );
  };

  const activeBoarders = boarders.slice(0, boarderCount);
  const totalBill = useMemo(
    () => expenses.reduce((sum, e) => sum + Math.max(0, Number(e.amount) || 0), 0),
    [expenses]
  );

  const shares = useMemo(() => {
    const denominator = activeBoarders.reduce((sum, b) => {
      if (splitRule === 'equal') return sum + 1;
      if (splitRule === 'days_stayed') return sum + Math.max(1, Number(b.daysStayed) || 1);
      return sum + Math.max(0.25, Number(b.usageWeight) || 1);
    }, 0);

    return activeBoarders.map((b) => {
      const weight =
        splitRule === 'equal'
          ? 1
          : splitRule === 'days_stayed'
            ? Math.max(1, Number(b.daysStayed) || 1)
            : Math.max(0.25, Number(b.usageWeight) || 1);
      const ratio = denominator > 0 ? weight / denominator : 0;
      return {
        boarder: b,
        percent: Math.round(ratio * 1000) / 10,
        totalShare: totalBill * ratio,
      };
    });
  }, [activeBoarders, splitRule, totalBill]);

  const updateExpenseAmount = (id: string, amount: number) => {
    setExpenses((prev) =>
      prev.map((e) => (e.id === id ? { ...e, amount: Math.max(0, amount) } : e))
    );
  };

  const handleSaveUtilityRates = async () => {
    if (!isAdmin) return;
    const activeRoom = sharedRooms.find((r) => r.id === selectedRoomId);
    if (!activeRoom) return;
    setSavingRates(true);
    try {
      await saveRoomUtilities(
        activeRoom.id,
        expenses.map((e) => ({
          utility_id: e.id,
          monthly_fee: Math.max(0, Number(e.amount) || 0),
        }))
      );
      await loadSharedData(activeRoom.id);
      showToast(`Saved utility rates for Room ${activeRoom.room_number}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save utility rates.', 'error');
    } finally {
      setSavingRates(false);
    }
  };

  const updateBoarder = (idx: number, patch: Partial<BoarderInput>) => {
    setBoarders((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)));
  };

  const handleCopySummary = async () => {
    const room = sharedRooms.find((r) => r.id === selectedRoomId);
    const lines = [
      `MoraStay Utility Split — Room ${room?.room_number ?? ''} (${boarderCount} Boarders)`,
      `Total Shared Utilities: ${formatCurrency(totalBill)}`,
      ...shares.map((s) => `• ${s.boarder.name}: ${formatCurrency(s.totalShare)} (${s.percent}%)`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      showToast('Utility split copied to clipboard!');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast('Unable to copy summary.', 'error');
    }
  };

  const selectedRoom = sharedRooms.find((r) => r.id === selectedRoomId) ?? null;

  return (
    <div className="space-y-6">
      {/* Clean Unified Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="max-w-xl">
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            Shared Utility Splitter
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            {isAdmin
              ? 'Edit monthly utility rates for shared rooms and preview the per-boarder split.'
              : 'Fairly divide shared room utilities among 2 to 4 boarders.'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#ECD6D6] bg-white p-1">
            <Link
              to="/budget-calculator"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-[#6B4B4B] transition hover:text-crimson-700"
            >
              <Calculator className="h-3.5 w-3.5" />
              Budget
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white">
              <Scale className="h-3.5 w-3.5" />
              Utility Splitter
            </span>
          </div>
        </div>
      </div>

      {/* Clean 2-Column Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Room, Utility Rates & Split Rule */}
        <section className="space-y-5 rounded-2xl border border-[#EFE0E0] bg-white p-6 shadow-xs lg:col-span-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
                Shared Room
              </label>
              <select
                value={selectedRoomId}
                onChange={(e) => handleLoadSharedRoom(e.target.value)}
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3 py-2.5 text-sm font-semibold text-[#1F1212] outline-none focus:border-crimson-600 focus:bg-white"
              >
                {sharedRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.room_number} ({r.room_type} • {r.capacity} max)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
                Boarders
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[2, 3, 4].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setBoarderCount(n)}
                    className={`rounded-xl py-2 text-xs font-bold transition ${
                      boarderCount === n
                        ? 'bg-crimson-600 text-white shadow-xs'
                        : 'border border-[#E5CFCF] bg-[#FCF9F9] text-[#5C3D3D] hover:bg-crimson-50'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Utility Rates (Editable by Admin, Locked for Tenant) */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-bold text-[#5C3D3D] uppercase">
                {isAdmin ? 'Room Utility Rates (Editable)' : 'Room Utility Rates'}
              </label>
              {isAdmin ? (
                <button
                  type="button"
                  disabled={savingRates || !selectedRoom}
                  onClick={handleSaveUtilityRates}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-crimson-600 px-3 py-1 text-xs font-bold text-white transition hover:bg-crimson-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingRates ? 'Saving...' : 'Save Rates'}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#856262]">
                  <Lock className="h-3 w-3 text-crimson-600" />
                  Set by Owner
                </span>
              )}
            </div>

            <div className="space-y-2">
              {expenses.map((exp) =>
                isAdmin ? (
                  <div
                    key={exp.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3.5 py-2"
                  >
                    <span className="text-sm font-medium text-[#2E1A1A]">{exp.label}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#7C5A5A]">₱</span>
                      <input
                        type="number"
                        min={0}
                        step="10"
                        value={exp.amount}
                        onChange={(e) => updateExpenseAmount(exp.id, Number(e.target.value))}
                        className="w-24 rounded-lg border border-[#E5CFCF] bg-white px-2.5 py-1 text-right font-display text-sm font-bold text-crimson-700 outline-none focus:border-crimson-600"
                      />
                    </div>
                  </div>
                ) : (
                  <div
                    key={exp.id}
                    className="flex items-center justify-between rounded-xl border border-[#EFE0E0] bg-[#FAF4F4] px-3.5 py-2.5"
                  >
                    <span className="text-sm font-medium text-[#2E1A1A]">{exp.label}</span>
                    <span className="font-display text-sm font-extrabold text-crimson-700">
                      {formatCurrency(exp.amount)}
                    </span>
                  </div>
                )
              )}
            </div>
          </div>

          {/* Clean Split Method Pills */}
          <div>
            <label className="mb-1.5 block text-xs font-bold text-[#5C3D3D] uppercase">
              Split Method
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'equal' as SplitRule, label: 'Equal' },
                { id: 'days_stayed' as SplitRule, label: 'By Days' },
                { id: 'usage_weight' as SplitRule, label: 'By Usage' },
              ].map((rule) => (
                <button
                  key={rule.id}
                  type="button"
                  onClick={() => setSplitRule(rule.id)}
                  className={`rounded-xl py-2 text-xs font-bold transition ${
                    splitRule === rule.id
                      ? 'bg-crimson-600 text-white shadow-xs'
                      : 'border border-[#E5CFCF] bg-[#FCF9F9] text-[#5C3D3D] hover:bg-crimson-50'
                  }`}
                >
                  {rule.label}
                </button>
              ))}
            </div>
          </div>

          {/* Only show per-boarder sliders/inputs when By Days or By Usage is active */}
          {splitRule !== 'equal' && (
            <div className="space-y-2 border-t border-[#F4E6E6] pt-4">
              <p className="flex items-center gap-1.5 text-xs font-bold text-[#5C3D3D] uppercase">
                <Users className="h-3.5 w-3.5 text-crimson-600" />
                {splitRule === 'days_stayed' ? 'Days Stayed per Boarder' : 'Usage Level per Boarder'}
              </p>
              {activeBoarders.map((b, idx) => (
                <div key={b.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={b.name}
                    onChange={(e) => updateBoarder(idx, { name: e.target.value })}
                    className="flex-1 rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3 py-1.5 text-sm outline-none focus:border-crimson-600 focus:bg-white"
                  />
                  {splitRule === 'days_stayed' ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={b.daysStayed}
                        onChange={(e) =>
                          updateBoarder(idx, {
                            daysStayed: Math.min(31, Math.max(1, Number(e.target.value))),
                          })
                        }
                        className="w-16 rounded-xl border border-[#E5CFCF] px-2 py-1.5 text-center text-sm font-bold outline-none focus:border-crimson-600"
                      />
                      <span className="text-xs text-[#6B4B4B]">days</span>
                    </div>
                  ) : (
                    <select
                      value={b.usageWeight}
                      onChange={(e) => updateBoarder(idx, { usageWeight: Number(e.target.value) })}
                      className="rounded-xl border border-[#E5CFCF] bg-white px-2.5 py-1.5 text-xs font-bold outline-none focus:border-crimson-600"
                    >
                      <option value={0.75}>Light (0.75×)</option>
                      <option value={1}>Standard (1×)</option>
                      <option value={1.25}>+Fan/Laptop (1.25×)</option>
                      <option value={1.5}>+PC/Fridge (1.5×)</option>
                      <option value={2}>Heavy/AC (2×)</option>
                    </select>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Single Clean Share Summary */}
        <section className="space-y-4 lg:col-span-6">
          <div className="rounded-2xl bg-gradient-to-br from-[#7F1D1D] via-[#6B0F1A] to-[#3B060D] p-6 text-white shadow-lg shadow-crimson-950/20">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold tracking-wider text-rose-200 uppercase">
                  Room {selectedRoom?.room_number ?? '—'} • Total Shared Utilities
                </p>
                <p className="mt-1.5 font-display text-4xl font-extrabold">
                  {formatCurrency(totalBill)}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white ring-1 ring-white/25 transition hover:bg-white/25"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy Split'}
              </button>
            </div>

            <div className="mt-5 space-y-2.5 border-t border-white/15 pt-5">
              {shares.map((s) => (
                <div
                  key={s.boarder.id}
                  className="flex items-center justify-between rounded-xl bg-black/25 px-4 py-3 ring-1 ring-white/10"
                >
                  <div>
                    <p className="font-display text-sm font-bold text-white">{s.boarder.name}</p>
                    <p className="text-[11px] text-rose-200">{s.percent}% share</p>
                  </div>
                  <p className="font-display text-xl font-extrabold text-white">
                    {formatCurrency(s.totalShare)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
