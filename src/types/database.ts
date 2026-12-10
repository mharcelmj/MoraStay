export type UserRole = 'admin' | 'tenant';

export type RoomType = 'Single' | 'Double' | 'Quad' | 'Studio';
export type RoomStatus = 'available' | 'occupied' | 'maintenance';
export type RoomPlacementMode = 'top' | 'bottom' | 'next_to';

export interface RoomMapLayout {
  placement: RoomPlacementMode;
  anchor_room?: string | null;
}
export type LeaseStatus = 'pending' | 'active' | 'ended' | 'cancelled';
export type InvoiceStatus = 'unpaid' | 'paid' | 'overdue';
export type PaymentMethod =
  | 'gcash'
  | 'paymaya'
  | 'card'
  | 'grab_pay'
  | 'qrph'
  | 'xendit'
  | 'paymongo'
  | 'cash';
export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type InspectionType = 'move_in' | 'routine' | 'move_out';
export type ConditionGrade = 'good' | 'fair' | 'needs_repair';
export type InspectionStatus = 'passed' | 'minor_issues' | 'failed';
export type SafetyCategory = 'fire_safety' | 'security' | 'sanitation' | 'structural';
export type RuleCategory =
  | 'curfew'
  | 'visitors'
  | 'cleanliness'
  | 'noise'
  | 'payments'
  | 'safety'
  | 'general';
export type EmergencyResourceType = 'hotline' | 'exit' | 'equipment' | 'guidance';
export type AlertSeverity = 'urgent' | 'warning' | 'info';
export type AlertCategory = 'rent' | 'lease' | 'maintenance' | 'inspection' | 'rules';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url?: string | null;
  bio?: string | null;
  date_of_birth?: string | null;
  gender?: 'Male' | 'Female' | 'Prefer not to say' | null;
  occupation_or_school?: string | null;
  home_address?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  emergency_contact_relation?: string | null;
  role: UserRole;
  created_at: string;
}

export interface Room {
  id: string;
  room_number: string;
  floor: number;
  room_type: RoomType;
  capacity: number;
  monthly_rate: number;
  status: RoomStatus;
  description: string | null;
  image_url?: string | null;
  map_layout?: RoomMapLayout | null;
  created_at: string;
}

export interface Utility {
  id: string;
  name: string;
  description: string | null;
  default_monthly_fee: number;
  is_active: boolean;
  created_at: string;
}

export interface RoomUtility {
  room_id: string;
  utility_id: string;
  monthly_fee: number;
  assigned_at: string;
  utility?: Utility;
}

export interface RoomWithUtilities extends Room {
  utilities: Array<{
    utility_id: string;
    name: string;
    monthly_fee: number;
  }>;
  total_utilities_fee: number;
  total_monthly_package: number;
}

export interface Lease {
  id: string;
  tenant_id: string;
  room_id: string;
  start_date: string;
  end_date: string;
  monthly_rent: number;
  security_deposit: number;
  status: LeaseStatus;
  notes: string | null;
  created_at: string;
  // Joined display fields
  tenant_name?: string;
  tenant_email?: string;
  room_number?: string;
  room_type?: RoomType;
}

export interface Invoice {
  id: string;
  lease_id: string;
  billing_month: string; // YYYY-MM
  due_date: string;
  rent_amount: number;
  utilities_amount: number;
  status: InvoiceStatus;
  payment_method?: PaymentMethod | null;
  payment_transaction_id?: string | null;
  paid_at: string | null;
  payment_reference: string | null;
  created_at: string;
}

export interface InvoiceDetail extends Invoice {
  tenant_id: string;
  tenant_name: string;
  tenant_email: string;
  room_id: string;
  room_number: string;
  total_amount: number;
}

export interface MaintenanceTicket {
  id: string;
  room_id: string;
  reported_by: string;
  title: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  progress_note?: string | null;
  proof_image_url?: string | null;
  created_at: string;
  updated_at: string;
  // Joined display fields
  room_number?: string;
  reporter_name?: string;
}

export interface DashboardKpiSummary {
  total_rooms: number;
  available_rooms: number;
  occupied_rooms: number;
  maintenance_rooms: number;
  active_leases: number;
  pending_leases: number;
  total_collected_revenue: number;
  total_unpaid_balance: number;
  overdue_invoices_count: number;
  open_tickets_count: number;
}

export interface RoomInspection {
  id: string;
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
  notes: string | null;
  tenant_acknowledged: boolean;
  acknowledged_at: string | null;
  created_at: string;
  // Joined display fields
  room_number?: string;
  inspector_name?: string;
  tenant_id?: string | null;
  tenant_name?: string | null;
}

export interface SafetyChecklistItem {
  id: string;
  category: SafetyCategory;
  title: string;
  description: string | null;
  weight: number;
  is_verified: boolean;
  verified_at: string | null;
  updated_at: string;
}

export interface TenantReview {
  id: string;
  tenant_id: string;
  room_id: string;
  safety_rating: number;
  cleanliness_rating: number;
  landlord_responsiveness: number;
  comment: string;
  created_at: string;
  // Joined display fields
  tenant_name?: string;
  room_number?: string;
}

export interface BoardingHouseTrustScore {
  verified_items_count: number;
  total_items_count: number;
  safety_checklist_pct: number;
  total_inspections: number;
  passed_inspections: number;
  inspection_pass_pct: number;
  total_tickets: number;
  resolved_tickets: number;
  total_reviews: number;
  avg_rating: number;
  avg_safety_rating: number;
  avg_cleanliness_rating: number;
  avg_responsiveness_rating: number;
  composite_trust_score: number;
}

export const GROUP_CHAT_ID = '__crimsonstay_group_chat__';

export interface GroupChatMember {
  user_id: string;
  added_by: string | null;
  added_at: string;
  // Joined display fields (Admin view only)
  full_name?: string;
  email?: string;
  avatar_url?: string | null;
  role?: UserRole;
  room_number?: string | null;
}

export interface DirectMessage {
  id: string;
  sender_id: string;
  recipient_id: string | null;
  is_group?: boolean;
  room_id: string | null;
  body: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
  // Joined display fields
  sender_name?: string;
  sender_role?: UserRole;
  sender_avatar_url?: string | null;
  recipient_name?: string;
  room_number?: string | null;
}

export interface MessageContact {
  profile: Profile;
  active_room_id: string | null;
  active_room_number: string | null;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
}

export interface HouseRule {
  id: string;
  category: RuleCategory;
  title: string;
  description: string;
  is_mandatory: boolean;
  effective_date: string;
  display_order: number;
  created_at: string;
  // Computed UI fields
  acknowledged_by_me?: boolean;
  acknowledged_at?: string | null;
  acknowledged_count?: number;
}

export interface RuleAcknowledgement {
  rule_id: string;
  tenant_id: string;
  acknowledged_at: string;
}

export interface EmergencyResource {
  id: string;
  resource_type: EmergencyResourceType;
  title: string;
  contact_number: string | null;
  location: string | null;
  description: string;
  priority_order: number;
  created_at: string;
}

export interface SmartAlert {
  id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  message: string;
  due_or_date: string;
  action_label: string;
  action_to: string;
}

export interface CommunityPoll {
  id: string;
  question: string;
  options: string[];
  is_open: boolean;
  created_by: string | null;
  created_at: string;
  // Computed UI fields
  votes_by_option?: number[];
  total_votes?: number;
  my_vote_index?: number | null;
}

export interface PollVote {
  poll_id: string;
  user_id: string;
  option_index: number;
  voted_at: string;
}

export type SuggestionStatus = 'new' | 'reviewed' | 'planned';

export interface CommunitySuggestion {
  id: string;
  submitted_by: string;
  is_anonymous: boolean;
  category: string;
  message: string;
  status: SuggestionStatus;
  created_at: string;
  // Display field
  author_name?: string;
}

export interface RoomWaitlistEntry {
  id: string;
  room_id: string;
  tenant_id: string;
  notes: string | null;
  created_at: string;
  // Joined display fields
  tenant_name?: string;
  tenant_email?: string;
  room_number?: string;
  current_room_number?: string | null;
}

export type QuietNudgeStatus = 'active' | 'addressed';

export interface QuietNudge {
  id: string;
  floor: number;
  reason: string;
  submitted_by: string;
  status: QuietNudgeStatus;
  created_at: string;
}
