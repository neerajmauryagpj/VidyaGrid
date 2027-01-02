export type AppRole =
  | 'super_admin'
  | 'school_admin'
  | 'principal'
  | 'accountant'
  | 'teacher'
  | 'receptionist'
  | 'parent'
  | 'student'
  | 'librarian';

export const APP_ROLES: AppRole[] = [
  'super_admin',
  'school_admin',
  'principal',
  'accountant',
  'teacher',
  'receptionist',
  'parent',
  'student',
  'librarian',
];

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: 'Super Admin',
  school_admin: 'School Admin',
  principal: 'Principal',
  accountant: 'Accountant',
  teacher: 'Teacher',
  receptionist: 'Receptionist',
  parent: 'Parent',
  student: 'Student',
  librarian: 'Librarian',
};

export const ROLE_HOME_ROUTES: Record<AppRole, string> = {
  super_admin: '/(admin)',
  school_admin: '/(admin)',
  principal: '/(principal)',
  accountant: '/(accountant)',
  teacher: '/(teacher)',
  receptionist: '/(receptionist)',
  parent: '/(parent)',
  student: '/(student)',
  librarian: '/(librarian)',
};

export const ROLE_ACCENT_COLORS: Record<AppRole, string> = {
  super_admin: '#001F5E',
  school_admin: '#002776',
  principal: '#0F766E',
  accountant: '#047857',
  teacher: '#1D4ED8',
  receptionist: '#B45309',
  parent: '#7C3AED',
  student: '#0284C7',
  librarian: '#9F1239',
};

export const PERMISSIONS = {
  STUDENTS_VIEW: 'students.view',
  STUDENTS_CREATE: 'students.create',
  STUDENTS_UPDATE: 'students.update',
  STUDENTS_ARCHIVE: 'students.archive',
  ADMISSIONS_MANAGE: 'admissions.manage',
  ATTENDANCE_VIEW: 'attendance.view',
  ATTENDANCE_MARK: 'attendance.mark',
  ATTENDANCE_EDIT: 'attendance.edit',
  ATTENDANCE_APPROVE: 'attendance.approve_correction',
  TIMETABLE_MANAGE: 'timetable.manage',
  FEES_VIEW: 'fees.view',
  FEES_CREATE_INVOICE: 'fees.create_invoice',
  FEES_COLLECT: 'fees.collect',
  FEES_REFUND: 'fees.refund',
  FEES_VIEW_REPORTS: 'fees.view_reports',
  EXAMS_VIEW: 'exams.view',
  EXAMS_CREATE: 'exams.create',
  EXAMS_ENTER_MARKS: 'exams.enter_marks',
  EXAMS_EDIT_MARKS: 'exams.edit_marks',
  EXAMS_PUBLISH_RESULTS: 'exams.publish_results',
  HOMEWORK_MANAGE: 'homework.manage',
  STAFF_VIEW: 'staff.view',
  STAFF_MANAGE: 'staff.manage',
  PAYROLL_VIEW: 'payroll.view',
  PAYROLL_MANAGE: 'payroll.manage',
  LIBRARY_MANAGE: 'library.manage',
  TRANSPORT_VIEW: 'transport.view',
  TRANSPORT_MANAGE: 'transport.manage',
  NOTICES_MANAGE: 'notices.manage',
  INVENTORY_MANAGE: 'inventory.manage',
  REPORTS_VIEW: 'reports.view',
  REPORTS_EXPORT: 'reports.export',
  USERS_MANAGE: 'users.manage',
  ROLES_MANAGE: 'roles.manage',
  PERMISSIONS_MANAGE: 'permissions.manage',
  SETTINGS_MANAGE: 'settings.manage',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const DAYS_OF_WEEK: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

export const APP_CONFIG = {
  name: 'VidyaGrid',
  tagline: 'Unified School ERP',
  defaultTimezone: process.env.EXPO_PUBLIC_DEFAULT_TIMEZONE ?? 'Asia/Kolkata',
  defaultCurrency: process.env.EXPO_PUBLIC_DEFAULT_CURRENCY ?? 'INR',
  pageSize: 25,
};

export const THEME_COLORS = {
  primary: '#002776',
  primaryDark: '#001B54',
  primaryLight: '#EFF4FF',
  secondary: '#FBA60B',
  secondaryLight: '#FFF7E6',
  background: '#F4F9FF',
  card: '#FFFFFF',
  border: '#E2E8F0',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  success: '#059669',
  successBg: '#ECFDF5',
  warning: '#D97706',
  warningBg: '#FFFBEB',
  danger: '#DC2626',
  dangerBg: '#FEF2F2',
  info: '#0284C7',
  infoBg: '#F0F9FF',
};

export const BLOOD_GROUP_OPTIONS = [
  { id: 'A+', label: 'A+', badge: 'Positive' },
  { id: 'A-', label: 'A-', badge: 'Negative' },
  { id: 'B+', label: 'B+', badge: 'Positive' },
  { id: 'B-', label: 'B-', badge: 'Negative' },
  { id: 'AB+', label: 'AB+', badge: 'Positive' },
  { id: 'AB-', label: 'AB-', badge: 'Negative' },
  { id: 'O+', label: 'O+', badge: 'Positive' },
  { id: 'O-', label: 'O-', badge: 'Negative' },
];

export const GUARDIAN_RELATION_OPTIONS = [
  { id: 'father', label: 'Father' },
  { id: 'mother', label: 'Mother' },
  { id: 'guardian', label: 'Legal Guardian' },
  { id: 'grandfather', label: 'Grandfather' },
  { id: 'grandmother', label: 'Grandmother' },
  { id: 'uncle', label: 'Uncle' },
  { id: 'aunt', label: 'Aunt' },
  { id: 'brother', label: 'Brother' },
  { id: 'sister', label: 'Sister' },
  { id: 'other', label: 'Other' },
];

export const ENQUIRY_SOURCE_OPTIONS = [
  { id: 'walk_in', label: 'Walk-in' },
  { id: 'phone', label: 'Phone Call' },
  { id: 'website', label: 'Website' },
  { id: 'referral', label: 'Parent / Friend Referral' },
  { id: 'social_media', label: 'Social Media' },
  { id: 'print', label: 'Banner / Newspaper' },
  { id: 'other', label: 'Other' },
];
