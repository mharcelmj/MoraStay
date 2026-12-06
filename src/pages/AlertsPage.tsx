import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  FileSignature,
  Info,
  ReceiptText,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveSync } from '../hooks/useLiveSync';
import { fetchSmartAlerts } from '../lib/alertsEngine';
import { StatusBadge } from '../components/StatusBadge';
import type { AlertCategory, SmartAlert } from '../types/database';

const CATEGORY_META: Record<
  AlertCategory,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  rent: { label: 'Rent & Billing', icon: ReceiptText },
  lease: { label: 'Leases', icon: FileSignature },
  maintenance: { label: 'Maintenance', icon: Wrench },
  inspection: { label: 'Inspections', icon: ClipboardCheck },
  rules: { label: 'House Rules', icon: BookOpenCheck },
};

export function AlertsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [alerts, setAlerts] = useState<SmartAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');

  const loadAlerts = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const rows = await fetchSmartAlerts(user);
        setAlerts(rows);
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load alerts.', 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, showToast]
  );

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  useLiveSync({
    enabled: Boolean(user),
    tables: [
      'invoices',
      'leases',
      'maintenance_tickets',
      'room_inspections',
      'house_rules',
      'rule_acknowledgements',
    ],
    onSync: () => loadAlerts(true),
  });

  const urgentCount = alerts.filter((a) => a.severity === 'urgent').length;
  const warningCount = alerts.filter((a) => a.severity === 'warning').length;
  const infoCount = alerts.filter((a) => a.severity === 'info').length;

  const filtered = alerts.filter((a) => {
    if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
    if (severityFilter !== 'all' && a.severity !== severityFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            Smart Alerts & Reminders
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            Automatically flags upcoming or overdue rent, expiring leases, pending maintenance,
            inspection schedules, and policy reminders.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadAlerts()}
          disabled={loading}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-[#E6CACA] bg-white px-4 py-2 text-sm font-semibold text-[#5C3D3D] transition hover:bg-crimson-50 hover:text-crimson-700 disabled:opacity-50 sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Alerts
        </button>
      </div>

      {/* Severity Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-2xl border border-crimson-200 bg-crimson-50/70 p-4">
          <div>
            <p className="text-xs font-bold tracking-wide text-crimson-800 uppercase">
              Urgent Action
            </p>
            <p className="mt-1 font-display text-3xl font-extrabold text-crimson-700">
              {urgentCount}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-crimson-600 text-white">
            <AlertTriangle className="h-5 w-5" />
          </span>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <div>
            <p className="text-xs font-bold tracking-wide text-amber-900 uppercase">
              Upcoming Reminders
            </p>
            <p className="mt-1 font-display text-3xl font-extrabold text-amber-800">
              {warningCount}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-white">
            <Bell className="h-5 w-5" />
          </span>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-[#EFE0E0] bg-white p-4">
          <div>
            <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
              Scheduled Notices
            </p>
            <p className="mt-1 font-display text-3xl font-extrabold text-[#1F1212]">
              {infoCount}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <Info className="h-5 w-5" />
          </span>
        </div>
      </div>

      {/* Filter Controls */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#EFE0E0] bg-white p-4 sm:grid-cols-12">
        <div className="flex flex-wrap gap-2 sm:col-span-8">
          {[
            { id: 'all', label: 'All Categories' },
            { id: 'rent', label: 'Rent & Billing' },
            { id: 'lease', label: 'Leases' },
            { id: 'maintenance', label: 'Maintenance' },
            { id: 'inspection', label: 'Inspections' },
            { id: 'rules', label: 'House Rules' },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                categoryFilter === cat.id
                  ? 'bg-crimson-600 text-white shadow-xs'
                  : 'bg-[#FCF8F8] text-[#5C3D3D] ring-1 ring-[#EFE0E0] hover:bg-crimson-50'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="sm:col-span-4">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            aria-label="Filter by alert priority"
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-2 text-sm text-[#2E1A1A] outline-none focus:border-crimson-600 focus:bg-white"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent Only</option>
            <option value="warning">Upcoming Warnings</option>
            <option value="info">Scheduled Info</option>
          </select>
        </div>
      </div>

      {/* Alerts List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-24 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-12 text-center">
          <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
          <p className="mt-3 font-display text-base font-bold text-[#1F1212]">
            All caught up!
          </p>
          <p className="mt-1 text-sm text-[#5C3D3D]">
            No active alerts or reminders match your selected filters.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((alert) => {
            const meta = CATEGORY_META[alert.category];
            const Icon = meta.icon;
            const borderTone =
              alert.severity === 'urgent'
                ? 'border-l-4 border-l-crimson-600 border-[#F2D2D2]'
                : alert.severity === 'warning'
                  ? 'border-l-4 border-l-amber-500 border-[#EFE0E0]'
                  : 'border-l-4 border-l-sky-500 border-[#EFE0E0]';

            return (
              <article
                key={alert.id}
                className={`flex flex-col justify-between gap-4 rounded-2xl border bg-white p-5 shadow-xs sm:flex-row sm:items-center ${borderTone}`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      alert.severity === 'urgent'
                        ? 'bg-crimson-100 text-crimson-700'
                        : alert.severity === 'warning'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-sky-100 text-sky-700'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge value={alert.severity} />
                      <span className="text-[11px] font-bold tracking-wide text-[#7C5A5A] uppercase">
                        {meta.label}
                      </span>
                    </div>
                    <h2 className="mt-1 font-display text-base font-bold text-[#1F1212]">
                      {alert.title}
                    </h2>
                    <p className="mt-0.5 text-sm leading-relaxed text-[#5C3D3D]">
                      {alert.message}
                    </p>
                  </div>
                </div>

                <Link
                  to={alert.action_to}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-crimson-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-crimson-700"
                >
                  {alert.action_label}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
