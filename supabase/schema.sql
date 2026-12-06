-- ============================================================================
-- CrimsonStay — Boarding House Management System (BHMS)
-- Complete 3NF PostgreSQL Schema, RLS Policies, Views, Triggers & Functions
-- Platform: Supabase (PostgreSQL 15+)
-- ============================================================================
-- 21 Normalized Tables (Strict 3NF):
--   1. public.profiles                (User accounts & RBAC roles: admin / tenant)
--   2. public.rooms                   (Boarding house room inventory)
--   3. public.utilities               (Catalog of utility / amenity add-ons)
--   4. public.room_utilities          (M:N Junction: rooms <-> utilities)
--   5. public.leases                  (Tenant rental contracts)
--   6. public.invoices                (Monthly billing records linked to leases)
--   7. public.maintenance_tickets     (Room repair & maintenance requests)
--   8. public.room_inspections        (Digital room condition & sign-off records)
--   9. public.safety_checklist_items  (Verifiable boarding house safety audits)
--  10. public.tenant_reviews          (Verified resident safety & trust ratings)
--  11. public.messages                (Direct Admin <-> Tenant & Group messages)
--  12. public.group_chat_members      (Admin-managed group chat membership)
--  13. public.house_rules             (Digital house rules & boarding policies)
--  14. public.rule_acknowledgements   (M:N Junction: house_rules <-> profiles)
--  15. public.emergency_resources     (Hotlines, exits, equipment & guidance)
--  16. public.community_polls         (Boarding house community polls)
--  17. public.poll_options            (Normalized 1NF/3NF poll answer choices)
--  18. public.poll_votes              (M:N Junction: community_polls <-> profiles)
--  19. public.community_suggestions   (Resident suggestion box entries)
--  20. public.room_waitlist           (M:N Associative: rooms <-> profiles waitlist)
--  21. public.quiet_nudges            (Silent quiet-hours floor noise nudges)
-- ============================================================================

-- Enable UUID generation if not already active
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABLES & INTEGRITY CONSTRAINTS (3NF)
-- ============================================================================

-- 1.1 Profiles (Linked 1:1 with Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  bio TEXT,
  date_of_birth DATE,
  gender TEXT CHECK (gender IS NULL OR gender IN ('Male', 'Female', 'Prefer not to say')),
  occupation_or_school TEXT,
  home_address TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  emergency_contact_relation TEXT,
  role TEXT NOT NULL DEFAULT 'tenant' CHECK (role IN ('admin', 'tenant')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.2 Rooms (Master Inventory)
CREATE TABLE IF NOT EXISTS public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_number TEXT UNIQUE NOT NULL CHECK (char_length(trim(room_number)) >= 1),
  floor INTEGER NOT NULL CHECK (floor >= 1 AND floor <= 20),
  room_type TEXT NOT NULL CHECK (room_type IN ('Single', 'Double', 'Quad', 'Studio')),
  capacity INTEGER NOT NULL CHECK (capacity > 0 AND capacity <= 8),
  monthly_rate NUMERIC(10, 2) NOT NULL CHECK (monthly_rate > 0),
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'maintenance')),
  description TEXT,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.3 Utilities / Amenities Catalog
CREATE TABLE IF NOT EXISTS public.utilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL CHECK (char_length(trim(name)) >= 2),
  description TEXT,
  default_monthly_fee NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (default_monthly_fee >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.4 Room Utilities (TRUE Many-to-Many Junction Table: rooms <-> utilities)
CREATE TABLE IF NOT EXISTS public.room_utilities (
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  utility_id UUID NOT NULL REFERENCES public.utilities(id) ON DELETE RESTRICT,
  monthly_fee NUMERIC(10, 2) NOT NULL CHECK (monthly_fee >= 0),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_id, utility_id)
);

-- 1.5 Leases (Rental Contracts between Tenant and Room)
CREATE TABLE IF NOT EXISTS public.leases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  monthly_rent NUMERIC(10, 2) NOT NULL CHECK (monthly_rent > 0),
  security_deposit NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (security_deposit >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'ended', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_lease_dates CHECK (end_date > start_date)
);

-- 1.6 Invoices (Monthly Billing — strict 3NF: no transitive tenant_id, no stored total)
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lease_id UUID NOT NULL REFERENCES public.leases(id) ON DELETE RESTRICT,
  billing_month TEXT NOT NULL CHECK (billing_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  due_date DATE NOT NULL,
  rent_amount NUMERIC(10, 2) NOT NULL CHECK (rent_amount >= 0),
  utilities_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (utilities_amount >= 0),
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'paid', 'overdue')),
  payment_method TEXT CHECK (
    payment_method IS NULL
    OR payment_method IN ('gcash', 'paymaya', 'card', 'grab_pay', 'qrph', 'xendit', 'paymongo', 'cash')
  ),
  payment_transaction_id TEXT,
  paid_at TIMESTAMPTZ,
  payment_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_invoice_lease_month UNIQUE (lease_id, billing_month)
);

-- 1.7 Maintenance Tickets (Room Repair & Issue Tracking)
CREATE TABLE IF NOT EXISTS public.maintenance_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
  reported_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 3),
  description TEXT NOT NULL CHECK (char_length(trim(description)) >= 5),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  progress_note TEXT,
  proof_image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.8 Digital Room Inspections (Documented Room Condition Records)
CREATE TABLE IF NOT EXISTS public.room_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
  lease_id UUID REFERENCES public.leases(id) ON DELETE SET NULL,
  inspector_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  inspection_type TEXT NOT NULL CHECK (inspection_type IN ('move_in', 'routine', 'move_out')),
  inspection_date DATE NOT NULL DEFAULT CURRENT_DATE,
  cleanliness_rating INTEGER NOT NULL CHECK (cleanliness_rating BETWEEN 1 AND 5),
  plumbing_condition TEXT NOT NULL DEFAULT 'good' CHECK (plumbing_condition IN ('good', 'fair', 'needs_repair')),
  electrical_condition TEXT NOT NULL DEFAULT 'good' CHECK (electrical_condition IN ('good', 'fair', 'needs_repair')),
  furniture_condition TEXT NOT NULL DEFAULT 'good' CHECK (furniture_condition IN ('good', 'fair', 'needs_repair')),
  overall_status TEXT NOT NULL DEFAULT 'passed' CHECK (overall_status IN ('passed', 'minor_issues', 'failed')),
  notes TEXT,
  tenant_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.9 Safety Checklist Items (Verifiable Boarding House Safety Audit)
CREATE TABLE IF NOT EXISTS public.safety_checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL CHECK (category IN ('fire_safety', 'security', 'sanitation', 'structural')),
  title TEXT UNIQUE NOT NULL CHECK (char_length(trim(title)) >= 3),
  description TEXT,
  weight INTEGER NOT NULL DEFAULT 10 CHECK (weight BETWEEN 1 AND 25),
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.10 Tenant Reviews (Verified Resident Safety & Trust Ratings)
CREATE TABLE IF NOT EXISTS public.tenant_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
  safety_rating INTEGER NOT NULL CHECK (safety_rating BETWEEN 1 AND 5),
  cleanliness_rating INTEGER NOT NULL CHECK (cleanliness_rating BETWEEN 1 AND 5),
  landlord_responsiveness INTEGER NOT NULL CHECK (landlord_responsiveness BETWEEN 1 AND 5),
  comment TEXT NOT NULL CHECK (char_length(trim(comment)) >= 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_tenant_room_review UNIQUE (tenant_id, room_id)
);

-- 1.11 Messages (Private Admin <-> Tenant Direct Messages + Shared Boarding House Group Chat)
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_group BOOLEAN NOT NULL DEFAULT FALSE,
  room_id UUID REFERENCES public.rooms(id) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK (char_length(trim(body)) >= 1 AND char_length(body) <= 2000),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_message_target CHECK (
    (is_group = TRUE AND recipient_id IS NULL)
    OR (is_group = FALSE AND recipient_id IS NOT NULL AND sender_id <> recipient_id)
  )
);

-- 1.11b Group Chat Membership (Admin-managed membership for Boarding House Group Chat)
CREATE TABLE IF NOT EXISTS public.group_chat_members (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.12 Digital House Rules & Policies
CREATE TABLE IF NOT EXISTS public.house_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL CHECK (category IN ('curfew', 'visitors', 'cleanliness', 'noise', 'payments', 'safety', 'general')),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 3),
  description TEXT NOT NULL CHECK (char_length(trim(description)) >= 5),
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  display_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.13 House Rule Acknowledgements (M:N Junction: house_rules <-> profiles)
CREATE TABLE IF NOT EXISTS public.rule_acknowledgements (
  rule_id UUID NOT NULL REFERENCES public.house_rules(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (rule_id, tenant_id)
);

-- 1.14 Emergency Information Hub Resources
CREATE TABLE IF NOT EXISTS public.emergency_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_type TEXT NOT NULL CHECK (resource_type IN ('hotline', 'exit', 'equipment', 'guidance')),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  contact_number TEXT,
  location TEXT,
  description TEXT NOT NULL,
  priority_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.15 Boarding House Community Polls, Normalized Options & Votes (Strict 1NF/3NF)
CREATE TABLE IF NOT EXISTS public.community_polls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question TEXT NOT NULL CHECK (char_length(trim(question)) >= 5),
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.poll_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID NOT NULL REFERENCES public.community_polls(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL CHECK (char_length(trim(option_text)) >= 1),
  display_order INTEGER NOT NULL CHECK (display_order >= 0),
  CONSTRAINT uq_poll_option_order UNIQUE (poll_id, display_order)
);

CREATE TABLE IF NOT EXISTS public.poll_votes (
  poll_id UUID NOT NULL REFERENCES public.community_polls(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  option_id UUID NOT NULL REFERENCES public.poll_options(id) ON DELETE CASCADE,
  voted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (poll_id, user_id)
);

-- 1.16 Community Suggestion Box (Optional Anonymous Mode)
CREATE TABLE IF NOT EXISTS public.community_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submitted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  category TEXT NOT NULL DEFAULT 'general',
  message TEXT NOT NULL CHECK (char_length(trim(message)) >= 5),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'planned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.17 Room Upgrade & Transfer Waitlist
CREATE TABLE IF NOT EXISTS public.room_waitlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_waitlist_room_tenant UNIQUE (room_id, tenant_id)
);

-- 1.18 Silent Quiet Hours Noise Nudges
CREATE TABLE IF NOT EXISTS public.quiet_nudges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  floor INTEGER NOT NULL CHECK (floor >= 1),
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) >= 3),
  submitted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'addressed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Performance Indexes on Foreign Keys & Frequent Filters
CREATE INDEX IF NOT EXISTS idx_leases_tenant_id ON public.leases(tenant_id);
CREATE INDEX IF NOT EXISTS idx_leases_room_id ON public.leases(room_id);
CREATE INDEX IF NOT EXISTS idx_leases_status ON public.leases(status);
CREATE INDEX IF NOT EXISTS idx_invoices_lease_id ON public.invoices(lease_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_payment_transaction_id
  ON public.invoices(payment_transaction_id)
  WHERE payment_transaction_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tickets_room_id ON public.maintenance_tickets(room_id);
CREATE INDEX IF NOT EXISTS idx_tickets_reported_by ON public.maintenance_tickets(reported_by);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON public.maintenance_tickets(status);
CREATE INDEX IF NOT EXISTS idx_inspections_room_id ON public.room_inspections(room_id);
CREATE INDEX IF NOT EXISTS idx_inspections_lease_id ON public.room_inspections(lease_id);
CREATE INDEX IF NOT EXISTS idx_reviews_room_id ON public.tenant_reviews(room_id);
CREATE INDEX IF NOT EXISTS idx_messages_participants ON public.messages(sender_id, recipient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_recipient_unread ON public.messages(recipient_id, is_read);
CREATE INDEX IF NOT EXISTS idx_messages_group_created ON public.messages(created_at) WHERE is_group = TRUE;
CREATE INDEX IF NOT EXISTS idx_poll_options_poll_id ON public.poll_options(poll_id, display_order);
CREATE INDEX IF NOT EXISTS idx_poll_votes_option_id ON public.poll_votes(option_id);

-- ============================================================================
-- 2. HELPER FUNCTIONS & TRIGGERS
-- ============================================================================

-- 2.1 Helper: Check if current authenticated user is an Admin
-- SECURITY DEFINER prevents RLS recursion when policies query public.profiles
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- 2.2 Trigger Function 1: Auto-create profile row upon Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone, role)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), 'New Tenant'),
    NEW.email,
    NEW.raw_user_meta_data->>'phone',
    'tenant'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2.3 Trigger Function 2: Sync Room Occupancy Status from Active Leases
CREATE OR REPLACE FUNCTION public.sync_room_occupancy()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_room_id UUID;
  has_active_lease BOOLEAN;
  current_room_status TEXT;
BEGIN
  target_room_id := COALESCE(NEW.room_id, OLD.room_id);

  SELECT status INTO current_room_status
  FROM public.rooms
  WHERE id = target_room_id;

  -- Preserve manual 'maintenance' status unless explicitly cleared by admin
  IF current_room_status = 'maintenance' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.leases
    WHERE room_id = target_room_id AND status = 'active'
  ) INTO has_active_lease;

  UPDATE public.rooms
  SET status = CASE WHEN has_active_lease THEN 'occupied' ELSE 'available' END
  WHERE id = target_room_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_room_occupancy ON public.leases;
CREATE TRIGGER trg_sync_room_occupancy
  AFTER INSERT OR UPDATE OF status, room_id OR DELETE ON public.leases
  FOR EACH ROW EXECUTE FUNCTION public.sync_room_occupancy();

-- 2.4 Trigger Function 3: Auto-update updated_at timestamp on maintenance tickets
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_maintenance_updated_at ON public.maintenance_tickets;
CREATE TRIGGER trg_maintenance_updated_at
  BEFORE UPDATE ON public.maintenance_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2.5 Trigger Function 4: Protect immutable invoice billing columns during tenant self-payment
CREATE OR REPLACE FUNCTION public.guard_tenant_invoice_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.lease_id IS DISTINCT FROM OLD.lease_id
       OR NEW.billing_month IS DISTINCT FROM OLD.billing_month
       OR NEW.due_date IS DISTINCT FROM OLD.due_date
       OR NEW.rent_amount IS DISTINCT FROM OLD.rent_amount
       OR NEW.utilities_amount IS DISTINCT FROM OLD.utilities_amount THEN
      RAISE EXCEPTION 'Tenants cannot modify invoice billing amounts or due dates.';
    END IF;
    IF NEW.status <> 'paid' THEN
      RAISE EXCEPTION 'Tenants may only settle an unpaid invoice to paid status.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_tenant_invoice_update ON public.invoices;
CREATE TRIGGER trg_guard_tenant_invoice_update
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.guard_tenant_invoice_update();

-- 2.6 Trigger Function 5: Protect inspection ratings/results during tenant acknowledgement
CREATE OR REPLACE FUNCTION public.guard_tenant_inspection_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF NEW.room_id IS DISTINCT FROM OLD.room_id
       OR NEW.lease_id IS DISTINCT FROM OLD.lease_id
       OR NEW.inspector_id IS DISTINCT FROM OLD.inspector_id
       OR NEW.inspection_type IS DISTINCT FROM OLD.inspection_type
       OR NEW.inspection_date IS DISTINCT FROM OLD.inspection_date
       OR NEW.cleanliness_rating IS DISTINCT FROM OLD.cleanliness_rating
       OR NEW.plumbing_condition IS DISTINCT FROM OLD.plumbing_condition
       OR NEW.electrical_condition IS DISTINCT FROM OLD.electrical_condition
       OR NEW.furniture_condition IS DISTINCT FROM OLD.furniture_condition
       OR NEW.overall_status IS DISTINCT FROM OLD.overall_status
       OR NEW.notes IS DISTINCT FROM OLD.notes THEN
      RAISE EXCEPTION 'Tenants may only update acknowledgement fields on their own room inspection.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_tenant_inspection_update ON public.room_inspections;
CREATE TRIGGER trg_guard_tenant_inspection_update
  BEFORE UPDATE ON public.room_inspections
  FOR EACH ROW EXECUTE FUNCTION public.guard_tenant_inspection_update();

-- ============================================================================
-- 3. SQL VIEWS (Powering Real-Time Dashboard KPIs & Computed 3NF Totals)
-- ============================================================================

-- 3.1 Room Utility Summary View (Aggregates M:N room_utilities without redundant columns)
CREATE OR REPLACE VIEW public.room_utility_summary
WITH (security_invoker = true) AS
SELECT
  r.id AS room_id,
  r.room_number,
  r.floor,
  r.room_type,
  r.capacity,
  r.monthly_rate,
  r.status,
  COUNT(ru.utility_id)::INT AS utility_count,
  COALESCE(SUM(ru.monthly_fee), 0)::NUMERIC(10, 2) AS total_utilities_fee,
  (r.monthly_rate + COALESCE(SUM(ru.monthly_fee), 0))::NUMERIC(10, 2) AS total_monthly_package
FROM public.rooms r
LEFT JOIN public.room_utilities ru ON ru.room_id = r.id
GROUP BY r.id;

-- 3.2 Invoice Details View (Computes total_amount dynamically in 3NF)
CREATE OR REPLACE VIEW public.invoice_details_view
WITH (security_invoker = true) AS
SELECT
  i.id,
  i.lease_id,
  l.tenant_id,
  p.full_name AS tenant_name,
  p.email AS tenant_email,
  l.room_id,
  r.room_number,
  i.billing_month,
  i.due_date,
  i.rent_amount,
  i.utilities_amount,
  (i.rent_amount + i.utilities_amount)::NUMERIC(10, 2) AS total_amount,
  i.status,
  i.payment_method,
  i.payment_transaction_id,
  i.paid_at,
  i.payment_reference,
  i.created_at
FROM public.invoices i
JOIN public.leases l ON l.id = i.lease_id
JOIN public.profiles p ON p.id = l.tenant_id
JOIN public.rooms r ON r.id = l.room_id;

-- 3.3 Dashboard KPI Summary View (Real-Time Property Analytics)
CREATE OR REPLACE VIEW public.dashboard_kpi_summary
WITH (security_invoker = true) AS
SELECT
  (SELECT COUNT(*)::INT FROM public.rooms) AS total_rooms,
  (SELECT COUNT(*)::INT FROM public.rooms WHERE status = 'available') AS available_rooms,
  (SELECT COUNT(*)::INT FROM public.rooms WHERE status = 'occupied') AS occupied_rooms,
  (SELECT COUNT(*)::INT FROM public.rooms WHERE status = 'maintenance') AS maintenance_rooms,
  (SELECT COUNT(*)::INT FROM public.leases WHERE status = 'active') AS active_leases,
  (SELECT COUNT(*)::INT FROM public.leases WHERE status = 'pending') AS pending_leases,
  (SELECT COALESCE(SUM(rent_amount + utilities_amount), 0)::NUMERIC(12, 2)
   FROM public.invoices WHERE status = 'paid') AS total_collected_revenue,
  (SELECT COALESCE(SUM(rent_amount + utilities_amount), 0)::NUMERIC(12, 2)
   FROM public.invoices WHERE status IN ('unpaid', 'overdue')) AS total_unpaid_balance,
  (SELECT COUNT(*)::INT FROM public.invoices WHERE status = 'overdue') AS overdue_invoices_count,
  (SELECT COUNT(*)::INT FROM public.maintenance_tickets WHERE status IN ('open', 'in_progress')) AS open_tickets_count;

-- 3.4 Boarding House Safety & Trust Score View (Composite 0-100 Score in 3NF)
CREATE OR REPLACE VIEW public.boarding_house_trust_score_view
WITH (security_invoker = true) AS
WITH safety_calc AS (
  SELECT
    COALESCE(SUM(weight), 0) AS total_weight,
    COALESCE(SUM(CASE WHEN is_verified THEN weight ELSE 0 END), 0) AS verified_weight,
    COUNT(*) FILTER (WHERE is_verified)::INT AS verified_items_count,
    COUNT(*)::INT AS total_items_count
  FROM public.safety_checklist_items
),
inspection_calc AS (
  SELECT
    COUNT(*)::INT AS total_inspections,
    COUNT(*) FILTER (WHERE overall_status = 'passed')::INT AS passed_inspections
  FROM public.room_inspections
),
ticket_calc AS (
  SELECT
    COUNT(*)::INT AS total_tickets,
    COUNT(*) FILTER (WHERE status IN ('resolved', 'closed'))::INT AS resolved_tickets
  FROM public.maintenance_tickets
),
review_calc AS (
  SELECT
    COUNT(*)::INT AS total_reviews,
    COALESCE(AVG((safety_rating + cleanliness_rating + landlord_responsiveness) / 3.0), 0)::NUMERIC(4, 2) AS avg_rating,
    COALESCE(AVG(safety_rating), 0)::NUMERIC(4, 2) AS avg_safety_rating,
    COALESCE(AVG(cleanliness_rating), 0)::NUMERIC(4, 2) AS avg_cleanliness_rating,
    COALESCE(AVG(landlord_responsiveness), 0)::NUMERIC(4, 2) AS avg_responsiveness_rating
  FROM public.tenant_reviews
)
SELECT
  s.verified_items_count,
  s.total_items_count,
  ROUND(CASE WHEN s.total_weight > 0 THEN (s.verified_weight::NUMERIC / s.total_weight) * 100 ELSE 0 END)::INT AS safety_checklist_pct,
  i.total_inspections,
  i.passed_inspections,
  ROUND(CASE WHEN i.total_inspections > 0 THEN (i.passed_inspections::NUMERIC / i.total_inspections) * 100 ELSE 100 END)::INT AS inspection_pass_pct,
  t.total_tickets,
  t.resolved_tickets,
  r.total_reviews,
  r.avg_rating,
  r.avg_safety_rating,
  r.avg_cleanliness_rating,
  r.avg_responsiveness_rating,
  ROUND(
    (CASE WHEN s.total_weight > 0 THEN (s.verified_weight::NUMERIC / s.total_weight) * 40 ELSE 0 END) +
    (CASE WHEN i.total_inspections > 0 THEN (i.passed_inspections::NUMERIC / i.total_inspections) * 20 ELSE 20 END) +
    (CASE WHEN t.total_tickets > 0 THEN (t.resolved_tickets::NUMERIC / t.total_tickets) * 10 ELSE 10 END) +
    (CASE WHEN r.total_reviews > 0 THEN (r.avg_rating / 5.0) * 30 ELSE 24 END)
  )::INT AS composite_trust_score
FROM safety_calc s, inspection_calc i, ticket_calc t, review_calc r;

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS) POLICIES — ENABLED ON ALL 21 TABLES
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.utilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_utilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_chat_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.house_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rule_acknowledgements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_waitlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiet_nudges ENABLE ROW LEVEL SECURITY;

-- 4.1 PROFILES POLICIES
DROP POLICY IF EXISTS "Profiles: users read own, landlord contacts, or admin reads all" ON public.profiles;
CREATE POLICY "Profiles: users read own, landlord contacts, or admin reads all"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR role = 'admin' OR public.is_admin());

DROP POLICY IF EXISTS "Profiles: users insert own tenant profile" ON public.profiles;
CREATE POLICY "Profiles: users insert own tenant profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id AND role = 'tenant');

DROP POLICY IF EXISTS "Profiles: users update own profile without escalating role" ON public.profiles;
CREATE POLICY "Profiles: users update own profile without escalating role"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (auth.uid() = id AND role = 'tenant')
  );

DROP POLICY IF EXISTS "Profiles: admins can delete profiles" ON public.profiles;
CREATE POLICY "Profiles: admins can delete profiles"
  ON public.profiles FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.2 ROOMS POLICIES
DROP POLICY IF EXISTS "Rooms: all authenticated users can view rooms" ON public.rooms;
CREATE POLICY "Rooms: all authenticated users can view rooms"
  ON public.rooms FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Rooms: admins can insert rooms" ON public.rooms;
CREATE POLICY "Rooms: admins can insert rooms"
  ON public.rooms FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Rooms: admins can update rooms" ON public.rooms;
CREATE POLICY "Rooms: admins can update rooms"
  ON public.rooms FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Rooms: admins can delete rooms" ON public.rooms;
CREATE POLICY "Rooms: admins can delete rooms"
  ON public.rooms FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.3 UTILITIES POLICIES
DROP POLICY IF EXISTS "Utilities: all authenticated users can view utilities" ON public.utilities;
CREATE POLICY "Utilities: all authenticated users can view utilities"
  ON public.utilities FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Utilities: admins can insert utilities" ON public.utilities;
CREATE POLICY "Utilities: admins can insert utilities"
  ON public.utilities FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Utilities: admins can update utilities" ON public.utilities;
CREATE POLICY "Utilities: admins can update utilities"
  ON public.utilities FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Utilities: admins can delete utilities" ON public.utilities;
CREATE POLICY "Utilities: admins can delete utilities"
  ON public.utilities FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.4 ROOM_UTILITIES (M:N JUNCTION) POLICIES
DROP POLICY IF EXISTS "Room Utilities: all authenticated users can view assignments" ON public.room_utilities;
CREATE POLICY "Room Utilities: all authenticated users can view assignments"
  ON public.room_utilities FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Room Utilities: admins can insert assignments" ON public.room_utilities;
CREATE POLICY "Room Utilities: admins can insert assignments"
  ON public.room_utilities FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Room Utilities: admins can update assignments" ON public.room_utilities;
CREATE POLICY "Room Utilities: admins can update assignments"
  ON public.room_utilities FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Room Utilities: admins can delete assignments" ON public.room_utilities;
CREATE POLICY "Room Utilities: admins can delete assignments"
  ON public.room_utilities FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.5 LEASES POLICIES
DROP POLICY IF EXISTS "Leases: tenants read own leases or admin reads all" ON public.leases;
CREATE POLICY "Leases: tenants read own leases or admin reads all"
  ON public.leases FOR SELECT
  TO authenticated
  USING (auth.uid() = tenant_id OR public.is_admin());

DROP POLICY IF EXISTS "Leases: tenants request pending lease or admin creates any" ON public.leases;
CREATE POLICY "Leases: tenants request pending lease or admin creates any"
  ON public.leases FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (auth.uid() = tenant_id AND status = 'pending')
  );

DROP POLICY IF EXISTS "Leases: tenants cancel/edit own pending lease or admin updates any" ON public.leases;
CREATE POLICY "Leases: tenants cancel/edit own pending lease or admin updates any"
  ON public.leases FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (auth.uid() = tenant_id AND status = 'pending')
  )
  WITH CHECK (
    public.is_admin()
    OR (auth.uid() = tenant_id AND status IN ('pending', 'cancelled'))
  );

DROP POLICY IF EXISTS "Leases: admins can delete leases" ON public.leases;
CREATE POLICY "Leases: admins can delete leases"
  ON public.leases FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.6 INVOICES POLICIES (3NF ownership verified through parent leases table)
DROP POLICY IF EXISTS "Invoices: tenants read own lease invoices or admin reads all" ON public.invoices;
CREATE POLICY "Invoices: tenants read own lease invoices or admin reads all"
  ON public.invoices FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.leases l
      WHERE l.id = invoices.lease_id AND l.tenant_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Invoices: admins can insert invoices" ON public.invoices;
CREATE POLICY "Invoices: admins can insert invoices"
  ON public.invoices FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Invoices: admins update any or tenants settle own unpaid invoice" ON public.invoices;
CREATE POLICY "Invoices: admins update any or tenants settle own unpaid invoice"
  ON public.invoices FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      status IN ('unpaid', 'overdue')
      AND EXISTS (
        SELECT 1 FROM public.leases l
        WHERE l.id = invoices.lease_id AND l.tenant_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.leases l
      WHERE l.id = invoices.lease_id AND l.tenant_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Invoices: admins can delete invoices" ON public.invoices;
CREATE POLICY "Invoices: admins can delete invoices"
  ON public.invoices FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.7 MAINTENANCE TICKETS POLICIES
DROP POLICY IF EXISTS "Maintenance: tenants read own tickets or admin reads all" ON public.maintenance_tickets;
CREATE POLICY "Maintenance: tenants read own tickets or admin reads all"
  ON public.maintenance_tickets FOR SELECT
  TO authenticated
  USING (auth.uid() = reported_by OR public.is_admin());

DROP POLICY IF EXISTS "Maintenance: tenants create tickets for themselves or admin creates any" ON public.maintenance_tickets;
CREATE POLICY "Maintenance: tenants create tickets for themselves or admin creates any"
  ON public.maintenance_tickets FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (auth.uid() = reported_by AND status = 'open')
  );

DROP POLICY IF EXISTS "Maintenance: tenants edit own open tickets or admin updates any" ON public.maintenance_tickets;
CREATE POLICY "Maintenance: tenants edit own open tickets or admin updates any"
  ON public.maintenance_tickets FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (auth.uid() = reported_by AND status = 'open')
  )
  WITH CHECK (
    public.is_admin()
    OR (auth.uid() = reported_by AND status = 'open')
  );

DROP POLICY IF EXISTS "Maintenance: tenants delete own open tickets or admin deletes any" ON public.maintenance_tickets;
CREATE POLICY "Maintenance: tenants delete own open tickets or admin deletes any"
  ON public.maintenance_tickets FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR (auth.uid() = reported_by AND status = 'open')
  );

-- 4.8 DIGITAL ROOM INSPECTIONS POLICIES
DROP POLICY IF EXISTS "Inspections: authenticated users can view documented condition records" ON public.room_inspections;
CREATE POLICY "Inspections: authenticated users can view documented condition records"
  ON public.room_inspections FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Inspections: admins can create inspections" ON public.room_inspections;
CREATE POLICY "Inspections: admins can create inspections"
  ON public.room_inspections FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Inspections: admins update any or lease tenant acknowledges own inspection" ON public.room_inspections;
CREATE POLICY "Inspections: admins update any or lease tenant acknowledges own inspection"
  ON public.room_inspections FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.leases l
      WHERE l.id = room_inspections.lease_id AND l.tenant_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.leases l
      WHERE l.id = room_inspections.lease_id AND l.tenant_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Inspections: admins can delete inspections" ON public.room_inspections;
CREATE POLICY "Inspections: admins can delete inspections"
  ON public.room_inspections FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.9 SAFETY CHECKLIST ITEMS POLICIES
DROP POLICY IF EXISTS "Safety Checklist: all authenticated users view safety audits" ON public.safety_checklist_items;
CREATE POLICY "Safety Checklist: all authenticated users view safety audits"
  ON public.safety_checklist_items FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Safety Checklist: admins manage safety items" ON public.safety_checklist_items;
CREATE POLICY "Safety Checklist: admins manage safety items"
  ON public.safety_checklist_items FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Safety Checklist: admins update safety items" ON public.safety_checklist_items;
CREATE POLICY "Safety Checklist: admins update safety items"
  ON public.safety_checklist_items FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Safety Checklist: admins delete safety items" ON public.safety_checklist_items;
CREATE POLICY "Safety Checklist: admins delete safety items"
  ON public.safety_checklist_items FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.10 TENANT REVIEWS POLICIES
DROP POLICY IF EXISTS "Reviews: all authenticated users view resident reviews" ON public.tenant_reviews;
CREATE POLICY "Reviews: all authenticated users view resident reviews"
  ON public.tenant_reviews FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Reviews: tenants submit own review" ON public.tenant_reviews;
CREATE POLICY "Reviews: tenants submit own review"
  ON public.tenant_reviews FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = tenant_id);

DROP POLICY IF EXISTS "Reviews: tenants edit own review or admin updates" ON public.tenant_reviews;
CREATE POLICY "Reviews: tenants edit own review or admin updates"
  ON public.tenant_reviews FOR UPDATE
  TO authenticated
  USING (auth.uid() = tenant_id OR public.is_admin())
  WITH CHECK (auth.uid() = tenant_id OR public.is_admin());

DROP POLICY IF EXISTS "Reviews: tenants delete own review or admin deletes" ON public.tenant_reviews;
CREATE POLICY "Reviews: tenants delete own review or admin deletes"
  ON public.tenant_reviews FOR DELETE
  TO authenticated
  USING (auth.uid() = tenant_id OR public.is_admin());

-- 4.11 MESSAGES & GROUP CHAT MEMBERSHIP POLICIES
-- Rules:
--   * Only Admins can view the full group chat member list and add/remove tenants.
--   * Only Admins and tenants explicitly added to group_chat_members can read/post in Group Chat.
--   * Direct Messages (is_group = FALSE) are strictly private between sender and recipient.
--   * Tenants can ONLY send to the Group Chat (if added by Admin) OR directly to an Admin.
--   * Admins can send to Everyone (any tenant privately) AND to the Group Chat.

CREATE OR REPLACE FUNCTION public.is_group_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.group_chat_members gcm
      WHERE gcm.user_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.get_group_messages()
RETURNS TABLE (
  id UUID,
  sender_id UUID,
  sender_name TEXT,
  sender_role TEXT,
  sender_avatar_url TEXT,
  body TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    m.id,
    m.sender_id,
    p.full_name AS sender_name,
    p.role AS sender_role,
    p.avatar_url AS sender_avatar_url,
    m.body,
    m.created_at
  FROM public.messages m
  JOIN public.profiles p ON p.id = m.sender_id
  WHERE m.is_group = TRUE
    AND auth.uid() IS NOT NULL
    AND public.is_group_member()
  ORDER BY m.created_at ASC;
$$;

DROP POLICY IF EXISTS "Group Members: admin reads all; tenant checks own membership only" ON public.group_chat_members;
CREATE POLICY "Group Members: admin reads all; tenant checks own membership only"
  ON public.group_chat_members FOR SELECT
  TO authenticated
  USING (public.is_admin() OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Group Members: only admin can add tenants" ON public.group_chat_members;
CREATE POLICY "Group Members: only admin can add tenants"
  ON public.group_chat_members FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Group Members: only admin can update membership" ON public.group_chat_members;
CREATE POLICY "Group Members: only admin can update membership"
  ON public.group_chat_members FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Group Members: only admin can remove tenants" ON public.group_chat_members;
CREATE POLICY "Group Members: only admin can remove tenants"
  ON public.group_chat_members FOR DELETE
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Messages: participants can read their own messages" ON public.messages;
DROP POLICY IF EXISTS "Messages: participants read own DMs and everyone reads group chat" ON public.messages;
CREATE POLICY "Messages: participants read own DMs and everyone reads group chat"
  ON public.messages FOR SELECT
  TO authenticated
  USING (
    (is_group = TRUE AND public.is_group_member())
    OR (is_group = FALSE AND (auth.uid() = sender_id OR auth.uid() = recipient_id))
  );

DROP POLICY IF EXISTS "Messages: admins message anyone; tenants message admins" ON public.messages;
DROP POLICY IF EXISTS "Messages: admins message anyone & group; tenants message admins & group" ON public.messages;
CREATE POLICY "Messages: admins message anyone & group; tenants message admins & group"
  ON public.messages FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = sender_id
    AND (
      (is_group = TRUE AND recipient_id IS NULL AND public.is_group_member())
      OR (
        is_group = FALSE
        AND recipient_id IS NOT NULL
        AND (
          public.is_admin()
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = recipient_id AND p.role = 'admin'
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS "Messages: recipients can mark incoming messages as read" ON public.messages;
CREATE POLICY "Messages: recipients can mark incoming messages as read"
  ON public.messages FOR UPDATE
  TO authenticated
  USING (is_group = FALSE AND auth.uid() = recipient_id)
  WITH CHECK (is_group = FALSE AND auth.uid() = recipient_id);

DROP POLICY IF EXISTS "Messages: sender or admin can delete message" ON public.messages;
CREATE POLICY "Messages: sender or admin can delete message"
  ON public.messages FOR DELETE
  TO authenticated
  USING (auth.uid() = sender_id OR public.is_admin());

-- 4.12 HOUSE RULES POLICIES
DROP POLICY IF EXISTS "House Rules: all authenticated users view rules" ON public.house_rules;
CREATE POLICY "House Rules: all authenticated users view rules"
  ON public.house_rules FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "House Rules: admins insert rules" ON public.house_rules;
CREATE POLICY "House Rules: admins insert rules"
  ON public.house_rules FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "House Rules: admins update rules" ON public.house_rules;
CREATE POLICY "House Rules: admins update rules"
  ON public.house_rules FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "House Rules: admins delete rules" ON public.house_rules;
CREATE POLICY "House Rules: admins delete rules"
  ON public.house_rules FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.13 RULE ACKNOWLEDGEMENTS POLICIES
DROP POLICY IF EXISTS "Rule Ack: tenants read own or admin reads all" ON public.rule_acknowledgements;
CREATE POLICY "Rule Ack: tenants read own or admin reads all"
  ON public.rule_acknowledgements FOR SELECT
  TO authenticated
  USING (auth.uid() = tenant_id OR public.is_admin());

DROP POLICY IF EXISTS "Rule Ack: tenants acknowledge rules for themselves" ON public.rule_acknowledgements;
CREATE POLICY "Rule Ack: tenants acknowledge rules for themselves"
  ON public.rule_acknowledgements FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = tenant_id);

DROP POLICY IF EXISTS "Rule Ack: tenants update own ack or admin updates" ON public.rule_acknowledgements;
CREATE POLICY "Rule Ack: tenants update own ack or admin updates"
  ON public.rule_acknowledgements FOR UPDATE
  TO authenticated
  USING (auth.uid() = tenant_id OR public.is_admin())
  WITH CHECK (auth.uid() = tenant_id OR public.is_admin());

DROP POLICY IF EXISTS "Rule Ack: tenants can revoke own ack or admin deletes" ON public.rule_acknowledgements;
CREATE POLICY "Rule Ack: tenants can revoke own ack or admin deletes"
  ON public.rule_acknowledgements FOR DELETE
  TO authenticated
  USING (auth.uid() = tenant_id OR public.is_admin());

-- 4.14 EMERGENCY RESOURCES POLICIES
DROP POLICY IF EXISTS "Emergency: all authenticated users view emergency info" ON public.emergency_resources;
CREATE POLICY "Emergency: all authenticated users view emergency info"
  ON public.emergency_resources FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Emergency: admins insert resources" ON public.emergency_resources;
CREATE POLICY "Emergency: admins insert resources"
  ON public.emergency_resources FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Emergency: admins update resources" ON public.emergency_resources;
CREATE POLICY "Emergency: admins update resources"
  ON public.emergency_resources FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Emergency: admins delete resources" ON public.emergency_resources;
CREATE POLICY "Emergency: admins delete resources"
  ON public.emergency_resources FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 4.15 COMMUNITY POLLS, POLL OPTIONS & VOTES POLICIES
DROP POLICY IF EXISTS "Polls: authenticated users view polls" ON public.community_polls;
CREATE POLICY "Polls: authenticated users view polls"
  ON public.community_polls FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Polls: admins manage polls" ON public.community_polls;
DROP POLICY IF EXISTS "Polls: admins insert polls" ON public.community_polls;
CREATE POLICY "Polls: admins insert polls"
  ON public.community_polls FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Polls: admins update polls" ON public.community_polls;
CREATE POLICY "Polls: admins update polls"
  ON public.community_polls FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Polls: admins delete polls" ON public.community_polls;
CREATE POLICY "Polls: admins delete polls"
  ON public.community_polls FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Poll Options: authenticated users view options" ON public.poll_options;
CREATE POLICY "Poll Options: authenticated users view options"
  ON public.poll_options FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Poll Options: admins insert options" ON public.poll_options;
CREATE POLICY "Poll Options: admins insert options"
  ON public.poll_options FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Poll Options: admins update options" ON public.poll_options;
CREATE POLICY "Poll Options: admins update options"
  ON public.poll_options FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Poll Options: admins delete options" ON public.poll_options;
CREATE POLICY "Poll Options: admins delete options"
  ON public.poll_options FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Poll Votes: authenticated users view tallies" ON public.poll_votes;
CREATE POLICY "Poll Votes: authenticated users view tallies"
  ON public.poll_votes FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Poll Votes: users cast or update own vote" ON public.poll_votes;
CREATE POLICY "Poll Votes: users cast or update own vote"
  ON public.poll_votes FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Poll Votes: users update own vote" ON public.poll_votes;
CREATE POLICY "Poll Votes: users update own vote"
  ON public.poll_votes FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Poll Votes: users retract own vote or admin deletes" ON public.poll_votes;
CREATE POLICY "Poll Votes: users retract own vote or admin deletes"
  ON public.poll_votes FOR DELETE TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- 4.16 COMMUNITY SUGGESTIONS POLICIES
DROP POLICY IF EXISTS "Suggestions: users read own or admin reads all" ON public.community_suggestions;
CREATE POLICY "Suggestions: users read own or admin reads all"
  ON public.community_suggestions FOR SELECT TO authenticated
  USING (auth.uid() = submitted_by OR public.is_admin());

DROP POLICY IF EXISTS "Suggestions: tenants submit own suggestion" ON public.community_suggestions;
CREATE POLICY "Suggestions: tenants submit own suggestion"
  ON public.community_suggestions FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = submitted_by);

DROP POLICY IF EXISTS "Suggestions: admins update or delete suggestions" ON public.community_suggestions;
CREATE POLICY "Suggestions: admins update or delete suggestions"
  ON public.community_suggestions FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Suggestions: sender or admin deletes" ON public.community_suggestions;
CREATE POLICY "Suggestions: sender or admin deletes"
  ON public.community_suggestions FOR DELETE TO authenticated
  USING (auth.uid() = submitted_by OR public.is_admin());

-- 4.17 ROOM WAITLIST POLICIES
DROP POLICY IF EXISTS "Waitlist: tenants read own or admin reads all" ON public.room_waitlist;
CREATE POLICY "Waitlist: tenants read own or admin reads all"
  ON public.room_waitlist FOR SELECT TO authenticated
  USING (auth.uid() = tenant_id OR public.is_admin());

DROP POLICY IF EXISTS "Waitlist: tenants join own waitlist" ON public.room_waitlist;
CREATE POLICY "Waitlist: tenants join own waitlist"
  ON public.room_waitlist FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = tenant_id);

DROP POLICY IF EXISTS "Waitlist: tenants update own entry or admin updates" ON public.room_waitlist;
CREATE POLICY "Waitlist: tenants update own entry or admin updates"
  ON public.room_waitlist FOR UPDATE TO authenticated
  USING (auth.uid() = tenant_id OR public.is_admin())
  WITH CHECK (auth.uid() = tenant_id OR public.is_admin());

DROP POLICY IF EXISTS "Waitlist: tenant leaves or admin removes" ON public.room_waitlist;
CREATE POLICY "Waitlist: tenant leaves or admin removes"
  ON public.room_waitlist FOR DELETE TO authenticated
  USING (auth.uid() = tenant_id OR public.is_admin());

-- 4.18 SILENT QUIET HOURS NUDGES POLICIES
DROP POLICY IF EXISTS "Quiet Nudges: authenticated users view active floor nudges" ON public.quiet_nudges;
CREATE POLICY "Quiet Nudges: authenticated users view active floor nudges"
  ON public.quiet_nudges FOR SELECT TO authenticated
  USING (public.is_admin() OR auth.uid() = submitted_by OR status = 'active');

DROP POLICY IF EXISTS "Quiet Nudges: tenants submit own nudge" ON public.quiet_nudges;
CREATE POLICY "Quiet Nudges: tenants submit own nudge"
  ON public.quiet_nudges FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = submitted_by);

DROP POLICY IF EXISTS "Quiet Nudges: admins update status or delete" ON public.quiet_nudges;
CREATE POLICY "Quiet Nudges: admins update status or delete"
  ON public.quiet_nudges FOR UPDATE TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Quiet Nudges: admins delete nudges" ON public.quiet_nudges;
CREATE POLICY "Quiet Nudges: admins delete nudges"
  ON public.quiet_nudges FOR DELETE TO authenticated
  USING (public.is_admin());

-- ============================================================================
-- 5. SUPABASE REALTIME PUBLICATION (Live Cross-Device Sync Across All Tables)
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
  realtime_tables TEXT[] := ARRAY[
    'profiles',
    'rooms',
    'utilities',
    'room_utilities',
    'leases',
    'invoices',
    'maintenance_tickets',
    'room_inspections',
    'safety_checklist_items',
    'tenant_reviews',
    'messages',
    'group_chat_members',
    'house_rules',
    'rule_acknowledgements',
    'emergency_resources',
    'community_polls',
    'poll_options',
    'poll_votes',
    'community_suggestions',
    'room_waitlist',
    'quiet_nudges'
  ];
BEGIN
  FOREACH tbl IN ARRAY realtime_tables LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 6. ROLE GRANTS (Required alongside RLS for Supabase authenticated access)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO authenticated;
