import {
  fetchHouseRules,
  fetchInvoices,
  fetchLeases,
  fetchMaintenanceTickets,
  fetchRoomInspections,
  fetchRoomsWithUtilities,
} from './api';
import { formatCurrency, formatDate } from './format';
import type { Profile, SmartAlert } from '../types/database';

function daysBetween(targetIso: string, now: Date): number {
  const target = new Date(targetIso);
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  ).getTime();
  return Math.round((startOfTarget - startOfNow) / (1000 * 60 * 60 * 24));
}

/**
 * Computes real-time Smart Alerts & Reminders across rent due dates,
 * expiring/pending leases, open maintenance tickets, room inspection
 * schedules/sign-offs, and unacknowledged house rules.
 */
export async function fetchSmartAlerts(user: Profile): Promise<SmartAlert[]> {
  const isAdmin = user.role === 'admin';
  const now = new Date();

  const results = await Promise.allSettled([
    fetchInvoices(user),
    fetchLeases(user),
    fetchMaintenanceTickets(user),
    fetchRoomInspections(),
    fetchRoomsWithUtilities(),
    fetchHouseRules(user),
  ]);

  const invoices = results[0].status === 'fulfilled' ? results[0].value : [];
  const leases = results[1].status === 'fulfilled' ? results[1].value : [];
  const tickets = results[2].status === 'fulfilled' ? results[2].value : [];
  const inspections = results[3].status === 'fulfilled' ? results[3].value : [];
  const rooms = results[4].status === 'fulfilled' ? results[4].value : [];
  const rules = results[5].status === 'fulfilled' ? results[5].value : [];

  const alerts: SmartAlert[] = [];

  // 1. Overdue & Upcoming Rent Due Dates (within 10 days)
  for (const inv of invoices) {
    if (inv.status === 'paid') continue;
    const diff = daysBetween(inv.due_date, now);
    if (inv.status === 'overdue' || diff < 0) {
      alerts.push({
        id: `alert-rent-overdue-${inv.id}`,
        category: 'rent',
        severity: 'urgent',
        title: `Overdue Rent — Room ${inv.room_number} (${inv.billing_month})`,
        message: `${isAdmin ? `${inv.tenant_name}'s invoice` : 'Your monthly bill'} of ${formatCurrency(inv.total_amount)} was due on ${formatDate(inv.due_date)} (${Math.abs(diff)} day(s) overdue).`,
        due_or_date: inv.due_date,
        action_label: isAdmin ? 'View Billing' : 'Pay Now',
        action_to: '/invoices',
      });
    } else if (diff <= 10) {
      alerts.push({
        id: `alert-rent-due-${inv.id}`,
        category: 'rent',
        severity: diff <= 3 ? 'urgent' : 'warning',
        title: `Upcoming Rent Due — Room ${inv.room_number} (${inv.billing_month})`,
        message: `${formatCurrency(inv.total_amount)} is due ${diff === 0 ? 'today' : `in ${diff} day(s)`} (${formatDate(inv.due_date)}).`,
        due_or_date: inv.due_date,
        action_label: isAdmin ? 'View Billing' : 'Pay Now',
        action_to: '/invoices',
      });
    }
  }

  // 2. Pending & Expiring Leases (within 60 days)
  for (const lease of leases) {
    if (lease.status === 'pending' && isAdmin) {
      alerts.push({
        id: `alert-lease-pending-${lease.id}`,
        category: 'lease',
        severity: 'warning',
        title: `Pending Lease Request — Room ${lease.room_number}`,
        message: `${lease.tenant_name} requested a lease starting ${formatDate(lease.start_date)} (${formatCurrency(lease.monthly_rent)}/mo).`,
        due_or_date: lease.start_date,
        action_label: 'Review Lease',
        action_to: '/leases',
      });
    }
    if (lease.status === 'active') {
      const daysLeft = daysBetween(lease.end_date, now);
      if (daysLeft < 0) {
        alerts.push({
          id: `alert-lease-expired-${lease.id}`,
          category: 'lease',
          severity: 'urgent',
          title: `Lease Term Ended — Room ${lease.room_number}`,
          message: `${isAdmin ? `${lease.tenant_name}'s` : 'Your'} active lease ended ${Math.abs(daysLeft)} day(s) ago on ${formatDate(lease.end_date)}. Renew the contract or mark it as Ended to free the room.`,
          due_or_date: lease.end_date,
          action_label: isAdmin ? 'Manage Lease' : 'View Lease',
          action_to: '/leases',
        });
      } else if (daysLeft <= 60) {
        alerts.push({
          id: `alert-lease-expiring-${lease.id}`,
          category: 'lease',
          severity: daysLeft <= 15 ? 'urgent' : 'warning',
          title: `Lease Expiring Soon — Room ${lease.room_number}`,
          message: `${isAdmin ? `${lease.tenant_name}'s` : 'Your'} lease expires in ${daysLeft} day(s) on ${formatDate(lease.end_date)}. Plan renewal or move-out inspection.`,
          due_or_date: lease.end_date,
          action_label: 'View Lease',
          action_to: '/leases',
        });
      }
    }
  }

  // 3. Pending / Urgent Maintenance Tickets
  for (const t of tickets) {
    if (t.status === 'open' || t.status === 'in_progress') {
      const isUrgent = t.priority === 'urgent' || t.priority === 'high';
      alerts.push({
        id: `alert-maint-${t.id}`,
        category: 'maintenance',
        severity: isUrgent ? 'urgent' : 'warning',
        title: `${t.status === 'open' ? 'Open' : 'In-Progress'} Maintenance — Room ${t.room_number}`,
        message: `${t.title} (${t.priority.toUpperCase()} priority) • Reported by ${t.reporter_name}.`,
        due_or_date: t.created_at,
        action_label: 'Open Ticket',
        action_to: '/maintenance',
      });
    }
  }

  // 4. Admin: flag occupied rooms with no inspection in the last 60 days
  if (isAdmin) {
    for (const room of rooms) {
      if (room.status !== 'occupied') continue;
      const latestInsp = inspections.find((i) => i.room_id === room.id);
      const daysSince = latestInsp ? -daysBetween(latestInsp.inspection_date, now) : 999;
      if (daysSince > 60) {
        alerts.push({
          id: `alert-insp-due-${room.id}`,
          category: 'inspection',
          severity: 'info',
          title: `Routine Inspection Due — Room ${room.room_number}`,
          message: latestInsp
            ? `Last inspected ${daysSince} days ago (${formatDate(latestInsp.inspection_date)}). Schedule a routine condition check.`
            : `Room ${room.room_number} is occupied and has no logged digital inspection yet.`,
          due_or_date: now.toISOString(),
          action_label: 'Log Inspection',
          action_to: '/inspections',
        });
      }
    }
  }

  // 5. Unacknowledged Mandatory House Rules (Tenants)
  if (!isAdmin) {
    const unreadMandatory = rules.filter((r) => r.is_mandatory && !r.acknowledged_by_me);
    if (unreadMandatory.length > 0) {
      alerts.push({
        id: 'alert-rules-unread',
        category: 'rules',
        severity: 'info',
        title: `${unreadMandatory.length} House Rule(s) Awaiting Acknowledgement`,
        message: 'Review the Digital House Rules & Policies and confirm that you have read them.',
        due_or_date: now.toISOString(),
        action_label: 'Read House Rules',
        action_to: '/house-rules',
      });
    }
  }

  const severityOrder = { urgent: 0, warning: 1, info: 2 };
  return alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
}
