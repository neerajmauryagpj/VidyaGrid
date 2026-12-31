import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const otpRequestSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

export const otpVerifySchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  token: z.string().trim().length(6, 'Enter the 6-digit verification code'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

export const schoolInfoSchema = z.object({
  name: z.string().trim().min(2, 'School name is required'),
  code: z.string().trim().optional(),
  affiliation_number: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().email('Enter a valid school email').optional().or(z.literal('')),
  website: z.string().trim().optional(),
  address: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  postal_code: z.string().trim().optional(),
  timezone: z.string().trim().min(2, 'Select a timezone'),
  currency: z.string().trim().min(3, 'Select a currency').max(5),
  default_locale: z.enum(['en', 'hi']),
});

export const resetPasswordSchema = z
  .object({
    password: z.string().min(6, 'Password must be at least 6 characters'),
    confirmPassword: z.string().min(6, 'Please confirm your new password'),
  })
  .refine((val) => val.password === val.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const enquirySchema = z.object({
  student_name: z.string().trim().min(2, 'Student name is required'),
  guardian_name: z.string().trim().min(2, 'Guardian name is required'),
  phone: z.string().trim().min(8, 'Valid phone number is required'),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  source: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const studentSchema = z.object({
  first_name: z.string().trim().min(1, 'First name is required'),
  last_name: z.string().trim().min(1, 'Last name is required'),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']),
  blood_group: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  address: z.string().trim().optional(),
  emergency_contact_name: z.string().trim().optional(),
  emergency_contact_phone: z.string().trim().optional(),
});

export const leaveApplicationSchema = z.object({
  leave_type_id: z.string().uuid('Select a leave type'),
  from_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  to_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  reason: z.string().trim().min(5, 'Provide a brief reason (min 5 chars)'),
}).refine((val) => val.to_date >= val.from_date, {
  message: 'End date must be on or after start date',
  path: ['to_date'],
});

export const collectFeeSchema = z.object({
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  payment_method: z.enum(['cash', 'bank_transfer', 'cheque', 'upi']),
  transaction_reference: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const refundSchema = z.object({
  amount: z.coerce.number().positive('Refund amount must be positive'),
  reason: z.string().trim().min(5, 'Reason is required for audit trail'),
  refund_reference: z.string().trim().optional(),
});

export const homeworkSchema = z.object({
  title: z.string().trim().min(3, 'Title is required'),
  description: z.string().trim().min(5, 'Instructions are required'),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  allow_submission: z.boolean().default(true),
  max_marks: z.coerce.number().nonnegative().optional(),
});

export const announcementSchema = z.object({
  title: z.string().trim().min(3, 'Title is required'),
  body: z.string().trim().min(5, 'Message body is required'),
  priority: z.enum(['low', 'normal', 'high', 'urgent']),
  target_scope: z.enum(['all', 'role', 'class', 'section', 'individual']),
});

export const schoolClassSchema = z.object({
  name: z.string().trim().min(1, 'Class name is required'),
  code: z.string().trim().optional(),
  sort_order: z.coerce.number().int().min(0),
});

export const expenseSchema = z.object({
  category_id: z.string().uuid('Select a category'),
  title: z.string().trim().min(2, 'Expense title is required'),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  vendor_name: z.string().trim().optional(),
});

export const academicSessionSchema = z
  .object({
    name: z.string().trim().min(4, 'Use format like 2027-28'),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  })
  .refine((v) => v.end_date > v.start_date, {
    message: 'End date must be after start date',
    path: ['end_date'],
  });

export const sectionSchema = z.object({
  class_id: z.string().uuid('Select a class'),
  name: z.string().trim().min(1, 'Section name is required (e.g., A)'),
  room_number: z.string().trim().optional(),
  capacity: z.coerce.number().int().positive('Capacity must be positive').optional(),
});

export const subjectSchema = z.object({
  name: z.string().trim().min(2, 'Subject name is required'),
  code: z.string().trim().min(2, 'Subject code is required'),
  is_optional: z.boolean().default(false),
});

export const holidaySchema = z.object({
  title: z.string().trim().min(2, 'Holiday title is required'),
  holiday_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  type: z.enum(['national', 'festival', 'school', 'exam', 'vacation']),
  description: z.string().trim().optional(),
});

export const applicationSchema = z.object({
  first_name: z.string().trim().min(1, 'First name is required'),
  last_name: z.string().trim().min(1, 'Last name is required'),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']),
  class_id: z.string().uuid('Select desired class'),
  guardian_name: z.string().trim().min(2, 'Guardian name is required'),
  guardian_relationship: z.string().trim().min(2, 'Relationship is required'),
  guardian_phone: z.string().trim().min(8, 'Valid phone number is required'),
  guardian_email: z.string().trim().email('Invalid email').optional().or(z.literal('')),
  previous_school: z.string().trim().optional(),
  address: z.string().trim().optional(),
});

export const provisionUserSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name is required'),
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Min 8 characters').optional().or(z.literal('')),
  phone: z.string().trim().optional(),
});
