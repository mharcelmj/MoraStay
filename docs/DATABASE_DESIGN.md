# MoraStay — Database Design & Documentation Reference

This reference maps directly to **Chapter 2 (Database Design and Modeling)** and **Appendix A (SQL Schema & RLS Scripts)** of the Unified Final Project Documentation Template (`02_Student_Documentation_Template.docx`), and is synchronized 1:1 with [`supabase/schema.sql`](../supabase/schema.sql) and [`docs/erd.dbml`](erd.dbml).

- **Database Engine**: Supabase PostgreSQL 15+
- **Total Application Tables**: **21 Strict 3NF Tables** (plus 1:1 link to Supabase `auth.users`)
- **M:N Associative / Junction Tables**: `room_utilities`, `rule_acknowledgements`, `poll_votes`, `room_waitlist`
- **Row Level Security (RLS)**: Enabled on **all 21 tables**, with explicit `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies on every table
- **Advanced SQL Objects**: **5 Triggers + Trigger Functions**, **3 Helper / RPC Functions**, and **4 `security_invoker` SQL Views**

---

## 2.1 Business Rules

1. **User Accounts & Roles (1:1 with Auth)**: Every registered user in Supabase `auth.users` has exactly one profile (`profiles`, 1:1) auto-created by `on_auth_user_created` (`handle_new_user()`), assigned strictly one role (`admin` or `tenant`).
2. **Room Inventory**: Each boarding house room (`rooms`) has a unique `room_number`, floor level (`1..20`), room type (`Single`, `Double`, `Quad`, `Studio`), positive capacity (`1..8`), positive `monthly_rate`, and lifecycle status (`available`, `occupied`, `maintenance`).
3. **Room–Utility Many-to-Many Relationship (M:N)**: Each room may include zero or many utilities (`utilities`), and each utility may be assigned to zero or many rooms. Resolved via `room_utilities` with composite PK `(room_id, utility_id)` and room-specific `monthly_fee`.
4. **Lease Agreements**: A tenant (`profiles`) may have zero or many leases (`leases`), and each room may have zero or many leases over time. Every lease enforces `end_date > start_date` and positive `monthly_rent`.
5. **Automated Occupancy Synchronization**: Whenever a lease is inserted, updated, or deleted, `trg_sync_room_occupancy` (`sync_room_occupancy()`) automatically synchronizes `rooms.status` between `'occupied'` and `'available'` (preserving manual `'maintenance'` status).
6. **Monthly Billing (Strict 3NF)**: Each lease generates zero or many monthly invoices (`invoices`), uniquely constrained by `(lease_id, billing_month)`. Tenant identity is derived via `leases` (eliminating transitive dependency), and `total_amount` is computed dynamically in `invoice_details_view`. `rent_amount` and `utilities_amount` store point-in-time billed charges and are protected against tenant tampering by `trg_guard_tenant_invoice_update`.
7. **Maintenance Reporting**: Tenants file maintenance tickets (`maintenance_tickets`) for rooms with priority (`low`, `medium`, `high`, `urgent`) and status (`open`, `in_progress`, `resolved`, `closed`). `trg_maintenance_updated_at` keeps `updated_at` current automatically.
8. **Digital Room Inspections**: Admins record move-in, routine, and move-out room inspections (`room_inspections`). Linked lease tenants digitally sign off (`tenant_acknowledged`, `acknowledged_at`), while `trg_guard_tenant_inspection_update` prevents tenants from modifying inspection grades or notes.
9. **Boarding House Safety & Trust Score**: Computed dynamically (zero stored calculated score) via `boarding_house_trust_score_view` from `safety_checklist_items`, `room_inspections`, `maintenance_tickets`, and `tenant_reviews` (unique per `(tenant_id, room_id)`).
10. **Direct Messaging & Admin-Managed Group Chat**: `messages` supports private Admin ↔ Tenant direct messages (`is_group = FALSE`, `sender_id <> recipient_id`) and shared boarding house group chat (`is_group = TRUE`, `recipient_id IS NULL`) gated by `group_chat_members` and `is_group_member()`.
11. **Digital House Rules & Acknowledgements (M:N)**: Admins publish policies (`house_rules`); tenants digitally acknowledge rules via the M:N junction table `rule_acknowledgements` with composite PK `(rule_id, tenant_id)`.
12. **Emergency Information Hub**: Admins maintain structured emergency hotlines, exits, equipment locations, and evacuation protocols (`emergency_resources`).
13. **Community Polls, Options & Votes (Strict 1NF/3NF + M:N)**: Polls (`community_polls`) store each answer choice as an atomic row in `poll_options` (eliminating repeating-group arrays). Each user casts at most one vote per poll in the M:N junction table `poll_votes` (`PRIMARY KEY (poll_id, user_id)`).
14. **Resident Engagement (Suggestions, Waitlist & Quiet Nudges)**: Residents can submit suggestions (`community_suggestions`), join a room upgrade/transfer waitlist (`room_waitlist`, unique per `(room_id, tenant_id)`), and send silent floor noise nudges (`quiet_nudges`).

---

## 2.2 Crow's Foot ERD & Cardinality Reference

The full Crow's Foot ERD source is maintained in [`docs/erd.dbml`](erd.dbml). To produce the diagram for Chapter 2 / Appendix A:

1. Paste [`docs/erd.dbml`](erd.dbml) into [dbdiagram.io](https://dbdiagram.io) and export at high resolution (PNG/PDF).
2. Run [`supabase/schema.sql`](../supabase/schema.sql) in your Supabase project and cross-check every table, column, and foreign key against **Supabase Dashboard → Database → Schema Visualizer**.

Key cardinalities represented:
- **1:1**: `auth.users` ↔ `profiles` (`profiles.id` PK & FK), `profiles` ↔ `group_chat_members` (optional 1:1 membership)
- **1:N**: `profiles` → `leases`, `rooms` → `leases`, `leases` → `invoices`, `rooms` → `maintenance_tickets`, `rooms` → `room_inspections`, `community_polls` → `poll_options`, `profiles` → `community_suggestions`, `profiles` → `quiet_nudges`
- **M:N (Resolved via Junction Tables)**:
  - `rooms` ↔ `utilities` via `room_utilities` (`PK(room_id, utility_id)`)
  - `house_rules` ↔ `profiles` via `rule_acknowledgements` (`PK(rule_id, tenant_id)`)
  - `community_polls` ↔ `profiles` via `poll_votes` (`PK(poll_id, user_id)`, FK → `poll_options.id`)
  - `rooms` ↔ `profiles` via `room_waitlist` (`UNIQUE(room_id, tenant_id)`)

---

## 2.3 Normalization Process (UNF to 3NF)

### A. Main Transactional Dataset (Boarding House Leasing & Billing)

| Normal Form | Transformation / Rule Applied | Resulting Table Structure |
|---|---|---|
| **UNF** | Raw unnormalized boarding house logbook storing repeating utility lists, comma-separated fees, duplicated tenant/room attributes, and a redundant `total_amt` column per billing row. | `raw_boarding_log(lease_id, tenant_name, tenant_email, tenant_phone, room_no, floor, room_type, room_rate, utility_list_csv, utility_fees_csv, billing_month, rent_amt, util_amt, total_amt, status)` |
| **1NF** | Eliminate repeating groups (`utility_list_csv`, `utility_fees_csv`), ensure every column holds atomic values, drop derived `total_amt`, and define a composite primary key `(lease_id, utility_id, billing_month)`. | `lease_billing_1nf(lease_id, utility_id, billing_month, tenant_name, tenant_email, tenant_phone, room_no, floor, room_type, room_rate, utility_name, utility_fee, due_date, rent_amt, util_amt, status)` |
| **2NF** | Remove partial dependencies on the composite key `(lease_id, utility_id, billing_month)` by extracting parent entities (`rooms`, `utilities`, `leases`, `invoices`) and resolving the room–utility M:N relationship via `room_utilities`. | `rooms(id, room_number, floor, room_type, capacity, monthly_rate, status)`<br>`utilities(id, name, default_monthly_fee, is_active)`<br>`room_utilities(room_id, utility_id, monthly_fee, assigned_at)`<br>`leases(id, tenant_id, tenant_name, tenant_email, room_id, start_date, end_date, monthly_rent, security_deposit, status)`<br>`invoices(id, lease_id, tenant_id, billing_month, due_date, rent_amount, utilities_amount, status)` |
| **3NF** | Remove transitive dependencies: extract `profiles(id, full_name, email, phone, role, ...)` from `leases` (since `tenant_name`/`tenant_email` depended on `tenant_id`, not `lease.id`); remove `tenant_id` from `invoices` (transitively dependent on `lease_id → leases.tenant_id`); compute `total_amount` dynamically in `invoice_details_view`. Every non-key attribute depends on "the key, the whole key, and nothing but the key." | Core 3NF tables: `profiles`, `rooms`, `utilities`, `room_utilities`, `leases`, `invoices`, `maintenance_tickets` (plus 14 domain tables following the same 3NF rules). |

### B. Additional 1NF/3NF Example (Community Polls)

- **Before (1NF violation)**: `community_polls(id, question, options TEXT[], is_open)` stored multiple choices inside an array column.
- **After (Strict 3NF)**: Split into `community_polls(id, question, is_open, created_by, created_at)`, `poll_options(id, poll_id, option_text, display_order)`, and `poll_votes(poll_id, user_id, option_id, voted_at)`. Every attribute is atomic and referentially validated via foreign keys.

---

## 2.4 Complete Data Dictionary (All 21 Tables)

### 1. `public.profiles`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, FK → `auth.users(id)` `ON DELETE CASCADE` | Authenticated Supabase user ID (1:1 with `auth.users`) |
| `full_name` | `TEXT` | `NOT NULL`, `CHECK (char_length(trim(full_name)) >= 2)` | User's full display name |
| `email` | `TEXT` | `UNIQUE`, `NOT NULL` | Login and contact email |
| `phone` | `TEXT` | NULLABLE | Mobile or telephone number |
| `avatar_url` | `TEXT` | NULLABLE | Profile avatar image URL |
| `bio` | `TEXT` | NULLABLE | Short personal bio or landlord intro |
| `date_of_birth` | `DATE` | NULLABLE | User's birth date |
| `gender` | `TEXT` | NULLABLE, `CHECK IN ('Male','Female','Prefer not to say')` | Optional gender selection |
| `occupation_or_school` | `TEXT` | NULLABLE | Resident school, university, or workplace |
| `home_address` | `TEXT` | NULLABLE | Permanent home address |
| `emergency_contact_name` | `TEXT` | NULLABLE | Emergency contact full name |
| `emergency_contact_phone` | `TEXT` | NULLABLE | Emergency contact phone number |
| `emergency_contact_relation` | `TEXT` | NULLABLE | Relationship to emergency contact |
| `role` | `TEXT` | `NOT NULL`, `DEFAULT 'tenant'`, `CHECK IN ('admin','tenant')` | RBAC privilege role |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Profile creation timestamp |

### 2. `public.rooms`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique room identifier |
| `room_number` | `TEXT` | `UNIQUE`, `NOT NULL`, `CHECK (len >= 1)` | Room unit code (e.g., `101`, `202`) |
| `floor` | `INTEGER` | `NOT NULL`, `CHECK (1..20)` | Building floor level |
| `room_type` | `TEXT` | `NOT NULL`, `CHECK IN ('Single','Double','Quad','Studio')` | Room category |
| `capacity` | `INTEGER` | `NOT NULL`, `CHECK (1..8)` | Maximum occupant / bed capacity |
| `monthly_rate` | `NUMERIC(10,2)` | `NOT NULL`, `CHECK (> 0)` | Base monthly room rent (PHP) |
| `status` | `TEXT` | `NOT NULL`, `DEFAULT 'available'`, `CHECK IN ('available','occupied','maintenance')` | Live occupancy / maintenance state |
| `description` | `TEXT` | NULLABLE | Unit features and description |
| `image_url` | `TEXT` | NULLABLE | Room interior photo URL |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Record creation timestamp |

### 3. `public.utilities`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique utility catalog ID |
| `name` | `TEXT` | `UNIQUE`, `NOT NULL`, `CHECK (len >= 2)` | Utility or amenity name |
| `description` | `TEXT` | NULLABLE | Coverage details |
| `default_monthly_fee` | `NUMERIC(10,2)` | `NOT NULL`, `DEFAULT 0`, `CHECK (>= 0)` | Standard monthly charge |
| `is_active` | `BOOLEAN` | `NOT NULL`, `DEFAULT TRUE` | Whether utility is currently offered |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Record creation timestamp |

### 4. `public.room_utilities` *(M:N Junction: `rooms` ↔ `utilities`)*
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `room_id` | `UUID` | Composite PK, `NOT NULL`, FK → `rooms(id)` `ON DELETE CASCADE` | Assigned room |
| `utility_id` | `UUID` | Composite PK, `NOT NULL`, FK → `utilities(id)` `ON DELETE RESTRICT` | Assigned utility |
| `monthly_fee` | `NUMERIC(10,2)` | `NOT NULL`, `CHECK (>= 0)` | Room-specific monthly utility rate |
| `assigned_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Timestamp utility was assigned |

### 5. `public.leases`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique lease agreement ID |
| `tenant_id` | `UUID` | `NOT NULL`, FK → `profiles(id)` `ON DELETE RESTRICT` | Lessee profile reference |
| `room_id` | `UUID` | `NOT NULL`, FK → `rooms(id)` `ON DELETE RESTRICT` | Leased room reference |
| `start_date` | `DATE` | `NOT NULL` | Lease contract start date |
| `end_date` | `DATE` | `NOT NULL`, `CHECK (end_date > start_date)` | Lease contract end date |
| `monthly_rent` | `NUMERIC(10,2)` | `NOT NULL`, `CHECK (> 0)` | Agreed base monthly rent |
| `security_deposit` | `NUMERIC(10,2)` | `NOT NULL`, `DEFAULT 0`, `CHECK (>= 0)` | Refundable deposit amount |
| `status` | `TEXT` | `NOT NULL`, `DEFAULT 'pending'`, `CHECK IN ('pending','active','ended','cancelled')` | Lease lifecycle status |
| `notes` | `TEXT` | NULLABLE | Contract terms or tenant notes |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Record creation timestamp |

### 6. `public.invoices`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique invoice identifier |
| `lease_id` | `UUID` | `NOT NULL`, FK → `leases(id)` `ON DELETE RESTRICT` | Parent lease contract (derives tenant & room in 3NF) |
| `billing_month` | `TEXT` | `NOT NULL`, `CHECK (~ '^\d{4}-(0[1-9]\|1[0-2])$')`, `UNIQUE(lease_id, billing_month)` | Billing period (`YYYY-MM`) |
| `due_date` | `DATE` | `NOT NULL` | Payment due date |
| `rent_amount` | `NUMERIC(10,2)` | `NOT NULL`, `CHECK (>= 0)` | Billed base rent for the period |
| `utilities_amount` | `NUMERIC(10,2)` | `NOT NULL`, `DEFAULT 0`, `CHECK (>= 0)` | Billed room utilities snapshot for the period |
| `status` | `TEXT` | `NOT NULL`, `DEFAULT 'unpaid'`, `CHECK IN ('unpaid','paid','overdue')` | Payment settlement status |
| `payment_method` | `TEXT` | NULLABLE, `CHECK IN ('gcash','paymaya','card','grab_pay','qrph','xendit','paymongo','cash')` | Settlement payment channel (Xendit, PayMongo, or Cash) |
| `payment_transaction_id` | `TEXT` | NULLABLE, Partial Index (`WHERE payment_transaction_id IS NOT NULL`) | Xendit / PayMongo gateway or API transaction ID |
| `paid_at` | `TIMESTAMPTZ` | NULLABLE | Timestamp payment was confirmed |
| `payment_reference` | `TEXT` | NULLABLE | GCash reference or Official Receipt number |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Invoice issuance timestamp |

### 7. `public.maintenance_tickets`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique ticket identifier |
| `room_id` | `UUID` | `NOT NULL`, FK → `rooms(id)` `ON DELETE RESTRICT` | Room requiring repair |
| `reported_by` | `UUID` | `NOT NULL`, FK → `profiles(id)` `ON DELETE CASCADE` | User who filed the ticket |
| `title` | `TEXT` | `NOT NULL`, `CHECK (len >= 3)` | Short issue summary |
| `description` | `TEXT` | `NOT NULL`, `CHECK (len >= 5)` | Detailed problem report |
| `priority` | `TEXT` | `NOT NULL`, `DEFAULT 'medium'`, `CHECK IN ('low','medium','high','urgent')` | Triage severity level |
| `status` | `TEXT` | `NOT NULL`, `DEFAULT 'open'`, `CHECK IN ('open','in_progress','resolved','closed')` | Resolution workflow status |
| `progress_note` | `TEXT` | NULLABLE | Landlord/technician repair update note |
| `proof_image_url` | `TEXT` | NULLABLE | Optional photo of issue or completed fix |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Ticket submission timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Auto-updated via `trg_maintenance_updated_at` |

### 8. `public.room_inspections`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique inspection record ID |
| `room_id` | `UUID` | `NOT NULL`, FK → `rooms(id)` `ON DELETE RESTRICT` | Inspected room |
| `lease_id` | `UUID` | NULLABLE, FK → `leases(id)` `ON DELETE SET NULL` | Associated lease (enables tenant sign-off) |
| `inspector_id` | `UUID` | `NOT NULL`, FK → `profiles(id)` `ON DELETE RESTRICT` | Admin/landlord performing inspection |
| `inspection_type` | `TEXT` | `NOT NULL`, `CHECK IN ('move_in','routine','move_out')` | Inspection stage |
| `inspection_date` | `DATE` | `NOT NULL`, `DEFAULT CURRENT_DATE` | Date inspection occurred |
| `cleanliness_rating` | `INTEGER` | `NOT NULL`, `CHECK (1..5)` | Cleanliness score (1–5) |
| `plumbing_condition` | `TEXT` | `NOT NULL`, `DEFAULT 'good'`, `CHECK IN ('good','fair','needs_repair')` | Plumbing condition grade |
| `electrical_condition` | `TEXT` | `NOT NULL`, `DEFAULT 'good'`, `CHECK IN ('good','fair','needs_repair')` | Electrical condition grade |
| `furniture_condition` | `TEXT` | `NOT NULL`, `DEFAULT 'good'`, `CHECK IN ('good','fair','needs_repair')` | Furniture condition grade |
| `overall_status` | `TEXT` | `NOT NULL`, `DEFAULT 'passed'`, `CHECK IN ('passed','minor_issues','failed')` | Overall inspection verdict |
| `notes` | `TEXT` | NULLABLE | Inspector remarks |
| `tenant_acknowledged` | `BOOLEAN` | `NOT NULL`, `DEFAULT FALSE` | Digital tenant sign-off flag |
| `acknowledged_at` | `TIMESTAMPTZ` | NULLABLE | Timestamp of tenant sign-off |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Record creation timestamp |

### 9. `public.safety_checklist_items`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique checklist item ID |
| `category` | `TEXT` | `NOT NULL`, `CHECK IN ('fire_safety','security','sanitation','structural')` | Safety compliance pillar |
| `title` | `TEXT` | `UNIQUE`, `NOT NULL`, `CHECK (len >= 3)` | Checklist requirement title |
| `description` | `TEXT` | NULLABLE | Verification details |
| `weight` | `INTEGER` | `NOT NULL`, `DEFAULT 10`, `CHECK (1..25)` | Point weight in trust score calculation |
| `is_verified` | `BOOLEAN` | `NOT NULL`, `DEFAULT FALSE` | Verification status |
| `verified_at` | `TIMESTAMPTZ` | NULLABLE | Last verified timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Last update timestamp |

### 10. `public.tenant_reviews`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique review ID |
| `tenant_id` | `UUID` | `NOT NULL`, FK → `profiles(id)` `ON DELETE CASCADE` | Reviewing resident (`UNIQUE(tenant_id, room_id)`) |
| `room_id` | `UUID` | `NOT NULL`, FK → `rooms(id)` `ON DELETE RESTRICT` | Reviewed room (`UNIQUE(tenant_id, room_id)`) |
| `safety_rating` | `INTEGER` | `NOT NULL`, `CHECK (1..5)` | Perceived safety score (1–5) |
| `cleanliness_rating` | `INTEGER` | `NOT NULL`, `CHECK (1..5)` | Cleanliness score (1–5) |
| `landlord_responsiveness` | `INTEGER` | `NOT NULL`, `CHECK (1..5)` | Landlord responsiveness score (1–5) |
| `comment` | `TEXT` | `NOT NULL`, `CHECK (len >= 5)` | Written resident feedback |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Review submission timestamp |

### 11. `public.messages`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique message ID |
| `sender_id` | `UUID` | `NOT NULL`, FK → `profiles(id)` `ON DELETE CASCADE` | Sender profile |
| `recipient_id` | `UUID` | NULLABLE, FK → `profiles(id)` `ON DELETE CASCADE` | DM recipient (`NULL` when `is_group = TRUE`; `sender_id <> recipient_id` when DM) |
| `is_group` | `BOOLEAN` | `NOT NULL`, `DEFAULT FALSE` | `TRUE` for boarding house group chat, `FALSE` for private DM |
| `room_id` | `UUID` | NULLABLE, FK → `rooms(id)` `ON DELETE SET NULL` | Optional room context badge |
| `body` | `TEXT` | `NOT NULL`, `CHECK (len 1..2000)` | Message text content |
| `is_read` | `BOOLEAN` | `NOT NULL`, `DEFAULT FALSE` | Read receipt flag for DMs |
| `read_at` | `TIMESTAMPTZ` | NULLABLE | Timestamp message was read |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Send timestamp |

### 12. `public.group_chat_members`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `user_id` | `UUID` | PK, FK → `profiles(id)` `ON DELETE CASCADE` | Enrolled group chat participant (1:1 optional) |
| `added_by` | `UUID` | NULLABLE, FK → `profiles(id)` `ON DELETE SET NULL` | Admin who added the participant |
| `added_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Membership timestamp |

### 13. `public.house_rules`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique policy ID |
| `category` | `TEXT` | `NOT NULL`, `CHECK IN ('curfew','visitors','cleanliness','noise','payments','safety','general')` | Policy category |
| `title` | `TEXT` | `NOT NULL`, `CHECK (len >= 3)` | Rule headline |
| `description` | `TEXT` | `NOT NULL`, `CHECK (len >= 5)` | Full rule text |
| `is_mandatory` | `BOOLEAN` | `NOT NULL`, `DEFAULT TRUE` | Whether resident acknowledgement is required |
| `effective_date` | `DATE` | `NOT NULL`, `DEFAULT CURRENT_DATE` | Policy effective date |
| `display_order` | `INTEGER` | `NOT NULL`, `DEFAULT 1` | Display sort order |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Creation timestamp |

### 14. `public.rule_acknowledgements` *(M:N Junction: `house_rules` ↔ `profiles`)*
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `rule_id` | `UUID` | Composite PK, `NOT NULL`, FK → `house_rules(id)` `ON DELETE CASCADE` | Acknowledged house rule |
| `tenant_id` | `UUID` | Composite PK, `NOT NULL`, FK → `profiles(id)` `ON DELETE CASCADE` | Acknowledging resident |
| `acknowledged_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Digital sign-off timestamp |

### 15. `public.emergency_resources`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique resource ID |
| `resource_type` | `TEXT` | `NOT NULL`, `CHECK IN ('hotline','exit','equipment','guidance')` | Emergency resource category |
| `title` | `TEXT` | `NOT NULL`, `CHECK (len >= 2)` | Resource or hotline title |
| `contact_number` | `TEXT` | NULLABLE | Quick-dial hotline number (if applicable) |
| `location` | `TEXT` | NULLABLE | Physical location / floor description |
| `description` | `TEXT` | `NOT NULL` | Actionable instructions or notes |
| `priority_order` | `INTEGER` | `NOT NULL`, `DEFAULT 1` | Display ordering priority |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Creation timestamp |

### 16. `public.community_polls`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique poll ID |
| `question` | `TEXT` | `NOT NULL`, `CHECK (len >= 5)` | Poll question prompt |
| `is_open` | `BOOLEAN` | `NOT NULL`, `DEFAULT TRUE` | Whether voting is open |
| `created_by` | `UUID` | NULLABLE, FK → `profiles(id)` `ON DELETE SET NULL` | Admin who created the poll |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Creation timestamp |

### 17. `public.poll_options` *(1NF/3NF Child of `community_polls`)*
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique poll option ID |
| `poll_id` | `UUID` | `NOT NULL`, FK → `community_polls(id)` `ON DELETE CASCADE` | Parent poll (`UNIQUE(poll_id, display_order)`) |
| `option_text` | `TEXT` | `NOT NULL`, `CHECK (len >= 1)` | Atomic answer choice label |
| `display_order` | `INTEGER` | `NOT NULL`, `CHECK (>= 0)` | 0-based option display position |

### 18. `public.poll_votes` *(M:N Junction: `community_polls` ↔ `profiles`)*
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `poll_id` | `UUID` | Composite PK, `NOT NULL`, FK → `community_polls(id)` `ON DELETE CASCADE` | Target poll |
| `user_id` | `UUID` | Composite PK, `NOT NULL`, FK → `profiles(id)` `ON DELETE CASCADE` | Voting user (at most 1 vote per poll) |
| `option_id` | `UUID` | `NOT NULL`, FK → `poll_options(id)` `ON DELETE CASCADE` | Selected normalized poll option |
| `voted_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Vote timestamp |

### 19. `public.community_suggestions`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique suggestion ID |
| `submitted_by` | `UUID` | `NOT NULL`, FK → `profiles(id)` `ON DELETE CASCADE` | Submitting user |
| `is_anonymous` | `BOOLEAN` | `NOT NULL`, `DEFAULT FALSE` | Whether author identity is hidden in UI |
| `category` | `TEXT` | `NOT NULL`, `DEFAULT 'general'` | Suggestion topic category |
| `message` | `TEXT` | `NOT NULL`, `CHECK (len >= 5)` | Suggestion text |
| `status` | `TEXT` | `NOT NULL`, `DEFAULT 'new'`, `CHECK IN ('new','reviewed','planned')` | Admin triage state |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Submission timestamp |

### 20. `public.room_waitlist` *(M:N Associative: `rooms` ↔ `profiles`)*
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Surrogate waitlist entry ID |
| `room_id` | `UUID` | `NOT NULL`, FK → `rooms(id)` `ON DELETE CASCADE`, `UNIQUE(room_id, tenant_id)` | Requested room |
| `tenant_id` | `UUID` | `NOT NULL`, FK → `profiles(id)` `ON DELETE CASCADE`, `UNIQUE(room_id, tenant_id)` | Waitlisted resident |
| `notes` | `TEXT` | NULLABLE | Optional transfer/upgrade notes |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Queue join timestamp |

### 21. `public.quiet_nudges`
| Column Name | Data Type | Constraints / Keys | Description |
|---|---|---|---|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` | Unique nudge ID |
| `floor` | `INTEGER` | `NOT NULL`, `CHECK (>= 1)` | Target building floor |
| `reason` | `TEXT` | `NOT NULL`, `CHECK (len >= 3)` | Quiet-hours noise description |
| `submitted_by` | `UUID` | `NOT NULL`, FK → `profiles(id)` `ON DELETE CASCADE` | Reporting resident |
| `status` | `TEXT` | `NOT NULL`, `DEFAULT 'active'`, `CHECK IN ('active','addressed')` | Resolution state |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `DEFAULT NOW()` | Submission timestamp |

---

## 2.5 Advanced Server-Side SQL Objects (Triggers, Functions & Views)

### Triggers & Trigger Functions (5)
1. **`on_auth_user_created` → `public.handle_new_user()`** (`AFTER INSERT ON auth.users`): Automatically inserts a matching `public.profiles` row whenever a user registers via Supabase Auth.
2. **`trg_sync_room_occupancy` → `public.sync_room_occupancy()`** (`AFTER INSERT OR UPDATE OR DELETE ON public.leases`): Automatically transitions `rooms.status` to `'occupied'` when an active lease exists, or `'available'` otherwise (respecting manual `'maintenance'` status).
3. **`trg_maintenance_updated_at` → `public.set_updated_at()`** (`BEFORE UPDATE ON public.maintenance_tickets`): Automatically stamps `updated_at = NOW()` on ticket updates.
4. **`trg_guard_tenant_invoice_update` → `public.guard_tenant_invoice_update()`** (`BEFORE UPDATE ON public.invoices`): Prevents non-admin tenants from tampering with `rent_amount`, `utilities_amount`, `due_date`, `lease_id`, or `billing_month` during self-service payment settlement.
5. **`trg_guard_tenant_inspection_update` → `public.guard_tenant_inspection_update()`** (`BEFORE UPDATE ON public.room_inspections`): Restricts tenant updates on their room inspection strictly to `tenant_acknowledged` and `acknowledged_at`.

### Helper / RPC Functions (3)
1. **`public.is_admin()`** (`SECURITY DEFINER`, `STABLE`): Non-recursive RLS helper checking whether `auth.uid()` has `role = 'admin'`.
2. **`public.is_group_member()`** (`SECURITY DEFINER`, `STABLE`): Checks whether `auth.uid()` is an admin or enrolled in `group_chat_members`.
3. **`public.get_group_messages()`** (`SECURITY DEFINER`, `STABLE`): Returns group chat messages joined with sender display info for verified group members.

### SQL Views (4 — All `WITH (security_invoker = true)`)
1. **`public.room_utility_summary`**: Aggregates `room_utilities` per room (`utility_count`, `total_utilities_fee`, `total_monthly_package`).
2. **`public.invoice_details_view`**: Joins `invoices`, `leases`, `profiles`, and `rooms` and computes `total_amount = rent_amount + utilities_amount` dynamically in 3NF.
3. **`public.dashboard_kpi_summary`**: Powers the summary dashboard KPI cards (total/available/occupied/maintenance rooms, active/pending leases, collected revenue, unpaid balance, overdue count, open tickets).
4. **`public.boarding_house_trust_score_view`**: Computes the live 0–100 composite Safety & Trust Score dynamically from `safety_checklist_items`, `room_inspections`, `maintenance_tickets`, and `tenant_reviews`.

---

## 2.6 Complete Row Level Security (RLS) Policy Matrix (All 21 Tables)

Row Level Security (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) is enabled on **all 21 application tables**, with explicit `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies targeting the `authenticated` role:

| # | Table Name | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|---|
| 1 | `profiles` | `auth.uid() = id OR role = 'admin' OR is_admin()` | `auth.uid() = id AND role = 'tenant'` | `is_admin() OR (auth.uid() = id AND role = 'tenant')` | `is_admin()` |
| 2 | `rooms` | `true` (all authenticated) | `is_admin()` | `is_admin()` | `is_admin()` |
| 3 | `utilities` | `true` (all authenticated) | `is_admin()` | `is_admin()` | `is_admin()` |
| 4 | `room_utilities` | `true` (all authenticated) | `is_admin()` | `is_admin()` | `is_admin()` |
| 5 | `leases` | `auth.uid() = tenant_id OR is_admin()` | `is_admin() OR (auth.uid() = tenant_id AND status = 'pending')` | `is_admin() OR (auth.uid() = tenant_id AND status = 'pending' -> 'pending'/'cancelled')` | `is_admin()` |
| 6 | `invoices` | `is_admin() OR lease belongs to auth.uid()` | `is_admin()` | `is_admin() OR (unpaid/overdue AND lease belongs to auth.uid())` *(guarded by trigger)* | `is_admin()` |
| 7 | `maintenance_tickets` | `auth.uid() = reported_by OR is_admin()` | `is_admin() OR (auth.uid() = reported_by AND status = 'open')` | `is_admin() OR (auth.uid() = reported_by AND status = 'open')` | `is_admin() OR (auth.uid() = reported_by AND status = 'open')` |
| 8 | `room_inspections` | `true` (all authenticated) | `is_admin()` | `is_admin() OR linked lease belongs to auth.uid()` *(guarded by trigger)* | `is_admin()` |
| 9 | `safety_checklist_items` | `true` (all authenticated) | `is_admin()` | `is_admin()` | `is_admin()` |
| 10 | `tenant_reviews` | `true` (all authenticated) | `auth.uid() = tenant_id` | `auth.uid() = tenant_id OR is_admin()` | `auth.uid() = tenant_id OR is_admin()` |
| 11 | `messages` | `(is_group AND is_group_member()) OR (NOT is_group AND (sender_id = auth.uid() OR recipient_id = auth.uid()))` | `sender_id = auth.uid()` AND (group member for group chat OR admin/to-admin for DM) | `NOT is_group AND recipient_id = auth.uid()` | `sender_id = auth.uid() OR is_admin()` |
| 12 | `group_chat_members` | `is_admin() OR auth.uid() = user_id` | `is_admin()` | `is_admin()` | `is_admin()` |
| 13 | `house_rules` | `true` (all authenticated) | `is_admin()` | `is_admin()` | `is_admin()` |
| 14 | `rule_acknowledgements` | `auth.uid() = tenant_id OR is_admin()` | `auth.uid() = tenant_id` | `auth.uid() = tenant_id OR is_admin()` | `auth.uid() = tenant_id OR is_admin()` |
| 15 | `emergency_resources` | `true` (all authenticated) | `is_admin()` | `is_admin()` | `is_admin()` |
| 16 | `community_polls` | `true` (all authenticated) | `is_admin()` | `is_admin()` | `is_admin()` |
| 17 | `poll_options` | `true` (all authenticated) | `is_admin()` | `is_admin()` | `is_admin()` |
| 18 | `poll_votes` | `true` (all authenticated) | `auth.uid() = user_id` | `auth.uid() = user_id` | `auth.uid() = user_id OR is_admin()` |
| 19 | `community_suggestions` | `auth.uid() = submitted_by OR is_admin()` | `auth.uid() = submitted_by` | `is_admin()` | `auth.uid() = submitted_by OR is_admin()` |
| 20 | `room_waitlist` | `auth.uid() = tenant_id OR is_admin()` | `auth.uid() = tenant_id` | `auth.uid() = tenant_id OR is_admin()` | `auth.uid() = tenant_id OR is_admin()` |
| 21 | `quiet_nudges` | `is_admin() OR auth.uid() = submitted_by OR status = 'active'` | `auth.uid() = submitted_by` | `is_admin()` | `is_admin()` |
