const BADGE_STYLES: Record<string, string> = {
  // Room statuses
  available: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  occupied: 'bg-crimson-50 text-crimson-700 ring-crimson-200',
  maintenance: 'bg-amber-50 text-amber-800 ring-amber-200',

  // Lease statuses
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  ended: 'bg-stone-100 text-stone-700 ring-stone-200',
  cancelled: 'bg-red-50 text-red-700 ring-red-200',

  // Invoice statuses
  paid: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  unpaid: 'bg-amber-50 text-amber-800 ring-amber-200',
  overdue: 'bg-crimson-100 text-crimson-800 ring-crimson-300',

  // Maintenance statuses
  open: 'bg-crimson-50 text-crimson-700 ring-crimson-200',
  in_progress: 'bg-amber-50 text-amber-800 ring-amber-200',
  resolved: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  closed: 'bg-stone-100 text-stone-700 ring-stone-200',

  // Ticket priorities
  low: 'bg-stone-100 text-stone-700 ring-stone-200',
  medium: 'bg-amber-50 text-amber-800 ring-amber-200',
  high: 'bg-orange-50 text-orange-800 ring-orange-200',
  urgent: 'bg-crimson-600 text-white ring-crimson-700',

  // Roles
  admin: 'bg-crimson-700 text-white ring-crimson-800',
  tenant: 'bg-rose-50 text-crimson-800 ring-crimson-200',

  // Digital Room Inspection types & grades
  move_in: 'bg-crimson-50 text-crimson-800 ring-crimson-200',
  routine: 'bg-sky-50 text-sky-800 ring-sky-200',
  move_out: 'bg-stone-100 text-stone-700 ring-stone-200',
  passed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  minor_issues: 'bg-amber-50 text-amber-800 ring-amber-200',
  failed: 'bg-crimson-100 text-crimson-800 ring-crimson-300',
  good: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  fair: 'bg-amber-50 text-amber-800 ring-amber-200',
  needs_repair: 'bg-crimson-100 text-crimson-800 ring-crimson-300',

  // Safety categories
  fire_safety: 'bg-crimson-50 text-crimson-800 ring-crimson-200',
  security: 'bg-rose-50 text-rose-800 ring-rose-200',
  sanitation: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  structural: 'bg-amber-50 text-amber-800 ring-amber-200',

  // Payment methods
  gcash: 'bg-blue-50 text-blue-700 ring-blue-200',
  paymaya: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  card: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  grab_pay: 'bg-green-50 text-green-700 ring-green-200',
  qrph: 'bg-rose-50 text-rose-700 ring-rose-200',
  xendit: 'bg-sky-50 text-sky-700 ring-sky-200',
  paymongo: 'bg-violet-50 text-violet-700 ring-violet-200',
  cash: 'bg-teal-50 text-teal-700 ring-teal-200',

  // Interactive Room Map reserved status
  reserved: 'bg-purple-50 text-purple-800 ring-purple-200',

  // House Rule categories
  curfew: 'bg-crimson-50 text-crimson-800 ring-crimson-200',
  visitors: 'bg-rose-50 text-rose-800 ring-rose-200',
  cleanliness: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  noise: 'bg-amber-50 text-amber-800 ring-amber-200',
  payments: 'bg-blue-50 text-blue-700 ring-blue-200',
  safety: 'bg-orange-50 text-orange-800 ring-orange-200',
  general: 'bg-stone-100 text-stone-700 ring-stone-200',

  // Alert severities
  warning: 'bg-amber-50 text-amber-800 ring-amber-200',
  info: 'bg-sky-50 text-sky-800 ring-sky-200',
};

const LABEL_MAP: Record<string, string> = {
  in_progress: 'In Progress',
  admin: 'Admin',
  tenant: 'Tenant',
  move_in: 'Move-In',
  move_out: 'Move-Out',
  minor_issues: 'Minor Issues',
  needs_repair: 'Needs Repair',
  fire_safety: 'Fire Safety',
  gcash: 'GCash',
  paymaya: 'Maya',
  card: 'Card',
  grab_pay: 'GrabPay',
  qrph: 'QRPh',
  xendit: 'Xendit',
  paymongo: 'PayMongo',
  cash: 'Cash',
};

export function StatusBadge({ value }: { value: string }) {
  const cls =
    BADGE_STYLES[value] ?? 'bg-stone-100 text-stone-700 ring-stone-200';
  const label =
    LABEL_MAP[value] ??
    value
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${cls}`}
    >
      {label}
    </span>
  );
}
