-- =============================================================================
-- VidyaGrid School ERP — Development Seed Data (Non-Sensitive Only)
-- =============================================================================

-- Default School
INSERT INTO public.schools (id, name, code, address, city, state, postal_code, phone, email, timezone, currency, default_locale)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'VidyaGrid Public School',
  'VGPS-001',
  '12 Knowledge Park Road',
  'Pune',
  'Maharashtra',
  '411001',
  '+91-20-5550-0100',
  'admin@vidyagrid.school',
  'Asia/Kolkata',
  'INR',
  'en'
) ON CONFLICT (id) DO NOTHING;

-- Active Academic Session
INSERT INTO public.academic_sessions (id, school_id, name, start_date, end_date, is_active)
VALUES (
  '00000000-0000-0000-0000-000000000010',
  '00000000-0000-0000-0000-000000000001',
  '2026-27',
  '2026-04-01',
  '2027-03-31',
  true
) ON CONFLICT DO NOTHING;

-- School Settings
INSERT INTO public.school_settings (school_id, setting_key, setting_value, description)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'numbering.admission', '{"prefix":"VG-ADM-","padding":5}'::jsonb, 'Student admission number format'),
  ('00000000-0000-0000-0000-000000000001', 'numbering.application', '{"prefix":"VG-APP-","padding":5}'::jsonb, 'Admission application number format'),
  ('00000000-0000-0000-0000-000000000001', 'numbering.invoice', '{"prefix":"VG-INV-","padding":5}'::jsonb, 'Fee invoice number format'),
  ('00000000-0000-0000-0000-000000000001', 'numbering.receipt', '{"prefix":"VG-RCP-","padding":5}'::jsonb, 'Fee receipt number format'),
  ('00000000-0000-0000-0000-000000000001', 'library.fine_per_day', '{"amount":5,"currency":"INR"}'::jsonb, 'Daily overdue library fine'),
  ('00000000-0000-0000-0000-000000000001', 'school.working_days', '[1,2,3,4,5,6]'::jsonb, 'Monday to Saturday working days')
ON CONFLICT (school_id, setting_key) DO NOTHING;

-- All 9 Required Roles (§4)
INSERT INTO public.roles (name, display_name, description, is_system)
VALUES
  ('super_admin', 'Super Admin', 'Complete technical and school configuration control', true),
  ('school_admin', 'School Admin', 'Manages day-to-day school operations and users', true),
  ('principal', 'Principal', 'Supervises academic operations and school performance', true),
  ('accountant', 'Accountant', 'Manages fee structures, collections, dues, and finance', true),
  ('teacher', 'Teacher', 'Manages assigned classes, attendance, homework, and marks', true),
  ('receptionist', 'Receptionist', 'Manages enquiries and admission workflows', true),
  ('parent', 'Parent', 'Views information for linked children', true),
  ('student', 'Student', 'Views their own academic information', true),
  ('librarian', 'Librarian', 'Manages books, circulation, and library records', true)
ON CONFLICT (name) DO NOTHING;

-- Granular Permissions (§4.2)
INSERT INTO public.permissions (code, module, description)
VALUES
  ('students.view', 'students', 'View student records within authorized scope'),
  ('students.create', 'students', 'Create new student records'),
  ('students.update', 'students', 'Update student details and enrollments'),
  ('students.archive', 'students', 'Archive or withdraw students'),
  ('admissions.manage', 'admissions', 'Manage enquiries and admission applications'),
  ('attendance.view', 'attendance', 'View attendance records and reports'),
  ('attendance.mark', 'attendance', 'Mark daily student attendance'),
  ('attendance.edit', 'attendance', 'Request attendance edits'),
  ('attendance.approve_correction', 'attendance', 'Approve attendance correction requests'),
  ('timetable.manage', 'timetable', 'Create and update school timetables'),
  ('fees.view', 'fees', 'View invoices, dues, and payment history'),
  ('fees.create_invoice', 'fees', 'Create fee structures and invoices'),
  ('fees.collect', 'fees', 'Collect fee payments and record expenses'),
  ('fees.refund', 'fees', 'Process fee payment refunds and reversals'),
  ('fees.view_reports', 'fees', 'View financial and expense reports'),
  ('exams.view', 'exams', 'View exams and authorized results'),
  ('exams.create', 'exams', 'Create examinations, schedules, and grading scales'),
  ('exams.enter_marks', 'exams', 'Enter student marks for exams'),
  ('exams.edit_marks', 'exams', 'Edit unpublished student marks'),
  ('exams.publish_results', 'exams', 'Review, lock, and publish examination results'),
  ('homework.manage', 'homework', 'Create homework, review submissions, upload study materials'),
  ('staff.view', 'staff', 'View staff profiles and assignments'),
  ('staff.manage', 'staff', 'Manage staff profiles, attendance, leave, and assignments'),
  ('payroll.view', 'payroll', 'View confidential payroll records'),
  ('payroll.manage', 'payroll', 'Process and update payroll records'),
  ('library.manage', 'library', 'Manage books, copies, circulation, and fines'),
  ('transport.view', 'transport', 'View transport routes and vehicles'),
  ('transport.manage', 'transport', 'Manage vehicles, drivers, routes, and student transport'),
  ('notices.manage', 'notices', 'Create and publish announcements and notifications'),
  ('inventory.manage', 'inventory', 'Manage inventory items and stock transactions'),
  ('reports.view', 'reports', 'View authorized reports and audit logs'),
  ('reports.export', 'reports', 'Export reports to PDF or spreadsheet'),
  ('users.manage', 'admin', 'Create and manage user accounts'),
  ('roles.manage', 'admin', 'Assign and manage user roles'),
  ('permissions.manage', 'admin', 'Manage role and user permission overrides'),
  ('settings.manage', 'admin', 'Manage school settings, sessions, classes, and subjects')
ON CONFLICT (code) DO NOTHING;

-- Helper block to wire Role -> Permission matrix (§4.1)
DO $$
DECLARE
  r_id uuid;
  perm_code text;
  matrix jsonb := '{
    "super_admin": ["students.view","students.create","students.update","students.archive","admissions.manage","attendance.view","attendance.mark","attendance.edit","attendance.approve_correction","timetable.manage","fees.view","fees.create_invoice","fees.collect","fees.refund","fees.view_reports","exams.view","exams.create","exams.enter_marks","exams.edit_marks","exams.publish_results","homework.manage","staff.view","staff.manage","payroll.view","payroll.manage","library.manage","transport.view","transport.manage","notices.manage","inventory.manage","reports.view","reports.export","users.manage","roles.manage","permissions.manage","settings.manage"],
    "school_admin": ["students.view","students.create","students.update","students.archive","admissions.manage","attendance.view","attendance.mark","attendance.edit","attendance.approve_correction","timetable.manage","fees.view","fees.create_invoice","fees.collect","fees.refund","fees.view_reports","exams.view","exams.create","exams.enter_marks","exams.edit_marks","exams.publish_results","homework.manage","staff.view","staff.manage","payroll.view","payroll.manage","library.manage","transport.view","transport.manage","notices.manage","inventory.manage","reports.view","reports.export","users.manage","roles.manage","settings.manage"],
    "principal": ["students.view","students.create","students.update","admissions.manage","attendance.view","attendance.mark","attendance.edit","attendance.approve_correction","timetable.manage","fees.view","fees.view_reports","exams.view","exams.create","exams.enter_marks","exams.edit_marks","exams.publish_results","homework.manage","staff.view","transport.view","notices.manage","reports.view","reports.export"],
    "accountant": ["students.view","fees.view","fees.create_invoice","fees.collect","fees.refund","fees.view_reports","staff.view","payroll.view","payroll.manage","transport.view","reports.view","reports.export"],
    "teacher": ["students.view","attendance.view","attendance.mark","attendance.edit","exams.view","exams.enter_marks","exams.edit_marks","homework.manage","reports.view"],
    "receptionist": ["students.view","students.create","students.update","admissions.manage","fees.view","transport.view","reports.view"],
    "parent": ["fees.view","exams.view"],
    "student": ["exams.view"],
    "librarian": ["library.manage","reports.view"]
  }'::jsonb;
  role_key text;
BEGIN
  FOR role_key IN SELECT jsonb_object_keys(matrix) LOOP
    SELECT id INTO r_id FROM public.roles WHERE name = role_key;
    FOR perm_code IN SELECT jsonb_array_elements_text(matrix -> role_key) LOOP
      INSERT INTO public.role_permissions (role_id, permission_id, effect)
      SELECT r_id, p.id, 'allow'
      FROM public.permissions p WHERE p.code = perm_code
      ON CONFLICT (role_id, permission_id) DO NOTHING;
    END LOOP;
  END LOOP;
END $$;

-- Sample Departments & Designations
INSERT INTO public.departments (school_id, name, code)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Mathematics', 'MATH'),
  ('00000000-0000-0000-0000-000000000001', 'Science', 'SCI'),
  ('00000000-0000-0000-0000-000000000001', 'Languages', 'LANG'),
  ('00000000-0000-0000-0000-000000000001', 'Administration', 'ADMIN')
ON CONFLICT (school_id, name) DO NOTHING;

INSERT INTO public.designations (school_id, name)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Principal'),
  ('00000000-0000-0000-0000-000000000001', 'Senior Teacher'),
  ('00000000-0000-0000-0000-000000000001', 'Assistant Teacher'),
  ('00000000-0000-0000-0000-000000000001', 'Accountant'),
  ('00000000-0000-0000-0000-000000000001', 'Receptionist'),
  ('00000000-0000-0000-0000-000000000001', 'Librarian')
ON CONFLICT (school_id, name) DO NOTHING;

-- Sample Classes, Sections, Subjects
INSERT INTO public.classes (school_id, name, code, sort_order)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Grade 1', 'G1', 1),
  ('00000000-0000-0000-0000-000000000001', 'Grade 5', 'G5', 5),
  ('00000000-0000-0000-0000-000000000001', 'Grade 8', 'G8', 8),
  ('00000000-0000-0000-0000-000000000001', 'Grade 10', 'G10', 10)
ON CONFLICT (school_id, name) DO NOTHING;

INSERT INTO public.sections (school_id, class_id, name, room_number, capacity)
SELECT '00000000-0000-0000-0000-000000000001', c.id, sec.name, c.code || '-' || sec.name, 40
FROM public.classes c
CROSS JOIN (VALUES ('A'), ('B')) AS sec(name)
WHERE c.school_id = '00000000-0000-0000-0000-000000000001'
ON CONFLICT (class_id, name) DO NOTHING;

INSERT INTO public.subjects (school_id, name, code)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Mathematics', 'MATH'),
  ('00000000-0000-0000-0000-000000000001', 'Science', 'SCI'),
  ('00000000-0000-0000-0000-000000000001', 'English', 'ENG'),
  ('00000000-0000-0000-0000-000000000001', 'Hindi', 'HIN'),
  ('00000000-0000-0000-0000-000000000001', 'Social Studies', 'SST')
ON CONFLICT (school_id, code) DO NOTHING;

-- Timetable Periods
INSERT INTO public.timetable_periods (school_id, period_number, label, start_time, end_time, is_break)
VALUES
  ('00000000-0000-0000-0000-000000000001', 1, 'Period 1', '08:30', '09:15', false),
  ('00000000-0000-0000-0000-000000000001', 2, 'Period 2', '09:15', '10:00', false),
  ('00000000-0000-0000-0000-000000000001', 3, 'Short Break', '10:00', '10:20', true),
  ('00000000-0000-0000-0000-000000000001', 4, 'Period 3', '10:20', '11:05', false),
  ('00000000-0000-0000-0000-000000000001', 5, 'Period 4', '11:05', '11:50', false),
  ('00000000-0000-0000-0000-000000000001', 6, 'Lunch Break', '11:50', '12:20', true),
  ('00000000-0000-0000-0000-000000000001', 7, 'Period 5', '12:20', '13:05', false)
ON CONFLICT (school_id, period_number) DO NOTHING;

-- Fee Categories & Grading Scales & Leave Types & Exam Types
INSERT INTO public.fee_categories (school_id, name, description, is_recurring)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Tuition Fee', 'Core academic tuition fee', true),
  ('00000000-0000-0000-0000-000000000001', 'Admission Fee', 'One-time admission charge', false),
  ('00000000-0000-0000-0000-000000000001', 'Transport Fee', 'School bus route fee', true),
  ('00000000-0000-0000-0000-000000000001', 'Examination Fee', 'Term examination charge', true),
  ('00000000-0000-0000-0000-000000000001', 'Library Fee', 'Annual library access fee', true)
ON CONFLICT (school_id, name) DO NOTHING;

INSERT INTO public.expense_categories (school_id, name)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Salaries'),
  ('00000000-0000-0000-0000-000000000001', 'Utilities'),
  ('00000000-0000-0000-0000-000000000001', 'Maintenance'),
  ('00000000-0000-0000-0000-000000000001', 'Supplies')
ON CONFLICT (school_id, name) DO NOTHING;

INSERT INTO public.grading_scales (school_id, grade, min_percentage, max_percentage, grade_point, remarks)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'A+', 90, 100, 10.0, 'Outstanding'),
  ('00000000-0000-0000-0000-000000000001', 'A', 80, 89.99, 9.0, 'Excellent'),
  ('00000000-0000-0000-0000-000000000001', 'B+', 70, 79.99, 8.0, 'Very Good'),
  ('00000000-0000-0000-0000-000000000001', 'B', 60, 69.99, 7.0, 'Good'),
  ('00000000-0000-0000-0000-000000000001', 'C', 50, 59.99, 6.0, 'Satisfactory'),
  ('00000000-0000-0000-0000-000000000001', 'D', 33, 49.99, 5.0, 'Pass'),
  ('00000000-0000-0000-0000-000000000001', 'F', 0, 32.99, 0.0, 'Needs Improvement')
ON CONFLICT (school_id, grade) DO NOTHING;

INSERT INTO public.leave_types (school_id, name, annual_quota, is_paid)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Casual Leave', 12, true),
  ('00000000-0000-0000-0000-000000000001', 'Sick Leave', 10, true),
  ('00000000-0000-0000-0000-000000000001', 'Earned Leave', 15, true),
  ('00000000-0000-0000-0000-000000000001', 'Loss of Pay', 30, false)
ON CONFLICT (school_id, name) DO NOTHING;

INSERT INTO public.exam_types (school_id, name, weightage)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'Unit Test', 20),
  ('00000000-0000-0000-0000-000000000001', 'Mid-Term', 30),
  ('00000000-0000-0000-0000-000000000001', 'Final Exam', 50)
ON CONFLICT (school_id, name) DO NOTHING;
