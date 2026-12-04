# MoraStay — Boarding House Management System (BHMS)

A full-stack **Boarding House Management System** built with **React + Vite + TypeScript + Tailwind CSS**, **Supabase (PostgreSQL + Auth + Row Level Security)**, **Xendit / PayMongo Hosted Checkout**, and **Google Gemini AI** featuring a signature crimson hospitality UI.

Designed to fulfill both the **Web Development** and **Database Management** Unified Final Project requirements.

---

## Repository & Deployment

- **GitHub Repository**: [https://github.com/mharcelmj/MoraStay](https://github.com/mharcelmj/MoraStay)
- **Database Platform**: Supabase PostgreSQL (21-Table Strict 3NF Schema + RLS + Views + Triggers)
- **Payment Gateway**: Xendit v2 Hosted Invoice Checkout (GCash, Maya, Card, GrabPay, QRPh) + PayMongo fallback + Manual Cash

---

## Key Features

### Web Application (Multi-Role RBAC + Full CRUD)
- **Authentication & RBAC**: Sign Up, Sign In, Sign Out, persistent sessions, `ProtectedRoute` & `AdminRoute` guards, with two distinct roles (`admin` / `tenant`).
- **Real-Time Summary Dashboard**: Role-tailored KPI cards (Occupancy Rate, Collected Revenue, Unpaid/Overdue Balance, Active Leases, Open Tickets) backed by `public.dashboard_kpi_summary`.
- **Rooms & M:N Utilities Management**: Full CRUD on rooms & utility catalog, plus an interactive M:N editor managing `room_utilities` (`rooms <-> utilities`) with per-room monthly fees.
- **Lease Agreements**: Tenants request leases for available rooms; Admins approve/manage contracts (automatically syncing `rooms.status` via PostgreSQL trigger).
- **3NF Invoices & Billing**: Generates monthly bills pulling base rent + room utility totals, records payment references, and computes `total_amount` dynamically via `invoice_details_view`.
- **Maintenance Tickets**: Tenants report room issues; Admins triage priorities and update resolution status (`open` → `in_progress` → `resolved` → `closed`).
- **Digital Room Inspection**: Timestamped move-in, routine, and move-out room condition records (cleanliness, plumbing, electrical, furniture) with digital tenant sign-off to prevent disputes.
- **Boarding House Safety & Trust Score**: Live 0–100 composite trust gauge (`boarding_house_trust_score_view`) combining verified safety checklist audits, inspection pass rates, repair responsiveness, and verified resident reviews.
- **Smart Rental Budget Calculator**: Interactive expense planner connected to live room & utility pricing, computing affordability health, upfront move-in cash, full-lease projections, and matching available rooms within budget.
- **Direct Messaging (`/messages`)**: Private, RLS-protected split-pane inbox allowing Admins and Tenants to communicate in real time with unread counters, read receipts, room context badges, and quick reply prompts.
- **Smart Alerts & Reminders (`/alerts`)**: Live automatic reminders flagging overdue/upcoming rent due dates, expiring or pending leases, open maintenance tickets, inspection schedules/sign-offs, and unread house rules.
- **Digital House Rules & Policies (`/house-rules`)**: Categorized curfew, visitor, noise, cleanliness, payment, and safety policies with digital tenant acknowledgement tracking.
- **Interactive Room Map (`/room-map`)**: Visual multi-floor architectural floorplan showing Occupied, Vacant, Reserved, and Maintenance rooms with clickable unit detail drawers.
- **Shared Utility Splitter (`/utility-splitter`)**: Fairly splits electricity, water, internet, and shared bills across 2–4 boarders using Equal, Pro-Rated Days Stayed, or Appliance Usage Weight rules.
- **Emergency Information Hub (`/emergency`)**: Quick-dial emergency hotlines, owner/caretaker contact card, evacuation protocols, and floor locations of exits and safety equipment.
- **Google Gemini AI Suite (`/api/ai/*`, Server-Side Only)**:
  - **AI Management Assistant**: Floating role-aware assistant grounded in live boarding house rooms, utilities, rules, emergency info, leases, and invoices, with one-click message/announcement drafting.
  - **AI Property Monitoring**: Admin Dashboard live operational health scan detecting billing risks, recurring maintenance issues, expiring leases, safety gaps, and tenant sentiment.
  - **AI Document & Image Analyzer**: Multimodal Gemini Vision scanner for GCash/cash payment receipts (Billing), repair photos (Maintenance), and room condition photos (Digital Inspections).
- **Responsive Crimson UI**: Adapts cleanly from desktop (`1280px+`) to mobile (`375px`) with zero horizontal overflow.

### Database Design (Strict 3NF + RLS + Views + Triggers)
- **21 Normalized Tables (Strict 3NF)**: `profiles`, `rooms`, `utilities`, `room_utilities` (M:N junction), `leases`, `invoices`, `maintenance_tickets`, `room_inspections`, `safety_checklist_items`, `tenant_reviews`, `messages`, `group_chat_members`, `house_rules`, `rule_acknowledgements` (M:N junction), `emergency_resources`, `community_polls`, `poll_options` (1NF/3NF poll choices), `poll_votes` (M:N junction), `community_suggestions`, `room_waitlist` (M:N associative), `quiet_nudges`.
- **Row Level Security (RLS)** enabled on **all 21 tables** with explicit `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies on every table.
- **5 Triggers & Functions**:
  - `on_auth_user_created` → `handle_new_user()` (auto-creates `profiles` row on Supabase Auth signup)
  - `trg_sync_room_occupancy` → `sync_room_occupancy()` (auto-syncs `rooms.status` on active lease changes)
  - `trg_maintenance_updated_at` → `set_updated_at()`
  - `trg_guard_tenant_invoice_update` → `guard_tenant_invoice_update()` (protects invoice billing columns during tenant settlement)
  - `trg_guard_tenant_inspection_update` → `guard_tenant_inspection_update()` (restricts tenant updates to acknowledgement fields)
- **4 SQL Views (`security_invoker = true`)**: `dashboard_kpi_summary`, `room_utility_summary`, `invoice_details_view`, `boarding_house_trust_score_view`.
- **ERD & Academic Docs**: Ready-to-use `docs/erd.dbml` (for [dbdiagram.io](https://dbdiagram.io)) and `docs/DATABASE_DESIGN.md` (Business Rules, UNF→3NF proof, complete 21-table Data Dictionary, complete 21-table RLS Matrix).

---

## Quick Start (Local Development)

### 1. Install Dependencies & Run (Local Demo Mode works immediately!)
```bash
npm install
npm run dev
```
Without `.env.local`, CrimsonStay runs in **Local Demo Mode** with realistic anonymized boarding house data persisted in `localStorage` so you can test all CRUD, RBAC, search/filter, and dashboard features right away.

**Demo Credentials (Appendix C):**
| Role | Email | Password |
|---|---|---|
| Admin (Landlord) | `admin-demo@crimsonstay.app` | `DemoPass123!` |
| Standard User (Tenant) | `tenant-demo@crimsonstay.app` | `DemoPass123!` |

### 2. Connect Live Supabase Project
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **Supabase SQL Editor** and run [`supabase/schema.sql`](supabase/schema.sql), then optionally [`supabase/seed.sql`](supabase/seed.sql).
3. Copy `.env.example` to `.env.local` and fill in your **Project URL** and **Anon (Publishable) Key** (never use `service_role` in frontend env vars!):
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```
4. Register your admin account via `/register` and promote it in Supabase SQL Editor:
   ```sql
   UPDATE public.profiles SET role = 'admin' WHERE email = 'admin-demo@crimsonstay.app';
   ```

### 3. Connect Xendit Hosted Checkout & Webhooks (GCash, Maya, Card, GrabPay, QRPh & Cash)
MoraStay ships with built-in `/api/payments/*` endpoints (served locally via Vite dev middleware and in production via Vercel Serverless Functions):

- `GET /api/payments/health` — Reports active gateway (`xendit` or `paymongo`), mode (`test`/`live`), enabled channels, and webhook status.
- `POST /api/payments/charge` — Creates a hosted Xendit PHP invoice (or PayMongo checkout session) or confirms a manual Cash receipt.
- `GET /api/payments/verify` — Verifies completed checkout sessions server-side on return to `/invoices`.
- `POST /api/payments/webhook` — Verifies `x-callback-token` (Xendit) or `Paymongo-Signature` HMAC-SHA256 (PayMongo) and settles invoices idempotently in Supabase when `SUPABASE_SERVICE_ROLE_KEY` is configured.

Add `XENDIT_SECRET_KEY=xnd_development_...` (from Xendit Test Mode) to `.env.local` and Vercel Environment Variables, and run [`supabase/migrations/20261204_paymongo_payment_methods.sql`](supabase/migrations/20261204_paymongo_payment_methods.sql) in Supabase SQL Editor.

### 4. Deploy to Vercel
1. Push this repository to GitHub (`.gitignore` excludes `.env*`, `dist/`, and `node_modules/`).
2. Import [mharcelmj/MoraStay](https://github.com/mharcelmj/MoraStay) at [vercel.com](https://vercel.com) and add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `XENDIT_SECRET_KEY`, `XENDIT_WEBHOOK_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, and `GEMINI_API_KEY` under **Project Settings → Environment Variables**.
3. `vercel.json` is preconfigured with SPA rewrites so refreshing `/dashboard` or `/invoices` never 404s.
4. In Supabase Dashboard → **Authentication → URL Configuration**, set **Site URL** to `https://<your-app>.vercel.app` and add `https://<your-app>.vercel.app/**` to **Redirect URLs**.
