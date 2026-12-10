import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Award,
  BedDouble,
  Bell,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  DoorOpen,
  FileSignature,
  LayoutDashboard,
  Map,
  ReceiptText,
  ShieldAlert,
  TrendingUp,
  Wallet,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchBoardingHouseTrustScore,
  fetchDashboardKpis,
  fetchInvoices,
  fetchLeases,
  fetchMaintenanceTickets,
  fetchRoomsWithUtilities,
} from '../lib/api';
import { fetchSmartAlerts } from '../lib/alertsEngine';
import { formatCurrency, formatDate } from '../lib/format';
import { StatusBadge } from '../components/StatusBadge';
import { AiMonitoringCard } from '../components/AiMonitoringCard';
import { useLiveSync } from '../hooks/useLiveSync';
import { InspectionsPage } from './InspectionsPage';
import { HouseRulesPage } from './HouseRulesPage';
import { SafetyTrustPage } from './SafetyTrustPage';
import { EmergencyHubPage } from './EmergencyHubPage';
import type {
  BoardingHouseTrustScore,
  DashboardKpiSummary,
  InvoiceDetail,
  Lease,
  MaintenanceTicket,
  RoomWithUtilities,
  SmartAlert,
} from '../types/database';

type TenantDashboardTab = 'overview' | 'inspections' | 'rules' | 'safety' | 'emergency';

const TENANT_TAB_MAP: Record<string, TenantDashboardTab> = {
  '/inspections': 'inspections',
  '/house-rules': 'rules',
  '/safety-trust': 'safety',
  '/emergency': 'emergency',
};

const EMPTY_KPIS: DashboardKpiSummary = {
  total_rooms: 0,
  available_rooms: 0,
  occupied_rooms: 0,
  maintenance_rooms: 0,
  active_leases: 0,
  pending_leases: 0,
  total_collected_revenue: 0,
  total_unpaid_balance: 0,
  overdue_invoices_count: 0,
  open_tickets_count: 0,
};

export function DashboardPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab');
  const tenantTab: TenantDashboardTab =
    rawTab === 'inspections' ||
    rawTab === 'rules' ||
    rawTab === 'safety' ||
    rawTab === 'emergency'
      ? rawTab
      : 'overview';

  const setTenantTab = useCallback(
    (next: TenantDashboardTab) => {
      if (next === 'overview') {
        setSearchParams({}, { replace: true });
      } else {
        setSearchParams({ tab: next }, { replace: true });
      }
    },
    [setSearchParams]
  );

  const [kpis, setKpis] = useState<DashboardKpiSummary>(EMPTY_KPIS);
  const [trustScore, setTrustScore] = useState<BoardingHouseTrustScore | null>(null);
  const [alerts, setAlerts] = useState<SmartAlert[]>([]);
  const [leases, setLeases] = useState<Lease[]>([]);
  const [invoices, setInvoices] = useState<InvoiceDetail[]>([]);
  const [tickets, setTickets] = useState<MaintenanceTicket[]>([]);
  const [rooms, setRooms] = useState<RoomWithUtilities[]>([]);
  const [activityTab, setActivityTab] = useState<'leases' | 'maintenance'>('leases');
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const results = await Promise.allSettled([
          fetchDashboardKpis(),
          fetchBoardingHouseTrustScore(),
          fetchSmartAlerts(user),
          fetchLeases(user),
          fetchInvoices(user),
          fetchMaintenanceTickets(user),
          fetchRoomsWithUtilities(),
        ]);
        const [kpiRes, trustRes, alertRes, leaseRes, invRes, ticketRes, roomRes] = results;
        if (kpiRes.status === 'fulfilled') setKpis(kpiRes.value);
        if (trustRes.status === 'fulfilled') setTrustScore(trustRes.value);
        if (alertRes.status === 'fulfilled') setAlerts(alertRes.value);
        if (leaseRes.status === 'fulfilled') setLeases(leaseRes.value);
        if (invRes.status === 'fulfilled') setInvoices(invRes.value);
        if (ticketRes.status === 'fulfilled') setTickets(ticketRes.value);
        if (roomRes.status === 'fulfilled') setRooms(roomRes.value);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user]
  );

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useLiveSync({
    enabled: Boolean(user),
    tables: [
      'rooms',
      'leases',
      'invoices',
      'maintenance_tickets',
      'room_inspections',
      'safety_checklist_items',
      'tenant_reviews',
    ],
    onSync: () => loadDashboard(true),
  });

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-32 animate-pulse rounded-2xl bg-crimson-100/60" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      </div>
    );
  }

  const occupancyRate =
    kpis.total_rooms > 0 ? Math.round((kpis.occupied_rooms / kpis.total_rooms) * 100) : 0;

  const myActiveLease = leases.find((l) => l.status === 'active');
  const myRoom = myActiveLease ? rooms.find((r) => r.id === myActiveLease.room_id) : null;
  const myUnpaidBalance = invoices
    .filter((i) => i.status === 'unpaid' || i.status === 'overdue')
    .reduce((sum, i) => sum + i.total_amount, 0);
  const myOpenTickets = tickets.filter(
    (t) => t.status === 'open' || t.status === 'in_progress'
  ).length;

  const topAlert = alerts[0] ?? null;
  const topAlertTenantTab =
    !isAdmin && topAlert ? TENANT_TAB_MAP[topAlert.action_to] ?? null : null;

  const tenantTabs: Array<{
    id: TenantDashboardTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'inspections', label: 'Inspections', icon: ClipboardCheck },
    { id: 'rules', label: 'House Rules', icon: BookOpenCheck },
    { id: 'safety', label: 'Safety & Trust', icon: Award },
    { id: 'emergency', label: 'Emergency Hub', icon: ShieldAlert },
  ];

  return (
    <div className="space-y-6">
      {/* Role-Distinct Red Welcome Banner */}
      <section
        className={`relative overflow-hidden p-6 text-white shadow-md sm:p-7 ${
          isAdmin
            ? 'rounded-2xl bg-gradient-to-r from-[#7F1D1D] via-[#991B1B] to-[#6B0F1A] shadow-crimson-950/15'
            : 'rounded-3xl bg-gradient-to-r from-[#E11D48] via-[#DC2626] to-[#B91C1C] shadow-rose-900/20'
        }`}
      >
        <div
          className={`pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full blur-3xl ${
            isAdmin ? 'bg-white/10' : 'bg-amber-300/25'
          }`}
        />
        {!isAdmin && (
          <div className="pointer-events-none absolute -bottom-16 left-1/3 h-44 w-44 rounded-full bg-rose-300/20 blur-3xl" />
        )}
        <div className="relative z-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`text-xs font-bold tracking-wider uppercase ${
                  isAdmin ? 'text-rose-200' : 'rounded-full bg-black/20 px-2.5 py-0.5 text-[11px] text-rose-100'
                }`}
              >
                {isAdmin ? 'Landlord Overview' : 'MoraStay Resident Hub'}
              </span>
              {isAdmin ? (
                <Link
                  to="/safety-trust"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/25"
                >
                  <Award className="h-3 w-3 text-amber-300" />
                  Trust Score {trustScore?.composite_trust_score ?? 90}/100
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setTenantTab('safety')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/25"
                >
                  <Award className="h-3 w-3 text-amber-300" />
                  Trust Score {trustScore?.composite_trust_score ?? 90}/100
                </button>
              )}
            </div>
            <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
              Welcome back, {user?.full_name.split(' ')[0]}
            </h1>
            <p className="mt-1 max-w-xl text-sm text-rose-100/90">
              {isAdmin
                ? 'Live summary of occupancy, monthly rent collection, leases, and maintenance.'
                : 'Your room overview, bills, inspections, house rules, and residence safety hub — all in one place.'}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
            <Link
              to="/room-map"
              data-hero-cta="light"
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#7F1D1D] shadow-sm transition hover:bg-rose-50"
            >
              <Map className="h-4 w-4 shrink-0" />
              Room Map
            </Link>
            <Link
              to={isAdmin ? '/invoices' : '/maintenance'}
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/25"
            >
              {isAdmin ? (
                <>
                  <ReceiptText className="h-4 w-4" />
                  Invoices
                </>
              ) : (
                <>
                  <Wrench className="h-4 w-4" />
                  Report Issue
                </>
              )}
            </Link>
          </div>
        </div>
      </section>

      {/* Tenant Integrated Residence & Safety Dashboard Tabs */}
      {!isAdmin && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#F5D0D8] bg-white p-1.5 shadow-xs">
          {tenantTabs.map(({ id, label, icon: Icon }) => {
            const active = tenantTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTenantTab(id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition sm:text-[13px] ${
                  active
                    ? 'bg-gradient-to-r from-[#E11D48] to-[#BE123C] text-white shadow-sm'
                    : 'text-[#6B4B4B] hover:bg-rose-50 hover:text-crimson-700'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Tenant Embedded Residence & Safety Views */}
      {!isAdmin && tenantTab === 'inspections' ? (
        <InspectionsPage />
      ) : !isAdmin && tenantTab === 'rules' ? (
        <HouseRulesPage />
      ) : !isAdmin && tenantTab === 'safety' ? (
        <SafetyTrustPage onOpenEmergency={() => setTenantTab('emergency')} />
      ) : !isAdmin && tenantTab === 'emergency' ? (
        <EmergencyHubPage onOpenTrust={() => setTenantTab('safety')} />
      ) : (
        <>
          {/* Sleek Single-Bar Alert Strip (Only shown if alerts exist) */}
          {topAlert && (
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-crimson-200 bg-white px-5 py-3.5 shadow-xs sm:flex-row sm:items-center">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-crimson-50 text-crimson-700">
                  <Bell className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge value={topAlert.severity} />
                    <p className="truncate text-sm font-bold text-[#1F1212]">{topAlert.title}</p>
                  </div>
                  <p className="truncate text-xs text-[#6B4B4B]">{topAlert.message}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {topAlertTenantTab ? (
                  <button
                    type="button"
                    onClick={() => setTenantTab(topAlertTenantTab)}
                    className="rounded-lg bg-[#E11D48] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#BE123C]"
                  >
                    {topAlert.action_label}
                  </button>
                ) : (
                  <Link
                    to={topAlert.action_to}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold text-white transition ${
                      isAdmin
                        ? 'bg-crimson-600 hover:bg-crimson-700'
                        : 'bg-[#E11D48] hover:bg-[#BE123C]'
                    }`}
                  >
                    {topAlert.action_label}
                  </Link>
                )}
                {alerts.length > 1 && (
                  <Link
                    to="/alerts"
                    className="text-xs font-bold text-crimson-700 hover:underline"
                  >
                    +{alerts.length - 1} more
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* 4 Clean KPI Cards */}
          {isAdmin ? (
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
                    Occupancy Rate
                  </p>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-crimson-50 text-crimson-700">
                    <BedDouble className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 font-display text-3xl font-extrabold text-[#1F1212]">
                  {occupancyRate}%
                </p>
                <p className="mt-1 text-xs text-[#6B4B4B]">
                  {kpis.occupied_rooms} occupied • {kpis.available_rooms} vacant
                </p>
              </div>

              <div className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
                    Collected Revenue
                  </p>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <TrendingUp className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 font-display text-2xl font-extrabold text-[#1F1212] sm:text-3xl">
                  {formatCurrency(kpis.total_collected_revenue)}
                </p>
                <p className="mt-1 text-xs font-medium text-emerald-700">
                  Settled rent & utilities
                </p>
              </div>

              <div className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
                    Outstanding
                  </p>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-crimson-100 text-crimson-700">
                    <Wallet className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 font-display text-2xl font-extrabold text-crimson-700 sm:text-3xl">
                  {formatCurrency(kpis.total_unpaid_balance)}
                </p>
                <p className="mt-1 text-xs text-[#6B4B4B]">
                  {kpis.overdue_invoices_count} overdue invoice(s)
                </p>
              </div>

              <div className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
                    Open Items
                  </p>
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                    <Wrench className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 font-display text-3xl font-extrabold text-[#1F1212]">
                  {kpis.pending_leases + kpis.open_tickets_count}
                </p>
                <p className="mt-1 text-xs text-[#6B4B4B]">
                  {kpis.pending_leases} lease(s) • {kpis.open_tickets_count} ticket(s)
                </p>
              </div>
            </section>
          ) : (
            <>
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl border border-[#F5D0D8] border-t-2 border-t-[#E11D48] bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
                      My Room
                    </p>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
                      <DoorOpen className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-display text-2xl font-extrabold text-[#1F1212]">
                    {myRoom ? `Room ${myRoom.room_number}` : 'No Active Room'}
                  </p>
                  <p className="mt-1 text-xs text-[#6B4B4B]">
                    {myRoom
                      ? `${myRoom.room_type} • Floor ${myRoom.floor}`
                      : 'Browse available units'}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#F5D0D8] border-t-2 border-t-[#E11D48] bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
                      Monthly Package
                    </p>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
                      <FileSignature className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-display text-2xl font-extrabold text-[#1F1212]">
                    {myRoom ? formatCurrency(myRoom.total_monthly_package) : '—'}
                  </p>
                  <p className="mt-1 text-xs text-[#6B4B4B]">Rent + assigned utilities</p>
                </div>

                <div className="rounded-2xl border border-[#F5D0D8] border-t-2 border-t-[#E11D48] bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
                      Balance Due
                    </p>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-crimson-100 text-crimson-700">
                      <ReceiptText className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-display text-2xl font-extrabold text-crimson-700">
                    {formatCurrency(myUnpaidBalance)}
                  </p>
                  <p className="mt-1 text-xs text-[#6B4B4B]">
                    {myUnpaidBalance > 0 ? 'Pay via GCash or Cash' : 'All bills settled'}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#F5D0D8] border-t-2 border-t-[#E11D48] bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold tracking-wide text-[#7C5A5A] uppercase">
                      Open Tickets
                    </p>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                      <Wrench className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-3 font-display text-3xl font-extrabold text-[#1F1212]">
                    {myOpenTickets}
                  </p>
                  <p className="mt-1 text-xs text-[#6B4B4B]">Active maintenance requests</p>
                </div>
              </section>

              {/* Residence & Safety Quick-Access Hub (Embedded for Tenants) */}
              <section className="rounded-2xl border border-[#F5D0D8] bg-white p-5 shadow-xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#1F1212]">
                      Residence &amp; Safety Hub
                    </h2>
                    <p className="text-xs text-[#6B4B4B]">
                      Open room inspections, boarding house rules, trust score, and emergency hotlines right here.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800 ring-1 ring-rose-200">
                    <Award className="h-3.5 w-3.5" />
                    Trust {trustScore?.composite_trust_score ?? 90}/100
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setTenantTab('inspections')}
                    className="group flex flex-col justify-between rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] p-4 text-left transition hover:border-crimson-300 hover:bg-crimson-50/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-700 ring-1 ring-rose-200">
                        <ClipboardCheck className="h-4 w-4" />
                      </span>
                      <ArrowRight className="h-4 w-4 text-[#856262] transition group-hover:translate-x-0.5 group-hover:text-crimson-700" />
                    </div>
                    <div className="mt-3">
                      <p className="font-display text-sm font-bold text-[#1F1212]">
                        Room Inspections
                      </p>
                      <p className="mt-0.5 text-xs text-[#6B4B4B]">
                        View move-in, routine &amp; move-out condition logs ({trustScore?.inspection_pass_pct ?? 100}% pass rate).
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTenantTab('rules')}
                    className="group flex flex-col justify-between rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] p-4 text-left transition hover:border-crimson-300 hover:bg-crimson-50/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                        <BookOpenCheck className="h-4 w-4" />
                      </span>
                      <ArrowRight className="h-4 w-4 text-[#856262] transition group-hover:translate-x-0.5 group-hover:text-crimson-700" />
                    </div>
                    <div className="mt-3">
                      <p className="font-display text-sm font-bold text-[#1F1212]">
                        House Rules &amp; Quiet Nudge
                      </p>
                      <p className="mt-0.5 text-xs text-[#6B4B4B]">
                        Read residence policies, acknowledge guidelines, or send an anonymous quiet nudge.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTenantTab('safety')}
                    className="group flex flex-col justify-between rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] p-4 text-left transition hover:border-crimson-300 hover:bg-crimson-50/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                        <ShieldAlert className="h-4 w-4" />
                      </span>
                      <ArrowRight className="h-4 w-4 text-[#856262] transition group-hover:translate-x-0.5 group-hover:text-crimson-700" />
                    </div>
                    <div className="mt-3">
                      <p className="font-display text-sm font-bold text-[#1F1212]">
                        Safety &amp; Emergency Hub
                      </p>
                      <p className="mt-0.5 text-xs text-[#6B4B4B]">
                        Verified safety checklist ({trustScore?.safety_checklist_pct ?? 100}%), reviews, exits &amp; 24/7 hotlines.
                      </p>
                    </div>
                  </button>
                </div>
              </section>
            </>
          )}

          {/* Admin AI Property Monitoring Engine (Gemini API) */}
          {isAdmin && <AiMonitoringCard />}

          {/* Balanced 2-Column Content Area */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Column: Occupancy Summary + Recent Invoices */}
            <div className="space-y-6 lg:col-span-7">
              <div className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#1F1212]">
                      Room Occupancy
                    </h2>
                    <p className="text-xs text-[#6B4B4B]">
                      {kpis.total_rooms} total units across the residence
                    </p>
                  </div>
                  <Link
                    to="/room-map"
                    className="inline-flex items-center gap-1 text-xs font-bold text-crimson-700 hover:underline"
                  >
                    Open Room Map <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-[#F5E6E6]">
                  {kpis.total_rooms > 0 && (
                    <>
                      <div
                        style={{ width: `${(kpis.occupied_rooms / kpis.total_rooms) * 100}%` }}
                        className={isAdmin ? 'bg-crimson-600 transition-all' : 'bg-[#E11D48] transition-all'}
                      />
                      <div
                        style={{ width: `${(kpis.available_rooms / kpis.total_rooms) * 100}%` }}
                        className="bg-emerald-500 transition-all"
                      />
                      <div
                        style={{ width: `${(kpis.maintenance_rooms / kpis.total_rooms) * 100}%` }}
                        className="bg-amber-400 transition-all"
                      />
                    </>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl bg-crimson-50/70 py-2.5">
                    <p className="font-display text-lg font-extrabold text-crimson-700">
                      {kpis.occupied_rooms}
                    </p>
                    <p className="text-[11px] font-medium text-[#6B4B4B]">Occupied</p>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 py-2.5">
                    <p className="font-display text-lg font-extrabold text-emerald-700">
                      {kpis.available_rooms}
                    </p>
                    <p className="text-[11px] font-medium text-[#6B4B4B]">Vacant</p>
                  </div>
                  <div className="rounded-xl bg-amber-50/70 py-2.5">
                    <p className="font-display text-lg font-extrabold text-amber-700">
                      {kpis.maintenance_rooms}
                    </p>
                    <p className="text-[11px] font-medium text-[#6B4B4B]">Maintenance</p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#1F1212]">
                      {isAdmin ? 'Recent Invoices' : 'My Recent Bills'}
                    </h2>
                    <p className="text-xs text-[#6B4B4B]">
                      Latest rent and utility statements
                    </p>
                  </div>
                  <Link
                    to="/invoices"
                    className="inline-flex items-center gap-1 text-xs font-bold text-crimson-700 hover:underline"
                  >
                    All invoices <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="mt-4 divide-y divide-[#F4E6E6]">
                  {invoices.slice(0, 4).map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#1F1212]">
                          Room {inv.room_number} • {inv.billing_month}
                        </p>
                        <p className="text-xs text-[#6B4B4B]">
                          {inv.tenant_name} • Due {formatDate(inv.due_date)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-display text-sm font-bold text-[#1F1212]">
                          {formatCurrency(inv.total_amount)}
                        </span>
                        <StatusBadge value={inv.status} />
                      </div>
                    </div>
                  ))}
                  {invoices.length === 0 && (
                    <p className="py-6 text-center text-sm text-[#7C5A5A]">
                      No invoices recorded yet.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Right Column: Clean Tabbed Leases / Maintenance Activity */}
            <div className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs lg:col-span-5">
              <div className="flex items-center justify-between gap-2 border-b border-[#F4E6E6] pb-3">
                <div className="inline-flex rounded-xl bg-[#FAF4F4] p-1">
                  <button
                    type="button"
                    onClick={() => setActivityTab('leases')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      activityTab === 'leases'
                        ? isAdmin
                          ? 'bg-crimson-600 text-white shadow-xs'
                          : 'bg-[#E11D48] text-white shadow-xs'
                        : 'text-[#6B4B4B] hover:text-crimson-700'
                    }`}
                  >
                    Leases ({leases.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivityTab('maintenance')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      activityTab === 'maintenance'
                        ? isAdmin
                          ? 'bg-crimson-600 text-white shadow-xs'
                          : 'bg-[#E11D48] text-white shadow-xs'
                        : 'text-[#6B4B4B] hover:text-crimson-700'
                    }`}
                  >
                    Maintenance ({tickets.length})
                  </button>
                </div>

                <Link
                  to={activityTab === 'leases' ? '/leases' : '/maintenance'}
                  className="inline-flex items-center gap-1 text-xs font-bold text-crimson-700 hover:underline"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {activityTab === 'leases' ? (
                <div className="mt-4 space-y-3">
                  {leases.slice(0, 5).map((lease) => (
                    <div
                      key={lease.id}
                      className="rounded-xl border border-[#F3E2E2] bg-[#FCF9F9] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-[#1F1212]">
                          Room {lease.room_number} — {lease.tenant_name}
                        </p>
                        <StatusBadge value={lease.status} />
                      </div>
                      <p className="mt-1 text-xs text-[#6B4B4B]">
                        {formatDate(lease.start_date)} → {formatDate(lease.end_date)} •{' '}
                        <span className="font-semibold text-crimson-700">
                          {formatCurrency(lease.monthly_rent)}/mo
                        </span>
                      </p>
                    </div>
                  ))}
                  {leases.length === 0 && (
                    <p className="py-10 text-center text-sm text-[#7C5A5A]">
                      No lease contracts yet.
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {tickets.slice(0, 5).map((t) => (
                    <div
                      key={t.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-[#F3E2E2] bg-[#FCF9F9] p-3.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {t.status === 'resolved' || t.status === 'closed' ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          ) : (
                            <AlertCircle className="h-4 w-4 shrink-0 text-crimson-600" />
                          )}
                          <p className="truncate text-sm font-semibold text-[#1F1212]">{t.title}</p>
                        </div>
                        <p className="mt-1 text-xs text-[#6B4B4B]">
                          Room {t.room_number} • {t.reporter_name}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <StatusBadge value={t.priority} />
                        <StatusBadge value={t.status} />
                      </div>
                    </div>
                  ))}
                  {tickets.length === 0 && (
                    <p className="py-10 text-center text-sm text-[#7C5A5A]">
                      No maintenance requests filed.
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
