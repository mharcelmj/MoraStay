import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ListChecks,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchBoardingHouseTrustScore,
  fetchCommunitySuggestions,
  fetchDashboardKpis,
  fetchInvoices,
  fetchLeases,
  fetchMaintenanceTickets,
  fetchQuietNudges,
  fetchRoomInspections,
  fetchRoomsWithUtilities,
  fetchRoomWaitlist,
  fetchSafetyChecklist,
  fetchTenantReviews,
} from '../lib/api';
import { runAiPropertyMonitor, type AiMonitoringReport } from '../lib/aiApi';

const SEVERITY_STYLES = {
  high: 'border-crimson-200 bg-crimson-50/75 text-crimson-900',
  medium: 'border-amber-200 bg-amber-50/75 text-amber-950',
  low: 'border-stone-200 bg-stone-50 text-stone-800',
};

const SEVERITY_BADGE = {
  high: 'bg-crimson-600 text-white',
  medium: 'bg-amber-500 text-white',
  low: 'bg-stone-600 text-white',
};

export function AiMonitoringCard() {
  const { user } = useAuth();
  const [report, setReport] = useState<AiMonitoringReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!user || user.role !== 'admin') return null;

  const handleRunScan = async () => {
    setLoading(true);
    setError('');
    try {
      const [
        kpis,
        trust,
        rooms,
        leases,
        invoices,
        tickets,
        inspections,
        safetyChecklist,
        reviews,
        nudges,
        waitlist,
        suggestions,
      ] = await Promise.all([
        fetchDashboardKpis(),
        fetchBoardingHouseTrustScore(),
        fetchRoomsWithUtilities(),
        fetchLeases(user),
        fetchInvoices(user),
        fetchMaintenanceTickets(user),
        fetchRoomInspections(),
        fetchSafetyChecklist(),
        fetchTenantReviews(),
        fetchQuietNudges(),
        fetchRoomWaitlist(user),
        fetchCommunitySuggestions(user),
      ]);

      const snapshot = {
        today: new Date().toISOString().slice(0, 10),
        kpis,
        trust_score: {
          composite_trust_score: trust.composite_trust_score,
          safety_checklist_pct: trust.safety_checklist_pct,
          inspection_pass_pct: trust.inspection_pass_pct,
          avg_rating: trust.avg_rating,
          total_reviews: trust.total_reviews,
        },
        rooms: rooms.map((r) => ({
          room_number: r.room_number,
          floor: r.floor,
          type: r.room_type,
          status: r.status,
          total_monthly_package: r.total_monthly_package,
        })),
        leases: leases.map((l) => ({
          room_number: l.room_number,
          tenant_name: l.tenant_name,
          end_date: l.end_date,
          status: l.status,
        })),
        invoices: invoices.map((i) => ({
          room_number: i.room_number,
          tenant_name: i.tenant_name,
          billing_month: i.billing_month,
          due_date: i.due_date,
          total_amount: i.total_amount,
          status: i.status,
        })),
        maintenance_tickets: tickets.map((t) => ({
          room_number: t.room_number,
          title: t.title,
          priority: t.priority,
          status: t.status,
        })),
        inspections_summary: {
          total: inspections.length,
          unacknowledged: inspections.filter((i) => !i.tenant_acknowledged && i.lease_id).length,
          failed_or_minor: inspections.filter((i) => i.overall_status !== 'passed').length,
        },
        unverified_safety_items: safetyChecklist
          .filter((s) => !s.is_verified)
          .map((s) => ({ title: s.title, category: s.category, weight: s.weight })),
        active_quiet_nudges: nudges
          .filter((n) => n.status === 'active')
          .map((n) => ({ floor: n.floor, reason: n.reason })),
        waitlist_count: waitlist.length,
        waitlist_rooms: waitlist.map((w) => w.room_number),
        recent_reviews: reviews.slice(0, 5).map((r) => ({
          room_number: r.room_number,
          safety: r.safety_rating,
          cleanliness: r.cleanliness_rating,
          responsiveness: r.landlord_responsiveness,
          comment: r.comment,
        })),
        open_suggestions: suggestions
          .filter((s) => s.status !== 'planned')
          .map((s) => ({ category: s.category, message: s.message })),
      };

      const result = await runAiPropertyMonitor(snapshot);
      setReport(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run AI Property Monitoring.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-crimson-600 to-[#6B0F1A] text-white shadow-xs">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-extrabold text-[#1F1212]">
                AI Property Monitoring
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-crimson-50 px-2 py-0.5 text-[10px] font-bold text-crimson-700 ring-1 ring-crimson-200 uppercase">
                <Sparkles className="h-2.5 w-2.5" />
                Gemini Powered
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#6B4B4B]">
              Scans live KPIs, overdue billing, expiring leases, recurring repairs, safety audits,
              and resident sentiment for early risk detection.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleRunScan}
          className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-crimson-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-crimson-700 disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Scanning Property...
            </>
          ) : report ? (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Re-Scan Operations
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              Run AI Health Scan
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-crimson-200 bg-crimson-50 px-4 py-3 text-xs font-medium text-crimson-800">
          {error}
        </div>
      )}

      {report && (
        <div className="mt-5 space-y-4 border-t border-[#F4E6E6] pt-4">
          {/* Health Score + Headline */}
          <div className="flex flex-col gap-3 rounded-xl bg-[#FCF8F8] p-4 ring-1 ring-[#EFE0E0] sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#7F1D1D] to-[#580C15] text-white">
                <span className="font-display text-xl font-black leading-none">
                  {report.health_score}
                </span>
                <span className="text-[9px] font-semibold text-rose-200">/100</span>
              </div>
              <div>
                <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800 uppercase">
                  {report.status_label}
                </span>
                <p className="mt-1 text-sm font-bold text-[#1F1212]">{report.headline}</p>
              </div>
            </div>
          </div>

          {/* Detected Risks */}
          {report.risks.length > 0 && (
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-[#7C5A5A] uppercase">
                <AlertTriangle className="h-3.5 w-3.5 text-crimson-600" />
                Detected Risks & Early Warnings ({report.risks.length})
              </p>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {report.risks.map((risk, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl border p-3.5 text-xs ${
                      SEVERITY_STYLES[risk.severity] ?? SEVERITY_STYLES.low
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          SEVERITY_BADGE[risk.severity] ?? SEVERITY_BADGE.low
                        }`}
                      >
                        {risk.severity}
                      </span>
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold uppercase ring-1 ring-black/10">
                        {risk.category}
                      </span>
                      <span className="font-display font-bold">{risk.title}</span>
                    </div>
                    <p className="mt-1.5 leading-relaxed opacity-90">{risk.detail}</p>
                    <p className="mt-1.5 font-semibold">Recommended: {risk.action}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Highlights & Next Actions */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {report.highlights.length > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-emerald-900 uppercase">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Positive Highlights
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-emerald-950">
                  {report.highlights.map((h, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {report.next_actions.length > 0 && (
              <div className="rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-[#5C3D3D] uppercase">
                  <ListChecks className="h-3.5 w-3.5 text-crimson-600" />
                  Priority Next Actions
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-[#3D2222]">
                  {report.next_actions.map((a, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="font-bold text-crimson-700">{i + 1}.</span>
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
