import type {
  CommunityPoll,
  CommunitySuggestion,
  DirectMessage,
  EmergencyResource,
  GroupChatMember,
  HouseRule,
  Invoice,
  Lease,
  MaintenanceTicket,
  PollVote,
  Profile,
  QuietNudge,
  Room,
  RoomInspection,
  RoomUtility,
  RoomWaitlistEntry,
  RuleAcknowledgement,
  SafetyChecklistItem,
  TenantReview,
  Utility,
} from '../types/database';

const STORAGE_KEY = 'crimsonstay_bhms_store_v14';

export interface DemoDatabase {
  profiles: Profile[];
  passwords: Record<string, string>; // email -> password (demo only)
  rooms: Room[];
  utilities: Utility[];
  room_utilities: RoomUtility[];
  leases: Lease[];
  invoices: Invoice[];
  maintenance_tickets: MaintenanceTicket[];
  room_inspections: RoomInspection[];
  safety_checklist_items: SafetyChecklistItem[];
  tenant_reviews: TenantReview[];
  messages: DirectMessage[];
  group_chat_members: GroupChatMember[];
  house_rules: HouseRule[];
  rule_acknowledgements: RuleAcknowledgement[];
  emergency_resources: EmergencyResource[];
  community_polls: CommunityPoll[];
  poll_votes: PollVote[];
  community_suggestions: CommunitySuggestion[];
  room_waitlist: RoomWaitlistEntry[];
  quiet_nudges: QuietNudge[];
}

export const DEMO_ADMIN_ID = '11111111-1111-4111-8111-111111111111';
export const DEMO_TENANT_ID = '22222222-2222-4222-8222-222222222222';
const DEMO_TENANT_2_ID = '33333333-3333-4333-8333-333333333333';
const DEMO_TENANT_3_ID = '44444444-4444-4444-8444-444444444444';

function createInitialSeed(): DemoDatabase {
  const now = new Date().toISOString();

  const profiles: Profile[] = [
    {
      id: DEMO_ADMIN_ID,
      full_name: 'Elena Reyes (Landlord)',
      email: 'admin@crimsonstay.app',
      phone: '+63 917 402 8810',
      avatar_url: '/avatars/owner.jpg',
      bio: 'Owner and property manager of MoraStay. Available daily 8 AM – 8 PM for tenant assistance.',
      date_of_birth: '1984-05-14',
      gender: 'Female',
      occupation_or_school: 'Property Manager — MoraStay',
      home_address: '42 Mabini St., Quezon City',
      emergency_contact_name: 'Roberto Reyes',
      emergency_contact_phone: '+63 917 402 9921',
      emergency_contact_relation: 'Spouse',
      role: 'admin',
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: DEMO_TENANT_ID,
      full_name: 'Marco Villanueva',
      email: 'marco.v@crimsonstay.app',
      phone: '+63 918 511 2390',
      avatar_url: null,
      bio: '3rd Year Computer Science student. Quiet, tidy, and prefers early study hours.',
      date_of_birth: '2005-03-22',
      gender: 'Male',
      occupation_or_school: 'BS Computer Science — State University',
      home_address: '18 Rizal Ave., Bulacan',
      emergency_contact_name: 'Lourdes Villanueva',
      emergency_contact_phone: '+63 918 400 7781',
      emergency_contact_relation: 'Mother',
      role: 'tenant',
      created_at: '2026-08-10T09:30:00.000Z',
    },
    {
      id: DEMO_TENANT_2_ID,
      full_name: 'Clarisse Mendoza',
      email: 'clarisse.m@crimsonstay.app',
      phone: '+63 927 893 4421',
      avatar_url: null,
      bio: 'BS Nursing graduating student on hospital duty rotation.',
      date_of_birth: '2004-11-09',
      gender: 'Female',
      occupation_or_school: 'BS Nursing — Metro College',
      home_address: '77 Bonifacio St., Cavite',
      emergency_contact_name: 'Eduardo Mendoza',
      emergency_contact_phone: '+63 927 312 6610',
      emergency_contact_relation: 'Father',
      role: 'tenant',
      created_at: '2026-08-14T11:15:00.000Z',
    },
    {
      id: DEMO_TENANT_3_ID,
      full_name: 'Daniel Soriano',
      email: 'daniel.s@crimsonstay.app',
      phone: '+63 919 604 7122',
      avatar_url: null,
      bio: 'Junior UI/UX designer working hybrid nearby.',
      date_of_birth: '2003-07-18',
      gender: 'Male',
      occupation_or_school: 'Junior Product Designer — PixelCraft Studio',
      home_address: '105 Luna St., Laguna',
      emergency_contact_name: 'Teresita Soriano',
      emergency_contact_phone: '+63 919 882 3409',
      emergency_contact_relation: 'Mother',
      role: 'tenant',
      created_at: '2026-09-02T14:20:00.000Z',
    },
  ];

  const rooms: Room[] = [
    {
      id: 'r-101',
      room_number: '101',
      floor: 1,
      room_type: 'Single',
      capacity: 1,
      monthly_rate: 5500,
      status: 'occupied',
      description: 'Quiet ground-floor private room with built-in wardrobe and study desk.',
      image_url: '/rooms/single.jpg',
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'r-102',
      room_number: '102',
      floor: 1,
      room_type: 'Double',
      capacity: 2,
      monthly_rate: 7200,
      status: 'available',
      description: 'Bright corner double room with twin beds and shared private bathroom.',
      image_url: '/rooms/double.jpg',
      created_at: '2026-08-01T08:05:00.000Z',
    },
    {
      id: 'r-103',
      room_number: '103',
      floor: 1,
      room_type: 'Studio',
      capacity: 2,
      monthly_rate: 9500,
      status: 'occupied',
      description: 'Self-contained ground studio with kitchenette counter and private bath.',
      image_url: '/rooms/studio.jpg',
      created_at: '2026-08-01T08:10:00.000Z',
    },
    {
      id: 'r-201',
      room_number: '201',
      floor: 2,
      room_type: 'Single',
      capacity: 1,
      monthly_rate: 5800,
      status: 'occupied',
      description: 'Second-floor single room facing the courtyard with natural ventilation.',
      image_url: '/rooms/room-201.jpg',
      created_at: '2026-08-01T08:15:00.000Z',
    },
    {
      id: 'r-202',
      room_number: '202',
      floor: 2,
      room_type: 'Double',
      capacity: 2,
      monthly_rate: 7500,
      status: 'available',
      description: 'Spacious double-occupancy room with dual study stations and locker.',
      image_url: '/rooms/room-202.jpg',
      created_at: '2026-08-01T08:20:00.000Z',
    },
    {
      id: 'r-203',
      room_number: '203',
      floor: 2,
      room_type: 'Quad',
      capacity: 4,
      monthly_rate: 11000,
      status: 'maintenance',
      description: 'Four-bed dormitory suite undergoing scheduled plumbing and repainting.',
      image_url: '/rooms/quad.jpg',
      created_at: '2026-08-01T08:25:00.000Z',
    },
    {
      id: 'r-301',
      room_number: '301',
      floor: 3,
      room_type: 'Studio',
      capacity: 2,
      monthly_rate: 10200,
      status: 'available',
      description: 'Top-floor executive studio with balcony, inverter AC mount, and fiber line.',
      image_url: '/rooms/room-301.jpg',
      created_at: '2026-08-01T08:30:00.000Z',
    },
    {
      id: 'r-302',
      room_number: '302',
      floor: 3,
      room_type: 'Single',
      capacity: 1,
      monthly_rate: 6000,
      status: 'available',
      description: 'Peaceful upper-floor single unit ideal for graduating students.',
      image_url: '/rooms/room-302.jpg',
      created_at: '2026-08-01T08:35:00.000Z',
    },
  ];

  const utilities: Utility[] = [
    {
      id: 'u-wifi',
      name: 'High-Speed Fiber Wi-Fi',
      description: 'Dedicated 300 Mbps dual-band floor access point.',
      default_monthly_fee: 450,
      is_active: true,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'u-water',
      name: 'Water Supply',
      description: 'Unlimited domestic water and filtered drinking station access.',
      default_monthly_fee: 250,
      is_active: true,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'u-elec',
      name: 'Electricity Base Share',
      description: 'Common area & baseline room electricity allocation.',
      default_monthly_fee: 650,
      is_active: true,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'u-ac',
      name: 'Air Conditioning',
      description: 'Window/split-type inverter AC usage surcharge.',
      default_monthly_fee: 1200,
      is_active: true,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'u-laundry',
      name: 'Laundry & Drying Bay',
      description: 'Weekly washer access and covered rooftop drying rack.',
      default_monthly_fee: 350,
      is_active: true,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'u-parking',
      name: 'Parking Slot (Motorcycle)',
      description: 'Gated CCTV-monitored covered motorcycle bay.',
      default_monthly_fee: 400,
      is_active: true,
      created_at: '2026-08-01T08:00:00.000Z',
    },
  ];

  const room_utilities: RoomUtility[] = [];
  for (const r of rooms) {
    room_utilities.push(
      { room_id: r.id, utility_id: 'u-wifi', monthly_fee: 450, assigned_at: now },
      { room_id: r.id, utility_id: 'u-water', monthly_fee: 250, assigned_at: now },
      { room_id: r.id, utility_id: 'u-elec', monthly_fee: 650, assigned_at: now }
    );
    if (r.room_type === 'Studio' || r.floor === 3) {
      room_utilities.push({ room_id: r.id, utility_id: 'u-ac', monthly_fee: 1200, assigned_at: now });
    }
    if (r.id === 'r-101' || r.id === 'r-103') {
      room_utilities.push({ room_id: r.id, utility_id: 'u-laundry', monthly_fee: 350, assigned_at: now });
    }
  }

  const leases: Lease[] = [
    {
      id: 'l-1',
      tenant_id: DEMO_TENANT_ID,
      room_id: 'r-101',
      start_date: '2026-08-15',
      end_date: '2027-08-15',
      monthly_rent: 5500,
      security_deposit: 5500,
      status: 'active',
      notes: '1-year academic lease with Wi-Fi, water, electricity, and laundry package.',
      created_at: '2026-08-12T10:00:00.000Z',
    },
    {
      id: 'l-2',
      tenant_id: DEMO_TENANT_2_ID,
      room_id: 'r-103',
      start_date: '2026-09-01',
      end_date: '2027-09-01',
      monthly_rent: 9500,
      security_deposit: 9500,
      status: 'active',
      notes: 'Studio contract including AC surcharge and laundry bay.',
      created_at: '2026-08-25T14:00:00.000Z',
    },
    {
      id: 'l-3',
      tenant_id: DEMO_TENANT_3_ID,
      room_id: 'r-201',
      start_date: '2026-09-10',
      end_date: '2027-05-31',
      monthly_rent: 5800,
      security_deposit: 5800,
      status: 'active',
      notes: 'Two-semester boarding agreement.',
      created_at: '2026-09-05T11:30:00.000Z',
    },
    {
      id: 'l-4',
      tenant_id: DEMO_TENANT_ID,
      room_id: 'r-301',
      start_date: '2027-01-01',
      end_date: '2027-12-31',
      monthly_rent: 10200,
      security_deposit: 10200,
      status: 'pending',
      notes: 'Requesting upgrade to 3rd floor studio starting January 2027.',
      created_at: '2026-11-20T09:15:00.000Z',
    },
  ];

  const invoices: Invoice[] = [
    {
      id: 'inv-1',
      lease_id: 'l-1',
      billing_month: '2026-10',
      due_date: '2026-10-05',
      rent_amount: 5500,
      utilities_amount: 1700,
      status: 'paid',
      payment_method: 'gcash',
      payment_transaction_id: 'TXN-GCASH-100301-A4F91B',
      paid_at: '2026-10-03T06:20:00.000Z',
      payment_reference: 'GCASH-8841029',
      created_at: '2026-09-28T08:00:00.000Z',
    },
    {
      id: 'inv-2',
      lease_id: 'l-1',
      billing_month: '2026-11',
      due_date: '2026-11-30',
      rent_amount: 5500,
      utilities_amount: 1700,
      status: 'unpaid',
      payment_method: null,
      payment_transaction_id: null,
      paid_at: null,
      payment_reference: null,
      created_at: '2026-11-01T08:00:00.000Z',
    },
    {
      id: 'inv-3',
      lease_id: 'l-2',
      billing_month: '2026-10',
      due_date: '2026-10-05',
      rent_amount: 9500,
      utilities_amount: 2900,
      status: 'paid',
      payment_method: 'gcash',
      payment_transaction_id: 'TXN-GCASH-100402-C8B21E',
      paid_at: '2026-10-04T09:10:00.000Z',
      payment_reference: 'GCASH-5521041',
      created_at: '2026-09-28T08:00:00.000Z',
    },
    {
      id: 'inv-4',
      lease_id: 'l-2',
      billing_month: '2026-11',
      due_date: '2026-11-05',
      rent_amount: 9500,
      utilities_amount: 2900,
      status: 'paid',
      payment_method: 'cash',
      payment_transaction_id: 'TXN-CASH-110409-D1E90A',
      paid_at: '2026-11-04T11:45:00.000Z',
      payment_reference: 'CASH-OR-61042',
      created_at: '2026-11-01T08:00:00.000Z',
    },
    {
      id: 'inv-5',
      lease_id: 'l-3',
      billing_month: '2026-10',
      due_date: '2026-10-10',
      rent_amount: 5800,
      utilities_amount: 1350,
      status: 'paid',
      payment_method: 'cash',
      payment_transaction_id: 'TXN-CASH-100914-F2A44C',
      paid_at: '2026-10-09T14:00:00.000Z',
      payment_reference: 'CASH-OR-1042',
      created_at: '2026-10-01T08:00:00.000Z',
    },
    {
      id: 'inv-6',
      lease_id: 'l-3',
      billing_month: '2026-11',
      due_date: '2026-11-10',
      rent_amount: 5800,
      utilities_amount: 1350,
      status: 'overdue',
      payment_method: null,
      payment_transaction_id: null,
      paid_at: null,
      payment_reference: null,
      created_at: '2026-11-01T08:00:00.000Z',
    },
  ];

  const maintenance_tickets: MaintenanceTicket[] = [
    {
      id: 'mt-1',
      room_id: 'r-101',
      reported_by: DEMO_TENANT_ID,
      title: 'Flickering ceiling LED tube',
      description: 'The main overhead LED light near the study desk flickers intermittently in the evening.',
      priority: 'medium',
      status: 'open',
      progress_note: null,
      proof_image_url: null,
      created_at: '2026-11-22T15:40:00.000Z',
      updated_at: '2026-11-22T15:40:00.000Z',
    },
    {
      id: 'mt-2',
      room_id: 'r-103',
      reported_by: DEMO_TENANT_2_ID,
      title: 'Kitchenette sink P-trap slow drain',
      description: 'Water drains slowly after washing dishes; likely minor trap buildup.',
      priority: 'high',
      status: 'in_progress',
      progress_note: 'Plumber inspected the sink trap today and ordered a replacement gasket. Final flushing scheduled tomorrow at 10:00 AM.',
      proof_image_url: null,
      created_at: '2026-11-19T10:15:00.000Z',
      updated_at: '2026-11-21T09:00:00.000Z',
    },
    {
      id: 'mt-3',
      room_id: 'r-201',
      reported_by: DEMO_TENANT_3_ID,
      title: 'Window screen latch loose',
      description: 'The sliding screen lock on the courtyard window does not click shut cleanly.',
      priority: 'low',
      status: 'resolved',
      progress_note: 'Replaced the worn latch assembly with a stainless-steel catch and verified smooth locking.',
      proof_image_url: null,
      created_at: '2026-11-10T12:00:00.000Z',
      updated_at: '2026-11-12T16:30:00.000Z',
    },
    {
      id: 'mt-4',
      room_id: 'r-203',
      reported_by: DEMO_ADMIN_ID,
      title: 'Scheduled bathroom waterproofing & tile grout',
      description: 'Preventive floor regrouting and fresh interior coat before new semester intake.',
      priority: 'urgent',
      status: 'in_progress',
      progress_note: 'Old grout removed and waterproof sealant applied. Drying for 24 hours before final inspection.',
      proof_image_url: null,
      created_at: '2026-11-15T08:00:00.000Z',
      updated_at: '2026-11-24T13:20:00.000Z',
    },
  ];

  const room_inspections: RoomInspection[] = [
    {
      id: 'insp-1',
      room_id: 'r-101',
      lease_id: 'l-1',
      inspector_id: DEMO_ADMIN_ID,
      inspection_type: 'move_in',
      inspection_date: '2026-08-15',
      cleanliness_rating: 5,
      plumbing_condition: 'good',
      electrical_condition: 'good',
      furniture_condition: 'good',
      overall_status: 'passed',
      notes: 'Freshly sanitized prior to move-in. Study desk, wardrobe hinges, and shower valve verified working.',
      tenant_acknowledged: true,
      acknowledged_at: '2026-08-15T10:30:00.000Z',
      created_at: '2026-08-15T09:00:00.000Z',
    },
    {
      id: 'insp-2',
      room_id: 'r-101',
      lease_id: 'l-1',
      inspector_id: DEMO_ADMIN_ID,
      inspection_type: 'routine',
      inspection_date: '2026-11-23',
      cleanliness_rating: 4,
      plumbing_condition: 'good',
      electrical_condition: 'fair',
      furniture_condition: 'good',
      overall_status: 'minor_issues',
      notes: 'Overhead LED ballast slightly flickering (maintenance ticket logged). Walls and flooring remain in great shape.',
      tenant_acknowledged: false,
      acknowledged_at: null,
      created_at: '2026-11-23T14:00:00.000Z',
    },
    {
      id: 'insp-3',
      room_id: 'r-103',
      lease_id: 'l-2',
      inspector_id: DEMO_ADMIN_ID,
      inspection_type: 'move_in',
      inspection_date: '2026-09-01',
      cleanliness_rating: 5,
      plumbing_condition: 'good',
      electrical_condition: 'good',
      furniture_condition: 'good',
      overall_status: 'passed',
      notes: 'Studio kitchenette, inverter AC, and bathroom fixtures passed full move-in checklist.',
      tenant_acknowledged: true,
      acknowledged_at: '2026-09-01T11:15:00.000Z',
      created_at: '2026-09-01T10:00:00.000Z',
    },
    {
      id: 'insp-4',
      room_id: 'r-203',
      lease_id: null,
      inspector_id: DEMO_ADMIN_ID,
      inspection_type: 'move_out',
      inspection_date: '2026-11-14',
      cleanliness_rating: 3,
      plumbing_condition: 'needs_repair',
      electrical_condition: 'good',
      furniture_condition: 'fair',
      overall_status: 'failed',
      notes: 'Shower floor grout requires re-sealing and interior repainting before next tenant intake.',
      tenant_acknowledged: true,
      acknowledged_at: '2026-11-14T16:00:00.000Z',
      created_at: '2026-11-14T15:00:00.000Z',
    },
    {
      id: 'insp-5',
      room_id: 'r-301',
      lease_id: null,
      inspector_id: DEMO_ADMIN_ID,
      inspection_type: 'routine',
      inspection_date: '2026-11-18',
      cleanliness_rating: 5,
      plumbing_condition: 'good',
      electrical_condition: 'good',
      furniture_condition: 'good',
      overall_status: 'passed',
      notes: 'Ready for immediate occupancy. Balcony rail, fiber line, and AC unit inspected and certified.',
      tenant_acknowledged: false,
      acknowledged_at: null,
      created_at: '2026-11-18T09:45:00.000Z',
    },
  ];

  const safety_checklist_items: SafetyChecklistItem[] = [
    {
      id: 'sc-1',
      category: 'fire_safety',
      title: 'Fire Extinguishers on Every Floor',
      description: 'ABC dry-chemical extinguishers inspected annually on Floors 1–3.',
      weight: 15,
      is_verified: true,
      verified_at: '2026-10-01T08:00:00.000Z',
      updated_at: '2026-10-01T08:00:00.000Z',
    },
    {
      id: 'sc-2',
      category: 'fire_safety',
      title: 'Illuminated Emergency Exit Signage',
      description: 'Battery-backed exit signs and unobstructed fire stairs on all levels.',
      weight: 15,
      is_verified: true,
      verified_at: '2026-10-01T08:00:00.000Z',
      updated_at: '2026-10-01T08:00:00.000Z',
    },
    {
      id: 'sc-3',
      category: 'security',
      title: '24/7 Hallway & Gate CCTV Coverage',
      description: 'HD night-vision cameras with 30-day rolling NVR backup at entryways.',
      weight: 15,
      is_verified: true,
      verified_at: '2026-10-05T09:00:00.000Z',
      updated_at: '2026-10-05T09:00:00.000Z',
    },
    {
      id: 'sc-4',
      category: 'security',
      title: 'RFID / Biometric Main Gate Access',
      description: 'Resident-only electronic gate lock with visitor logbook after 10 PM.',
      weight: 15,
      is_verified: true,
      verified_at: '2026-10-05T09:00:00.000Z',
      updated_at: '2026-10-05T09:00:00.000Z',
    },
    {
      id: 'sc-5',
      category: 'sanitation',
      title: 'Monthly Water Tank & Pest Sanitation',
      description: 'Scheduled cistern cleaning and quarterly licensed pest control.',
      weight: 15,
      is_verified: true,
      verified_at: '2026-11-01T10:00:00.000Z',
      updated_at: '2026-11-01T10:00:00.000Z',
    },
    {
      id: 'sc-6',
      category: 'structural',
      title: 'Verified Barangay & Fire Safety Permit',
      description: 'Updated BFP Fire Safety Inspection Certificate & Sanitary Permit.',
      weight: 15,
      is_verified: true,
      verified_at: '2026-09-15T08:30:00.000Z',
      updated_at: '2026-09-15T08:30:00.000Z',
    },
    {
      id: 'sc-7',
      category: 'fire_safety',
      title: 'Smoke Detectors in Common Hallways',
      description: 'Interconnected photoelectric smoke alarms scheduled for Q4 upgrade.',
      weight: 10,
      is_verified: false,
      verified_at: null,
      updated_at: '2026-11-10T08:00:00.000Z',
    },
  ];

  const tenant_reviews: TenantReview[] = [
    {
      id: 'rev-1',
      tenant_id: DEMO_TENANT_ID,
      room_id: 'r-101',
      safety_rating: 5,
      cleanliness_rating: 5,
      landlord_responsiveness: 5,
      comment: 'Super secure RFID gate and bright hallways even late at night. Move-in inspection was transparent and stress-free.',
      created_at: '2026-10-12T10:00:00.000Z',
    },
    {
      id: 'rev-2',
      tenant_id: DEMO_TENANT_2_ID,
      room_id: 'r-103',
      safety_rating: 5,
      cleanliness_rating: 4,
      landlord_responsiveness: 5,
      comment: 'Quiet studio environment ideal for studying. Landlord responds quickly whenever we submit a maintenance ticket.',
      created_at: '2026-10-25T14:30:00.000Z',
    },
    {
      id: 'rev-3',
      tenant_id: DEMO_TENANT_3_ID,
      room_id: 'r-201',
      safety_rating: 4,
      cleanliness_rating: 5,
      landlord_responsiveness: 4,
      comment: 'Clean common areas, reliable fiber Wi-Fi, and honest utility billing with zero hidden charges.',
      created_at: '2026-11-08T17:20:00.000Z',
    },
  ];

  const messages: DirectMessage[] = [
    {
      id: 'grp-1',
      sender_id: DEMO_ADMIN_ID,
      recipient_id: null,
      is_group: true,
      room_id: null,
      body: 'Welcome to the MoraStay Community Group Chat! I will post house-wide updates and reminders here. For private billing or room concerns, please message me directly.',
      is_read: true,
      read_at: null,
      created_at: '2026-11-20T08:00:00.000Z',
    },
    {
      id: 'grp-2',
      sender_id: DEMO_TENANT_2_ID,
      recipient_id: null,
      is_group: true,
      room_id: null,
      body: 'Thank you Ms. Elena! Super helpful to have one group chat for everyone in the house.',
      is_read: true,
      read_at: null,
      created_at: '2026-11-20T08:15:00.000Z',
    },
    {
      id: 'grp-3',
      sender_id: DEMO_ADMIN_ID,
      recipient_id: null,
      is_group: true,
      room_id: null,
      body: 'Reminder everyone: Water filter servicing is scheduled this Saturday at 10:00 AM on the ground floor. No water interruption expected!',
      is_read: false,
      read_at: null,
      created_at: '2026-11-28T09:30:00.000Z',
    },
    {
      id: 'msg-1',
      sender_id: DEMO_TENANT_ID,
      recipient_id: DEMO_ADMIN_ID,
      is_group: false,
      room_id: 'r-101',
      body: 'Hi Ms. Elena! Good afternoon. Just wanted to check if the electrician can look at the flickering LED tube in Room 101 tomorrow morning?',
      is_read: true,
      read_at: '2026-11-23T08:15:00.000Z',
      created_at: '2026-11-23T07:50:00.000Z',
    },
    {
      id: 'msg-2',
      sender_id: DEMO_ADMIN_ID,
      recipient_id: DEMO_TENANT_ID,
      is_group: false,
      room_id: 'r-101',
      body: 'Hi Marco! Yes, our technician is scheduled for tomorrow between 9:30 AM and 11:00 AM. I also uploaded your routine inspection report under Digital Room Inspections for your sign-off.',
      is_read: false,
      read_at: null,
      created_at: '2026-11-23T08:20:00.000Z',
    },
    {
      id: 'msg-3',
      sender_id: DEMO_TENANT_2_ID,
      recipient_id: DEMO_ADMIN_ID,
      is_group: false,
      room_id: 'r-103',
      body: 'Good day Ms. Elena! I already transferred my November rent via BPI (ref BPI-TRF-61042). Thank you!',
      is_read: true,
      read_at: '2026-11-04T11:40:00.000Z',
      created_at: '2026-11-04T11:10:00.000Z',
    },
    {
      id: 'msg-4',
      sender_id: DEMO_ADMIN_ID,
      recipient_id: DEMO_TENANT_2_ID,
      is_group: false,
      room_id: 'r-103',
      body: 'Received and marked PAID on your Invoices tab, Clarisse! Thank you for always paying on time.',
      is_read: true,
      read_at: '2026-11-04T12:00:00.000Z',
      created_at: '2026-11-04T11:46:00.000Z',
    },
    {
      id: 'msg-5',
      sender_id: DEMO_TENANT_3_ID,
      recipient_id: DEMO_ADMIN_ID,
      is_group: false,
      room_id: 'r-201',
      body: 'Hello Ms. Elena, my allowance arrives on Friday—can I settle my November Room 201 invoice via GCash then?',
      is_read: false,
      read_at: null,
      created_at: '2026-11-26T16:40:00.000Z',
    },
  ];

  const group_chat_members: GroupChatMember[] = [
    {
      user_id: DEMO_TENANT_ID,
      added_by: DEMO_ADMIN_ID,
      added_at: '2026-11-20T07:55:00.000Z',
    },
    {
      user_id: DEMO_TENANT_2_ID,
      added_by: DEMO_ADMIN_ID,
      added_at: '2026-11-20T07:56:00.000Z',
    },
  ];

  const house_rules: HouseRule[] = [
    {
      id: 'hr-1',
      category: 'curfew',
      title: 'Main Gate Curfew & RFID Access (11:00 PM)',
      description:
        'Main gate locks at 11:00 PM nightly. Registered residents may still enter quietly using their personal RFID keycard; late arrivals must notify the landlord in advance.',
      is_mandatory: true,
      effective_date: '2026-08-01',
      display_order: 1,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'hr-2',
      category: 'visitors',
      title: 'Visitor Hours & Registration Policy',
      description:
        'Visitors are welcome from 8:00 AM to 9:00 PM and must sign the lobby logbook with valid ID. Overnight guests require written landlord approval at least 24 hours ahead.',
      is_mandatory: true,
      effective_date: '2026-08-01',
      display_order: 2,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'hr-3',
      category: 'noise',
      title: 'Quiet Study Hours (10:00 PM – 6:00 AM)',
      description:
        'Keep music, calls, and hallway conversations at low volume during quiet hours so fellow students and working residents can rest and study undisturbed.',
      is_mandatory: true,
      effective_date: '2026-08-01',
      display_order: 3,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'hr-4',
      category: 'cleanliness',
      title: 'Room & Common Area Cleanliness',
      description:
        'Dispose of segregated trash daily at the ground-floor bin station. Keep shared pantries, laundry bays, and hallways clear of shoes, boxes, and food waste.',
      is_mandatory: true,
      effective_date: '2026-08-01',
      display_order: 4,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'hr-5',
      category: 'payments',
      title: 'Monthly Rent & Utility Due Date Policy',
      description:
        'Monthly rent and utilities are due on or before the 5th of each month via GCash or Cash. Please submit receipts through the Invoices tab for instant confirmation.',
      is_mandatory: true,
      effective_date: '2026-08-01',
      display_order: 5,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'hr-6',
      category: 'safety',
      title: 'No Open-Flame Cooking or Unapproved High-Wattage Appliances',
      description:
        'Gas stoves, candles, and unapproved coil heaters are prohibited in sleeping rooms. Only induction cookers inside studio kitchenettes are permitted.',
      is_mandatory: true,
      effective_date: '2026-08-01',
      display_order: 6,
      created_at: '2026-08-01T08:00:00.000Z',
    },
  ];

  const rule_acknowledgements: RuleAcknowledgement[] = [
    { rule_id: 'hr-1', tenant_id: DEMO_TENANT_ID, acknowledged_at: '2026-08-15T09:10:00.000Z' },
    { rule_id: 'hr-2', tenant_id: DEMO_TENANT_ID, acknowledged_at: '2026-08-15T09:10:00.000Z' },
    { rule_id: 'hr-3', tenant_id: DEMO_TENANT_ID, acknowledged_at: '2026-08-15T09:10:00.000Z' },
    { rule_id: 'hr-4', tenant_id: DEMO_TENANT_ID, acknowledged_at: '2026-08-15T09:10:00.000Z' },
    { rule_id: 'hr-1', tenant_id: DEMO_TENANT_2_ID, acknowledged_at: '2026-09-01T10:00:00.000Z' },
    { rule_id: 'hr-2', tenant_id: DEMO_TENANT_2_ID, acknowledged_at: '2026-09-01T10:00:00.000Z' },
    { rule_id: 'hr-3', tenant_id: DEMO_TENANT_2_ID, acknowledged_at: '2026-09-01T10:00:00.000Z' },
    { rule_id: 'hr-4', tenant_id: DEMO_TENANT_2_ID, acknowledged_at: '2026-09-01T10:00:00.000Z' },
    { rule_id: 'hr-5', tenant_id: DEMO_TENANT_2_ID, acknowledged_at: '2026-09-01T10:00:00.000Z' },
    { rule_id: 'hr-6', tenant_id: DEMO_TENANT_2_ID, acknowledged_at: '2026-09-01T10:00:00.000Z' },
  ];

  const emergency_resources: EmergencyResource[] = [
    {
      id: 'em-1',
      resource_type: 'hotline',
      title: 'National Emergency Hotline',
      contact_number: '911',
      location: 'Nationwide 24/7',
      description: 'Immediate dispatch for fire, medical, police, and rescue emergencies.',
      priority_order: 1,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-2',
      resource_type: 'hotline',
      title: 'Bureau of Fire Protection (Local Station)',
      contact_number: '(02) 8426-0219',
      location: 'District Fire Station (1.2 km)',
      description: '24/7 fire suppression and emergency rescue response team.',
      priority_order: 2,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-3',
      resource_type: 'hotline',
      title: 'Local Police Precinct',
      contact_number: '(02) 8925-8417',
      location: 'Barangay Precinct 4',
      description: '24/7 neighborhood patrol and urgent security assistance.',
      priority_order: 3,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-4',
      resource_type: 'hotline',
      title: 'Nearest 24/7 Hospital & ER',
      contact_number: '(02) 8723-0101',
      location: 'Metro Medical Center (800 m)',
      description: '24/7 emergency room, ambulance dispatch, and urgent care.',
      priority_order: 4,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-5',
      resource_type: 'exit',
      title: 'Primary Main Entrance Stairwell',
      contact_number: null,
      location: 'Ground Floor — Front Lobby (West Side)',
      description: 'Direct route to Mabini Street assembly zone with battery-backed EXIT signage.',
      priority_order: 1,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-6',
      resource_type: 'exit',
      title: 'Rear Steel Fire Escape Stairway',
      contact_number: null,
      location: 'Floors 1–3 — East Wing Rear',
      description: 'Dedicated unobstructed exterior fire stairwell opening to the rear courtyard.',
      priority_order: 2,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-7',
      resource_type: 'exit',
      title: 'Designated Evacuation Assembly Area',
      contact_number: null,
      location: 'Open Courtyard & Front Parking Lot',
      description: 'Proceed here immediately after evacuating for landlord headcount and safety clearance.',
      priority_order: 3,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-8',
      resource_type: 'equipment',
      title: 'ABC Dry-Chemical Fire Extinguishers (3 Units)',
      contact_number: null,
      location: 'Center Hallway — Floors 1, 2 & 3',
      description: 'Rated for electrical, paper, and grease fires. Use P.A.S.S. (Pull, Aim, Squeeze, Sweep).',
      priority_order: 1,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-9',
      resource_type: 'equipment',
      title: 'Emergency First-Aid & Trauma Kit',
      contact_number: null,
      location: 'Ground Floor Front Desk Cabinet',
      description: 'Stocked with sterile gauze, antiseptic, burn gel, bandages, thermometer, and LED flashlights.',
      priority_order: 2,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-10',
      resource_type: 'equipment',
      title: 'Main Electrical Breaker & Water Shutoff Valve',
      contact_number: null,
      location: 'Ground Floor Utility Alcove (Left of Stairs)',
      description: 'Clearly labeled per-floor electrical breakers and red main domestic water shutoff valve.',
      priority_order: 3,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-11',
      resource_type: 'guidance',
      title: 'Fire Evacuation Protocol',
      contact_number: null,
      location: 'All Floors',
      description:
        '1. Pull the alarm / alert nearby rooms immediately.\n2. Test doors with the back of your hand before opening; stay low beneath smoke.\n3. Take the nearest unobstructed exit stairs (front lobby or east fire escape).\n4. Meet at the Courtyard Assembly Area and dial 911.',
      priority_order: 1,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-12',
      resource_type: 'guidance',
      title: 'Earthquake Response (Drop, Cover & Hold)',
      contact_number: null,
      location: 'All Floors',
      description:
        '1. Drop under a sturdy study desk away from windows and cabinets.\n2. Cover your head and neck and hold until shaking completely stops.\n3. Evacuate calmly to the open courtyard and report to the owner for headcount.',
      priority_order: 2,
      created_at: '2026-08-01T08:00:00.000Z',
    },
    {
      id: 'em-13',
      resource_type: 'guidance',
      title: 'Typhoon & Power Outage Protocol',
      contact_number: null,
      location: 'All Floors',
      description:
        '1. Lock sliding windows and unplug sensitive electronics.\n2. Battery-backed hallway emergency lamps stay lit for up to 8 hours.\n3. Fill drinking containers from the ground-floor filtered water station ahead of heavy storms.',
      priority_order: 3,
      created_at: '2026-08-01T08:00:00.000Z',
    },
  ];

  const community_polls: CommunityPoll[] = [
    {
      id: 'poll-1',
      question: 'Best schedule for our monthly general hallway & pest-control servicing?',
      options: ['Saturday Morning (9 AM)', 'Sunday Afternoon (2 PM)', 'Weekday Midday (1 PM)'],
      is_open: true,
      created_by: DEMO_ADMIN_ID,
      created_at: '2026-11-27T09:00:00.000Z',
    },
    {
      id: 'poll-2',
      question: 'Which common-area upgrade should we prioritize next semester?',
      options: ['Filtered Water Dispenser on Floor 2', 'Extra Study Tables in Lobby', 'Additional Drying Racks'],
      is_open: true,
      created_by: DEMO_ADMIN_ID,
      created_at: '2026-11-28T11:00:00.000Z',
    },
  ];

  const poll_votes: PollVote[] = [
    { poll_id: 'poll-1', user_id: DEMO_TENANT_2_ID, option_index: 0, voted_at: '2026-11-27T10:00:00.000Z' },
    { poll_id: 'poll-1', user_id: DEMO_TENANT_3_ID, option_index: 0, voted_at: '2026-11-27T11:20:00.000Z' },
    { poll_id: 'poll-2', user_id: DEMO_TENANT_2_ID, option_index: 0, voted_at: '2026-11-28T12:10:00.000Z' },
  ];

  const community_suggestions: CommunitySuggestion[] = [
    {
      id: 'sug-1',
      submitted_by: DEMO_TENANT_2_ID,
      is_anonymous: true,
      category: 'amenities',
      message: 'Adding a small shoe rack near the 2nd floor stairwell would keep the hallway even tidier.',
      status: 'planned',
      created_at: '2026-11-25T14:30:00.000Z',
    },
  ];

  const room_waitlist: RoomWaitlistEntry[] = [
    {
      id: 'wl-1',
      room_id: 'r-103',
      tenant_id: DEMO_TENANT_3_ID,
      notes: 'Interested in upgrading to a Studio next semester once available.',
      created_at: '2026-11-26T08:15:00.000Z',
    },
  ];

  const quiet_nudges: QuietNudge[] = [
    {
      id: 'qn-1',
      floor: 2,
      reason: 'Loud hallway talking during quiet study hours',
      submitted_by: DEMO_TENANT_ID,
      status: 'active',
      created_at: '2026-11-28T22:45:00.000Z',
    },
  ];

  return {
    profiles,
    passwords: {
      'admin@crimsonstay.app': 'AdminPass123!',
      'marco.v@crimsonstay.app': 'TenantPass123!',
      'clarisse.m@crimsonstay.app': 'TenantPass123!',
      'daniel.s@crimsonstay.app': 'TenantPass123!',
    },
    rooms,
    utilities,
    room_utilities,
    leases,
    invoices,
    maintenance_tickets,
    room_inspections,
    safety_checklist_items,
    tenant_reviews,
    messages,
    group_chat_members,
    house_rules,
    rule_acknowledgements,
    emergency_resources,
    community_polls,
    poll_votes,
    community_suggestions,
    room_waitlist,
    quiet_nudges,
  };
}

export function loadDemoDb(): DemoDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createInitialSeed();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return JSON.parse(raw) as DemoDatabase;
  } catch {
    return createInitialSeed();
  }
}

export function saveDemoDb(db: DemoDatabase): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

export function resetDemoDb(): DemoDatabase {
  const fresh = createInitialSeed();
  saveDemoDb(fresh);
  return fresh;
}

/** Mirrors the PostgreSQL trigger trg_sync_room_occupancy */
export function syncRoomOccupancyInDemo(db: DemoDatabase, roomId: string): void {
  const room = db.rooms.find((r) => r.id === roomId);
  if (!room || room.status === 'maintenance') return;
  const hasActive = db.leases.some((l) => l.room_id === roomId && l.status === 'active');
  room.status = hasActive ? 'occupied' : 'available';
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
