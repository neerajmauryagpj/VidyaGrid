-- =============================================================================
-- VidyaGrid School ERP — Migration 0008: Row Level Security (RLS) Policies
-- Every exposed table MUST have RLS enabled and explicit policies.
-- =============================================================================

DO $$
DECLARE
  t text;
  all_tables text[] := ARRAY[
    'schools', 'academic_sessions', 'school_settings', 'holidays', 'departments', 'designations', 'document_sequences',
    'profiles', 'roles', 'permissions', 'user_roles', 'role_permissions', 'user_permissions', 'audit_logs', 'user_devices',
    'classes', 'sections', 'subjects', 'class_subjects', 'class_teachers',
    'admission_enquiries', 'admission_applications',
    'students', 'guardians', 'student_guardians', 'student_documents', 'student_enrollments', 'student_transfers',
    'staff', 'staff_documents', 'teacher_assignments', 'staff_attendance', 'leave_types', 'leave_applications', 'payroll_records',
    'attendance_sessions', 'student_attendance', 'attendance_corrections',
    'timetable_periods', 'timetables', 'timetable_entries',
    'fee_categories', 'fee_structures', 'fee_structure_items', 'student_fee_assignments',
    'fee_discounts', 'fee_invoices', 'fee_invoice_items', 'payments', 'payment_allocations', 'payment_refunds',
    'expense_categories', 'expenses',
    'exam_types', 'examinations', 'exam_subjects', 'exam_schedules', 'marks', 'grading_scales', 'report_cards',
    'homework', 'homework_attachments', 'homework_submissions', 'homework_feedback', 'learning_materials',
    'books', 'book_copies', 'book_issues', 'book_returns', 'library_fines',
    'vehicles', 'drivers', 'transport_routes', 'route_stops', 'student_transport',
    'announcements', 'announcement_recipients', 'notifications', 'notification_logs',
    'certificate_templates', 'issued_certificates',
    'inventory_categories', 'inventory_items', 'stock_transactions'
  ];
BEGIN
  FOREACH t IN ARRAY all_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- School & Admin Tables
-- -----------------------------------------------------------------------------
CREATE POLICY schools_select ON public.schools FOR SELECT TO authenticated USING (id = public.current_school_id() OR public.is_super_admin());
CREATE POLICY schools_manage ON public.schools FOR ALL TO authenticated USING (public.has_permission('settings.manage')) WITH CHECK (public.has_permission('settings.manage'));

CREATE POLICY academic_sessions_select ON public.academic_sessions FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY academic_sessions_manage ON public.academic_sessions FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('settings.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('settings.manage'));

CREATE POLICY school_settings_select ON public.school_settings FOR SELECT TO authenticated USING (school_id = public.current_school_id() AND (public.has_permission('settings.manage') OR public.has_role('principal')));
CREATE POLICY school_settings_manage ON public.school_settings FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('settings.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('settings.manage'));

CREATE POLICY holidays_select ON public.holidays FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY holidays_manage ON public.holidays FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('settings.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('settings.manage'));

CREATE POLICY departments_select ON public.departments FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY departments_manage ON public.departments FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('settings.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('settings.manage'));

CREATE POLICY designations_select ON public.designations FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY designations_manage ON public.designations FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('settings.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('settings.manage'));

-- -----------------------------------------------------------------------------
-- Auth, Profiles & RBAC Tables
-- -----------------------------------------------------------------------------
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid() OR (school_id = public.current_school_id() AND (public.has_permission('users.manage') OR public.has_permission('staff.view') OR public.has_permission('students.view') OR public.has_permission('library.manage'))));
CREATE POLICY profiles_update_self ON public.profiles FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid());
CREATE POLICY profiles_manage_admin ON public.profiles FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('users.manage'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('users.manage'));

CREATE POLICY roles_select ON public.roles FOR SELECT TO authenticated USING (true);
CREATE POLICY roles_manage ON public.roles FOR ALL TO authenticated USING (public.has_permission('roles.manage')) WITH CHECK (public.has_permission('roles.manage'));

CREATE POLICY permissions_select ON public.permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY permissions_manage ON public.permissions FOR ALL TO authenticated USING (public.has_permission('permissions.manage')) WITH CHECK (public.has_permission('permissions.manage'));

CREATE POLICY user_roles_select ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = public.current_profile_id() OR public.has_permission('users.manage') OR public.has_permission('roles.manage'));
CREATE POLICY user_roles_manage ON public.user_roles FOR ALL TO authenticated
  USING (public.has_permission('roles.manage') OR public.has_permission('users.manage'))
  WITH CHECK (public.has_permission('roles.manage') OR public.has_permission('users.manage'));

CREATE POLICY role_permissions_select ON public.role_permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY role_permissions_manage ON public.role_permissions FOR ALL TO authenticated
  USING (public.has_permission('permissions.manage')) WITH CHECK (public.has_permission('permissions.manage'));

CREATE POLICY user_permissions_select ON public.user_permissions FOR SELECT TO authenticated
  USING (user_id = public.current_profile_id() OR public.has_permission('permissions.manage'));
CREATE POLICY user_permissions_manage ON public.user_permissions FOR ALL TO authenticated
  USING (public.has_permission('permissions.manage')) WITH CHECK (public.has_permission('permissions.manage'));

CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_permission('reports.view')));
-- Append-only via SECURITY DEFINER write_audit_log()

CREATE POLICY user_devices_own ON public.user_devices FOR ALL TO authenticated
  USING (user_id = public.current_profile_id()) WITH CHECK (user_id = public.current_profile_id());

-- -----------------------------------------------------------------------------
-- Academic Structure Tables
-- -----------------------------------------------------------------------------
CREATE POLICY classes_select ON public.classes FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY classes_manage ON public.classes FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('settings.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('settings.manage'));

CREATE POLICY sections_select ON public.sections FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY sections_manage ON public.sections FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('settings.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('settings.manage'));

CREATE POLICY subjects_select ON public.subjects FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY subjects_manage ON public.subjects FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('settings.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('settings.manage'));

CREATE POLICY class_subjects_select ON public.class_subjects FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY class_subjects_manage ON public.class_subjects FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('settings.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('settings.manage'));

CREATE POLICY class_teachers_select ON public.class_teachers FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY class_teachers_manage ON public.class_teachers FOR ALL TO authenticated USING (school_id = public.current_school_id() AND (public.has_permission('staff.manage') OR public.has_permission('settings.manage'))) WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('staff.manage') OR public.has_permission('settings.manage')));

-- -----------------------------------------------------------------------------
-- Admissions & Student Tables (strict parent-child & self & teacher scope!)
-- -----------------------------------------------------------------------------
CREATE POLICY enquiries_all ON public.admission_enquiries FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('admissions.manage') OR public.is_admin()))
  WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('admissions.manage') OR public.is_admin()));

CREATE POLICY applications_all ON public.admission_applications FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('admissions.manage') OR public.is_admin()))
  WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('admissions.manage') OR public.is_admin()));

CREATE POLICY students_select ON public.students FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin()
      OR public.has_role('principal')
      OR public.has_role('receptionist')
      OR public.has_role('accountant')
      OR public.is_parent_of(id)
      OR public.is_student_self(id)
      OR EXISTS (
        SELECT 1 FROM public.student_enrollments se
        WHERE se.student_id = students.id
          AND public.is_teacher_for_section(se.section_id, se.session_id)
      )
    )
  );
CREATE POLICY students_insert ON public.students FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('students.create'));
CREATE POLICY students_update ON public.students FOR UPDATE TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('students.update'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('students.update'));
CREATE POLICY students_delete ON public.students FOR DELETE TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('students.archive'));

CREATE POLICY guardians_select ON public.guardians FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (profile_id = public.current_profile_id() OR public.has_permission('students.view') OR public.is_admin() OR public.has_role('receptionist') OR public.has_role('principal')));
CREATE POLICY guardians_manage ON public.guardians FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('students.create') OR public.has_permission('students.update')))
  WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('students.create') OR public.has_permission('students.update')));

CREATE POLICY student_guardians_select ON public.student_guardians FOR SELECT TO authenticated
  USING (public.is_parent_of(student_id) OR public.is_student_self(student_id) OR public.has_permission('students.view'));
CREATE POLICY student_guardians_manage ON public.student_guardians FOR ALL TO authenticated
  USING (public.has_permission('students.update') OR public.has_permission('students.create'))
  WITH CHECK (public.has_permission('students.update') OR public.has_permission('students.create'));

CREATE POLICY student_documents_select ON public.student_documents FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_role('principal') OR public.has_role('receptionist') OR public.is_parent_of(student_id) OR public.is_student_self(student_id)));
CREATE POLICY student_documents_manage ON public.student_documents FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('students.create') OR public.has_permission('students.update')))
  WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('students.create') OR public.has_permission('students.update')));

CREATE POLICY student_enrollments_select ON public.student_enrollments FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin() OR public.has_role('principal') OR public.has_role('receptionist') OR public.has_role('accountant')
      OR public.is_parent_of(student_id)
      OR public.is_student_self(student_id)
      OR public.is_teacher_for_section(section_id, session_id)
    )
  );
CREATE POLICY student_enrollments_manage ON public.student_enrollments FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('students.create') OR public.has_permission('students.update')))
  WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('students.create') OR public.has_permission('students.update')));

CREATE POLICY student_transfers_select ON public.student_transfers FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_role('principal') OR public.is_parent_of(student_id) OR public.is_student_self(student_id)));
CREATE POLICY student_transfers_manage ON public.student_transfers FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('students.update'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('students.update'));

-- -----------------------------------------------------------------------------
-- Staff & HR Tables (payroll strictly restricted!)
-- -----------------------------------------------------------------------------
CREATE POLICY staff_select ON public.staff FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (profile_id = public.current_profile_id() OR public.has_permission('staff.view') OR public.is_admin() OR public.has_role('principal') OR public.has_role('accountant')));
CREATE POLICY staff_manage ON public.staff FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('staff.manage'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('staff.manage'));

CREATE POLICY staff_documents_select ON public.staff_documents FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (staff_id = public.current_staff_id() OR public.has_permission('staff.manage')));
CREATE POLICY staff_documents_manage ON public.staff_documents FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('staff.manage'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('staff.manage'));

CREATE POLICY teacher_assignments_select ON public.teacher_assignments FOR SELECT TO authenticated
  USING (school_id = public.current_school_id());
CREATE POLICY teacher_assignments_manage ON public.teacher_assignments FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('staff.manage') OR public.has_permission('settings.manage')))
  WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('staff.manage') OR public.has_permission('settings.manage')));

CREATE POLICY staff_attendance_select ON public.staff_attendance FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (staff_id = public.current_staff_id() OR public.has_permission('staff.manage') OR public.has_role('principal')));
CREATE POLICY staff_attendance_manage ON public.staff_attendance FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('staff.manage'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('staff.manage'));

CREATE POLICY leave_types_select ON public.leave_types FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY leave_types_manage ON public.leave_types FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('staff.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('staff.manage'));

CREATE POLICY leave_applications_select ON public.leave_applications FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (staff_id = public.current_staff_id() OR public.has_permission('staff.manage') OR public.has_role('principal')));
CREATE POLICY leave_applications_insert_own ON public.leave_applications FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_school_id() AND (staff_id = public.current_staff_id() OR public.has_permission('staff.manage')));
CREATE POLICY leave_applications_manage ON public.leave_applications FOR UPDATE TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('staff.manage') OR public.has_role('principal')))
  WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('staff.manage') OR public.has_role('principal')));

-- Confidential payroll: NEVER accessible to ordinary teachers, parents, students, receptionists, or librarians!
CREATE POLICY payroll_select ON public.payroll_records FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('payroll.view') OR public.is_admin() OR public.has_role('accountant')));
CREATE POLICY payroll_manage ON public.payroll_records FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('payroll.manage') OR public.is_admin()))
  WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('payroll.manage') OR public.is_admin()));

-- -----------------------------------------------------------------------------
-- Attendance & Timetable Tables
-- -----------------------------------------------------------------------------
CREATE POLICY attendance_sessions_select ON public.attendance_sessions FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_role('principal') OR public.is_teacher_for_section(section_id, session_id)));
CREATE POLICY attendance_sessions_manage ON public.attendance_sessions FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('attendance.mark') AND (public.is_admin() OR public.has_role('principal') OR public.is_teacher_for_section(section_id, session_id)))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('attendance.mark') AND (public.is_admin() OR public.has_role('principal') OR public.is_teacher_for_section(section_id, session_id)));

CREATE POLICY student_attendance_select ON public.student_attendance FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin() OR public.has_role('principal')
      OR public.is_parent_of(student_id)
      OR public.is_student_self(student_id)
      OR EXISTS (SELECT 1 FROM public.student_enrollments se WHERE se.id = enrollment_id AND public.is_teacher_for_section(se.section_id, se.session_id))
    )
  );
CREATE POLICY student_attendance_insert ON public.student_attendance FOR INSERT TO authenticated
  WITH CHECK (
    school_id = public.current_school_id() AND public.has_permission('attendance.mark')
    AND (public.is_admin() OR public.has_role('principal') OR EXISTS (SELECT 1 FROM public.student_enrollments se WHERE se.id = enrollment_id AND public.is_teacher_for_section(se.section_id, se.session_id)))
  );
CREATE POLICY student_attendance_update ON public.student_attendance FOR UPDATE TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('attendance.edit') OR public.has_permission('attendance.approve_correction')))
  WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('attendance.edit') OR public.has_permission('attendance.approve_correction')));

CREATE POLICY attendance_corrections_select ON public.attendance_corrections FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (requested_by = public.current_profile_id() OR public.has_permission('attendance.approve_correction') OR public.is_admin()));
CREATE POLICY attendance_corrections_insert ON public.attendance_corrections FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('attendance.edit'));
CREATE POLICY attendance_corrections_update ON public.attendance_corrections FOR UPDATE TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('attendance.approve_correction'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('attendance.approve_correction'));

CREATE POLICY timetable_periods_select ON public.timetable_periods FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY timetable_periods_manage ON public.timetable_periods FOR ALL TO authenticated USING (school_id = public.current_school_id() AND (public.has_permission('timetable.manage') OR public.has_permission('settings.manage'))) WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('timetable.manage') OR public.has_permission('settings.manage')));

CREATE POLICY timetables_select ON public.timetables FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY timetables_manage ON public.timetables FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('timetable.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('timetable.manage'));

CREATE POLICY timetable_entries_select ON public.timetable_entries FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY timetable_entries_manage ON public.timetable_entries FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('timetable.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('timetable.manage'));

-- -----------------------------------------------------------------------------
-- Fees & Finance Tables (payments have NO DELETE policy!)
-- -----------------------------------------------------------------------------
CREATE POLICY fee_categories_select ON public.fee_categories FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY fee_categories_manage ON public.fee_categories FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice'));

CREATE POLICY fee_structures_select ON public.fee_structures FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY fee_structures_manage ON public.fee_structures FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice'));

CREATE POLICY fee_structure_items_select ON public.fee_structure_items FOR SELECT TO authenticated USING (true);
CREATE POLICY fee_structure_items_manage ON public.fee_structure_items FOR ALL TO authenticated USING (public.has_permission('fees.create_invoice')) WITH CHECK (public.has_permission('fees.create_invoice'));

CREATE POLICY student_fee_assignments_select ON public.student_fee_assignments FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('fees.view') OR public.is_parent_of(student_id)));
CREATE POLICY student_fee_assignments_manage ON public.student_fee_assignments FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice'));

CREATE POLICY fee_discounts_select ON public.fee_discounts FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('fees.view') OR public.is_parent_of(student_id)));
CREATE POLICY fee_discounts_manage ON public.fee_discounts FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice'));

CREATE POLICY fee_invoices_select ON public.fee_invoices FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('fees.view') OR public.is_parent_of(student_id) OR public.is_student_self(student_id)));
CREATE POLICY fee_invoices_insert ON public.fee_invoices FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice'));
CREATE POLICY fee_invoices_update ON public.fee_invoices FOR UPDATE TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('fees.create_invoice'));

CREATE POLICY fee_invoice_items_select ON public.fee_invoice_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.fee_invoices fi WHERE fi.id = invoice_id AND (public.has_permission('fees.view') OR public.is_parent_of(fi.student_id) OR public.is_student_self(fi.student_id))));
CREATE POLICY fee_invoice_items_manage ON public.fee_invoice_items FOR ALL TO authenticated
  USING (public.has_permission('fees.create_invoice')) WITH CHECK (public.has_permission('fees.create_invoice'));

CREATE POLICY payments_select ON public.payments FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('fees.view') OR public.is_parent_of(student_id) OR public.is_student_self(student_id)));
CREATE POLICY payments_insert ON public.payments FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('fees.collect'));
-- Intentionally NO payments DELETE policy!

CREATE POLICY payment_allocations_select ON public.payment_allocations FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_id AND (public.has_permission('fees.view') OR public.is_parent_of(p.student_id) OR public.is_student_self(p.student_id))));
CREATE POLICY payment_allocations_insert ON public.payment_allocations FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('fees.collect'));

CREATE POLICY payment_refunds_select ON public.payment_refunds FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('fees.view'));
CREATE POLICY payment_refunds_manage ON public.payment_refunds FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('fees.refund'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('fees.refund'));

CREATE POLICY expense_categories_select ON public.expense_categories FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('fees.view'));
CREATE POLICY expense_categories_manage ON public.expense_categories FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('fees.view_reports'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('fees.view_reports'));

CREATE POLICY expenses_select ON public.expenses FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('fees.view_reports'));
CREATE POLICY expenses_manage ON public.expenses FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('fees.collect'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('fees.collect'));

-- -----------------------------------------------------------------------------
-- Examinations & Homework Tables
-- -----------------------------------------------------------------------------
CREATE POLICY exam_types_select ON public.exam_types FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY exam_types_manage ON public.exam_types FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('exams.create')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('exams.create'));

CREATE POLICY examinations_select ON public.examinations FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY examinations_manage ON public.examinations FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('exams.create')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('exams.create'));

CREATE POLICY exam_subjects_select ON public.exam_subjects FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY exam_subjects_manage ON public.exam_subjects FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('exams.create')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('exams.create'));

CREATE POLICY exam_schedules_select ON public.exam_schedules FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY exam_schedules_manage ON public.exam_schedules FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('exams.create')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('exams.create'));

CREATE POLICY marks_select ON public.marks FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin() OR public.has_role('principal')
      OR public.has_permission('exams.enter_marks')
      OR (
        (public.is_parent_of(student_id) OR public.is_student_self(student_id))
        AND EXISTS (
          SELECT 1 FROM public.exam_subjects es
          JOIN public.examinations e ON e.id = es.examination_id
          WHERE es.id = marks.exam_subject_id AND e.status = 'published'
        )
      )
    )
  );
CREATE POLICY marks_manage ON public.marks FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('exams.enter_marks') OR public.has_permission('exams.edit_marks')))
  WITH CHECK (school_id = public.current_school_id() AND (public.has_permission('exams.enter_marks') OR public.has_permission('exams.edit_marks')));

CREATE POLICY grading_scales_select ON public.grading_scales FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY grading_scales_manage ON public.grading_scales FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('exams.create')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('exams.create'));

CREATE POLICY report_cards_select ON public.report_cards FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin() OR public.has_role('principal')
      OR ((public.is_parent_of(student_id) OR public.is_student_self(student_id)) AND status = 'published')
    )
  );
CREATE POLICY report_cards_manage ON public.report_cards FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('exams.publish_results'))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('exams.publish_results'));

CREATE POLICY homework_select ON public.homework FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.is_admin() OR public.has_role('principal')
      OR public.is_teacher_for_section(section_id, session_id)
      OR EXISTS (
        SELECT 1 FROM public.student_enrollments se
        WHERE se.section_id = homework.section_id
          AND (public.is_parent_of(se.student_id) OR public.is_student_self(se.student_id))
      )
    )
  );
CREATE POLICY homework_manage ON public.homework FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('homework.manage') AND (public.is_admin() OR teacher_id = public.current_staff_id()))
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('homework.manage'));

CREATE POLICY homework_attachments_select ON public.homework_attachments FOR SELECT TO authenticated USING (true);
CREATE POLICY homework_attachments_manage ON public.homework_attachments FOR ALL TO authenticated USING (public.has_permission('homework.manage')) WITH CHECK (public.has_permission('homework.manage'));

CREATE POLICY homework_submissions_select ON public.homework_submissions FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_role('principal') OR public.is_parent_of(student_id) OR public.is_student_self(student_id) OR public.has_permission('homework.manage')));
CREATE POLICY homework_submissions_insert ON public.homework_submissions FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_school_id() AND (public.is_student_self(student_id) OR public.is_parent_of(student_id)));
CREATE POLICY homework_submissions_update ON public.homework_submissions FOR UPDATE TO authenticated
  USING (school_id = public.current_school_id() AND (public.is_student_self(student_id) OR public.has_permission('homework.manage')));

CREATE POLICY homework_feedback_select ON public.homework_feedback FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.homework_submissions hs WHERE hs.id = submission_id AND (public.is_admin() OR public.has_role('principal') OR public.is_parent_of(hs.student_id) OR public.is_student_self(hs.student_id) OR public.has_permission('homework.manage'))));
CREATE POLICY homework_feedback_manage ON public.homework_feedback FOR ALL TO authenticated
  USING (public.has_permission('homework.manage')) WITH CHECK (public.has_permission('homework.manage'));

CREATE POLICY learning_materials_select ON public.learning_materials FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY learning_materials_manage ON public.learning_materials FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('homework.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('homework.manage'));

-- -----------------------------------------------------------------------------
-- Library, Transport, Communication, Certificates & Inventory
-- -----------------------------------------------------------------------------
CREATE POLICY books_select ON public.books FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY books_manage ON public.books FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('library.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('library.manage'));

CREATE POLICY book_copies_select ON public.book_copies FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY book_copies_manage ON public.book_copies FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('library.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('library.manage'));

CREATE POLICY book_issues_select ON public.book_issues FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (borrower_profile_id = public.current_profile_id() OR public.has_permission('library.manage') OR public.is_admin()));
CREATE POLICY book_issues_manage ON public.book_issues FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('library.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('library.manage'));

CREATE POLICY book_returns_select ON public.book_returns FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('library.manage') OR public.is_admin()));
CREATE POLICY book_returns_manage ON public.book_returns FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('library.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('library.manage'));

CREATE POLICY library_fines_select ON public.library_fines FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (borrower_profile_id = public.current_profile_id() OR public.has_permission('library.manage') OR public.is_admin()));
CREATE POLICY library_fines_manage ON public.library_fines FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('library.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('library.manage'));

CREATE POLICY vehicles_select ON public.vehicles FOR SELECT TO authenticated USING (school_id = public.current_school_id() AND (public.has_permission('transport.view') OR public.has_permission('transport.manage') OR public.is_admin()));
CREATE POLICY vehicles_manage ON public.vehicles FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('transport.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('transport.manage'));

CREATE POLICY drivers_select ON public.drivers FOR SELECT TO authenticated USING (school_id = public.current_school_id() AND (public.has_permission('transport.view') OR public.has_permission('transport.manage') OR public.is_admin()));
CREATE POLICY drivers_manage ON public.drivers FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('transport.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('transport.manage'));

CREATE POLICY transport_routes_select ON public.transport_routes FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY transport_routes_manage ON public.transport_routes FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('transport.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('transport.manage'));

CREATE POLICY route_stops_select ON public.route_stops FOR SELECT TO authenticated USING (true);
CREATE POLICY route_stops_manage ON public.route_stops FOR ALL TO authenticated USING (public.has_permission('transport.manage')) WITH CHECK (public.has_permission('transport.manage'));

CREATE POLICY student_transport_select ON public.student_transport FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_permission('transport.manage') OR public.is_admin() OR public.is_parent_of(student_id) OR public.is_student_self(student_id)));
CREATE POLICY student_transport_manage ON public.student_transport FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('transport.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('transport.manage'));

CREATE POLICY announcements_select ON public.announcements FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (status = 'published' OR public.has_permission('notices.manage')));
CREATE POLICY announcements_manage ON public.announcements FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_permission('notices.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('notices.manage'));

CREATE POLICY announcement_recipients_select ON public.announcement_recipients FOR SELECT TO authenticated
  USING (user_id = public.current_profile_id() OR public.has_permission('notices.manage'));
CREATE POLICY announcement_recipients_update_own ON public.announcement_recipients FOR UPDATE TO authenticated
  USING (user_id = public.current_profile_id()) WITH CHECK (user_id = public.current_profile_id());
CREATE POLICY announcement_recipients_manage ON public.announcement_recipients FOR ALL TO authenticated
  USING (public.has_permission('notices.manage')) WITH CHECK (public.has_permission('notices.manage'));

CREATE POLICY notifications_select_own ON public.notifications FOR SELECT TO authenticated
  USING (user_id = public.current_profile_id() OR public.is_admin());
CREATE POLICY notifications_update_own ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = public.current_profile_id()) WITH CHECK (user_id = public.current_profile_id());
CREATE POLICY notifications_insert ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_school_id() AND public.has_permission('notices.manage'));

CREATE POLICY notification_logs_select ON public.notification_logs FOR SELECT TO authenticated
  USING (public.is_admin() OR public.has_permission('notices.manage'));

CREATE POLICY certificate_templates_select ON public.certificate_templates FOR SELECT TO authenticated USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_role('principal') OR public.has_role('receptionist')));
CREATE POLICY certificate_templates_manage ON public.certificate_templates FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('settings.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('settings.manage'));

CREATE POLICY issued_certificates_select ON public.issued_certificates FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_role('principal') OR public.is_parent_of(student_id) OR public.is_student_self(student_id)));
CREATE POLICY issued_certificates_manage ON public.issued_certificates FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_permission('students.update')))
  WITH CHECK (school_id = public.current_school_id() AND (public.is_admin() OR public.has_permission('students.update')));

CREATE POLICY inventory_categories_select ON public.inventory_categories FOR SELECT TO authenticated USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_permission('inventory.manage')));
CREATE POLICY inventory_categories_manage ON public.inventory_categories FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('inventory.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('inventory.manage'));

CREATE POLICY inventory_items_select ON public.inventory_items FOR SELECT TO authenticated USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_permission('inventory.manage')));
CREATE POLICY inventory_items_manage ON public.inventory_items FOR ALL TO authenticated USING (school_id = public.current_school_id() AND public.has_permission('inventory.manage')) WITH CHECK (school_id = public.current_school_id() AND public.has_permission('inventory.manage'));

CREATE POLICY stock_transactions_select ON public.stock_transactions FOR SELECT TO authenticated USING (school_id = public.current_school_id() AND (public.is_admin() OR public.has_permission('inventory.manage')));
CREATE POLICY stock_transactions_insert ON public.stock_transactions FOR INSERT TO authenticated WITH CHECK (school_id = public.current_school_id() AND public.has_permission('inventory.manage'));

-- document_sequences only manipulated via SECURITY DEFINER next_document_number()
CREATE POLICY document_sequences_select ON public.document_sequences FOR SELECT TO authenticated USING (school_id = public.current_school_id() AND public.is_admin());
