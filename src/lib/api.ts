import { isSupabaseConfigured, supabase } from './supabase';
import {
  generateId,
  loadDemoDb,
  saveDemoDb,
  syncRoomOccupancyInDemo,
} from './demoStore';
import {
  encodeRoomDescriptionLayout,
  parseRoomDescriptionLayout,
} from './roomLayout';
import type {
  BoardingHouseTrustScore,
  CommunityPoll,
  CommunitySuggestion,
  ConditionGrade,
  DashboardKpiSummary,
  DirectMessage,
  EmergencyResource,
  EmergencyResourceType,
  GroupChatMember,
  HouseRule,
  InspectionStatus,
  InspectionType,
  InvoiceDetail,
  InvoiceStatus,
  Lease,
  LeaseStatus,
  MaintenanceTicket,
  MessageContact,
  PaymentMethod,
  Profile,
  QuietNudge,
  QuietNudgeStatus,
  Room,
  RoomInspection,
  RoomMapLayout,
  RoomStatus,
  RoomType,
  RoomWaitlistEntry,
  RoomWithUtilities,
  RuleCategory,
  SafetyCategory,
  SafetyChecklistItem,
  SuggestionStatus,
  TenantReview,
  TicketPriority,
  TicketStatus,
  Utility,
} from '../types/database';

// ============================================================================
// ROOMS & M:N ROOM UTILITIES
// ============================================================================

export async function fetchRoomsWithUtilities(filters?: {
  search?: string;
  status?: string;
  roomType?: string;
  floor?: string;
}): Promise<RoomWithUtilities[]> {
  if (isSupabaseConfigured && supabase) {
    let query = supabase
      .from('rooms')
      .select(
        `
        *,
        room_utilities (
          utility_id,
          monthly_fee,
          utilities ( id, name )
        )
      `
      )
      .order('room_number', { ascending: true });

    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }
    if (filters?.roomType && filters.roomType !== 'all') {
      query = query.eq('room_type', filters.roomType);
    }
    if (filters?.floor && filters.floor !== 'all') {
      query = query.eq('floor', Number(filters.floor));
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      query = query.or(`room_number.ilike.%${q}%,description.ilike.%${q}%`);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data ?? []).map((r: any) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const utils = (r.room_utilities ?? []).map((ru: any) => ({
        utility_id: ru.utility_id,
        name: ru.utilities?.name ?? 'Utility',
        monthly_fee: Number(ru.monthly_fee),
      }));
      const totalUtils = utils.reduce(
        (sum: number, u: { monthly_fee: number }) => sum + u.monthly_fee,
        0
      );
      const parsed = parseRoomDescriptionLayout(r.description, r.map_layout ?? null);
      return {
        id: r.id,
        room_number: r.room_number,
        floor: r.floor,
        room_type: r.room_type,
        capacity: r.capacity,
        monthly_rate: Number(r.monthly_rate),
        status: r.status,
        description: parsed.description,
        image_url: r.image_url ?? null,
        map_layout: parsed.map_layout,
        created_at: r.created_at,
        utilities: utils,
        total_utilities_fee: totalUtils,
        total_monthly_package: Number(r.monthly_rate) + totalUtils,
      };
    });
  }

  // Demo Mode
  const db = loadDemoDb();
  let rooms = [...db.rooms].sort((a, b) => a.room_number.localeCompare(b.room_number));

  if (filters?.status && filters.status !== 'all') {
    rooms = rooms.filter((r) => r.status === filters.status);
  }
  if (filters?.roomType && filters.roomType !== 'all') {
    rooms = rooms.filter((r) => r.room_type === filters.roomType);
  }
  if (filters?.floor && filters.floor !== 'all') {
    rooms = rooms.filter((r) => r.floor === Number(filters.floor));
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    rooms = rooms.filter((r) => {
      const parsed = parseRoomDescriptionLayout(r.description, r.map_layout ?? null);
      return (
        r.room_number.toLowerCase().includes(q) ||
        (parsed.description ?? '').toLowerCase().includes(q) ||
        r.room_type.toLowerCase().includes(q)
      );
    });
  }

  return rooms.map((r) => {
    const utils = db.room_utilities
      .filter((ru) => ru.room_id === r.id)
      .map((ru) => {
        const u = db.utilities.find((x) => x.id === ru.utility_id);
        return {
          utility_id: ru.utility_id,
          name: u?.name ?? 'Utility',
          monthly_fee: Number(ru.monthly_fee),
        };
      });
    const totalUtils = utils.reduce((sum, u) => sum + u.monthly_fee, 0);
    const parsed = parseRoomDescriptionLayout(r.description, r.map_layout ?? null);
    return {
      ...r,
      description: parsed.description,
      map_layout: parsed.map_layout,
      utilities: utils,
      total_utilities_fee: totalUtils,
      total_monthly_package: Number(r.monthly_rate) + totalUtils,
    };
  });
}

export async function createRoom(input: {
  room_number: string;
  floor: number;
  room_type: RoomType;
  capacity: number;
  monthly_rate: number;
  status: RoomStatus;
  description: string;
  image_url?: string | null;
  map_layout?: RoomMapLayout | null;
}): Promise<Room> {
  if (isSupabaseConfigured && supabase) {
    const { map_layout, description, ...rest } = input;
    const encodedDescription = encodeRoomDescriptionLayout(description, map_layout);
    const { data, error } = await supabase
      .from('rooms')
      .insert({
        ...rest,
        room_number: rest.room_number.trim(),
        description: encodedDescription,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    const parsed = parseRoomDescriptionLayout(data.description, map_layout ?? null);
    return {
      ...(data as Room),
      description: parsed.description,
      map_layout: parsed.map_layout,
    };
  }

  const db = loadDemoDb();
  if (db.rooms.some((r) => r.room_number.toLowerCase() === input.room_number.trim().toLowerCase())) {
    throw new Error(`Room ${input.room_number} already exists.`);
  }
  const parsed = parseRoomDescriptionLayout(input.description, input.map_layout ?? null);
  const created: Room = {
    id: generateId('r'),
    room_number: input.room_number.trim(),
    floor: input.floor,
    room_type: input.room_type,
    capacity: input.capacity,
    monthly_rate: input.monthly_rate,
    status: input.status,
    description: parsed.description,
    image_url: input.image_url ?? null,
    map_layout: parsed.map_layout,
    created_at: new Date().toISOString(),
  };
  db.rooms.push(created);
  saveDemoDb(db);
  return created;
}

export async function updateRoom(
  id: string,
  input: Partial<Omit<Room, 'id' | 'created_at'>>
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { map_layout, description, ...rest } = input;
    const payload: Record<string, unknown> = { ...rest };
    if ('description' in input || 'map_layout' in input) {
      let baseDescription = description;
      let nextLayout = map_layout;
      if (!('description' in input) || !('map_layout' in input)) {
        const { data: existing } = await supabase
          .from('rooms')
          .select('description')
          .eq('id', id)
          .single();
        const parsedExisting = parseRoomDescriptionLayout(existing?.description ?? null);
        if (!('description' in input)) baseDescription = parsedExisting.description;
        if (!('map_layout' in input)) nextLayout = parsedExisting.map_layout;
      }
      payload.description = encodeRoomDescriptionLayout(baseDescription, nextLayout);
    }
    const { error } = await supabase.from('rooms').update(payload).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const idx = db.rooms.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error('Room not found.');
  const existing = db.rooms[idx];
  const nextDescription =
    'description' in input
      ? (input.description?.trim() || null)
      : existing.description;
  const nextLayout =
    'map_layout' in input
      ? (input.map_layout ?? null)
      : (existing.map_layout ?? null);
  db.rooms[idx] = {
    ...existing,
    ...input,
    description: nextDescription,
    map_layout: nextLayout,
  };
  saveDemoDb(db);
}

export async function deleteRoom(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('rooms').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (db.leases.some((l) => l.room_id === id)) {
    throw new Error('Cannot delete room with existing lease records (ON DELETE RESTRICT).');
  }
  if (db.maintenance_tickets.some((t) => t.room_id === id)) {
    throw new Error('Cannot delete room with maintenance tickets (ON DELETE RESTRICT).');
  }
  db.rooms = db.rooms.filter((r) => r.id !== id);
  db.room_utilities = db.room_utilities.filter((ru) => ru.room_id !== id);
  saveDemoDb(db);
}

// ============================================================================
// UTILITIES CATALOG & M:N ROOM_UTILITIES ASSIGNMENT
// ============================================================================

export async function fetchUtilities(): Promise<Utility[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('utilities')
      .select('*')
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as Utility[];
  }

  const db = loadDemoDb();
  return [...db.utilities].sort((a, b) => a.name.localeCompare(b.name));
}

export async function createUtility(input: {
  name: string;
  description: string;
  default_monthly_fee: number;
  is_active: boolean;
}): Promise<Utility> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('utilities')
      .insert(input)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as Utility;
  }

  const db = loadDemoDb();
  if (db.utilities.some((u) => u.name.toLowerCase() === input.name.trim().toLowerCase())) {
    throw new Error(`Utility "${input.name}" already exists.`);
  }
  const created: Utility = {
    id: generateId('u'),
    name: input.name.trim(),
    description: input.description.trim() || null,
    default_monthly_fee: input.default_monthly_fee,
    is_active: input.is_active,
    created_at: new Date().toISOString(),
  };
  db.utilities.push(created);
  saveDemoDb(db);
  return created;
}

export async function updateUtility(
  id: string,
  input: Partial<Omit<Utility, 'id' | 'created_at'>>
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('utilities').update(input).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const idx = db.utilities.findIndex((u) => u.id === id);
  if (idx === -1) throw new Error('Utility not found.');
  db.utilities[idx] = { ...db.utilities[idx], ...input };
  saveDemoDb(db);
}

export async function deleteUtility(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('utilities').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (db.room_utilities.some((ru) => ru.utility_id === id)) {
    throw new Error('Cannot delete utility currently assigned to a room (ON DELETE RESTRICT).');
  }
  db.utilities = db.utilities.filter((u) => u.id !== id);
  saveDemoDb(db);
}

export async function saveRoomUtilities(
  roomId: string,
  assignments: Array<{ utility_id: string; monthly_fee: number }>
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error: delError } = await supabase
      .from('room_utilities')
      .delete()
      .eq('room_id', roomId);
    if (delError) throw new Error(delError.message);

    if (assignments.length > 0) {
      const { error: insError } = await supabase.from('room_utilities').insert(
        assignments.map((a) => ({
          room_id: roomId,
          utility_id: a.utility_id,
          monthly_fee: a.monthly_fee,
        }))
      );
      if (insError) throw new Error(insError.message);
    }
    return;
  }

  const db = loadDemoDb();
  const now = new Date().toISOString();
  db.room_utilities = db.room_utilities.filter((ru) => ru.room_id !== roomId);
  for (const a of assignments) {
    db.room_utilities.push({
      room_id: roomId,
      utility_id: a.utility_id,
      monthly_fee: a.monthly_fee,
      assigned_at: now,
    });
  }
  saveDemoDb(db);
}

// ============================================================================
// LEASES
// ============================================================================

export async function fetchLeases(
  user: Profile,
  filters?: { search?: string; status?: string }
): Promise<Lease[]> {
  if (isSupabaseConfigured && supabase) {
    let query = supabase
      .from('leases')
      .select(
        `
        *,
        profiles:profiles!tenant_id ( full_name, email ),
        rooms:rooms!room_id ( room_number, room_type )
      `
      )
      .order('created_at', { ascending: false });

    if (user.role !== 'admin') {
      query = query.eq('tenant_id', user.id);
    }
    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let rows: Lease[] = (data ?? []).map((l: any) => ({
      id: l.id,
      tenant_id: l.tenant_id,
      room_id: l.room_id,
      start_date: l.start_date,
      end_date: l.end_date,
      monthly_rent: Number(l.monthly_rent),
      security_deposit: Number(l.security_deposit),
      status: l.status,
      notes: l.notes,
      created_at: l.created_at,
      tenant_name: l.profiles?.full_name ?? 'Unknown',
      tenant_email: l.profiles?.email ?? '',
      room_number: l.rooms?.room_number ?? '—',
      room_type: l.rooms?.room_type,
    }));

    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (l) =>
          (l.tenant_name ?? '').toLowerCase().includes(q) ||
          (l.room_number ?? '').toLowerCase().includes(q) ||
          (l.notes ?? '').toLowerCase().includes(q)
      );
    }
    return rows;
  }

  // Demo Mode (enforces tenant RLS ownership)
  const db = loadDemoDb();
  let leases = db.leases.map((l) => {
    const t = db.profiles.find((p) => p.id === l.tenant_id);
    const r = db.rooms.find((rm) => rm.id === l.room_id);
    return {
      ...l,
      tenant_name: t?.full_name ?? 'Unknown Tenant',
      tenant_email: t?.email ?? '',
      room_number: r?.room_number ?? '—',
      room_type: r?.room_type,
    };
  });

  if (user.role !== 'admin') {
    leases = leases.filter((l) => l.tenant_id === user.id);
  }
  if (filters?.status && filters.status !== 'all') {
    leases = leases.filter((l) => l.status === filters.status);
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    leases = leases.filter(
      (l) =>
        (l.tenant_name ?? '').toLowerCase().includes(q) ||
        (l.room_number ?? '').toLowerCase().includes(q) ||
        (l.notes ?? '').toLowerCase().includes(q)
    );
  }
  return leases.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function createLease(input: {
  tenant_id: string;
  room_id: string;
  start_date: string;
  end_date: string;
  monthly_rent: number;
  security_deposit: number;
  status: LeaseStatus;
  notes: string;
}): Promise<void> {
  if (input.end_date <= input.start_date) {
    throw new Error('Lease end date must be after the start date.');
  }

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('leases').insert(input);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.leases.push({
    id: generateId('l'),
    ...input,
    notes: input.notes.trim() || null,
    created_at: new Date().toISOString(),
  });
  syncRoomOccupancyInDemo(db, input.room_id);
  saveDemoDb(db);
}

export async function updateLease(
  id: string,
  input: Partial<{
    room_id: string;
    start_date: string;
    end_date: string;
    monthly_rent: number;
    security_deposit: number;
    status: LeaseStatus;
    notes: string;
  }>
): Promise<void> {
  if (input.start_date && input.end_date && input.end_date <= input.start_date) {
    throw new Error('Lease end date must be after the start date.');
  }

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('leases').update(input).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const idx = db.leases.findIndex((l) => l.id === id);
  if (idx === -1) throw new Error('Lease not found.');
  const oldRoomId = db.leases[idx].room_id;
  db.leases[idx] = { ...db.leases[idx], ...input };
  syncRoomOccupancyInDemo(db, oldRoomId);
  syncRoomOccupancyInDemo(db, db.leases[idx].room_id);
  saveDemoDb(db);
}

export async function deleteLease(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('leases').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (db.invoices.some((i) => i.lease_id === id)) {
    throw new Error('Cannot delete lease that has generated invoices (ON DELETE RESTRICT).');
  }
  const lease = db.leases.find((l) => l.id === id);
  db.leases = db.leases.filter((l) => l.id !== id);
  if (lease) syncRoomOccupancyInDemo(db, lease.room_id);
  saveDemoDb(db);
}

// ============================================================================
// INVOICES (3NF via invoice_details_view)
// ============================================================================

export async function fetchInvoices(
  user: Profile,
  filters?: { search?: string; status?: string; method?: string }
): Promise<InvoiceDetail[]> {
  if (isSupabaseConfigured && supabase) {
    let query = supabase
      .from('invoice_details_view')
      .select('*')
      .order('billing_month', { ascending: false });

    if (user.role !== 'admin') {
      query = query.eq('tenant_id', user.id);
    }
    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }
    if (filters?.method && filters.method !== 'all') {
      query = query.eq('payment_method', filters.method);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let rows: InvoiceDetail[] = (data ?? []).map((i: any) => ({
      ...i,
      rent_amount: Number(i.rent_amount),
      utilities_amount: Number(i.utilities_amount),
      total_amount: Number(i.total_amount),
    }));

    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (i) =>
          i.billing_month.toLowerCase().includes(q) ||
          i.tenant_name.toLowerCase().includes(q) ||
          i.room_number.toLowerCase().includes(q) ||
          (i.payment_reference ?? '').toLowerCase().includes(q) ||
          (i.payment_transaction_id ?? '').toLowerCase().includes(q)
      );
    }
    return rows;
  }

  // Mirrors public.invoice_details_view + RLS
  const db = loadDemoDb();
  let rows: InvoiceDetail[] = db.invoices.map((inv) => {
    const lease = db.leases.find((l) => l.id === inv.lease_id);
    const tenant = db.profiles.find((p) => p.id === lease?.tenant_id);
    const room = db.rooms.find((r) => r.id === lease?.room_id);
    return {
      ...inv,
      tenant_id: lease?.tenant_id ?? '',
      tenant_name: tenant?.full_name ?? 'Unknown',
      tenant_email: tenant?.email ?? '',
      room_id: lease?.room_id ?? '',
      room_number: room?.room_number ?? '—',
      total_amount: Number(inv.rent_amount) + Number(inv.utilities_amount),
    };
  });

  if (user.role !== 'admin') {
    rows = rows.filter((i) => i.tenant_id === user.id);
  }
  if (filters?.status && filters.status !== 'all') {
    rows = rows.filter((i) => i.status === filters.status);
  }
  if (filters?.method && filters.method !== 'all') {
    rows = rows.filter((i) => i.payment_method === filters.method);
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    rows = rows.filter(
      (i) =>
        i.billing_month.toLowerCase().includes(q) ||
        i.tenant_name.toLowerCase().includes(q) ||
        i.room_number.toLowerCase().includes(q) ||
        (i.payment_reference ?? '').toLowerCase().includes(q) ||
        (i.payment_transaction_id ?? '').toLowerCase().includes(q)
    );
  }
  return rows.sort((a, b) => b.billing_month.localeCompare(a.billing_month));
}

export async function createInvoice(input: {
  lease_id: string;
  billing_month: string;
  due_date: string;
  rent_amount: number;
  utilities_amount: number;
  status: InvoiceStatus;
  payment_method?: PaymentMethod | null;
  payment_transaction_id?: string | null;
  payment_reference?: string;
}): Promise<void> {
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  if (input.status === 'unpaid' && input.due_date < todayIso) {
    throw new Error(
      `Due date (${input.due_date}) cannot be earlier than today (${todayIso}) for a new unpaid invoice.`
    );
  }

  const paid_at = input.status === 'paid' ? new Date().toISOString() : null;

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('invoices').insert({
      ...input,
      paid_at,
      payment_method: input.status === 'paid' ? input.payment_method ?? 'cash' : null,
      payment_transaction_id: input.payment_transaction_id ?? null,
      payment_reference: input.payment_reference?.trim() || null,
    });
    if (error) {
      if (error.code === '23505' || error.message.includes('uq_invoice_lease_month')) {
        throw new Error(
          `An invoice for ${input.billing_month} already exists on this lease. Pick a different billing month or edit the existing invoice.`
        );
      }
      throw new Error(error.message);
    }
    return;
  }

  const db = loadDemoDb();
  if (
    db.invoices.some(
      (i) => i.lease_id === input.lease_id && i.billing_month === input.billing_month
    )
  ) {
    throw new Error(
      `An invoice for ${input.billing_month} already exists on this lease.`
    );
  }
  db.invoices.push({
    id: generateId('inv'),
    lease_id: input.lease_id,
    billing_month: input.billing_month,
    due_date: input.due_date,
    rent_amount: input.rent_amount,
    utilities_amount: input.utilities_amount,
    status: input.status,
    payment_method: input.status === 'paid' ? input.payment_method ?? 'cash' : null,
    payment_transaction_id: input.payment_transaction_id ?? null,
    paid_at,
    payment_reference: input.payment_reference?.trim() || null,
    created_at: new Date().toISOString(),
  });
  saveDemoDb(db);
}

export async function updateInvoice(
  id: string,
  input: Partial<{
    due_date: string;
    rent_amount: number;
    utilities_amount: number;
    status: InvoiceStatus;
    payment_method: PaymentMethod | null;
    payment_transaction_id: string | null;
    paid_at: string | null;
    payment_reference: string | null;
  }>
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('invoices').update(input).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const idx = db.invoices.findIndex((i) => i.id === id);
  if (idx === -1) throw new Error('Invoice not found.');
  db.invoices[idx] = { ...db.invoices[idx], ...input };
  saveDemoDb(db);
}

export async function deleteInvoice(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('invoices').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.invoices = db.invoices.filter((i) => i.id !== id);
  saveDemoDb(db);
}

// ============================================================================
// MAINTENANCE TICKETS
// ============================================================================

export async function fetchMaintenanceTickets(
  user: Profile,
  filters?: { search?: string; status?: string; priority?: string }
): Promise<MaintenanceTicket[]> {
  if (isSupabaseConfigured && supabase) {
    let query = supabase
      .from('maintenance_tickets')
      .select(
        `
        *,
        rooms:rooms!room_id ( room_number ),
        profiles:profiles!reported_by ( full_name )
      `
      )
      .order('created_at', { ascending: false });

    if (user.role !== 'admin') {
      query = query.eq('reported_by', user.id);
    }
    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }
    if (filters?.priority && filters.priority !== 'all') {
      query = query.eq('priority', filters.priority);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let rows: MaintenanceTicket[] = (data ?? []).map((t: any) => ({
      id: t.id,
      room_id: t.room_id,
      reported_by: t.reported_by,
      title: t.title,
      description: t.description,
      priority: t.priority,
      status: t.status,
      progress_note: t.progress_note ?? null,
      proof_image_url: t.proof_image_url ?? null,
      created_at: t.created_at,
      updated_at: t.updated_at,
      room_number: t.rooms?.room_number ?? '—',
      reporter_name: t.profiles?.full_name ?? 'Unknown',
    }));

    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          (t.room_number ?? '').toLowerCase().includes(q)
      );
    }
    return rows;
  }

  // Demo Mode with RLS scoping
  const db = loadDemoDb();
  let rows = db.maintenance_tickets.map((t) => {
    const room = db.rooms.find((r) => r.id === t.room_id);
    const reporter = db.profiles.find((p) => p.id === t.reported_by);
    return {
      ...t,
      room_number: room?.room_number ?? '—',
      reporter_name: reporter?.full_name ?? 'Unknown',
    };
  });

  if (user.role !== 'admin') {
    rows = rows.filter((t) => t.reported_by === user.id);
  }
  if (filters?.status && filters.status !== 'all') {
    rows = rows.filter((t) => t.status === filters.status);
  }
  if (filters?.priority && filters.priority !== 'all') {
    rows = rows.filter((t) => t.priority === filters.priority);
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    rows = rows.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.room_number ?? '').toLowerCase().includes(q)
    );
  }
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function createMaintenanceTicket(input: {
  room_id: string;
  reported_by: string;
  title: string;
  description: string;
  priority: TicketPriority;
}): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('maintenance_tickets').insert({
      ...input,
      status: 'open',
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const now = new Date().toISOString();
  db.maintenance_tickets.push({
    id: generateId('mt'),
    ...input,
    status: 'open',
    created_at: now,
    updated_at: now,
  });
  saveDemoDb(db);
}

export async function updateMaintenanceTicket(
  id: string,
  input: Partial<{
    title: string;
    description: string;
    priority: TicketPriority;
    status: TicketStatus;
    progress_note: string | null;
    proof_image_url: string | null;
  }>
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('maintenance_tickets')
      .update(input)
      .eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const idx = db.maintenance_tickets.findIndex((t) => t.id === id);
  if (idx === -1) throw new Error('Ticket not found.');
  db.maintenance_tickets[idx] = {
    ...db.maintenance_tickets[idx],
    ...input,
    updated_at: new Date().toISOString(),
  };
  saveDemoDb(db);
}

export async function deleteMaintenanceTicket(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('maintenance_tickets').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.maintenance_tickets = db.maintenance_tickets.filter((t) => t.id !== id);
  saveDemoDb(db);
}

// ============================================================================
// PROFILES / TENANTS DIRECTORY (Admin)
// ============================================================================

export async function fetchProfiles(search?: string): Promise<Profile[]> {
  if (isSupabaseConfigured && supabase) {
    let query = supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (search?.trim()) {
      const q = search.trim();
      query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as Profile[];
  }

  const db = loadDemoDb();
  let rows = [...db.profiles];
  if (search?.trim()) {
    const q = search.trim().toLowerCase();
    rows = rows.filter(
      (p) =>
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.phone ?? '').toLowerCase().includes(q)
    );
  }
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function fetchOwnerProfiles(): Promise<Profile[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select(
        'id, full_name, email, phone, avatar_url, bio, occupation_or_school, home_address, role, created_at'
      )
      .eq('role', 'admin')
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as Profile[];
  }

  const db = loadDemoDb();
  return db.profiles
    .filter((p) => p.role === 'admin')
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

// ============================================================================
// DASHBOARD KPI SUMMARY (Powered by public.dashboard_kpi_summary SQL View)
// ============================================================================

export async function fetchDashboardKpis(): Promise<DashboardKpiSummary> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('dashboard_kpi_summary')
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return {
      total_rooms: Number(data.total_rooms ?? 0),
      available_rooms: Number(data.available_rooms ?? 0),
      occupied_rooms: Number(data.occupied_rooms ?? 0),
      maintenance_rooms: Number(data.maintenance_rooms ?? 0),
      active_leases: Number(data.active_leases ?? 0),
      pending_leases: Number(data.pending_leases ?? 0),
      total_collected_revenue: Number(data.total_collected_revenue ?? 0),
      total_unpaid_balance: Number(data.total_unpaid_balance ?? 0),
      overdue_invoices_count: Number(data.overdue_invoices_count ?? 0),
      open_tickets_count: Number(data.open_tickets_count ?? 0),
    };
  }

  // Demo Mode mirrors public.dashboard_kpi_summary SQL View
  const db = loadDemoDb();
  const total_collected_revenue = db.invoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + Number(i.rent_amount) + Number(i.utilities_amount), 0);
  const total_unpaid_balance = db.invoices
    .filter((i) => i.status === 'unpaid' || i.status === 'overdue')
    .reduce((sum, i) => sum + Number(i.rent_amount) + Number(i.utilities_amount), 0);

  return {
    total_rooms: db.rooms.length,
    available_rooms: db.rooms.filter((r) => r.status === 'available').length,
    occupied_rooms: db.rooms.filter((r) => r.status === 'occupied').length,
    maintenance_rooms: db.rooms.filter((r) => r.status === 'maintenance').length,
    active_leases: db.leases.filter((l) => l.status === 'active').length,
    pending_leases: db.leases.filter((l) => l.status === 'pending').length,
    total_collected_revenue,
    total_unpaid_balance,
    overdue_invoices_count: db.invoices.filter((i) => i.status === 'overdue').length,
    open_tickets_count: db.maintenance_tickets.filter(
      (t) => t.status === 'open' || t.status === 'in_progress'
    ).length,
  };
}

// ============================================================================
// DIGITAL ROOM INSPECTIONS (Documented Room Condition Records)
// ============================================================================

export async function fetchRoomInspections(filters?: {
  search?: string;
  type?: string;
  status?: string;
}): Promise<RoomInspection[]> {
  if (isSupabaseConfigured && supabase) {
    let query = supabase
      .from('room_inspections')
      .select(
        `
        *,
        rooms:rooms!room_id ( room_number ),
        inspector:profiles!inspector_id ( full_name ),
        leases:leases!lease_id ( tenant_id, profiles:profiles!tenant_id ( full_name ) )
      `
      )
      .order('inspection_date', { ascending: false });

    if (filters?.type && filters.type !== 'all') {
      query = query.eq('inspection_type', filters.type);
    }
    if (filters?.status && filters.status !== 'all') {
      query = query.eq('overall_status', filters.status);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let rows: RoomInspection[] = (data ?? []).map((r: any) => ({
      id: r.id,
      room_id: r.room_id,
      lease_id: r.lease_id,
      inspector_id: r.inspector_id,
      inspection_type: r.inspection_type,
      inspection_date: r.inspection_date,
      cleanliness_rating: Number(r.cleanliness_rating),
      plumbing_condition: r.plumbing_condition,
      electrical_condition: r.electrical_condition,
      furniture_condition: r.furniture_condition,
      overall_status: r.overall_status,
      notes: r.notes,
      tenant_acknowledged: Boolean(r.tenant_acknowledged),
      acknowledged_at: r.acknowledged_at,
      created_at: r.created_at,
      room_number: r.rooms?.room_number ?? '—',
      inspector_name: r.inspector?.full_name ?? 'Admin',
      tenant_id: r.leases?.tenant_id ?? null,
      tenant_name: r.leases?.profiles?.full_name ?? null,
    }));

    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          (r.room_number ?? '').toLowerCase().includes(q) ||
          (r.inspector_name ?? '').toLowerCase().includes(q) ||
          (r.tenant_name ?? '').toLowerCase().includes(q) ||
          (r.notes ?? '').toLowerCase().includes(q)
      );
    }
    return rows;
  }

  const db = loadDemoDb();
  let rows: RoomInspection[] = db.room_inspections.map((insp) => {
    const room = db.rooms.find((r) => r.id === insp.room_id);
    const inspector = db.profiles.find((p) => p.id === insp.inspector_id);
    const lease = insp.lease_id ? db.leases.find((l) => l.id === insp.lease_id) : null;
    const tenant = lease ? db.profiles.find((p) => p.id === lease.tenant_id) : null;
    return {
      ...insp,
      room_number: room?.room_number ?? '—',
      inspector_name: inspector?.full_name ?? 'Landlord',
      tenant_id: lease?.tenant_id ?? null,
      tenant_name: tenant?.full_name ?? null,
    };
  });

  if (filters?.type && filters.type !== 'all') {
    rows = rows.filter((r) => r.inspection_type === filters.type);
  }
  if (filters?.status && filters.status !== 'all') {
    rows = rows.filter((r) => r.overall_status === filters.status);
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        (r.room_number ?? '').toLowerCase().includes(q) ||
        (r.inspector_name ?? '').toLowerCase().includes(q) ||
        (r.tenant_name ?? '').toLowerCase().includes(q) ||
        (r.notes ?? '').toLowerCase().includes(q)
    );
  }
  return rows.sort((a, b) => b.inspection_date.localeCompare(a.inspection_date));
}

export async function createRoomInspection(input: {
  room_id: string;
  lease_id: string | null;
  inspector_id: string;
  inspection_type: InspectionType;
  inspection_date: string;
  cleanliness_rating: number;
  plumbing_condition: ConditionGrade;
  electrical_condition: ConditionGrade;
  furniture_condition: ConditionGrade;
  overall_status: InspectionStatus;
  notes: string;
}): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('room_inspections').insert({
      ...input,
      notes: input.notes.trim() || null,
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.room_inspections.push({
    id: generateId('insp'),
    ...input,
    notes: input.notes.trim() || null,
    tenant_acknowledged: false,
    acknowledged_at: null,
    created_at: new Date().toISOString(),
  });
  saveDemoDb(db);
}

export async function updateRoomInspection(
  id: string,
  input: Partial<{
    inspection_type: InspectionType;
    inspection_date: string;
    cleanliness_rating: number;
    plumbing_condition: ConditionGrade;
    electrical_condition: ConditionGrade;
    furniture_condition: ConditionGrade;
    overall_status: InspectionStatus;
    notes: string;
    tenant_acknowledged: boolean;
    acknowledged_at: string | null;
  }>
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('room_inspections')
      .update(input)
      .eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const idx = db.room_inspections.findIndex((i) => i.id === id);
  if (idx === -1) throw new Error('Inspection record not found.');
  db.room_inspections[idx] = { ...db.room_inspections[idx], ...input };
  saveDemoDb(db);
}

export async function deleteRoomInspection(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('room_inspections').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.room_inspections = db.room_inspections.filter((i) => i.id !== id);
  saveDemoDb(db);
}

// ============================================================================
// BOARDING HOUSE SAFETY & TRUST SCORE (Checklist, Reviews & Composite View)
// ============================================================================

export async function fetchSafetyChecklist(): Promise<SafetyChecklistItem[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('safety_checklist_items')
      .select('*')
      .order('category', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as SafetyChecklistItem[];
  }

  const db = loadDemoDb();
  return [...db.safety_checklist_items].sort((a, b) =>
    a.category.localeCompare(b.category)
  );
}

export async function createSafetyChecklistItem(input: {
  category: SafetyCategory;
  title: string;
  description: string;
  weight: number;
  is_verified: boolean;
}): Promise<void> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('safety_checklist_items').insert({
      ...input,
      description: input.description.trim() || null,
      verified_at: input.is_verified ? now : null,
      updated_at: now,
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (
    db.safety_checklist_items.some(
      (x) => x.title.toLowerCase() === input.title.trim().toLowerCase()
    )
  ) {
    throw new Error('A safety checklist item with this title already exists.');
  }
  db.safety_checklist_items.push({
    id: generateId('sc'),
    category: input.category,
    title: input.title.trim(),
    description: input.description.trim() || null,
    weight: input.weight,
    is_verified: input.is_verified,
    verified_at: input.is_verified ? now : null,
    updated_at: now,
  });
  saveDemoDb(db);
}

export async function updateSafetyChecklistItem(
  id: string,
  input: Partial<{
    category: SafetyCategory;
    title: string;
    description: string;
    weight: number;
    is_verified: boolean;
  }>
): Promise<void> {
  const now = new Date().toISOString();
  const payload = {
    ...input,
    ...(typeof input.is_verified === 'boolean'
      ? { verified_at: input.is_verified ? now : null }
      : {}),
    updated_at: now,
  };

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('safety_checklist_items')
      .update(payload)
      .eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const idx = db.safety_checklist_items.findIndex((i) => i.id === id);
  if (idx === -1) throw new Error('Safety item not found.');
  db.safety_checklist_items[idx] = { ...db.safety_checklist_items[idx], ...payload };
  saveDemoDb(db);
}

export async function deleteSafetyChecklistItem(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('safety_checklist_items')
      .delete()
      .eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.safety_checklist_items = db.safety_checklist_items.filter((i) => i.id !== id);
  saveDemoDb(db);
}

export async function fetchTenantReviews(): Promise<TenantReview[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('tenant_reviews')
      .select(
        `
        *,
        profiles:profiles!tenant_id ( full_name ),
        rooms:rooms!room_id ( room_number )
      `
      )
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data ?? []).map((r: any) => ({
      id: r.id,
      tenant_id: r.tenant_id,
      room_id: r.room_id,
      safety_rating: Number(r.safety_rating),
      cleanliness_rating: Number(r.cleanliness_rating),
      landlord_responsiveness: Number(r.landlord_responsiveness),
      comment: r.comment,
      created_at: r.created_at,
      tenant_name: r.profiles?.full_name ?? 'Verified Resident',
      room_number: r.rooms?.room_number ?? '—',
    }));
  }

  const db = loadDemoDb();
  return db.tenant_reviews
    .map((rev) => {
      const tenant = db.profiles.find((p) => p.id === rev.tenant_id);
      const room = db.rooms.find((r) => r.id === rev.room_id);
      return {
        ...rev,
        tenant_name: tenant?.full_name ?? 'Verified Resident',
        room_number: room?.room_number ?? '—',
      };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function createTenantReview(input: {
  tenant_id: string;
  room_id: string;
  safety_rating: number;
  cleanliness_rating: number;
  landlord_responsiveness: number;
  comment: string;
}): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('tenant_reviews').insert({
      ...input,
      comment: input.comment.trim(),
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (
    db.tenant_reviews.some(
      (r) => r.tenant_id === input.tenant_id && r.room_id === input.room_id
    )
  ) {
    throw new Error('You have already submitted a review for this room.');
  }
  db.tenant_reviews.push({
    id: generateId('rev'),
    ...input,
    comment: input.comment.trim(),
    created_at: new Date().toISOString(),
  });
  saveDemoDb(db);
}

export async function deleteTenantReview(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('tenant_reviews').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.tenant_reviews = db.tenant_reviews.filter((r) => r.id !== id);
  saveDemoDb(db);
}

export async function fetchBoardingHouseTrustScore(): Promise<BoardingHouseTrustScore> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('boarding_house_trust_score_view')
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return {
      verified_items_count: Number(data.verified_items_count ?? 0),
      total_items_count: Number(data.total_items_count ?? 0),
      safety_checklist_pct: Number(data.safety_checklist_pct ?? 0),
      total_inspections: Number(data.total_inspections ?? 0),
      passed_inspections: Number(data.passed_inspections ?? 0),
      inspection_pass_pct: Number(data.inspection_pass_pct ?? 100),
      total_tickets: Number(data.total_tickets ?? 0),
      resolved_tickets: Number(data.resolved_tickets ?? 0),
      total_reviews: Number(data.total_reviews ?? 0),
      avg_rating: Number(data.avg_rating ?? 0),
      avg_safety_rating: Number(data.avg_safety_rating ?? 0),
      avg_cleanliness_rating: Number(data.avg_cleanliness_rating ?? 0),
      avg_responsiveness_rating: Number(data.avg_responsiveness_rating ?? 0),
      composite_trust_score: Number(data.composite_trust_score ?? 0),
    };
  }

  // Demo Mode mirrors public.boarding_house_trust_score_view
  const db = loadDemoDb();
  const totalWeight = db.safety_checklist_items.reduce((s, i) => s + i.weight, 0);
  const verifiedWeight = db.safety_checklist_items
    .filter((i) => i.is_verified)
    .reduce((s, i) => s + i.weight, 0);
  const verified_items_count = db.safety_checklist_items.filter((i) => i.is_verified).length;
  const total_items_count = db.safety_checklist_items.length;
  const safety_checklist_pct =
    totalWeight > 0 ? Math.round((verifiedWeight / totalWeight) * 100) : 0;

  const total_inspections = db.room_inspections.length;
  const passed_inspections = db.room_inspections.filter(
    (i) => i.overall_status === 'passed'
  ).length;
  const inspection_pass_pct =
    total_inspections > 0 ? Math.round((passed_inspections / total_inspections) * 100) : 100;

  const total_tickets = db.maintenance_tickets.length;
  const resolved_tickets = db.maintenance_tickets.filter(
    (t) => t.status === 'resolved' || t.status === 'closed'
  ).length;

  const total_reviews = db.tenant_reviews.length;
  const avg_safety_rating =
    total_reviews > 0
      ? Number(
          (
            db.tenant_reviews.reduce((s, r) => s + r.safety_rating, 0) / total_reviews
          ).toFixed(2)
        )
      : 0;
  const avg_cleanliness_rating =
    total_reviews > 0
      ? Number(
          (
            db.tenant_reviews.reduce((s, r) => s + r.cleanliness_rating, 0) / total_reviews
          ).toFixed(2)
        )
      : 0;
  const avg_responsiveness_rating =
    total_reviews > 0
      ? Number(
          (
            db.tenant_reviews.reduce((s, r) => s + r.landlord_responsiveness, 0) /
            total_reviews
          ).toFixed(2)
        )
      : 0;
  const avg_rating =
    total_reviews > 0
      ? Number(
          (
            (avg_safety_rating + avg_cleanliness_rating + avg_responsiveness_rating) /
            3
          ).toFixed(2)
        )
      : 0;

  const scoreSafety = totalWeight > 0 ? (verifiedWeight / totalWeight) * 40 : 0;
  const scoreInsp = total_inspections > 0 ? (passed_inspections / total_inspections) * 20 : 20;
  const scoreMaint = total_tickets > 0 ? (resolved_tickets / total_tickets) * 10 : 10;
  const scoreReviews = total_reviews > 0 ? (avg_rating / 5) * 30 : 24;

  return {
    verified_items_count,
    total_items_count,
    safety_checklist_pct,
    total_inspections,
    passed_inspections,
    inspection_pass_pct,
    total_tickets,
    resolved_tickets,
    total_reviews,
    avg_rating,
    avg_safety_rating,
    avg_cleanliness_rating,
    avg_responsiveness_rating,
    composite_trust_score: Math.round(scoreSafety + scoreInsp + scoreMaint + scoreReviews),
  };
}

// ============================================================================
// MESSAGING (Private Admin <-> Tenant DMs + Boarding House Group Chat)
// ============================================================================

const GROUP_LAST_SEEN_PREFIX = 'crimsonstay_group_last_seen_';

export async function checkIsGroupMember(user: Profile): Promise<boolean> {
  if (user.role === 'admin') return true;

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('group_chat_members')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) return false;
    return Boolean(data);
  }

  const db = loadDemoDb();
  return (db.group_chat_members ?? []).some((m) => m.user_id === user.id);
}

export async function fetchGroupChatMembers(): Promise<GroupChatMember[]> {
  if (isSupabaseConfigured && supabase) {
    const [{ data: memberRows, error: mErr }, { data: leaseRows }] = await Promise.all([
      supabase
        .from('group_chat_members')
        .select(
          `
          user_id,
          added_by,
          added_at,
          member:profiles!user_id ( full_name, email, avatar_url, role )
        `
        )
        .order('added_at', { ascending: true }),
      supabase
        .from('leases')
        .select('tenant_id, status, rooms:rooms!room_id(room_number)')
        .eq('status', 'active'),
    ]);

    if (mErr) throw new Error(mErr.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const activeLeases = (leaseRows ?? []) as any[];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (memberRows ?? []).map((row: any) => {
      const lease = activeLeases.find((l) => l.tenant_id === row.user_id);
      return {
        user_id: row.user_id,
        added_by: row.added_by ?? null,
        added_at: row.added_at,
        full_name: row.member?.full_name ?? 'Tenant',
        email: row.member?.email ?? '',
        avatar_url: row.member?.avatar_url ?? null,
        role: row.member?.role === 'admin' ? 'admin' : 'tenant',
        room_number: lease?.rooms?.room_number ?? null,
      };
    });
  }

  const db = loadDemoDb();
  return (db.group_chat_members ?? []).map((m) => {
    const profile = db.profiles.find((p) => p.id === m.user_id);
    const activeLease = db.leases.find((l) => l.tenant_id === m.user_id && l.status === 'active');
    const room = activeLease ? db.rooms.find((r) => r.id === activeLease.room_id) : null;
    return {
      ...m,
      full_name: profile?.full_name ?? 'Tenant',
      email: profile?.email ?? '',
      avatar_url: profile?.avatar_url ?? null,
      role: profile?.role ?? 'tenant',
      room_number: room?.room_number ?? null,
    };
  });
}

export async function addGroupChatMember(tenantId: string, addedBy: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('group_chat_members').upsert(
      {
        user_id: tenantId,
        added_by: addedBy,
      },
      { onConflict: 'user_id' }
    );
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (!db.group_chat_members) db.group_chat_members = [];
  if (!db.group_chat_members.some((m) => m.user_id === tenantId)) {
    db.group_chat_members.push({
      user_id: tenantId,
      added_by: addedBy,
      added_at: new Date().toISOString(),
    });
    saveDemoDb(db);
  }
}

export async function removeGroupChatMember(tenantId: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('group_chat_members')
      .delete()
      .eq('user_id', tenantId);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.group_chat_members = (db.group_chat_members ?? []).filter((m) => m.user_id !== tenantId);
  saveDemoDb(db);
}

export function markGroupChatRead(userId: string, latestMessageAt?: string | null): void {
  try {
    const nowIso = new Date().toISOString();
    const seenAt =
      latestMessageAt && latestMessageAt > nowIso ? latestMessageAt : nowIso;
    localStorage.setItem(`${GROUP_LAST_SEEN_PREFIX}${userId}`, seenAt);
  } catch {
    // ignore storage quota errors
  }
}

function getGroupLastSeen(userId: string): string | null {
  try {
    return localStorage.getItem(`${GROUP_LAST_SEEN_PREFIX}${userId}`);
  } catch {
    return null;
  }
}

export async function fetchGroupMessages(): Promise<DirectMessage[]> {
  if (isSupabaseConfigured && supabase) {
    // Prefer SECURITY DEFINER RPC so tenants can see fellow residents' display names in group chat
    // without exposing private profile fields (phone, address, emergency contact).
    const { data: rpcData, error: rpcErr } = await supabase.rpc('get_group_messages');
    if (!rpcErr && Array.isArray(rpcData)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return rpcData.map((m: any) => ({
        id: m.id,
        sender_id: m.sender_id,
        recipient_id: null,
        is_group: true,
        room_id: null,
        body: m.body,
        is_read: true,
        read_at: null,
        created_at: m.created_at,
        sender_name: m.sender_name ?? 'Resident',
        sender_role: m.sender_role === 'admin' ? 'admin' : 'tenant',
        sender_avatar_url: m.sender_avatar_url ?? null,
        room_number: null,
      }));
    }

    // Fallback direct table query
    const { data, error } = await supabase
      .from('messages')
      .select(
        `
        *,
        sender:profiles!sender_id ( full_name, role, avatar_url )
      `
      )
      .eq('is_group', true)
      .order('created_at', { ascending: true });

    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data ?? []).map((m: any) => ({
      id: m.id,
      sender_id: m.sender_id,
      recipient_id: null,
      is_group: true,
      room_id: m.room_id,
      body: m.body,
      is_read: true,
      read_at: null,
      created_at: m.created_at,
      sender_name: m.sender?.full_name ?? 'Resident',
      sender_role: m.sender?.role === 'admin' ? 'admin' : 'tenant',
      sender_avatar_url: m.sender?.avatar_url ?? null,
      room_number: null,
    }));
  }

  const db = loadDemoDb();
  return db.messages
    .filter((m) => m.is_group === true || m.recipient_id === null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((m) => {
      const sender = db.profiles.find((p) => p.id === m.sender_id);
      return {
        ...m,
        is_group: true,
        recipient_id: null,
        sender_name: sender?.full_name ?? 'Resident',
        sender_role: sender?.role ?? 'tenant',
        sender_avatar_url: sender?.avatar_url ?? null,
      };
    });
}

export async function fetchGroupChatSummary(userId: string): Promise<{
  last_message: string | null;
  last_sender_name: string | null;
  last_message_at: string | null;
  unread_count: number;
  total_count: number;
}> {
  const msgs = await fetchGroupMessages();
  const latest = msgs[msgs.length - 1] ?? null;
  const lastSeen = getGroupLastSeen(userId);
  const unread_count = msgs.filter(
    (m) => m.sender_id !== userId && (!lastSeen || m.created_at > lastSeen)
  ).length;

  return {
    last_message: latest?.body ?? null,
    last_sender_name: latest?.sender_name ?? null,
    last_message_at: latest?.created_at ?? null,
    unread_count,
    total_count: msgs.length,
  };
}

export async function sendGroupMessage(input: {
  sender_id: string;
  body: string;
}): Promise<void> {
  const cleanBody = input.body.trim();
  if (!cleanBody) throw new Error('Message cannot be empty.');

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('messages').insert({
      sender_id: input.sender_id,
      recipient_id: null,
      is_group: true,
      room_id: null,
      body: cleanBody,
    });
    if (error) throw new Error(error.message);
    markGroupChatRead(input.sender_id);
    return;
  }

  const db = loadDemoDb();
  db.messages.push({
    id: generateId('grp'),
    sender_id: input.sender_id,
    recipient_id: null,
    is_group: true,
    room_id: null,
    body: cleanBody,
    is_read: true,
    read_at: null,
    created_at: new Date().toISOString(),
  });
  saveDemoDb(db);
  markGroupChatRead(input.sender_id);
}

export async function fetchMessageContacts(user: Profile): Promise<MessageContact[]> {
  if (isSupabaseConfigured && supabase) {
    // Admins see all tenants; Tenants see ONLY admins for private direct messages
    const targetRole = user.role === 'admin' ? 'tenant' : 'admin';
    const [{ data: profilesData, error: pErr }, { data: msgData, error: mErr }, { data: leaseData }] =
      await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .eq('role', targetRole)
          .order('full_name', { ascending: true }),
        supabase
          .from('messages')
          .select('*')
          .eq('is_group', false)
          .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
          .order('created_at', { ascending: false }),
        supabase
          .from('leases')
          .select('tenant_id, room_id, status, rooms:rooms!room_id(room_number)')
          .eq('status', 'active'),
      ]);

    if (pErr) throw new Error(pErr.message);
    if (mErr) throw new Error(mErr.message);

    const contacts = (profilesData ?? []) as Profile[];
    const allMsgs = (msgData ?? []) as DirectMessage[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const activeLeases = (leaseData ?? []) as any[];

    return contacts
      .map((c) => {
        const thread = allMsgs.filter(
          (m) =>
            !m.is_group &&
            ((m.sender_id === user.id && m.recipient_id === c.id) ||
              (m.sender_id === c.id && m.recipient_id === user.id))
        );
        const latest = thread[0] ?? null;
        const unread = thread.filter(
          (m) => m.sender_id === c.id && m.recipient_id === user.id && !m.is_read
        ).length;
        const activeLease = activeLeases.find((l) => l.tenant_id === c.id);
        return {
          profile: c,
          active_room_id: activeLease?.room_id ?? null,
          active_room_number: activeLease?.rooms?.room_number ?? null,
          last_message: latest?.body ?? null,
          last_message_at: latest?.created_at ?? null,
          unread_count: unread,
        };
      })
      .sort((a, b) => {
        if (a.last_message_at && b.last_message_at) {
          return b.last_message_at.localeCompare(a.last_message_at);
        }
        if (a.last_message_at) return -1;
        if (b.last_message_at) return 1;
        return a.profile.full_name.localeCompare(b.profile.full_name);
      });
  }

  // Demo Mode: Admins see all tenants; Tenants see ONLY admins
  const db = loadDemoDb();
  const targetRole = user.role === 'admin' ? 'tenant' : 'admin';
  const contacts = db.profiles.filter((p) => p.role === targetRole);

  return contacts
    .map((c) => {
      const thread = db.messages
        .filter(
          (m) =>
            !m.is_group &&
            ((m.sender_id === user.id && m.recipient_id === c.id) ||
              (m.sender_id === c.id && m.recipient_id === user.id))
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      const latest = thread[0] ?? null;
      const unread = thread.filter(
        (m) => m.sender_id === c.id && m.recipient_id === user.id && !m.is_read
      ).length;
      const activeLease = db.leases.find(
        (l) => l.tenant_id === c.id && l.status === 'active'
      );
      const room = activeLease ? db.rooms.find((r) => r.id === activeLease.room_id) : null;
      return {
        profile: c,
        active_room_id: activeLease?.room_id ?? null,
        active_room_number: room?.room_number ?? null,
        last_message: latest?.body ?? null,
        last_message_at: latest?.created_at ?? null,
        unread_count: unread,
      };
    })
    .sort((a, b) => {
      if (a.last_message_at && b.last_message_at) {
        return b.last_message_at.localeCompare(a.last_message_at);
      }
      if (a.last_message_at) return -1;
      if (b.last_message_at) return 1;
      return a.profile.full_name.localeCompare(b.profile.full_name);
    });
}

export async function fetchConversationMessages(
  userId: string,
  otherUserId: string
): Promise<DirectMessage[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('messages')
      .select(
        `
        *,
        sender:profiles!sender_id ( full_name, role, avatar_url ),
        recipient:profiles!recipient_id ( full_name ),
        rooms:rooms!room_id ( room_number )
      `
      )
      .eq('is_group', false)
      .or(
        `and(sender_id.eq.${userId},recipient_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},recipient_id.eq.${userId})`
      )
      .order('created_at', { ascending: true });

    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data ?? []).map((m: any) => ({
      id: m.id,
      sender_id: m.sender_id,
      recipient_id: m.recipient_id,
      is_group: false,
      room_id: m.room_id,
      body: m.body,
      is_read: Boolean(m.is_read),
      read_at: m.read_at,
      created_at: m.created_at,
      sender_name: m.sender?.full_name ?? 'User',
      sender_role: m.sender?.role === 'admin' ? 'admin' : 'tenant',
      sender_avatar_url: m.sender?.avatar_url ?? null,
      recipient_name: m.recipient?.full_name ?? 'User',
      room_number: m.rooms?.room_number ?? null,
    }));
  }

  const db = loadDemoDb();
  return db.messages
    .filter(
      (m) =>
        !m.is_group &&
        ((m.sender_id === userId && m.recipient_id === otherUserId) ||
          (m.sender_id === otherUserId && m.recipient_id === userId))
    )
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((m) => {
      const sender = db.profiles.find((p) => p.id === m.sender_id);
      const recipient = db.profiles.find((p) => p.id === m.recipient_id);
      const room = m.room_id ? db.rooms.find((r) => r.id === m.room_id) : null;
      return {
        ...m,
        is_group: false,
        sender_name: sender?.full_name ?? 'User',
        sender_role: sender?.role ?? 'tenant',
        sender_avatar_url: sender?.avatar_url ?? null,
        recipient_name: recipient?.full_name ?? 'User',
        room_number: room?.room_number ?? null,
      };
    });
}

export async function sendMessage(input: {
  sender_id: string;
  recipient_id: string;
  room_id: string | null;
  body: string;
}): Promise<void> {
  const cleanBody = input.body.trim();
  if (!cleanBody) throw new Error('Message cannot be empty.');

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('messages').insert({
      sender_id: input.sender_id,
      recipient_id: input.recipient_id,
      is_group: false,
      room_id: input.room_id,
      body: cleanBody,
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const sender = db.profiles.find((p) => p.id === input.sender_id);
  const recipient = db.profiles.find((p) => p.id === input.recipient_id);
  if (sender?.role !== 'admin' && recipient?.role !== 'admin') {
    throw new Error('Tenants can only send private messages to the boarding house admin.');
  }

  db.messages.push({
    id: generateId('msg'),
    sender_id: input.sender_id,
    recipient_id: input.recipient_id,
    is_group: false,
    room_id: input.room_id,
    body: cleanBody,
    is_read: false,
    read_at: null,
    created_at: new Date().toISOString(),
  });
  saveDemoDb(db);
}

export async function markThreadAsRead(
  currentUserId: string,
  otherUserId: string
): Promise<void> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured && supabase) {
    await supabase
      .from('messages')
      .update({ is_read: true, read_at: now })
      .eq('is_group', false)
      .eq('sender_id', otherUserId)
      .eq('recipient_id', currentUserId)
      .eq('is_read', false);
    return;
  }

  const db = loadDemoDb();
  let changed = false;
  for (const m of db.messages) {
    if (
      !m.is_group &&
      m.sender_id === otherUserId &&
      m.recipient_id === currentUserId &&
      !m.is_read
    ) {
      m.is_read = true;
      m.read_at = now;
      changed = true;
    }
  }
  if (changed) saveDemoDb(db);
}

export async function deleteMessage(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('messages').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.messages = db.messages.filter((m) => m.id !== id);
  saveDemoDb(db);
}

export async function fetchUnreadMessageCount(userId: string): Promise<number> {
  const lastSeen = getGroupLastSeen(userId);

  if (isSupabaseConfigured && supabase) {
    let groupQuery = supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .eq('is_group', true)
      .neq('sender_id', userId);

    if (lastSeen) {
      groupQuery = groupQuery.gt('created_at', lastSeen);
    }

    const [{ count: dmCount, error: dmErr }, { count: grpCount, error: grpErr }] =
      await Promise.all([
        supabase
          .from('messages')
          .select('*', { count: 'exact', head: true })
          .eq('is_group', false)
          .eq('recipient_id', userId)
          .eq('is_read', false),
        groupQuery,
      ]);

    const dmUnread = dmErr ? 0 : (dmCount ?? 0);
    const grpUnread = grpErr ? 0 : (grpCount ?? 0);
    return dmUnread + grpUnread;
  }

  const db = loadDemoDb();
  const dmUnread = db.messages.filter(
    (m) => !m.is_group && m.recipient_id === userId && !m.is_read
  ).length;

  const profile = db.profiles.find((p) => p.id === userId);
  const canReadGroup =
    profile?.role === 'admin' ||
    (db.group_chat_members ?? []).some((m) => m.user_id === userId);

  const grpUnread = canReadGroup
    ? db.messages.filter(
        (m) =>
          (m.is_group === true || m.recipient_id === null) &&
          m.sender_id !== userId &&
          (!lastSeen || m.created_at > lastSeen)
      ).length
    : 0;

  return dmUnread + grpUnread;
}

// ============================================================================
// USER PROFILE SETTINGS (Admin & Tenant Self-Service Profile + Password)
// ============================================================================

export async function updateOwnProfile(
  userId: string,
  input: {
    full_name: string;
    phone: string;
    avatar_url?: string | null;
    bio?: string;
    date_of_birth?: string;
    gender?: 'Male' | 'Female' | 'Prefer not to say' | '';
    occupation_or_school?: string;
    home_address?: string;
    emergency_contact_name?: string;
    emergency_contact_phone?: string;
    emergency_contact_relation?: string;
  }
): Promise<void> {
  const cleanName = input.full_name.trim();
  if (cleanName.length < 2) {
    throw new Error('Full name must be at least 2 characters.');
  }

  const payload = {
    full_name: cleanName,
    phone: input.phone.trim() || null,
    ...(input.avatar_url !== undefined ? { avatar_url: input.avatar_url } : {}),
    bio: input.bio?.trim() || null,
    date_of_birth: input.date_of_birth?.trim() || null,
    gender: input.gender ? (input.gender as 'Male' | 'Female' | 'Prefer not to say') : null,
    occupation_or_school: input.occupation_or_school?.trim() || null,
    home_address: input.home_address?.trim() || null,
    emergency_contact_name: input.emergency_contact_name?.trim() || null,
    emergency_contact_phone: input.emergency_contact_phone?.trim() || null,
    emergency_contact_relation: input.emergency_contact_relation?.trim() || null,
  };

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', userId);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const idx = db.profiles.findIndex((p) => p.id === userId);
  if (idx === -1) throw new Error('Profile not found.');
  db.profiles[idx] = {
    ...db.profiles[idx],
    ...payload,
  };
  saveDemoDb(db);
}

export async function changeOwnPassword(input: {
  email: string;
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  if (input.newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }

  if (isSupabaseConfigured && supabase) {
    // Re-authenticate with current password first for security
    const { error: verifyErr } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.currentPassword,
    });
    if (verifyErr) {
      throw new Error('Current password is incorrect.');
    }
    const { error } = await supabase.auth.updateUser({
      password: input.newPassword,
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const cleanEmail = input.email.toLowerCase();
  if (db.passwords[cleanEmail] !== input.currentPassword) {
    throw new Error('Current password is incorrect.');
  }
  db.passwords[cleanEmail] = input.newPassword;
  saveDemoDb(db);
}

// ============================================================================
// DIGITAL HOUSE RULES & POLICIES + ACKNOWLEDGEMENTS
// ============================================================================

export async function fetchHouseRules(user: Profile): Promise<HouseRule[]> {
  if (isSupabaseConfigured && supabase) {
    const [{ data: rulesData, error: rErr }, { data: ackData, error: aErr }] =
      await Promise.all([
        supabase
          .from('house_rules')
          .select('*')
          .order('display_order', { ascending: true }),
        supabase.from('rule_acknowledgements').select('*'),
      ]);

    if (rErr) throw new Error(rErr.message);
    if (aErr) throw new Error(aErr.message);

    const rules = (rulesData ?? []) as HouseRule[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const acks = (ackData ?? []) as any[];

    return rules.map((rule) => {
      const ruleAcks = acks.filter((a) => a.rule_id === rule.id);
      const myAck = ruleAcks.find((a) => a.tenant_id === user.id);
      return {
        ...rule,
        acknowledged_by_me: Boolean(myAck),
        acknowledged_at: myAck?.acknowledged_at ?? null,
        acknowledged_count: ruleAcks.length,
      };
    });
  }

  const db = loadDemoDb();
  return [...db.house_rules]
    .sort((a, b) => a.display_order - b.display_order)
    .map((rule) => {
      const ruleAcks = db.rule_acknowledgements.filter((a) => a.rule_id === rule.id);
      const myAck = ruleAcks.find((a) => a.tenant_id === user.id);
      return {
        ...rule,
        acknowledged_by_me: Boolean(myAck),
        acknowledged_at: myAck?.acknowledged_at ?? null,
        acknowledged_count: ruleAcks.length,
      };
    });
}

export async function createHouseRule(input: {
  category: RuleCategory;
  title: string;
  description: string;
  is_mandatory: boolean;
  effective_date: string;
  display_order?: number;
}): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('house_rules').insert({
      ...input,
      title: input.title.trim(),
      description: input.description.trim(),
      display_order: input.display_order ?? 10,
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.house_rules.push({
    id: generateId('hr'),
    category: input.category,
    title: input.title.trim(),
    description: input.description.trim(),
    is_mandatory: input.is_mandatory,
    effective_date: input.effective_date,
    display_order: input.display_order ?? db.house_rules.length + 1,
    created_at: new Date().toISOString(),
  });
  saveDemoDb(db);
}

export async function updateHouseRule(
  id: string,
  input: Partial<{
    category: RuleCategory;
    title: string;
    description: string;
    is_mandatory: boolean;
    effective_date: string;
    display_order: number;
  }>
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('house_rules').update(input).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const idx = db.house_rules.findIndex((r) => r.id === id);
  if (idx === -1) throw new Error('House rule not found.');
  db.house_rules[idx] = { ...db.house_rules[idx], ...input };
  saveDemoDb(db);
}

export async function deleteHouseRule(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('house_rules').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.house_rules = db.house_rules.filter((r) => r.id !== id);
  db.rule_acknowledgements = db.rule_acknowledgements.filter((a) => a.rule_id !== id);
  saveDemoDb(db);
}

export async function acknowledgeHouseRule(
  ruleId: string,
  tenantId: string
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('rule_acknowledgements').upsert(
      { rule_id: ruleId, tenant_id: tenantId, acknowledged_at: new Date().toISOString() },
      { onConflict: 'rule_id,tenant_id' }
    );
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (
    !db.rule_acknowledgements.some(
      (a) => a.rule_id === ruleId && a.tenant_id === tenantId
    )
  ) {
    db.rule_acknowledgements.push({
      rule_id: ruleId,
      tenant_id: tenantId,
      acknowledged_at: new Date().toISOString(),
    });
    saveDemoDb(db);
  }
}

export async function acknowledgeAllHouseRules(
  ruleIds: string[],
  tenantId: string
): Promise<void> {
  if (ruleIds.length === 0) return;
  const now = new Date().toISOString();

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('rule_acknowledgements').upsert(
      ruleIds.map((rule_id) => ({
        rule_id,
        tenant_id: tenantId,
        acknowledged_at: now,
      })),
      { onConflict: 'rule_id,tenant_id' }
    );
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  for (const rule_id of ruleIds) {
    if (
      !db.rule_acknowledgements.some(
        (a) => a.rule_id === rule_id && a.tenant_id === tenantId
      )
    ) {
      db.rule_acknowledgements.push({ rule_id, tenant_id: tenantId, acknowledged_at: now });
    }
  }
  saveDemoDb(db);
}

// ============================================================================
// EMERGENCY INFORMATION HUB RESOURCES
// ============================================================================

export async function fetchEmergencyResources(): Promise<EmergencyResource[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('emergency_resources')
      .select('*')
      .order('priority_order', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as EmergencyResource[];
  }

  const db = loadDemoDb();
  return [...db.emergency_resources].sort((a, b) => a.priority_order - b.priority_order);
}

export async function createEmergencyResource(input: {
  resource_type: EmergencyResourceType;
  title: string;
  contact_number: string;
  location: string;
  description: string;
  priority_order?: number;
}): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('emergency_resources').insert({
      resource_type: input.resource_type,
      title: input.title.trim(),
      contact_number: input.contact_number.trim() || null,
      location: input.location.trim() || null,
      description: input.description.trim(),
      priority_order: input.priority_order ?? 10,
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.emergency_resources.push({
    id: generateId('em'),
    resource_type: input.resource_type,
    title: input.title.trim(),
    contact_number: input.contact_number.trim() || null,
    location: input.location.trim() || null,
    description: input.description.trim(),
    priority_order: input.priority_order ?? db.emergency_resources.length + 1,
    created_at: new Date().toISOString(),
  });
  saveDemoDb(db);
}

export async function updateEmergencyResource(
  id: string,
  input: Partial<{
    resource_type: EmergencyResourceType;
    title: string;
    contact_number: string | null;
    location: string | null;
    description: string;
    priority_order: number;
  }>
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('emergency_resources')
      .update(input)
      .eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const idx = db.emergency_resources.findIndex((e) => e.id === id);
  if (idx === -1) throw new Error('Emergency resource not found.');
  db.emergency_resources[idx] = { ...db.emergency_resources[idx], ...input };
  saveDemoDb(db);
}

export async function deleteEmergencyResource(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('emergency_resources').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.emergency_resources = db.emergency_resources.filter((e) => e.id !== id);
  saveDemoDb(db);
}

// ============================================================================
// COMMUNITY POLLS & SUGGESTION BOX
// ============================================================================

export async function fetchCommunityPolls(userId: string): Promise<CommunityPoll[]> {
  if (isSupabaseConfigured && supabase) {
    const [
      { data: pollRows, error: pErr },
      { data: optionRows, error: oErr },
      { data: voteRows, error: vErr },
    ] = await Promise.all([
      supabase.from('community_polls').select('*').order('created_at', { ascending: false }),
      supabase.from('poll_options').select('*').order('display_order', { ascending: true }),
      supabase.from('poll_votes').select('*'),
    ]);
    if (pErr) throw new Error(pErr.message);
    if (oErr) throw new Error(oErr.message);
    if (vErr) throw new Error(vErr.message);

    const allOptions = (optionRows ?? []) as Array<{
      id: string;
      poll_id: string;
      option_text: string;
      display_order: number;
    }>;

    const votes = (voteRows ?? []) as Array<{
      poll_id: string;
      user_id: string;
      option_id: string;
    }>;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (pollRows ?? []).map((p: any) => {
      const pollOpts = allOptions
        .filter((o) => o.poll_id === p.id)
        .sort((a, b) => a.display_order - b.display_order);
      const options = pollOpts.map((o) => o.option_text);
      const pollVotes = votes.filter((v) => v.poll_id === p.id);
      const counts = pollOpts.map((opt) => pollVotes.filter((v) => v.option_id === opt.id).length);
      const mine = pollVotes.find((v) => v.user_id === userId);
      const myIdx = mine ? pollOpts.findIndex((opt) => opt.id === mine.option_id) : -1;
      return {
        id: p.id,
        question: p.question,
        options,
        is_open: Boolean(p.is_open),
        created_by: p.created_by ?? null,
        created_at: p.created_at,
        votes_by_option: counts,
        total_votes: pollVotes.length,
        my_vote_index: myIdx >= 0 ? myIdx : null,
      };
    });
  }

  const db = loadDemoDb();
  const polls = db.community_polls ?? [];
  const votes = db.poll_votes ?? [];
  return [...polls]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((p) => {
      const pollVotes = votes.filter((v) => v.poll_id === p.id);
      const counts = p.options.map(
        (_, idx) => pollVotes.filter((v) => v.option_index === idx).length
      );
      const mine = pollVotes.find((v) => v.user_id === userId);
      return {
        ...p,
        votes_by_option: counts,
        total_votes: pollVotes.length,
        my_vote_index: mine ? mine.option_index : null,
      };
    });
}

export async function createCommunityPoll(input: {
  question: string;
  options: string[];
  created_by: string;
}): Promise<void> {
  const cleanOptions = input.options.map((o) => o.trim()).filter(Boolean);
  if (input.question.trim().length < 5 || cleanOptions.length < 2) {
    throw new Error('Enter a poll question and at least 2 options.');
  }

  if (isSupabaseConfigured && supabase) {
    const { data: createdPoll, error: pollErr } = await supabase
      .from('community_polls')
      .insert({
        question: input.question.trim(),
        is_open: true,
        created_by: input.created_by,
      })
      .select('id')
      .single();
    if (pollErr || !createdPoll) {
      throw new Error(pollErr?.message || 'Failed to create poll.');
    }

    const { error: optErr } = await supabase.from('poll_options').insert(
      cleanOptions.map((option_text, idx) => ({
        poll_id: createdPoll.id,
        option_text,
        display_order: idx,
      }))
    );
    if (optErr) {
      await supabase.from('community_polls').delete().eq('id', createdPoll.id);
      throw new Error(optErr.message);
    }
    return;
  }

  const db = loadDemoDb();
  if (!db.community_polls) db.community_polls = [];
  db.community_polls.unshift({
    id: generateId('poll'),
    question: input.question.trim(),
    options: cleanOptions,
    is_open: true,
    created_by: input.created_by,
    created_at: new Date().toISOString(),
  });
  saveDemoDb(db);
}

export async function voteCommunityPoll(
  pollId: string,
  userId: string,
  optionIndex: number
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { data: optRow, error: optErr } = await supabase
      .from('poll_options')
      .select('id')
      .eq('poll_id', pollId)
      .eq('display_order', optionIndex)
      .single();
    if (optErr || !optRow) {
      throw new Error(optErr?.message || 'Selected poll option was not found.');
    }

    const { error } = await supabase.from('poll_votes').upsert(
      {
        poll_id: pollId,
        user_id: userId,
        option_id: optRow.id,
        voted_at: new Date().toISOString(),
      },
      { onConflict: 'poll_id,user_id' }
    );
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (!db.poll_votes) db.poll_votes = [];
  const existing = db.poll_votes.find((v) => v.poll_id === pollId && v.user_id === userId);
  if (existing) {
    existing.option_index = optionIndex;
    existing.voted_at = new Date().toISOString();
  } else {
    db.poll_votes.push({
      poll_id: pollId,
      user_id: userId,
      option_index: optionIndex,
      voted_at: new Date().toISOString(),
    });
  }
  saveDemoDb(db);
}

export async function toggleCommunityPollOpen(pollId: string, isOpen: boolean): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('community_polls')
      .update({ is_open: isOpen })
      .eq('id', pollId);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const target = (db.community_polls ?? []).find((p) => p.id === pollId);
  if (target) {
    target.is_open = isOpen;
    saveDemoDb(db);
  }
}

export async function deleteCommunityPoll(pollId: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('community_polls').delete().eq('id', pollId);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.community_polls = (db.community_polls ?? []).filter((p) => p.id !== pollId);
  db.poll_votes = (db.poll_votes ?? []).filter((v) => v.poll_id !== pollId);
  saveDemoDb(db);
}

export async function fetchCommunitySuggestions(user: Profile): Promise<CommunitySuggestion[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('community_suggestions')
      .select('*, author:profiles!submitted_by(full_name)')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data ?? []).map((s: any) => ({
      id: s.id,
      submitted_by: s.submitted_by,
      is_anonymous: Boolean(s.is_anonymous),
      category: s.category ?? 'general',
      message: s.message,
      status: s.status as SuggestionStatus,
      created_at: s.created_at,
      author_name: s.is_anonymous ? 'Anonymous Resident' : s.author?.full_name ?? 'Resident',
    }));
  }

  const db = loadDemoDb();
  const rows = (db.community_suggestions ?? []).filter(
    (s) => user.role === 'admin' || s.submitted_by === user.id
  );
  return [...rows]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((s) => {
      const author = db.profiles.find((p) => p.id === s.submitted_by);
      return {
        ...s,
        author_name: s.is_anonymous ? 'Anonymous Resident' : author?.full_name ?? 'Resident',
      };
    });
}

export async function createCommunitySuggestion(input: {
  submitted_by: string;
  is_anonymous: boolean;
  category: string;
  message: string;
}): Promise<void> {
  if (input.message.trim().length < 5) {
    throw new Error('Please write at least a brief suggestion.');
  }

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('community_suggestions').insert({
      submitted_by: input.submitted_by,
      is_anonymous: input.is_anonymous,
      category: input.category || 'general',
      message: input.message.trim(),
      status: 'new',
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (!db.community_suggestions) db.community_suggestions = [];
  db.community_suggestions.unshift({
    id: generateId('sug'),
    submitted_by: input.submitted_by,
    is_anonymous: input.is_anonymous,
    category: input.category || 'general',
    message: input.message.trim(),
    status: 'new',
    created_at: new Date().toISOString(),
  });
  saveDemoDb(db);
}

export async function updateSuggestionStatus(
  id: string,
  status: SuggestionStatus
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('community_suggestions')
      .update({ status })
      .eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const target = (db.community_suggestions ?? []).find((s) => s.id === id);
  if (target) {
    target.status = status;
    saveDemoDb(db);
  }
}

export async function deleteCommunitySuggestion(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('community_suggestions').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.community_suggestions = (db.community_suggestions ?? []).filter((s) => s.id !== id);
  saveDemoDb(db);
}

// ============================================================================
// ROOM UPGRADE & TRANSFER WAITLIST
// ============================================================================

export async function fetchRoomWaitlist(user: Profile): Promise<RoomWaitlistEntry[]> {
  if (isSupabaseConfigured && supabase) {
    const [{ data, error }, { data: leaseRows }] = await Promise.all([
      supabase
        .from('room_waitlist')
        .select(
          `
          *,
          tenant:profiles!tenant_id ( full_name, email ),
          rooms:rooms!room_id ( room_number )
        `
        )
        .order('created_at', { ascending: true }),
      supabase
        .from('leases')
        .select('tenant_id, status, rooms:rooms!room_id(room_number)')
        .eq('status', 'active'),
    ]);
    if (error) throw new Error(error.message);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const activeLeases = (leaseRows ?? []) as any[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data ?? []).map((row: any) => {
      const curLease = activeLeases.find((l) => l.tenant_id === row.tenant_id);
      return {
        id: row.id,
        room_id: row.room_id,
        tenant_id: row.tenant_id,
        notes: row.notes ?? null,
        created_at: row.created_at,
        tenant_name: row.tenant?.full_name ?? 'Resident',
        tenant_email: row.tenant?.email ?? '',
        room_number: row.rooms?.room_number ?? '—',
        current_room_number: curLease?.rooms?.room_number ?? null,
      };
    });
  }

  const db = loadDemoDb();
  const rows = (db.room_waitlist ?? []).filter(
    (w) => user.role === 'admin' || w.tenant_id === user.id
  );
  return rows.map((w) => {
    const tenant = db.profiles.find((p) => p.id === w.tenant_id);
    const targetRoom = db.rooms.find((r) => r.id === w.room_id);
    const activeLease = db.leases.find((l) => l.tenant_id === w.tenant_id && l.status === 'active');
    const curRoom = activeLease ? db.rooms.find((r) => r.id === activeLease.room_id) : null;
    return {
      ...w,
      tenant_name: tenant?.full_name ?? 'Resident',
      tenant_email: tenant?.email ?? '',
      room_number: targetRoom?.room_number ?? '—',
      current_room_number: curRoom?.room_number ?? null,
    };
  });
}

export async function joinRoomWaitlist(input: {
  room_id: string;
  tenant_id: string;
  notes?: string;
}): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('room_waitlist').upsert(
      {
        room_id: input.room_id,
        tenant_id: input.tenant_id,
        notes: input.notes?.trim() || null,
      },
      { onConflict: 'room_id,tenant_id' }
    );
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (!db.room_waitlist) db.room_waitlist = [];
  if (!db.room_waitlist.some((w) => w.room_id === input.room_id && w.tenant_id === input.tenant_id)) {
    db.room_waitlist.push({
      id: generateId('wl'),
      room_id: input.room_id,
      tenant_id: input.tenant_id,
      notes: input.notes?.trim() || null,
      created_at: new Date().toISOString(),
    });
    saveDemoDb(db);
  }
}

export async function removeRoomWaitlistEntry(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('room_waitlist').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.room_waitlist = (db.room_waitlist ?? []).filter((w) => w.id !== id);
  saveDemoDb(db);
}

// ============================================================================
// SILENT QUIET HOURS NUDGE (Anonymous Floor Noise Reminder)
// ============================================================================

export async function fetchQuietNudges(): Promise<QuietNudge[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('quiet_nudges')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw new Error(error.message);
    return (data ?? []) as QuietNudge[];
  }

  const db = loadDemoDb();
  return [...(db.quiet_nudges ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function sendQuietNudge(input: {
  floor: number;
  reason: string;
  submitted_by: string;
}): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('quiet_nudges').insert({
      floor: input.floor,
      reason: input.reason.trim(),
      submitted_by: input.submitted_by,
      status: 'active',
    });
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  if (!db.quiet_nudges) db.quiet_nudges = [];
  db.quiet_nudges.unshift({
    id: generateId('qn'),
    floor: input.floor,
    reason: input.reason.trim(),
    submitted_by: input.submitted_by,
    status: 'active',
    created_at: new Date().toISOString(),
  });
  saveDemoDb(db);
}

export async function updateQuietNudgeStatus(
  id: string,
  status: QuietNudgeStatus
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('quiet_nudges').update({ status }).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  const target = (db.quiet_nudges ?? []).find((n) => n.id === id);
  if (target) {
    target.status = status;
    saveDemoDb(db);
  }
}

export async function deleteQuietNudge(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('quiet_nudges').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = loadDemoDb();
  db.quiet_nudges = (db.quiet_nudges ?? []).filter((n) => n.id !== id);
  saveDemoDb(db);
}
