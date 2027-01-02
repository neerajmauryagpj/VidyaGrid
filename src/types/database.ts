import type { AppRole } from '@/constants';

export type GenderType = 'male' | 'female' | 'other' | 'prefer_not_to_say';
export type EnquiryStatus = 'new' | 'contacted' | 'visited' | 'converted' | 'closed';
export type ApplicationStatus = 'new' | 'under_review' | 'approved' | 'rejected' | 'enrolled';
export type EnrollmentStatus = 'active' | 'promoted' | 'transferred' | 'withdrawn' | 'alumni';
export type AttendanceStatus = 'present' | 'absent' | 'late' | 'half_day' | 'leave';
export type CorrectionStatus = 'pending' | 'approved' | 'rejected';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type InvoiceStatus = 'draft' | 'unpaid' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled';
export type PaymentMethod = 'cash' | 'bank_transfer' | 'cheque' | 'upi' | 'online_gateway';
export type PaymentStatus = 'pending' | 'completed' | 'failed' | 'reversed' | 'partially_refunded' | 'refunded';
export type ExamStatus = 'scheduled' | 'ongoing' | 'marks_entry' | 'review' | 'published' | 'archived';
export type HomeworkSubmissionStatus = 'pending' | 'submitted' | 'reviewed' | 'late';
export type BookIssueStatus = 'issued' | 'returned' | 'overdue' | 'lost';

export interface School {
  id: string;
  name: string;
  code: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  logo_path: string | null;
  affiliation_number?: string | null;
  timezone: string;
  currency: string;
  default_locale: string;
  is_active: boolean;
}

export interface SchoolSettingItem {
  id: string;
  school_id: string;
  setting_key: string;
  setting_value: unknown;
  description: string | null;
  updated_at?: string;
}

export interface DepartmentItem {
  id: string;
  school_id?: string;
  name: string;
  code: string | null;
  description: string | null;
  is_active: boolean;
}

export interface DesignationItem {
  id: string;
  school_id?: string;
  name: string;
  description: string | null;
  is_active: boolean;
}

export interface AcademicSession {
  id: string;
  school_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

export interface Profile {
  id: string;
  auth_user_id: string;
  school_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_path: string | null;
  preferred_locale: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AccessContext {
  profile: Profile | null;
  roles: AppRole[];
  permissions: string[];
}

export interface ClassItem {
  id: string;
  school_id: string;
  name: string;
  code: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface SectionItem {
  id: string;
  school_id: string;
  class_id: string;
  name: string;
  room_number: string | null;
  capacity: number | null;
  is_active: boolean;
  classes?: { name: string };
}

export interface SubjectItem {
  id: string;
  school_id: string;
  name: string;
  code: string;
  is_optional: boolean;
  is_active: boolean;
}

export interface HolidayItem {
  id: string;
  school_id: string;
  title: string;
  holiday_date: string;
  end_date: string | null;
  type: 'national' | 'festival' | 'school' | 'exam' | 'vacation';
  description: string | null;
}

export interface AdmissionEnquiry {
  id: string;
  school_id: string;
  student_name: string;
  guardian_name: string;
  phone: string;
  email: string | null;
  desired_class_id: string | null;
  source: string | null;
  notes: string | null;
  follow_up_date: string | null;
  status: EnquiryStatus;
  created_at: string;
}

export interface AdmissionApplication {
  id: string;
  school_id: string;
  session_id: string;
  application_number: string;
  first_name: string;
  last_name: string;
  dob: string;
  gender: GenderType;
  class_id: string;
  guardian_name: string;
  guardian_relationship: string;
  guardian_phone: string;
  guardian_email: string | null;
  previous_school?: string | null;
  address?: string | null;
  status: ApplicationStatus;
  enrolled_student_id: string | null;
  created_at: string;
  classes?: { name: string };
}

export interface Student {
  id: string;
  school_id: string;
  profile_id: string | null;
  admission_number: string;
  first_name: string;
  last_name: string;
  dob: string;
  gender: GenderType;
  blood_group: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  photo_path: string | null;
  admission_date: string;
  status: EnrollmentStatus;
}

export interface StudentEnrollment {
  id: string;
  student_id: string;
  session_id: string;
  class_id: string;
  section_id: string | null;
  roll_number: string | null;
  status: EnrollmentStatus;
  students?: Student;
  classes?: { name: string };
  sections?: { name: string } | null;
  academic_sessions?: { name: string };
}

export interface StaffMember {
  id: string;
  school_id: string;
  profile_id: string | null;
  employee_code: string;
  name: string;
  email: string | null;
  phone: string | null;
  joining_date: string;
  department_id: string | null;
  designation_id: string | null;
  qualification: string | null;
  is_active: boolean;
  departments?: { name: string } | null;
  designations?: { name: string } | null;
}

export interface LeaveApplication {
  id: string;
  staff_id: string;
  leave_type_id: string;
  from_date: string;
  to_date: string;
  reason: string;
  status: LeaveStatus;
  review_notes: string | null;
  created_at: string;
  staff?: { name: string; employee_code: string };
  leave_types?: { name: string };
}

export interface PayrollRecord {
  id: string;
  staff_id: string;
  payroll_month: string;
  gross_salary: number;
  allowances: number;
  deductions: number;
  net_salary: number;
  status: 'draft' | 'processed' | 'paid';
  staff?: { name: string; employee_code: string };
}

export interface FeeInvoice {
  id: string;
  school_id: string;
  session_id: string | null;
  student_id: string;
  invoice_number: string;
  subtotal_amount: number;
  discount_amount: number;
  late_fee_amount: number;
  total_amount: number;
  paid_amount: number;
  due_date: string;
  status: InvoiceStatus;
  notes: string | null;
  created_at: string;
  students?: {
    first_name: string;
    last_name: string;
    admission_number: string;
    phone?: string | null;
    emergency_contact_phone?: string | null;
  };
}

export interface PaymentRecord {
  id: string;
  student_id: string;
  receipt_number: string;
  amount: number;
  payment_method: PaymentMethod;
  transaction_reference: string | null;
  status: PaymentStatus;
  paid_at: string;
  students?: {
    first_name: string;
    last_name: string;
    admission_number: string;
    phone?: string | null;
    emergency_contact_phone?: string | null;
  };
}

export interface ExpenseRecord {
  id: string;
  category_id: string;
  title: string;
  amount: number;
  expense_date: string;
  payment_method: PaymentMethod;
  vendor_name: string | null;
  expense_categories?: { name: string };
}

export interface Examination {
  id: string;
  session_id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: ExamStatus;
  published_at: string | null;
  exam_types?: { name: string } | null;
}

export interface ReportCard {
  id: string;
  examination_id: string;
  student_id: string;
  total_max_marks: number;
  total_marks: number;
  percentage: number;
  grade: string | null;
  result: 'pass' | 'fail' | 'pending';
  status: 'draft' | 'approved' | 'published';
  published_at: string | null;
  examinations?: { name: string };
  students?: {
    first_name: string;
    last_name: string;
    admission_number: string;
    phone?: string | null;
    emergency_contact_phone?: string | null;
  };
}

export interface HomeworkItem {
  id: string;
  teacher_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  title: string;
  description: string;
  issue_date: string;
  due_date: string;
  allow_submission: boolean;
  max_marks: number | null;
  classes?: { name: string };
  sections?: { name: string };
  subjects?: { name: string };
  staff?: { name: string };
  submission_count?: number;
}

export interface LearningMaterial {
  id: string;
  class_id: string;
  subject_id: string;
  title: string;
  description: string | null;
  material_type: 'document' | 'video_link' | 'notes' | 'worksheet';
  file_path: string | null;
  external_url: string | null;
  created_at: string;
  classes?: { name: string };
  subjects?: { name: string };
}

export interface BookItem {
  id: string;
  isbn: string | null;
  title: string;
  author: string;
  publisher: string | null;
  category: string | null;
  total_copies: number;
  available_copies: number;
  shelf_location: string | null;
}

export interface BookIssue {
  id: string;
  book_copy_id: string;
  borrower_profile_id: string;
  issue_date: string;
  due_date: string;
  status: BookIssueStatus;
  book_copies?: { accession_number: string; books?: { title: string } };
  profiles?: { full_name: string };
}

export interface TransportRoute {
  id: string;
  name: string;
  monthly_fee: number;
  is_active: boolean;
  vehicles?: { vehicle_number: string; capacity: number } | null;
  drivers?: { full_name: string; phone: string } | null;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  target_scope: 'all' | 'role' | 'class' | 'section' | 'individual';
  status: 'draft' | 'published' | 'archived';
  published_at: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  body: string;
  category: string;
  is_read: boolean;
  created_at: string;
}

export interface InventoryItem {
  id: string;
  category_id: string;
  name: string;
  sku: string | null;
  unit: string;
  quantity_on_hand: number;
  reorder_level: number;
  unit_cost: number;
  inventory_categories?: { name: string };
}

export interface AuditLogItem {
  id: string;
  action: string;
  entity: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  profiles?: { full_name: string } | null;
}

export interface TrendPoint {
  label: string;
  value: number;
  date?: string;
}

export interface AdminDashboardData {
  session_id: string | null;
  total_students: number;
  active_staff: number;
  today_attendance_pct: number;
  monthly_fee_collection: number;
  outstanding_fees: number;
  pending_homework: number;
  total_classes: number;
  total_sections: number;
  new_admissions: number;
  fee_trend: TrendPoint[];
  attendance_trend: TrendPoint[];
  class_strength: TrendPoint[];
  recent_activities: Array<{ id: string; action: string; entity: string; created_at: string }>;
}

export interface AccountantDashboardData {
  today_collection: number;
  monthly_collection: number;
  outstanding_fees: number;
  overdue_invoices: number;
  monthly_expenses: number;
  monthly_refunds: number;
  method_breakdown: TrendPoint[];
}

export interface PrincipalDashboardData {
  today_attendance_pct: number;
  pending_leaves: number;
  pending_corrections: number;
  active_exams: number;
  published_results: number;
  homework_active: number;
}

export interface TeacherAssignedClassItem {
  class_id: string;
  section_id: string | null;
  label: string;
  student_count: number;
}

export interface TeacherDashboardData {
  assigned_classes: number;
  assigned_class_labels?: string[];
  assigned_class_items?: TeacherAssignedClassItem[];
  pending_homework_reviews: number;
  today_periods: number;
  upcoming_exams: number;
  recent_notices: Array<{ id: string; title: string; priority: string; published_at: string | null }>;
}

export interface ParentDashboardData {
  children: Array<{
    id: string;
    name: string;
    admission_number: string;
    class_name: string | null;
    section_name: string | null;
    attendance_pct: number;
    fee_due: number;
  }>;
  unread_notifications: number;
}

export interface StudentDashboardData {
  student: { id: string; name: string; admission_number: string } | null;
  attendance_pct: number;
  pending_homework: number;
  upcoming_exams: number;
  published_report_cards: number;
}
