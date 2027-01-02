import { supabase } from './supabase';
import {
  buildWhatsAppUrl,
  formatInvoiceWhatsAppMessage,
  normalizeWhatsAppPhone,
  parseWhatsAppConfig,
} from '@/utils/whatsapp';
import { formatCurrency, formatDate } from '@/utils/format';
import type {
  AcademicSession,
  AccessContext,
  AccountantDashboardData,
  AdminDashboardData,
  AdmissionApplication,
  AdmissionEnquiry,
  AnnouncementItem,
  AuditLogItem,
  BookIssue,
  BookItem,
  ClassItem,
  DepartmentItem,
  DesignationItem,
  Examination,
  ExpenseRecord,
  FeeInvoice,
  HolidayItem,
  HomeworkItem,
  InventoryItem,
  LearningMaterial,
  LeaveApplication,
  NotificationItem,
  ParentDashboardData,
  PaymentRecord,
  PayrollRecord,
  PrincipalDashboardData,
  ReportCard,
  School,
  SchoolSettingItem,
  SectionItem,
  StaffMember,
  Student,
  StudentDashboardData,
  StudentEnrollment,
  SubjectItem,
  TeacherDashboardData,
  TransportRoute,
} from '@/types/database';
import { APP_CONFIG } from '@/constants';

// -----------------------------------------------------------------------------
// Auth & Access Context
// -----------------------------------------------------------------------------
export const authService = {
  async fetchAccessContext(): Promise<AccessContext> {
    const { data, error } = await supabase.rpc('get_my_access_context');
    if (error) throw error;
    return (data as AccessContext) ?? { profile: null, roles: [], permissions: [] };
  },

  async signInWithPassword(email: string, password: string) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },

  async sendEmailOtp(email: string) {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    if (error) throw error;
  },

  async verifyEmailOtp(email: string, token: string) {
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    if (error) throw error;
    return data;
  },

  async resetPassword(email: string) {
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) throw error;
  },

  async verifyRecoveryOtp(email: string, token: string) {
    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: 'recovery',
    });
    if (error) throw error;
    return data;
  },

  async updatePassword(password: string) {
    const { data, error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    return data;
  },

  async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  async registerPushToken(profileId: string, pushToken: string, platform: 'ios' | 'android' | 'web') {
    const { error } = await supabase.from('user_devices').upsert(
      {
        user_id: profileId,
        push_token: pushToken,
        platform,
        is_active: true,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,push_token' }
    );
    if (error) throw error;
  },
};

// -----------------------------------------------------------------------------
// Dashboards (all scoped & aggregated in PostgreSQL RPCs)
// -----------------------------------------------------------------------------
export const dashboardService = {
  async getAdminDashboard(sessionId?: string): Promise<AdminDashboardData> {
    const { data, error } = await supabase.rpc('get_admin_dashboard', {
      p_session_id: sessionId ?? null,
    });
    if (error) throw error;
    return data as AdminDashboardData;
  },

  async getPrincipalDashboard(): Promise<PrincipalDashboardData> {
    const { data, error } = await supabase.rpc('get_principal_dashboard');
    if (error) throw error;
    return data as PrincipalDashboardData;
  },

  async getAccountantDashboard(): Promise<AccountantDashboardData> {
    const { data, error } = await supabase.rpc('get_accountant_dashboard');
    if (error) throw error;
    return data as AccountantDashboardData;
  },

  async getTeacherDashboard(): Promise<TeacherDashboardData> {
    const { data, error } = await supabase.rpc('get_teacher_dashboard');
    if (error) throw error;
    return data as TeacherDashboardData;
  },

  async getParentDashboard(): Promise<ParentDashboardData> {
    const { data, error } = await supabase.rpc('get_parent_dashboard');
    if (error) throw error;
    return data as ParentDashboardData;
  },

  async getStudentDashboard(): Promise<StudentDashboardData> {
    const { data, error } = await supabase.rpc('get_student_dashboard');
    if (error) throw error;
    return data as StudentDashboardData;
  },
};

// -----------------------------------------------------------------------------
// School Admin & Academics
// -----------------------------------------------------------------------------
export const schoolService = {
  async getSchool(): Promise<School | null> {
    const { data, error } = await supabase.from('schools').select('*').limit(1).maybeSingle();
    if (error) throw error;
    return data as School | null;
  },

  async updateSchool(
    schoolId: string,
    payload: {
      name: string;
      code?: string | null;
      affiliation_number?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      postal_code?: string | null;
      phone?: string | null;
      email?: string | null;
      website?: string | null;
      timezone: string;
      currency: string;
      default_locale: string;
    }
  ): Promise<School> {
    const { data, error } = await supabase
      .from('schools')
      .update(payload)
      .eq('id', schoolId)
      .select('*')
      .single();
    if (error) throw error;
    return data as School;
  },

  async getSchoolSettings(schoolId: string): Promise<SchoolSettingItem[]> {
    const { data, error } = await supabase
      .from('school_settings')
      .select('*')
      .eq('school_id', schoolId)
      .order('setting_key', { ascending: true });
    if (error) throw error;
    return (data ?? []) as SchoolSettingItem[];
  },

  async upsertSchoolSettingsBatch(
    schoolId: string,
    items: Array<{ setting_key: string; setting_value: unknown; description?: string }>
  ): Promise<SchoolSettingItem[]> {
    const rows = items.map((item) => ({
      school_id: schoolId,
      setting_key: item.setting_key,
      setting_value: item.setting_value,
      description: item.description ?? null,
    }));
    const { data, error } = await supabase
      .from('school_settings')
      .upsert(rows, { onConflict: 'school_id,setting_key' })
      .select('*');
    if (error) throw error;
    return (data ?? []) as SchoolSettingItem[];
  },

  async getSessions(): Promise<AcademicSession[]> {
    const { data, error } = await supabase
      .from('academic_sessions')
      .select('*')
      .order('start_date', { ascending: false });
    if (error) throw error;
    return (data ?? []) as AcademicSession[];
  },

  async createSession(payload: { school_id: string; name: string; start_date: string; end_date: string }) {
    const { data, error } = await supabase
      .from('academic_sessions')
      .insert({ ...payload, is_active: false })
      .select()
      .single();
    if (error) throw error;
    return data as AcademicSession;
  },

  async updateSession(sessionId: string, payload: { name: string; start_date: string; end_date: string }) {
    const { data, error } = await supabase
      .from('academic_sessions')
      .update(payload)
      .eq('id', sessionId)
      .select()
      .single();
    if (error) throw error;
    return data as AcademicSession;
  },

  async deleteSession(sessionId: string) {
    const { error } = await supabase.from('academic_sessions').delete().eq('id', sessionId);
    if (error) throw error;
  },

  async activateSession(schoolId: string, sessionId: string) {
    // Clear existing active flag first to satisfy partial unique index
    const { error: clearErr } = await supabase
      .from('academic_sessions')
      .update({ is_active: false })
      .eq('school_id', schoolId)
      .eq('is_active', true);
    if (clearErr) throw clearErr;
    const { data, error } = await supabase
      .from('academic_sessions')
      .update({ is_active: true })
      .eq('id', sessionId)
      .select()
      .single();
    if (error) throw error;
    return data as AcademicSession;
  },

  async getClasses(): Promise<ClassItem[]> {
    const { data, error } = await supabase
      .from('classes')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) throw error;
    return (data ?? []) as ClassItem[];
  },

  async createClass(payload: { school_id: string; name: string; code?: string; sort_order: number }) {
    const { data, error } = await supabase.from('classes').insert(payload).select().single();
    if (error) throw error;
    return data as ClassItem;
  },

  async updateClass(classId: string, payload: { name: string; code?: string | null }) {
    const { data, error } = await supabase
      .from('classes')
      .update(payload)
      .eq('id', classId)
      .select()
      .single();
    if (error) throw error;
    return data as ClassItem;
  },

  async deleteClass(classId: string) {
    const { error } = await supabase.from('classes').delete().eq('id', classId);
    if (error) throw error;
  },

  async getSections(classId?: string): Promise<SectionItem[]> {
    let query = supabase
      .from('sections')
      .select('*, classes(name)')
      .order('name', { ascending: true });
    if (classId) query = query.eq('class_id', classId);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []) as SectionItem[];
  },

  async createSection(payload: {
    school_id: string;
    class_id: string;
    name: string;
    room_number?: string;
    capacity?: number;
  }) {
    const { data, error } = await supabase.from('sections').insert(payload).select('*, classes(name)').single();
    if (error) throw error;
    return data as SectionItem;
  },

  async updateSection(
    sectionId: string,
    payload: { class_id?: string; name: string; room_number?: string | null; capacity?: number | null }
  ) {
    const { data, error } = await supabase
      .from('sections')
      .update(payload)
      .eq('id', sectionId)
      .select('*, classes(name)')
      .single();
    if (error) throw error;
    return data as SectionItem;
  },

  async deleteSection(sectionId: string) {
    const { error } = await supabase.from('sections').delete().eq('id', sectionId);
    if (error) throw error;
  },

  async getSubjects(): Promise<SubjectItem[]> {
    const { data, error } = await supabase.from('subjects').select('*').order('name');
    if (error) throw error;
    return (data ?? []) as SubjectItem[];
  },

  async createSubject(payload: { school_id: string; name: string; code: string; is_optional?: boolean }) {
    const { data, error } = await supabase
      .from('subjects')
      .insert({ ...payload, code: payload.code.toUpperCase() })
      .select()
      .single();
    if (error) throw error;
    return data as SubjectItem;
  },

  async updateSubject(subjectId: string, payload: { name: string; code: string }) {
    const { data, error } = await supabase
      .from('subjects')
      .update({ name: payload.name, code: payload.code.toUpperCase() })
      .eq('id', subjectId)
      .select()
      .single();
    if (error) throw error;
    return data as SubjectItem;
  },

  async deleteSubject(subjectId: string) {
    const { error } = await supabase.from('subjects').delete().eq('id', subjectId);
    if (error) throw error;
  },

  async getHolidays(): Promise<HolidayItem[]> {
    const { data, error } = await supabase
      .from('holidays')
      .select('*')
      .order('holiday_date', { ascending: true });
    if (error) throw error;
    return (data ?? []) as HolidayItem[];
  },

  async createHoliday(payload: {
    school_id: string;
    session_id?: string | null;
    title: string;
    holiday_date: string;
    type: HolidayItem['type'];
    description?: string;
  }) {
    const { data, error } = await supabase.from('holidays').insert(payload).select().single();
    if (error) throw error;
    return data as HolidayItem;
  },

  async updateHoliday(
    holidayId: string,
    payload: { title: string; holiday_date: string; type: HolidayItem['type'] }
  ) {
    const { data, error } = await supabase
      .from('holidays')
      .update(payload)
      .eq('id', holidayId)
      .select()
      .single();
    if (error) throw error;
    return data as HolidayItem;
  },

  async deleteHoliday(holidayId: string) {
    const { error } = await supabase.from('holidays').delete().eq('id', holidayId);
    if (error) throw error;
  },
};

// -----------------------------------------------------------------------------
// Admissions & Students
// -----------------------------------------------------------------------------
export const admissionsService = {
  async getEnquiries(status?: string): Promise<AdmissionEnquiry[]> {
    let q = supabase.from('admission_enquiries').select('*').order('created_at', { ascending: false });
    if (status && status !== 'all') q = q.eq('status', status);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as AdmissionEnquiry[];
  },

  async createEnquiry(payload: Partial<AdmissionEnquiry>) {
    const { data, error } = await supabase.from('admission_enquiries').insert(payload).select().single();
    if (error) throw error;
    return data as AdmissionEnquiry;
  },

  async updateEnquiryStatus(enquiryId: string, status: AdmissionEnquiry['status']) {
    const { data, error } = await supabase
      .from('admission_enquiries')
      .update({ status })
      .eq('id', enquiryId)
      .select()
      .single();
    if (error) throw error;
    return data as AdmissionEnquiry;
  },

  async updateEnquiry(enquiryId: string, payload: Partial<AdmissionEnquiry>) {
    const { data, error } = await supabase
      .from('admission_enquiries')
      .update(payload)
      .eq('id', enquiryId)
      .select()
      .single();
    if (error) throw error;
    return data as AdmissionEnquiry;
  },

  async deleteEnquiry(enquiryId: string) {
    const { error } = await supabase.from('admission_enquiries').delete().eq('id', enquiryId);
    if (error) throw error;
  },

  async getApplications(status?: string): Promise<AdmissionApplication[]> {
    let q = supabase
      .from('admission_applications')
      .select('*, classes(name)')
      .order('created_at', { ascending: false });
    if (status && status !== 'all') q = q.eq('status', status);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as AdmissionApplication[];
  },

  async createApplication(payload: {
    school_id: string;
    session_id: string;
    first_name: string;
    last_name: string;
    dob: string;
    gender: AdmissionApplication['gender'];
    class_id: string;
    guardian_name: string;
    guardian_relationship: string;
    guardian_phone: string;
    guardian_email?: string | null;
    previous_school?: string | null;
    address?: string | null;
  }) {
    const { data: appNo, error: seqErr } = await supabase.rpc('next_document_number', {
      p_school_id: payload.school_id,
      p_sequence_key: 'application_number',
      p_default_prefix: 'VG-APP-',
    });
    const application_number = seqErr
      ? `VG-APP-${Date.now().toString().slice(-6)}`
      : String(appNo);
    const { data, error } = await supabase
      .from('admission_applications')
      .insert({ ...payload, application_number, status: 'new' })
      .select('*, classes(name)')
      .single();
    if (error) throw error;
    return data as AdmissionApplication;
  },

  async updateApplicationStatus(
    applicationId: string,
    status: 'under_review' | 'approved' | 'rejected',
    reviewNotes?: string
  ) {
    const { data, error } = await supabase
      .from('admission_applications')
      .update({
        status,
        review_notes: reviewNotes ?? null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', applicationId)
      .select('*, classes(name)')
      .single();
    if (error) throw error;
    return data as AdmissionApplication;
  },

  async updateApplication(
    applicationId: string,
    payload: {
      first_name: string;
      last_name: string;
      dob: string;
      gender: AdmissionApplication['gender'];
      class_id: string;
      guardian_name: string;
      guardian_relationship: string;
      guardian_phone: string;
      guardian_email?: string | null;
      previous_school?: string | null;
      address?: string | null;
    }
  ) {
    const { data, error } = await supabase
      .from('admission_applications')
      .update(payload)
      .eq('id', applicationId)
      .select('*, classes(name)')
      .single();
    if (error) throw error;
    return data as AdmissionApplication;
  },

  async deleteApplication(applicationId: string) {
    const { error } = await supabase.from('admission_applications').delete().eq('id', applicationId);
    if (error) throw error;
  },

  async enrollApplication(applicationId: string, sectionId?: string | null, rollNumber?: string | null) {
    const { data, error } = await supabase.rpc('convert_application_to_student', {
      p_application_id: applicationId,
      p_section_id: sectionId ?? null,
      p_roll_number: rollNumber ?? null,
    });
    if (error) throw error;
    return data as {
      student_id: string;
      guardian_id: string;
      enrollment_id: string;
      admission_number: string;
      roll_number: string;
    };
  },
};

export interface PagedResult<T> {
  items: T[];
  total: number;
  hasMore: boolean;
}

export interface LinkedGuardianRow {
  id: string;
  relationship: string;
  is_primary: boolean;
  guardians: { id: string; full_name: string; phone: string; email: string | null } | null;
}

export interface StudentListItem extends Student {
  student_enrollments?: Array<{
    id: string;
    class_id: string;
    section_id: string | null;
    roll_number: string | null;
    status: string;
    classes?: { name: string } | null;
    sections?: { name: string } | null;
  }>;
}

export const studentsService = {
  async list(search?: string, page = 0): Promise<Student[]> {
    const res = await studentsService.listPaged({ search, page, pageSize: APP_CONFIG.pageSize });
    return res.items;
  },

  async getStatusSummary(): Promise<{
    total: number;
    active: number;
    inactive: number;
    withdrawn: number;
  }> {
    const [totalRes, activeRes, withdrawnRes, inactiveRes] = await Promise.all([
      supabase.from('students').select('id', { count: 'exact', head: true }),
      supabase.from('students').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      supabase.from('students').select('id', { count: 'exact', head: true }).eq('status', 'withdrawn'),
      supabase
        .from('students')
        .select('id', { count: 'exact', head: true })
        .in('status', ['promoted', 'transferred', 'alumni']),
    ]);
    if (totalRes.error) throw totalRes.error;
    if (activeRes.error) throw activeRes.error;
    if (withdrawnRes.error) throw withdrawnRes.error;
    if (inactiveRes.error) throw inactiveRes.error;
    return {
      total: totalRes.count ?? 0,
      active: activeRes.count ?? 0,
      inactive: inactiveRes.count ?? 0,
      withdrawn: withdrawnRes.count ?? 0,
    };
  },

  async listPaged(params: {
    search?: string;
    status?: string;
    statuses?: string[];
    classId?: string;
    classIds?: string[];
    sectionId?: string; // UUID, 'none' for no section, or '' / undefined for all
    sectionIds?: string[]; // UUIDs and/or 'none'
    page?: number;
    pageSize?: number;
  }): Promise<PagedResult<StudentListItem>> {
    const page = params.page ?? 0;
    const pageSize = params.pageSize ?? 20;
    const from = page * pageSize;
    const to = from + pageSize - 1;

    const statusList =
      params.statuses && params.statuses.length > 0
        ? params.statuses
        : params.status && params.status !== 'all'
        ? [params.status]
        : [];
    const classList =
      params.classIds && params.classIds.length > 0
        ? params.classIds
        : params.classId
        ? [params.classId]
        : [];
    const sectionList =
      params.sectionIds && params.sectionIds.length > 0
        ? params.sectionIds
        : params.sectionId
        ? [params.sectionId]
        : [];

    const hasEnrollmentFilter = classList.length > 0 || sectionList.length > 0;
    const embedJoin = hasEnrollmentFilter
      ? 'student_enrollments!inner(id, class_id, section_id, roll_number, status, classes(name), sections(name))'
      : 'student_enrollments(id, class_id, section_id, roll_number, status, classes(name), sections(name))';

    let q = supabase
      .from('students')
      .select(
        `id, school_id, profile_id, admission_number, first_name, last_name, dob, gender, blood_group, phone, email, address, emergency_contact_name, emergency_contact_phone, photo_path, admission_date, status, ${embedJoin}`,
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .range(from, to);

    if (statusList.length === 1) {
      q = q.eq('status', statusList[0]);
    } else if (statusList.length > 1) {
      q = q.in('status', statusList);
    }

    if (classList.length === 1) {
      q = q.eq('student_enrollments.class_id', classList[0]);
    } else if (classList.length > 1) {
      q = q.in('student_enrollments.class_id', classList);
    }

    if (sectionList.length > 0) {
      const includesNone = sectionList.includes('none');
      const realIds = sectionList.filter((id) => id !== 'none');
      if (includesNone && realIds.length === 0) {
        q = q.is('student_enrollments.section_id', null);
      } else if (!includesNone && realIds.length === 1) {
        q = q.eq('student_enrollments.section_id', realIds[0]);
      } else if (!includesNone && realIds.length > 1) {
        q = q.in('student_enrollments.section_id', realIds);
      } else if (includesNone && realIds.length > 0) {
        q = q.or(`section_id.is.null,section_id.in.(${realIds.join(',')})`, {
          foreignTable: 'student_enrollments',
        });
      }
    }

    if (hasEnrollmentFilter) {
      q = q.eq('student_enrollments.status', 'active');
    }
    if (params.search?.trim()) {
      const term = params.search.trim();
      q = q.or(
        `first_name.ilike.%${term}%,last_name.ilike.%${term}%,admission_number.ilike.%${term}%,phone.ilike.%${term}%`
      );
    }

    const { data, count, error } = await q;
    if (error) throw error;
    const items = (data ?? []) as unknown as StudentListItem[];
    const total = count ?? items.length;
    return { items, total, hasMore: from + items.length < total };
  },

  async createStudent(payload: {
    school_id: string;
    profile_id?: string | null;
    first_name: string;
    last_name: string;
    dob: string;
    gender: Student['gender'];
    blood_group?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    emergency_contact_name?: string | null;
    emergency_contact_phone?: string | null;
    session_id?: string | null;
    class_id?: string | null;
    section_id?: string | null;
  }) {
    if (payload.profile_id) {
      await assertStudentRoleProfile(payload.profile_id);
    }

    const { data: admNo, error: seqErr } = await supabase.rpc('next_document_number', {
      p_school_id: payload.school_id,
      p_sequence_key: 'admission_number',
      p_default_prefix: 'VG-ADM-',
    });
    if (seqErr) throw seqErr;

    const { data: student, error } = await supabase
      .from('students')
      .insert({
        school_id: payload.school_id,
        profile_id: payload.profile_id || null,
        admission_number: String(admNo),
        first_name: payload.first_name.trim(),
        last_name: payload.last_name.trim(),
        dob: payload.dob,
        gender: payload.gender,
        blood_group: payload.blood_group || null,
        phone: payload.phone || null,
        email: payload.email || null,
        address: payload.address || null,
        emergency_contact_name: payload.emergency_contact_name || null,
        emergency_contact_phone: payload.emergency_contact_phone || null,
        status: 'active',
      })
      .select('*')
      .single();
    if (error) throw error;

    // Optional initial enrollment with class + section wise auto-generated roll number
    if (payload.session_id && payload.class_id) {
      const { data: rollNo, error: rollErr } = await supabase.rpc('next_student_roll_number', {
        p_school_id: payload.school_id,
        p_session_id: payload.session_id,
        p_class_id: payload.class_id,
        p_section_id: payload.section_id || null,
      });
      if (rollErr) throw rollErr;
      await supabase.from('student_enrollments').insert({
        school_id: payload.school_id,
        student_id: student.id,
        session_id: payload.session_id,
        class_id: payload.class_id,
        section_id: payload.section_id || null,
        roll_number: rollNo ? String(rollNo) : null,
        status: 'active',
      });
    }

    return student as Student;
  },

  async updateStudent(
    studentId: string,
    payload: {
      profile_id?: string | null;
      first_name: string;
      last_name: string;
      dob: string;
      gender: Student['gender'];
      blood_group?: string | null;
      phone?: string | null;
      email?: string | null;
      address?: string | null;
      emergency_contact_name?: string | null;
      emergency_contact_phone?: string | null;
      status: Student['status'];
    }
  ) {
    if (payload.profile_id) {
      await assertStudentRoleProfile(payload.profile_id);
    }

    const { data, error } = await supabase
      .from('students')
      .update({
        ...payload,
        profile_id: payload.profile_id !== undefined ? payload.profile_id || null : undefined,
        first_name: payload.first_name.trim(),
        last_name: payload.last_name.trim(),
        blood_group: payload.blood_group || null,
        phone: payload.phone || null,
        email: payload.email || null,
        address: payload.address || null,
        emergency_contact_name: payload.emergency_contact_name || null,
        emergency_contact_phone: payload.emergency_contact_phone || null,
      })
      .eq('id', studentId)
      .select('*')
      .single();
    if (error) throw error;
    return data as Student;
  },

  async getLinkedProfileIds(): Promise<Array<{ id: string; profile_id: string }>> {
    const { data, error } = await supabase
      .from('students')
      .select('id, profile_id')
      .not('profile_id', 'is', null);
    if (error) throw error;
    return (data ?? []) as Array<{ id: string; profile_id: string }>;
  },

  async setProfileLink(profileId: string, studentId: string | null) {
    if (studentId) {
      await assertStudentRoleProfile(profileId);
    }
    const { error: clearErr } = await supabase
      .from('students')
      .update({ profile_id: null })
      .eq('profile_id', profileId);
    if (clearErr) throw clearErr;
    if (studentId) {
      const { error: linkErr } = await supabase
        .from('students')
        .update({ profile_id: profileId })
        .eq('id', studentId);
      if (linkErr) throw linkErr;
    }
  },

  async archiveOrDeleteStudent(studentId: string): Promise<{ deleted: boolean; archived: boolean }> {
    const { error } = await supabase.from('students').delete().eq('id', studentId);
    if (!error) return { deleted: true, archived: false };
    // Preserve academic/financial history by archiving instead of hard delete
    const { error: archErr } = await supabase
      .from('students')
      .update({ status: 'withdrawn' })
      .eq('id', studentId);
    if (archErr) throw archErr;
    return { deleted: false, archived: true };
  },

  async getGuardians(studentId: string): Promise<LinkedGuardianRow[]> {
    const { data, error } = await supabase
      .from('student_guardians')
      .select('id, relationship, is_primary, guardians(id, full_name, phone, email)')
      .eq('student_id', studentId);
    if (error) throw error;
    return (data ?? []) as unknown as LinkedGuardianRow[];
  },

  async updateEnrollmentSection(enrollmentId: string, sectionId: string | null) {
    const { data: enr, error: fetchErr } = await supabase
      .from('student_enrollments')
      .select('school_id, session_id, class_id, section_id')
      .eq('id', enrollmentId)
      .single();
    if (fetchErr) throw fetchErr;

    const patch: { section_id: string | null; roll_number?: string | null } = {
      section_id: sectionId,
    };

    if ((enr.section_id ?? null) !== (sectionId ?? null)) {
      const { data: newRoll, error: rollErr } = await supabase.rpc('next_student_roll_number', {
        p_school_id: enr.school_id,
        p_session_id: enr.session_id,
        p_class_id: enr.class_id,
        p_section_id: sectionId,
      });
      if (rollErr) throw rollErr;
      patch.roll_number = newRoll ? String(newRoll) : null;
    }

    const { error } = await supabase
      .from('student_enrollments')
      .update(patch)
      .eq('id', enrollmentId);
    if (error) throw error;
  },

  async getById(studentId: string): Promise<Student | null> {
    const { data, error } = await supabase.from('students').select('*').eq('id', studentId).maybeSingle();
    if (error) throw error;
    return data as Student | null;
  },

  async getEnrollments(studentId: string): Promise<StudentEnrollment[]> {
    const { data, error } = await supabase
      .from('student_enrollments')
      .select('*, classes(name), sections(name), academic_sessions(name)')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as StudentEnrollment[];
  },

  async getSectionRoster(sectionId: string, sessionId?: string): Promise<StudentEnrollment[]> {
    let q = supabase
      .from('student_enrollments')
      .select('*, students(id, admission_number, first_name, last_name, gender, status), classes(name), sections(name)')
      .eq('section_id', sectionId)
      .eq('status', 'active')
      .order('roll_number', { ascending: true });
    if (sessionId) q = q.eq('session_id', sessionId);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as StudentEnrollment[];
  },

  async getRoster(classId: string, sectionId?: string | null, sessionId?: string): Promise<StudentEnrollment[]> {
    let q = supabase
      .from('student_enrollments')
      .select('*, students(id, admission_number, first_name, last_name, gender, status), classes(name), sections(name)')
      .eq('class_id', classId)
      .eq('status', 'active')
      .order('roll_number', { ascending: true });
    // Strict class-only vs class+section isolation:
    // - sectionId === undefined => all students in the class (e.g. class-wide exam marks)
    // - sectionId === null      => ONLY students with NO section (section_id IS NULL)
    // - sectionId is string     => ONLY students in that exact section
    if (sectionId === null) {
      q = q.is('section_id', null);
    } else if (sectionId) {
      q = q.eq('section_id', sectionId);
    }
    if (sessionId) q = q.eq('session_id', sessionId);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as StudentEnrollment[];
  },

  async promoteStudents(payload: {
    student_ids: string[];
    from_session_id: string;
    to_session_id: string;
    to_class_id: string;
    to_section_id?: string | null;
  }) {
    const { data, error } = await supabase.rpc('promote_students', {
      p_student_ids: payload.student_ids,
      p_from_session_id: payload.from_session_id,
      p_to_session_id: payload.to_session_id,
      p_to_class_id: payload.to_class_id,
      p_to_section_id: payload.to_section_id ?? null,
    });
    if (error) throw error;
    return data as { promoted_count: number };
  },
};

async function assertStudentRoleProfile(profileId: string) {
  const { data, error } = await supabase
    .from('user_roles')
    .select('roles(name)')
    .eq('user_id', profileId)
    .maybeSingle();
  if (error) throw error;
  const raw = data as { roles?: { name?: string } | Array<{ name?: string }> | null } | null;
  const roleName = Array.isArray(raw?.roles) ? raw?.roles[0]?.name : raw?.roles?.name;
  if (roleName !== 'student') {
    throw new Error('Only user accounts with the Student role can be linked to a student profile.');
  }
}

// -----------------------------------------------------------------------------
// Users, Roles & Explicit Permission Overrides (Admin)
// -----------------------------------------------------------------------------
export interface ManagedUserRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  user_roles: Array<{ role_id: string; roles: { id: string; name: string; display_name: string } | null }>;
}

export interface RoleOption {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
}

export interface PermissionOption {
  id: string;
  code: string;
  module: string;
  description: string | null;
}

export interface UserPermissionOverride {
  id: string;
  user_id: string;
  permission_id: string;
  effect: 'allow' | 'deny';
  reason: string | null;
  permissions: { code: string; module: string } | null;
}

export interface RoleWithPermissions extends RoleOption {
  permission_codes: string[];
  permission_effects: Record<string, 'allow' | 'deny'>;
}

async function unwrapFunctionError(error: unknown, fallback: string): Promise<Error> {
  if (error && typeof error === 'object' && 'context' in error) {
    try {
      const ctx = (error as { context?: { json?: () => Promise<{ error?: string }> } }).context;
      if (ctx?.json) {
        const body = await ctx.json();
        if (body?.error) return new Error(body.error);
      }
    } catch {
      // fall through
    }
  }
  if (error instanceof Error) return error;
  return new Error(fallback);
}

export const usersService = {
  async listUsers(): Promise<ManagedUserRow[]> {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, email, phone, is_active, created_at, user_roles!user_roles_user_id_fkey(role_id, roles(id, name, display_name))')
      .order('full_name', { ascending: true });
    if (error) throw error;
    // After enforcing UNIQUE (user_id) on public.user_roles, PostgREST returns
    // a single object (or null) for the 1:1 embed instead of an array.
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
      const rawRoles = row.user_roles;
      const normalizedRoles = Array.isArray(rawRoles)
        ? rawRoles
        : rawRoles
        ? [rawRoles]
        : [];
      return {
        ...(row as unknown as ManagedUserRow),
        user_roles: normalizedRoles as ManagedUserRow['user_roles'],
      };
    });
  },

  async listRoles(): Promise<RoleOption[]> {
    const { data, error } = await supabase.from('roles').select('id, name, display_name, description').order('name');
    if (error) throw error;
    return (data ?? []) as RoleOption[];
  },

  async listRolesWithPermissions(): Promise<RoleWithPermissions[]> {
    const { data, error } = await supabase
      .from('roles')
      .select('id, name, display_name, description, role_permissions(permission_id, effect, permissions(code))')
      .order('name');
    if (error) throw error;
    return ((data ?? []) as unknown as Array<{
      id: string;
      name: string;
      display_name: string;
      description: string | null;
      role_permissions?: Array<{
        permission_id: string;
        effect: string;
        permissions: { code: string } | Array<{ code: string }> | null;
      }>;
    }>).map((r) => {
      const effects: Record<string, 'allow' | 'deny'> = {};
      for (const rp of r.role_permissions ?? []) {
        if (rp.effect === 'allow' || rp.effect === 'deny') {
          effects[rp.permission_id] = rp.effect;
        }
      }
      return {
        id: r.id,
        name: r.name,
        display_name: r.display_name,
        description: r.description,
        permission_effects: effects,
        permission_codes: (r.role_permissions ?? [])
          .filter((rp) => rp.effect === 'allow' && rp.permissions)
          .flatMap((rp) => (Array.isArray(rp.permissions) ? rp.permissions : [rp.permissions!]))
          .map((p) => p.code)
          .sort(),
      };
    });
  },

  async setRolePermission(payload: {
    role_id: string;
    permission_id: string;
    effect: 'allow' | 'deny';
  }) {
    const { error } = await supabase
      .from('role_permissions')
      .upsert(payload, { onConflict: 'role_id,permission_id' });
    if (error) throw error;
  },

  async clearRolePermission(roleId: string, permissionId: string) {
    const { error } = await supabase
      .from('role_permissions')
      .delete()
      .eq('role_id', roleId)
      .eq('permission_id', permissionId);
    if (error) throw error;
  },

  async setRolePermissionsBulk(
    roleId: string,
    permissionIds: string[],
    effect: 'allow' | 'deny' | 'unset'
  ) {
    if (permissionIds.length === 0) return;
    if (effect === 'unset') {
      const { error } = await supabase
        .from('role_permissions')
        .delete()
        .eq('role_id', roleId)
        .in('permission_id', permissionIds);
      if (error) throw error;
      return;
    }
    const rows = permissionIds.map((permission_id) => ({
      role_id: roleId,
      permission_id,
      effect,
    }));
    const { error } = await supabase
      .from('role_permissions')
      .upsert(rows, { onConflict: 'role_id,permission_id' });
    if (error) throw error;
  },

  async getUserOverrideCounts(): Promise<Record<string, { allow: number; deny: number }>> {
    const { data, error } = await supabase
      .from('user_permissions')
      .select('user_id, effect');
    if (error) throw error;
    const map: Record<string, { allow: number; deny: number }> = {};
    for (const row of (data ?? []) as Array<{ user_id: string; effect: 'allow' | 'deny' }>) {
      const cur = map[row.user_id] ?? { allow: 0, deny: 0 };
      if (row.effect === 'allow') cur.allow += 1;
      else if (row.effect === 'deny') cur.deny += 1;
      map[row.user_id] = cur;
    }
    return map;
  },

  async clearAllUserOverrides(userId: string) {
    const { error } = await supabase
      .from('user_permissions')
      .delete()
      .eq('user_id', userId);
    if (error) throw error;
  },

  async listPermissions(): Promise<PermissionOption[]> {
    const { data, error } = await supabase.from('permissions').select('id, code, module, description').order('module').order('code');
    if (error) throw error;
    return (data ?? []) as PermissionOption[];
  },

  async getUserOverrides(userId: string): Promise<UserPermissionOverride[]> {
    const { data, error } = await supabase
      .from('user_permissions')
      .select('id, user_id, permission_id, effect, reason, permissions(code, module)')
      .eq('user_id', userId);
    if (error) throw error;
    return (data ?? []) as unknown as UserPermissionOverride[];
  },

  async provisionUser(payload: {
    email: string;
    full_name: string;
    password?: string;
    phone?: string;
    role: string;
  }) {
    const { data, error } = await supabase.functions.invoke('create-user', {
      body: { action: 'create', ...payload, roles: [payload.role] },
    });
    if (error) throw await unwrapFunctionError(error, 'Failed to create user.');
    return data as { profile_id: string; auth_user_id: string; role: string; roles: string[] };
  },

  async updateUser(
    profileId: string,
    payload: {
      full_name?: string;
      email?: string;
      phone?: string | null;
      is_active?: boolean;
      password?: string;
      role?: string;
    }
  ) {
    const { data, error } = await supabase.functions.invoke('create-user', {
      body: { action: 'update', profile_id: profileId, ...payload },
    });
    if (error) throw await unwrapFunctionError(error, 'Failed to update user.');
    return data as { updated: boolean; profile_id: string; email_changed?: boolean };
  },

  async deleteUser(profileId: string) {
    const { data, error } = await supabase.functions.invoke('create-user', {
      body: { action: 'delete', profile_id: profileId },
    });
    if (error) throw await unwrapFunctionError(error, 'Failed to delete user.');
    return data as { deleted: boolean; deactivated: boolean; message?: string };
  },

  async setUserRole(userId: string, roleId: string) {
    const { error } = await supabase
      .from('user_roles')
      .upsert({ user_id: userId, role_id: roleId }, { onConflict: 'user_id' });
    if (error) throw error;
  },

  async setUserPermissionOverride(payload: {
    user_id: string;
    permission_id: string;
    effect: 'allow' | 'deny';
    reason?: string;
  }) {
    const { error } = await supabase
      .from('user_permissions')
      .upsert(payload, { onConflict: 'user_id,permission_id' });
    if (error) throw error;
  },

  async clearUserPermissionOverride(userId: string, permissionId: string) {
    const { error } = await supabase
      .from('user_permissions')
      .delete()
      .eq('user_id', userId)
      .eq('permission_id', permissionId);
    if (error) throw error;
  },
};

// -----------------------------------------------------------------------------
// Staff & HR
// -----------------------------------------------------------------------------
export interface TeacherAssignmentRow {
  id: string;
  staff_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  session_id: string;
  staff?: { name: string; employee_code: string } | null;
  classes?: { name: string } | null;
  sections?: { name: string } | null;
  subjects?: { name: string; code: string } | null;
}

export interface AttendanceCorrectionRow {
  id: string;
  attendance_id: string;
  old_status: string;
  new_status: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  student_attendance?: {
    attendance_date: string;
    students?: { first_name: string; last_name: string; admission_number: string } | null;
  } | null;
}

export interface TimetablePeriodRow {
  id: string;
  school_id: string;
  period_number: number;
  label: string;
  start_time: string;
  end_time: string;
  is_break: boolean;
}

export const staffService = {
  async list(): Promise<StaffMember[]> {
    const { data, error } = await supabase
      .from('staff')
      .select('*, departments(name), designations(name)')
      .order('name', { ascending: true });
    if (error) throw error;
    return (data ?? []) as StaffMember[];
  },

  async getDepartments(): Promise<DepartmentItem[]> {
    const { data, error } = await supabase
      .from('departments')
      .select('id, school_id, name, code, description, is_active')
      .order('name');
    if (error) throw error;
    return (data ?? []) as DepartmentItem[];
  },

  async createDepartment(payload: {
    school_id: string;
    name: string;
    code?: string | null;
    description?: string | null;
    is_active?: boolean;
  }): Promise<DepartmentItem> {
    const { data, error } = await supabase
      .from('departments')
      .insert({ ...payload, is_active: payload.is_active ?? true })
      .select('id, school_id, name, code, description, is_active')
      .single();
    if (error) throw error;
    return data as DepartmentItem;
  },

  async updateDepartment(
    id: string,
    payload: { name: string; code?: string | null; description?: string | null; is_active?: boolean }
  ): Promise<DepartmentItem> {
    const { data, error } = await supabase
      .from('departments')
      .update(payload)
      .eq('id', id)
      .select('id, school_id, name, code, description, is_active')
      .single();
    if (error) throw error;
    return data as DepartmentItem;
  },

  async deleteDepartment(id: string) {
    const { error } = await supabase.from('departments').delete().eq('id', id);
    if (error) throw error;
  },

  async getDesignations(): Promise<DesignationItem[]> {
    const { data, error } = await supabase
      .from('designations')
      .select('id, school_id, name, description, is_active')
      .order('name');
    if (error) throw error;
    return (data ?? []) as DesignationItem[];
  },

  async createDesignation(payload: {
    school_id: string;
    name: string;
    description?: string | null;
    is_active?: boolean;
  }): Promise<DesignationItem> {
    const { data, error } = await supabase
      .from('designations')
      .insert({ ...payload, is_active: payload.is_active ?? true })
      .select('id, school_id, name, description, is_active')
      .single();
    if (error) throw error;
    return data as DesignationItem;
  },

  async updateDesignation(
    id: string,
    payload: { name: string; description?: string | null; is_active?: boolean }
  ): Promise<DesignationItem> {
    const { data, error } = await supabase
      .from('designations')
      .update(payload)
      .eq('id', id)
      .select('id, school_id, name, description, is_active')
      .single();
    if (error) throw error;
    return data as DesignationItem;
  },

  async deleteDesignation(id: string) {
    const { error } = await supabase.from('designations').delete().eq('id', id);
    if (error) throw error;
  },

  async createStaff(payload: {
    school_id: string;
    profile_id?: string | null;
    name: string;
    email?: string | null;
    phone?: string | null;
    joining_date: string;
    department_id?: string | null;
    designation_id?: string | null;
    qualification?: string | null;
  }) {
    const { data: empCode, error: seqErr } = await supabase.rpc('next_document_number', {
      p_school_id: payload.school_id,
      p_sequence_key: 'employee_code',
      p_default_prefix: 'VG-EMP-',
    });
    if (seqErr) throw seqErr;
    const { data, error } = await supabase
      .from('staff')
      .insert({ ...payload, employee_code: String(empCode), is_active: true })
      .select('*, departments(name), designations(name)')
      .single();
    if (error) throw error;
    return data as StaffMember;
  },

  async updateStaff(
    staffId: string,
    payload: {
      profile_id?: string | null;
      name: string;
      email?: string | null;
      phone?: string | null;
      joining_date: string;
      department_id?: string | null;
      designation_id?: string | null;
      qualification?: string | null;
      is_active: boolean;
    }
  ) {
    const { data, error } = await supabase
      .from('staff')
      .update(payload)
      .eq('id', staffId)
      .select('*, departments(name), designations(name)')
      .single();
    if (error) throw error;
    return data as StaffMember;
  },

  async setProfileLink(profileId: string, staffId: string | null) {
    const { error: clearErr } = await supabase
      .from('staff')
      .update({ profile_id: null })
      .eq('profile_id', profileId);
    if (clearErr) throw clearErr;
    if (staffId) {
      const { error: linkErr } = await supabase
        .from('staff')
        .update({ profile_id: profileId })
        .eq('id', staffId);
      if (linkErr) throw linkErr;
    }
  },

  async deleteOrDeactivateStaff(staffId: string): Promise<{ deleted: boolean; deactivated: boolean }> {
    const { error } = await supabase.from('staff').delete().eq('id', staffId);
    if (!error) return { deleted: true, deactivated: false };
    const { error: deactErr } = await supabase.from('staff').update({ is_active: false }).eq('id', staffId);
    if (deactErr) throw deactErr;
    return { deleted: false, deactivated: true };
  },

  async getLeaves(): Promise<LeaveApplication[]> {
    const { data, error } = await supabase
      .from('leave_applications')
      .select('*, staff(name, employee_code), leave_types(name)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as LeaveApplication[];
  },

  async getLeaveTypes() {
    const { data, error } = await supabase.from('leave_types').select('id, name, annual_quota, is_paid').order('name');
    if (error) throw error;
    return (data ?? []) as Array<{ id: string; name: string; annual_quota: number; is_paid: boolean }>;
  },

  async createLeave(payload: {
    school_id: string;
    staff_id: string;
    leave_type_id: string;
    from_date: string;
    to_date: string;
    reason: string;
  }) {
    const { data, error } = await supabase
      .from('leave_applications')
      .insert({ ...payload, status: 'pending' })
      .select('*, staff(name, employee_code), leave_types(name)')
      .single();
    if (error) throw error;
    return data as LeaveApplication;
  },

  async updateLeaveStatus(leaveId: string, status: 'approved' | 'rejected', reviewNotes?: string) {
    const { data, error } = await supabase
      .from('leave_applications')
      .update({ status, review_notes: reviewNotes ?? null, reviewed_at: new Date().toISOString() })
      .eq('id', leaveId)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async deleteLeave(leaveId: string) {
    const { error } = await supabase.from('leave_applications').delete().eq('id', leaveId);
    if (error) throw error;
  },

  async getAssignments(): Promise<TeacherAssignmentRow[]> {
    const { data, error } = await supabase
      .from('teacher_assignments')
      .select('id, staff_id, class_id, section_id, subject_id, session_id, staff(name, employee_code), classes(name), sections(name), subjects(name, code)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as unknown as TeacherAssignmentRow[];
  },

  async createAssignment(payload: {
    school_id: string;
    session_id: string;
    staff_id: string;
    class_id: string;
    section_id?: string | null;
    subject_id: string;
  }) {
    const { data, error } = await supabase
      .from('teacher_assignments')
      .insert({ ...payload, section_id: payload.section_id || null })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async updateAssignment(
    assignmentId: string,
    payload: {
      staff_id: string;
      class_id: string;
      section_id?: string | null;
      subject_id: string;
    }
  ) {
    const { data, error } = await supabase
      .from('teacher_assignments')
      .update({ ...payload, section_id: payload.section_id || null })
      .eq('id', assignmentId)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async deleteAssignment(assignmentId: string) {
    const { error } = await supabase.from('teacher_assignments').delete().eq('id', assignmentId);
    if (error) throw error;
  },

  async getPayroll(): Promise<PayrollRecord[]> {
    const { data, error } = await supabase
      .from('payroll_records')
      .select('*, staff(name, employee_code)')
      .order('payroll_month', { ascending: false });
    if (error) throw error;
    return (data ?? []) as PayrollRecord[];
  },

  async createPayroll(payload: {
    school_id: string;
    staff_id: string;
    payroll_month: string;
    gross_salary: number;
    allowances: number;
    deductions: number;
    status: PayrollRecord['status'];
  }) {
    const net_salary = Math.max(payload.gross_salary + payload.allowances - payload.deductions, 0);
    const { data, error } = await supabase
      .from('payroll_records')
      .insert({ ...payload, net_salary, paid_at: payload.status === 'paid' ? new Date().toISOString() : null })
      .select('*, staff(name, employee_code)')
      .single();
    if (error) throw error;
    return data as PayrollRecord;
  },

  async updatePayroll(
    payrollId: string,
    payload: { gross_salary: number; allowances: number; deductions: number; status: PayrollRecord['status'] }
  ) {
    const net_salary = Math.max(payload.gross_salary + payload.allowances - payload.deductions, 0);
    const { data, error } = await supabase
      .from('payroll_records')
      .update({ ...payload, net_salary, paid_at: payload.status === 'paid' ? new Date().toISOString() : null })
      .eq('id', payrollId)
      .select('*, staff(name, employee_code)')
      .single();
    if (error) throw error;
    return data as PayrollRecord;
  },

  async deletePayroll(payrollId: string) {
    const { error } = await supabase.from('payroll_records').delete().eq('id', payrollId);
    if (error) throw error;
  },

  async getAttendance(attendanceDate: string): Promise<StaffAttendanceRow[]> {
    const { data, error } = await supabase
      .from('staff_attendance')
      .select('id, school_id, staff_id, attendance_date, status, check_in, check_out, remarks, staff(name, employee_code)')
      .eq('attendance_date', attendanceDate)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return (data ?? []) as unknown as StaffAttendanceRow[];
  },

  async getAttendanceMonthly(monthStart: string, monthEnd: string): Promise<StaffAttendanceRow[]> {
    const { data, error } = await supabase
      .from('staff_attendance')
      .select('id, school_id, staff_id, attendance_date, status, check_in, check_out, remarks, staff(name, employee_code)')
      .gte('attendance_date', monthStart)
      .lte('attendance_date', monthEnd)
      .order('attendance_date', { ascending: true });
    if (error) throw error;
    return (data ?? []) as unknown as StaffAttendanceRow[];
  },

  async upsertAttendance(
    rows: Array<{
      school_id: string;
      staff_id: string;
      attendance_date: string;
      status: StaffAttendanceStatus;
      check_in?: string | null;
      check_out?: string | null;
      remarks?: string | null;
      marked_by?: string | null;
    }>
  ) {
    if (rows.length === 0) return;
    const { error } = await supabase
      .from('staff_attendance')
      .upsert(rows, { onConflict: 'staff_id,attendance_date' });
    if (error) throw error;
  },

  async deleteAttendance(id: string) {
    const { error } = await supabase.from('staff_attendance').delete().eq('id', id);
    if (error) throw error;
  },

  async getApprovedLeavesForDate(attendanceDate: string): Promise<ApprovedLeaveOnDate[]> {
    const { data, error } = await supabase
      .from('leave_applications')
      .select('id, staff_id, from_date, to_date, reason, leave_types(name)')
      .eq('status', 'approved')
      .lte('from_date', attendanceDate)
      .gte('to_date', attendanceDate);
    if (error) throw error;
    return (data ?? []) as unknown as ApprovedLeaveOnDate[];
  },

  async getMyStaffProfile(profileId: string): Promise<StaffMember | null> {
    const { data, error } = await supabase
      .from('staff')
      .select('*, departments(name), designations(name)')
      .eq('profile_id', profileId)
      .eq('is_active', true)
      .maybeSingle();
    if (error) throw error;
    return (data as StaffMember | null) ?? null;
  },

  async getMyAttendanceMonth(
    staffId: string,
    monthStart: string,
    monthEnd: string
  ): Promise<StaffAttendanceRow[]> {
    const { data, error } = await supabase
      .from('staff_attendance')
      .select('id, school_id, staff_id, attendance_date, status, check_in, check_out, remarks')
      .eq('staff_id', staffId)
      .gte('attendance_date', monthStart)
      .lte('attendance_date', monthEnd)
      .order('attendance_date', { ascending: true });
    if (error) throw error;
    return (data ?? []) as unknown as StaffAttendanceRow[];
  },

  async markSelfAttendance(
    action: 'check_in' | 'check_out',
    remarks?: string
  ): Promise<StaffAttendanceRow> {
    const { data, error } = await supabase.rpc('mark_self_staff_attendance', {
      p_action: action,
      p_remarks: remarks?.trim() || null,
    });
    if (error) {
      const msg = error.message || '';
      if (error.code === 'PGRST202' || msg.includes('mark_self_staff_attendance')) {
        throw new Error(
          'Self attendance is not enabled in the database yet. Please apply migration 0022.'
        );
      }
      throw error;
    }
    return data as StaffAttendanceRow;
  },

  async syncAutoCheckout(): Promise<{
    updated_count: number;
    close_time: string;
    auto_checkout_time: string;
    timezone: string;
  } | null> {
    const { data, error } = await supabase.rpc('sync_my_auto_checkout');
    if (error) {
      // Silently ignore before migration 0023 is applied
      if (
        error.code === 'PGRST202' ||
        (error.message || '').includes('sync_my_auto_checkout')
      ) {
        return null;
      }
      throw error;
    }
    return (data ?? null) as {
      updated_count: number;
      close_time: string;
      auto_checkout_time: string;
      timezone: string;
    } | null;
  },
};

export interface ApprovedLeaveOnDate {
  id: string;
  staff_id: string;
  from_date: string;
  to_date: string;
  reason: string;
  leave_types?: { name: string } | null;
}

export type StaffAttendanceStatus = 'present' | 'absent' | 'late' | 'half_day' | 'leave';

export interface StaffAttendanceRow {
  id: string;
  school_id: string;
  staff_id: string;
  attendance_date: string;
  status: StaffAttendanceStatus;
  check_in: string | null;
  check_out: string | null;
  remarks: string | null;
  staff?: { name: string; employee_code: string | null } | null;
}

// -----------------------------------------------------------------------------
// Attendance & Timetable
// -----------------------------------------------------------------------------
export const attendanceService = {
  async markAttendance(payload: {
    session_id: string;
    class_id: string;
    section_id?: string | null;
    attendance_date: string;
    entries: Array<{ enrollment_id: string; status: string; remarks?: string; base_version?: number }>;
    idempotency_key: string;
  }) {
    const { data, error } = await supabase.rpc('mark_attendance', {
      p_session_id: payload.session_id,
      p_class_id: payload.class_id,
      p_section_id: payload.section_id ?? null,
      p_attendance_date: payload.attendance_date,
      p_entries: payload.entries,
      p_idempotency_key: payload.idempotency_key,
    });
    if (error) throw error;
    return data as {
      attendance_session_id: string;
      status: 'synced' | 'already_synced' | 'partial_conflict';
      saved_count: number;
      conflicts: Array<{
        enrollment_id: string;
        student_id: string;
        server_status: string;
        server_version: number;
        client_status: string;
      }>;
    };
  },

  async getDailySummary(date: string, sectionId?: string) {
    const { data, error } = await supabase.rpc('get_daily_attendance', {
      p_attendance_date: date,
      p_section_id: sectionId ?? null,
    });
    if (error) throw error;
    return data as {
      date: string;
      total: number;
      present: number;
      absent: number;
      late: number;
      half_day: number;
      leave: number;
      percentage: number;
    };
  },

  async getMonthlyReport(
    year: number,
    month: number,
    sectionFilter?: 'all' | 'none' | string,
    studentId?: string,
    classId?: string
  ) {
    const lastDay = new Date(year, month, 0).getDate();
    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const end = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    let q = supabase
      .from('student_attendance')
      .select(
        'id, student_id, attendance_date, status, remarks, students(first_name, last_name, admission_number), student_enrollments!inner(class_id, section_id, classes(name), sections(name))'
      )
      .gte('attendance_date', start)
      .lte('attendance_date', end)
      .order('attendance_date', { ascending: true });

    if (studentId) q = q.eq('student_id', studentId);
    if (classId) q = q.eq('student_enrollments.class_id', classId);
    if (sectionFilter === 'none') {
      q = q.is('student_enrollments.section_id', null);
    } else if (sectionFilter && sectionFilter !== 'all') {
      q = q.eq('student_enrollments.section_id', sectionFilter);
    }

    const { data, error } = await q;
    if (error) {
      // Fallback to RPC if direct join is blocked by permissions; normalize both array & object shapes
      const rpcSectionId =
        sectionFilter && sectionFilter !== 'all' && sectionFilter !== 'none'
          ? sectionFilter
          : null;
      const rpcRes = await supabase.rpc('get_monthly_attendance', {
        p_year: year,
        p_month: month,
        p_section_id: rpcSectionId,
        p_student_id: studentId ?? null,
      });
      if (rpcRes.error) throw error;
      const raw = rpcRes.data;
      const arr = Array.isArray(raw)
        ? raw
        : raw && typeof raw === 'object' && Array.isArray((raw as { records?: unknown[] }).records)
        ? (raw as { records: unknown[] }).records
        : [];
      return {
        year,
        month,
        records: (arr as Array<Record<string, unknown>>).map((r) => ({
          student_id: String(r.student_id ?? ''),
          student_name: String(r.student_name ?? 'Student'),
          admission_number: String(r.admission_number ?? '—'),
          class_label: null as string | null,
          total_days: Number(r.total_days ?? 0),
          present_days: Number(r.present_days ?? 0),
          absent_days: Number(r.absent_days ?? 0),
          late_days: Number(r.late_days ?? 0),
          half_days: Number(r.half_days ?? 0),
          leave_days: Number(r.leave_days ?? 0),
          percentage: Number(r.percentage ?? 0),
        })),
      };
    }

    const byStudent = new Map<
      string,
      {
        student_id: string;
        student_name: string;
        admission_number: string;
        class_label: string | null;
        total_days: number;
        present_days: number;
        absent_days: number;
        late_days: number;
        half_days: number;
        leave_days: number;
        percentage: number;
      }
    >();

    for (const row of (data ?? []) as unknown as Array<{
      student_id: string;
      status: 'present' | 'absent' | 'late' | 'half_day' | 'leave';
      students?: { first_name?: string; last_name?: string; admission_number?: string } | null;
      student_enrollments?: {
        classes?: { name?: string } | null;
        sections?: { name?: string } | null;
      } | null;
    }>) {
      const clsName = row.student_enrollments?.classes?.name ?? null;
      const secName = row.student_enrollments?.sections?.name ?? null;
      const classLabel = clsName ? (secName ? `${clsName} · Sec ${secName}` : `${clsName} (No Section)`) : null;
      const existing = byStudent.get(row.student_id) ?? {
        student_id: row.student_id,
        student_name: `${row.students?.first_name ?? ''} ${row.students?.last_name ?? ''}`.trim() || 'Student',
        admission_number: row.students?.admission_number ?? '—',
        class_label: classLabel,
        total_days: 0,
        present_days: 0,
        absent_days: 0,
        late_days: 0,
        half_days: 0,
        leave_days: 0,
        percentage: 0,
      };
      existing.total_days += 1;
      if (row.status === 'present') existing.present_days += 1;
      else if (row.status === 'absent') existing.absent_days += 1;
      else if (row.status === 'late') existing.late_days += 1;
      else if (row.status === 'half_day') existing.half_days += 1;
      else if (row.status === 'leave') existing.leave_days += 1;
      byStudent.set(row.student_id, existing);
    }

    const records = Array.from(byStudent.values())
      .map((r) => {
        const attended = r.present_days + r.late_days + r.half_days * 0.5;
        return {
          ...r,
          percentage: r.total_days > 0 ? Math.round((attended / r.total_days) * 1000) / 10 : 0,
        };
      })
      .sort((a, b) => a.student_name.localeCompare(b.student_name));

    return { year, month, records };
  },

  async getAttendanceRange(
    enrollmentIds: string[],
    startDate: string,
    endDate: string
  ): Promise<
    Array<{
      id: string;
      enrollment_id: string;
      student_id: string;
      attendance_date: string;
      status: 'present' | 'absent' | 'late' | 'half_day' | 'leave';
      remarks: string | null;
    }>
  > {
    if (enrollmentIds.length === 0) return [];
    const results: Array<{
      id: string;
      enrollment_id: string;
      student_id: string;
      attendance_date: string;
      status: 'present' | 'absent' | 'late' | 'half_day' | 'leave';
      remarks: string | null;
    }> = [];
    const CHUNK = 150;
    for (let i = 0; i < enrollmentIds.length; i += CHUNK) {
      const slice = enrollmentIds.slice(i, i + CHUNK);
      const { data, error } = await supabase
        .from('student_attendance')
        .select('id, enrollment_id, student_id, attendance_date, status, remarks')
        .in('enrollment_id', slice)
        .gte('attendance_date', startDate)
        .lte('attendance_date', endDate)
        .order('attendance_date', { ascending: true });
      if (error) throw error;
      if (data?.length) {
        results.push(
          ...(data as Array<{
            id: string;
            enrollment_id: string;
            student_id: string;
            attendance_date: string;
            status: 'present' | 'absent' | 'late' | 'half_day' | 'leave';
            remarks: string | null;
          }>)
        );
      }
    }
    return results;
  },

  async getStudentMonthlyDates(
    studentId: string,
    year: number,
    month: number
  ): Promise<Array<{ id: string; attendance_date: string; status: 'present' | 'absent' | 'late' | 'half_day' | 'leave'; remarks: string | null }>> {
    const lastDay = new Date(year, month, 0).getDate();
    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const end = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    const { data, error } = await supabase
      .from('student_attendance')
      .select('id, attendance_date, status, remarks')
      .eq('student_id', studentId)
      .gte('attendance_date', start)
      .lte('attendance_date', end)
      .order('attendance_date', { ascending: true });
    if (error) throw error;
    return (data ?? []) as Array<{
      id: string;
      attendance_date: string;
      status: 'present' | 'absent' | 'late' | 'half_day' | 'leave';
      remarks: string | null;
    }>;
  },

  async getCorrections(status?: string): Promise<AttendanceCorrectionRow[]> {
    let q = supabase
      .from('attendance_corrections')
      .select('id, attendance_id, old_status, new_status, reason, status, created_at, student_attendance(attendance_date, students(first_name, last_name, admission_number))')
      .order('created_at', { ascending: false });
    if (status && status !== 'all') q = q.eq('status', status);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as unknown as AttendanceCorrectionRow[];
  },

  async getPendingCorrections() {
    return attendanceService.getCorrections('pending');
  },

  async reviewCorrection(corr: AttendanceCorrectionRow, status: 'approved' | 'rejected') {
    const { error } = await supabase
      .from('attendance_corrections')
      .update({ status, reviewed_at: new Date().toISOString() })
      .eq('id', corr.id);
    if (error) throw error;

    if (status === 'approved') {
      const { error: attErr } = await supabase
        .from('student_attendance')
        .update({ status: corr.new_status })
        .eq('id', corr.attendance_id);
      if (attErr) throw attErr;
    }
  },
};

export interface MyTimetableEntry {
  id: string;
  room_number: string | null;
  class_name: string | null;
  section_name: string | null;
  period: {
    period_number: number;
    label: string;
    start_time: string;
    end_time: string;
    is_break: boolean;
  } | null;
  subject: { name: string; code: string } | null;
  teacher_name: string | null;
}

export const timetableService = {
  async getPeriods(): Promise<TimetablePeriodRow[]> {
    const { data, error } = await supabase
      .from('timetable_periods')
      .select('*')
      .order('period_number', { ascending: true });
    if (error) throw error;
    return (data ?? []) as TimetablePeriodRow[];
  },

  async createPeriod(payload: {
    school_id: string;
    period_number: number;
    label: string;
    start_time: string;
    end_time: string;
    is_break: boolean;
  }) {
    const { data, error } = await supabase.from('timetable_periods').insert(payload).select().single();
    if (error) throw error;
    return data as TimetablePeriodRow;
  },

  async updatePeriod(
    periodId: string,
    payload: { period_number: number; label: string; start_time: string; end_time: string; is_break: boolean }
  ) {
    const { data, error } = await supabase
      .from('timetable_periods')
      .update(payload)
      .eq('id', periodId)
      .select()
      .single();
    if (error) throw error;
    return data as TimetablePeriodRow;
  },

  async deletePeriod(periodId: string) {
    const { error } = await supabase.from('timetable_periods').delete().eq('id', periodId);
    if (error) throw error;
  },

  async getForSection(sectionId: string, dayOfWeek?: number) {
    let q = supabase
      .from('timetables')
      .select('*, timetable_entries(*, timetable_periods(period_number, label, start_time, end_time, is_break), subjects(name, code), staff(name))')
      .eq('section_id', sectionId)
      .order('day_of_week', { ascending: true });
    if (dayOfWeek) q = q.eq('day_of_week', dayOfWeek);
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  },

  async getForClass(classId: string, sectionId?: string | null, dayOfWeek?: number) {
    let q = supabase
      .from('timetables')
      .select('*, timetable_entries(*, timetable_periods(period_number, label, start_time, end_time, is_break), subjects(name, code), staff(name))')
      .eq('class_id', classId)
      .order('day_of_week', { ascending: true });
    q = sectionId ? q.eq('section_id', sectionId) : q.is('section_id', null);
    if (dayOfWeek) q = q.eq('day_of_week', dayOfWeek);
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  },

  async getMyTimetable(payload: {
    profileId: string;
    role: string | null;
    dayOfWeek: number;
    childStudentId?: string | null;
  }): Promise<{
    kind: 'teacher' | 'student' | 'parent' | 'unlinked';
    title: string;
    subtitle: string;
    entries: MyTimetableEntry[];
    children?: Array<{ id: string; name: string; subtitle: string }>;
    selectedChildId?: string | null;
  }> {
    const { profileId, role, dayOfWeek, childStudentId } = payload;

    const loadClassEntries = async (classId: string, sectionId: string | null): Promise<MyTimetableEntry[]> => {
      let q = supabase
        .from('timetables')
        .select(
          'day_of_week, classes(name), sections(name), timetable_entries(id, room_number, timetable_periods(period_number, label, start_time, end_time, is_break), subjects(name, code), staff(name))'
        )
        .eq('class_id', classId)
        .eq('day_of_week', dayOfWeek);
      q = sectionId ? q.eq('section_id', sectionId) : q.is('section_id', null);
      const { data, error } = await q;
      if (error) throw error;

      const out: MyTimetableEntry[] = [];
      for (const tt of (data ?? []) as Array<Record<string, unknown>>) {
        const cls = (tt.classes as { name?: string } | null)?.name ?? null;
        const sec = (tt.sections as { name?: string } | null)?.name ?? null;
        const entries = (tt.timetable_entries ?? []) as Array<{
          id: string;
          room_number: string | null;
          timetable_periods?: { period_number: number; label: string; start_time: string; end_time: string; is_break: boolean } | null;
          subjects?: { name: string; code: string } | null;
          staff?: { name: string } | null;
        }>;
        for (const e of entries) {
          out.push({
            id: e.id,
            room_number: e.room_number,
            class_name: cls,
            section_name: sec,
            period: e.timetable_periods ?? null,
            subject: e.subjects ?? null,
            teacher_name: e.staff?.name ?? null,
          });
        }
      }
      return out.sort((a, b) => (a.period?.period_number ?? 999) - (b.period?.period_number ?? 999));
    };

    // 1. Student view
    if (role === 'student') {
      const { data: student } = await supabase
        .from('students')
        .select('id, first_name, last_name, admission_number')
        .eq('profile_id', profileId)
        .maybeSingle();
      if (!student) {
        return {
          kind: 'unlinked',
          title: 'Account Not Linked',
          subtitle: 'Ask your School Admin to link this login to your Student profile.',
          entries: [],
        };
      }
      const { data: enr } = await supabase
        .from('student_enrollments')
        .select('class_id, section_id, classes(name), sections(name)')
        .eq('student_id', student.id)
        .order('enrolled_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!enr) {
        return {
          kind: 'student',
          title: `${student.first_name} ${student.last_name}`.trim(),
          subtitle: `${student.admission_number} · Not enrolled in a class yet`,
          entries: [],
        };
      }
      const cls = (enr.classes as { name?: string } | null)?.name ?? 'Class';
      const sec = (enr.sections as { name?: string } | null)?.name ?? null;
      const entries = await loadClassEntries(enr.class_id, enr.section_id ?? null);
      return {
        kind: 'student',
        title: `${student.first_name} ${student.last_name}`.trim(),
        subtitle: `${cls}${sec ? ` · Section ${sec}` : ''} (${student.admission_number})`,
        entries,
      };
    }

    // 2. Parent view
    if (role === 'parent') {
      const { data: guardian } = await supabase
        .from('guardians')
        .select('id, full_name')
        .eq('profile_id', profileId)
        .maybeSingle();
      if (!guardian) {
        return {
          kind: 'unlinked',
          title: 'Account Not Linked',
          subtitle: 'Ask your School Admin to link this login to your Guardian profile.',
          entries: [],
        };
      }
      const { data: links } = await supabase
        .from('student_guardians')
        .select('students(id, first_name, last_name, admission_number)')
        .eq('guardian_id', guardian.id);
      const children = ((links ?? []) as unknown as Array<{
        students?:
          | { id: string; first_name: string; last_name: string; admission_number: string }
          | Array<{ id: string; first_name: string; last_name: string; admission_number: string }>
          | null;
      }>)
        .map((l) => (Array.isArray(l.students) ? l.students[0] : l.students))
        .filter((st): st is { id: string; first_name: string; last_name: string; admission_number: string } => Boolean(st))
        .map((st) => ({
          id: st.id,
          name: `${st.first_name} ${st.last_name}`.trim(),
          subtitle: st.admission_number,
        }));
      if (children.length === 0) {
        return {
          kind: 'parent',
          title: guardian.full_name,
          subtitle: 'No children linked yet',
          entries: [],
          children: [],
        };
      }
      const picked = children.find((c) => c.id === childStudentId) ?? children[0];
      const { data: enr } = await supabase
        .from('student_enrollments')
        .select('class_id, section_id, classes(name), sections(name)')
        .eq('student_id', picked.id)
        .order('enrolled_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!enr) {
        return {
          kind: 'parent',
          title: picked.name,
          subtitle: `${picked.subtitle} · No active class enrollment`,
          entries: [],
          children,
          selectedChildId: picked.id,
        };
      }
      const cls = (enr.classes as { name?: string } | null)?.name ?? 'Class';
      const sec = (enr.sections as { name?: string } | null)?.name ?? null;
      const entries = await loadClassEntries(enr.class_id, enr.section_id ?? null);
      return {
        kind: 'parent',
        title: picked.name,
        subtitle: `${cls}${sec ? ` · Section ${sec}` : ''}`,
        entries,
        children,
        selectedChildId: picked.id,
      };
    }

    // 3. Teacher / Staff view (fallback for admin/principal if linked to a staff row)
    const { data: staff } = await supabase
      .from('staff')
      .select('id, name, employee_code')
      .eq('profile_id', profileId)
      .maybeSingle();

    if (!staff) {
      return {
        kind: 'unlinked',
        title: 'Account Not Linked',
        subtitle: 'Ask your School Admin to link this user account to a Staff/Teacher record.',
        entries: [],
      };
    }

    const { data, error } = await supabase
      .from('timetable_entries')
      .select(
        'id, room_number, timetables!inner(day_of_week, classes(name), sections(name)), timetable_periods(period_number, label, start_time, end_time, is_break), subjects(name, code), staff(name)'
      )
      .eq('teacher_id', staff.id)
      .eq('timetables.day_of_week', dayOfWeek);
    if (error) throw error;

    const entries: MyTimetableEntry[] = ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
      const tt = row.timetables as { classes?: { name?: string } | null; sections?: { name?: string } | null } | null;
      return {
        id: String(row.id),
        room_number: (row.room_number as string | null) ?? null,
        class_name: tt?.classes?.name ?? null,
        section_name: tt?.sections?.name ?? null,
        period: (row.timetable_periods as MyTimetableEntry['period']) ?? null,
        subject: (row.subjects as MyTimetableEntry['subject']) ?? null,
        teacher_name: (row.staff as { name?: string } | null)?.name ?? staff.name,
      };
    });
    entries.sort((a, b) => (a.period?.period_number ?? 999) - (b.period?.period_number ?? 999));

    return {
      kind: 'teacher',
      title: staff.name,
      subtitle: `${staff.employee_code} · ${entries.length} period${entries.length === 1 ? '' : 's'} scheduled`,
      entries,
    };
  },

  async checkConflicts(payload: {
    session_id: string;
    day_of_week: number;
    period_id: string;
    teacher_id: string;
    room_number?: string | null;
    exclude_entry_id?: string | null;
  }) {
    const { data, error } = await supabase.rpc('check_timetable_conflicts', {
      p_session_id: payload.session_id,
      p_day_of_week: payload.day_of_week,
      p_period_id: payload.period_id,
      p_teacher_id: payload.teacher_id,
      p_room_number: payload.room_number ?? null,
      p_exclude_entry_id: payload.exclude_entry_id ?? null,
    });
    if (error) throw error;
    return data as { teacher_conflict: boolean; room_conflict: boolean };
  },

  async addEntry(payload: {
    school_id: string;
    session_id: string;
    class_id: string;
    section_id?: string | null;
    day_of_week: number;
    period_id: string;
    subject_id: string;
    teacher_id: string;
    room_number?: string | null;
  }) {
    const normalizedSectionId = payload.section_id || null;
    // Lookup parent timetable row cleanly (supports partial unique indexes when section_id is NULL)
    let findQ = supabase
      .from('timetables')
      .select('id')
      .eq('session_id', payload.session_id)
      .eq('class_id', payload.class_id)
      .eq('day_of_week', payload.day_of_week);
    findQ = normalizedSectionId ? findQ.eq('section_id', normalizedSectionId) : findQ.is('section_id', null);
    const { data: existingTt } = await findQ.maybeSingle();

    let timetableId = existingTt?.id ?? null;
    if (!timetableId) {
      const { data: createdTt, error: ttErr } = await supabase
        .from('timetables')
        .insert({
          school_id: payload.school_id,
          session_id: payload.session_id,
          class_id: payload.class_id,
          section_id: normalizedSectionId,
          day_of_week: payload.day_of_week,
          is_published: true,
          published_at: new Date().toISOString(),
        })
        .select('id')
        .single();
      if (ttErr || !createdTt) throw ttErr ?? new Error('Unable to initialize timetable.');
      timetableId = createdTt.id;
    }

    const { data, error } = await supabase
      .from('timetable_entries')
      .insert({
        school_id: payload.school_id,
        timetable_id: timetableId,
        period_id: payload.period_id,
        subject_id: payload.subject_id,
        teacher_id: payload.teacher_id,
        room_number: payload.room_number || null,
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async updateEntry(
    entryId: string,
    payload: {
      period_id: string;
      subject_id: string;
      teacher_id: string;
      room_number?: string | null;
    }
  ) {
    const { data, error } = await supabase
      .from('timetable_entries')
      .update({
        period_id: payload.period_id,
        subject_id: payload.subject_id,
        teacher_id: payload.teacher_id,
        room_number: payload.room_number || null,
      })
      .eq('id', entryId)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async deleteEntry(entryId: string) {
    const { error } = await supabase.from('timetable_entries').delete().eq('id', entryId);
    if (error) throw error;
  },
};

// -----------------------------------------------------------------------------
// Fees & Finance
// -----------------------------------------------------------------------------
export interface ExamSubjectRow {
  id: string;
  school_id: string;
  examination_id: string;
  class_id: string;
  subject_id: string;
  max_marks: number;
  pass_marks: number;
  classes?: { name: string } | null;
  subjects?: { name: string; code: string } | null;
  examinations?: { name: string; status: string } | null;
}

export interface MarkRow {
  id: string;
  exam_subject_id: string;
  student_id: string;
  obtained_marks: number | null;
  is_absent: boolean;
  remarks: string | null;
  students?: { first_name: string; last_name: string; admission_number: string } | null;
}

export interface HomeworkSubmissionFeedback {
  comments: string;
  marks: number | null;
  created_at: string;
}

export interface HomeworkSubmissionRow {
  id: string;
  homework_id: string;
  student_id: string;
  content: string | null;
  file_path: string | null;
  submitted_at: string;
  status: string;
  students?: { first_name: string; last_name: string; admission_number: string } | null;
  homework_feedback?: HomeworkSubmissionFeedback[] | HomeworkSubmissionFeedback | null;
}

export const feesService = {
  async getFeeCategories() {
    const { data, error } = await supabase
      .from('fee_categories')
      .select('id, name, description, is_recurring, is_active')
      .order('name');
    if (error) throw error;
    return (data ?? []) as Array<{
      id: string;
      name: string;
      description: string | null;
      is_recurring: boolean;
      is_active: boolean;
    }>;
  },

  async createFeeCategory(payload: {
    school_id: string;
    name: string;
    description?: string | null;
    is_recurring?: boolean;
  }) {
    const { data, error } = await supabase
      .from('fee_categories')
      .insert({ ...payload, is_recurring: payload.is_recurring ?? true, is_active: true })
      .select('id, name, description, is_recurring, is_active')
      .single();
    if (error) throw error;
    return data;
  },

  async updateFeeCategory(
    categoryId: string,
    payload: { name: string; description?: string | null; is_recurring: boolean; is_active: boolean }
  ) {
    const { data, error } = await supabase
      .from('fee_categories')
      .update(payload)
      .eq('id', categoryId)
      .select('id, name, description, is_recurring, is_active')
      .single();
    if (error) throw error;
    return data;
  },

  async deleteFeeCategory(categoryId: string) {
    const { error } = await supabase.from('fee_categories').delete().eq('id', categoryId);
    if (error) throw error;
  },

  async getInvoices(status?: string): Promise<FeeInvoice[]> {
    let q = supabase
      .from('fee_invoices')
      .select('*, students(first_name, last_name, admission_number, phone, emergency_contact_phone)')
      .order('due_date', { ascending: true });
    if (status && status !== 'all') q = q.eq('status', status);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as FeeInvoice[];
  },

  async sendInvoiceNotifications(params: {
    student_id: string;
    invoice_id: string;
    invoice_number: string;
    amount: number;
    due_date: string;
    description: string;
    category?: string;
  }): Promise<{
    notifiedProfiles: number;
    whatsappPhone: string | null;
    whatsappMessage: string;
    whatsappUrl: string | null;
    whatsappSent: boolean;
    whatsappError: string | null;
    mode: 'click_to_chat' | 'cloud_api';
  }> {
    const [schoolRes, studentRes, guardiansRes] = await Promise.all([
      supabase.from('schools').select('id, name').limit(1).maybeSingle(),
      supabase
        .from('students')
        .select('id, profile_id, first_name, last_name, phone, emergency_contact_phone')
        .eq('id', params.student_id)
        .maybeSingle(),
      supabase
        .from('student_guardians')
        .select('is_primary, guardians(profile_id, full_name, phone)')
        .eq('student_id', params.student_id),
    ]);

    const schoolName = schoolRes.data?.name ?? 'School';
    const schoolId = schoolRes.data?.id ?? null;

    let waRaw: unknown = null;
    if (schoolId) {
      const { data: cfgRow } = await supabase
        .from('school_settings')
        .select('setting_value')
        .eq('school_id', schoolId)
        .eq('setting_key', 'school.whatsapp')
        .maybeSingle();
      waRaw = cfgRow?.setting_value ?? null;
    }
    const waCfg = parseWhatsAppConfig(waRaw);

    const st = studentRes.data as {
      id: string;
      profile_id: string | null;
      first_name: string;
      last_name: string;
      phone: string | null;
      emergency_contact_phone: string | null;
    } | null;

    const studentName = st ? `${st.first_name ?? ''} ${st.last_name ?? ''}`.trim() : 'Student';
    const guardianLinks = (guardiansRes.data ?? []) as unknown as Array<{
      is_primary: boolean;
      guardians?: { profile_id: string | null; full_name: string | null; phone: string | null } | null;
    }>;

    // Sort primary guardian first
    const sortedGuardians = [...guardianLinks].sort(
      (a, b) => Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary))
    );

    const recipientSet = new Set<string>();
    if (st?.profile_id) recipientSet.add(st.profile_id);
    for (const g of sortedGuardians) {
      if (g.guardians?.profile_id) recipientSet.add(g.guardians.profile_id);
    }
    const recipientProfileIds = Array.from(recipientSet);

    // Best phone: primary guardian -> any guardian -> student phone -> emergency phone
    const rawPhone =
      sortedGuardians.find((g) => g.guardians?.phone)?.guardians?.phone ??
      st?.phone ??
      st?.emergency_contact_phone ??
      null;
    const whatsappPhone = normalizeWhatsAppPhone(rawPhone, waCfg.country_code);

    const categoryLabel = params.category?.trim() || params.description || 'School Fee';
    const formattedAmount = formatCurrency(params.amount);
    const formattedDue = formatDate(params.due_date);
    const title = `New Fee Invoice: ${params.invoice_number}`;
    const shortMsg = `${studentName}, invoice ${params.invoice_number} for ${formattedAmount} (${categoryLabel}) is due on ${formattedDue}.`;
    const whatsappMessage = formatInvoiceWhatsAppMessage(waCfg.invoice_template, {
      school_name: schoolName,
      student_name: studentName,
      invoice_number: params.invoice_number,
      amount: formattedAmount,
      due_date: formattedDue,
      description: params.description,
      category: categoryLabel,
    });
    const whatsappUrl =
      waCfg.enabled && whatsappPhone ? buildWhatsAppUrl(whatsappPhone, whatsappMessage) : null;

    let notifiedProfiles = 0;
    let whatsappSent = false;
    let whatsappError: string | null = null;

    const channels: string[] = ['in_app', 'push'];
    if (waCfg.enabled && waCfg.mode === 'cloud_api' && whatsappPhone) {
      channels.push('whatsapp');
    }

    if (recipientProfileIds.length > 0 || channels.includes('whatsapp')) {
      const { data: fnData, error: fnErr } = await supabase.functions.invoke('send-notification', {
        body: {
          recipient_profile_ids: recipientProfileIds,
          title,
          message: shortMsg,
          category: 'fees',
          channels,
          whatsapp_phone: whatsappPhone,
          whatsapp_message: whatsappMessage,
          whatsapp_template_params: [
            studentName,
            params.invoice_number,
            formattedAmount,
            categoryLabel,
            schoolName,
            formattedDue,
          ],
          data: {
            invoice_id: params.invoice_id,
            invoice_number: params.invoice_number,
            student_id: params.student_id,
          },
        },
      });

      if (fnErr) {
        whatsappError = fnErr.message || 'Notification dispatch skipped.';
      } else if (fnData && typeof fnData === 'object') {
        const res = fnData as {
          persisted?: number;
          whatsapp_sent?: boolean;
          whatsapp_error?: string | null;
        };
        notifiedProfiles = Number(res.persisted ?? 0);
        whatsappSent = Boolean(res.whatsapp_sent);
        whatsappError = res.whatsapp_error ?? null;
      }
    }

    return {
      notifiedProfiles,
      whatsappPhone,
      whatsappMessage,
      whatsappUrl,
      whatsappSent,
      whatsappError,
      mode: waCfg.mode,
    };
  },

  async generateInvoice(payload: {
    student_id: string;
    session_id: string;
    due_date: string;
    items: Array<{ category_id?: string | null; description: string; amount: number }>;
    discount_amount?: number;
    late_fee_amount?: number;
    notes?: string | null;
  }) {
    const { data, error } = await supabase.rpc('generate_invoice', {
      p_student_id: payload.student_id,
      p_session_id: payload.session_id,
      p_due_date: payload.due_date,
      p_items: payload.items,
      p_discount_amount: payload.discount_amount ?? 0,
      p_late_fee_amount: payload.late_fee_amount ?? 0,
      p_notes: payload.notes ?? null,
    });
    if (error) throw error;
    return data as { invoice_id: string; invoice_number: string; total_amount: number };
  },

  async getPayments(): Promise<PaymentRecord[]> {
    const { data, error } = await supabase
      .from('payments')
      .select('*, students(first_name, last_name, admission_number)')
      .order('paid_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as PaymentRecord[];
  },

  async getDues(studentId?: string) {
    const { data, error } = await supabase.rpc('get_fee_dues', {
      p_student_id: studentId ?? null,
    });
    if (error) throw error;
    return (data ?? []) as Array<{
      student_id: string;
      admission_number: string;
      student_name: string;
      open_invoices: number;
      total_due: number;
      earliest_due_date: string;
      has_overdue: boolean;
    }>;
  },

  async collectFee(payload: {
    student_id: string;
    amount: number;
    payment_method: 'cash' | 'bank_transfer' | 'cheque' | 'upi';
    allocations: Array<{ invoice_id: string; amount: number }>;
    transaction_reference?: string;
    idempotency_key: string;
    notes?: string;
  }) {
    const { data, error } = await supabase.rpc('collect_fee', {
      p_student_id: payload.student_id,
      p_amount: payload.amount,
      p_payment_method: payload.payment_method,
      p_allocations: payload.allocations,
      p_transaction_reference: payload.transaction_reference ?? null,
      p_idempotency_key: payload.idempotency_key,
      p_notes: payload.notes ?? null,
    });
    if (error) throw error;
    return data as { payment_id?: string; receipt_number?: string; amount?: number };
  },

  async refundPayment(paymentId: string, amount: number, reason: string, refundReference?: string) {
    const { data, error } = await supabase.rpc('refund_payment', {
      p_payment_id: paymentId,
      p_amount: amount,
      p_reason: reason,
      p_refund_reference: refundReference ?? null,
    });
    if (error) throw error;
    return data;
  },

  async getReceipt(paymentId: string) {
    const { data, error } = await supabase.rpc('get_payment_receipt', { p_payment_id: paymentId });
    if (error) throw error;
    return data as {
      receipt_number?: string;
      amount?: number;
      payment_method?: string;
      paid_at?: string;
      status?: string;
      student_name?: string;
      admission_number?: string;
      transaction_reference?: string | null;
      notes?: string | null;
      allocations?: Array<{ invoice_number?: string; allocated_amount?: number; amount?: number }>;
    };
  },

  async getExpenseCategories() {
    const { data, error } = await supabase.from('expense_categories').select('id, name').order('name');
    if (error) throw error;
    return (data ?? []) as Array<{ id: string; name: string }>;
  },

  async getExpenses(): Promise<ExpenseRecord[]> {
    const { data, error } = await supabase
      .from('expenses')
      .select('*, expense_categories(name)')
      .order('expense_date', { ascending: false });
    if (error) throw error;
    return (data ?? []) as ExpenseRecord[];
  },

  async createExpense(payload: {
    school_id: string;
    category_id: string;
    title: string;
    amount: number;
    expense_date: string;
    payment_method: 'cash' | 'bank_transfer' | 'cheque' | 'upi';
    vendor_name?: string | null;
    notes?: string | null;
  }) {
    const { data, error } = await supabase
      .from('expenses')
      .insert(payload)
      .select('*, expense_categories(name)')
      .single();
    if (error) throw error;
    return data as ExpenseRecord;
  },

  async updateExpense(
    expenseId: string,
    payload: {
      category_id: string;
      title: string;
      amount: number;
      expense_date: string;
      payment_method: 'cash' | 'bank_transfer' | 'cheque' | 'upi';
      vendor_name?: string | null;
      notes?: string | null;
    }
  ) {
    const { data, error } = await supabase
      .from('expenses')
      .update(payload)
      .eq('id', expenseId)
      .select('*, expense_categories(name)')
      .single();
    if (error) throw error;
    return data as ExpenseRecord;
  },

  async deleteExpense(expenseId: string) {
    const { error } = await supabase.from('expenses').delete().eq('id', expenseId);
    if (error) throw error;
  },
};

// -----------------------------------------------------------------------------
// Examinations & Homework
// -----------------------------------------------------------------------------
export const examsService = {
  async getExamTypes() {
    const { data, error } = await supabase.from('exam_types').select('id, name, weightage').order('name');
    if (error) throw error;
    return (data ?? []) as Array<{ id: string; name: string; weightage: number }>;
  },

  async list(): Promise<Examination[]> {
    const { data, error } = await supabase
      .from('examinations')
      .select('*, exam_types(name)')
      .order('start_date', { ascending: false });
    if (error) throw error;
    return (data ?? []) as Examination[];
  },

  async createExam(payload: {
    school_id: string;
    session_id: string;
    exam_type_id?: string | null;
    name: string;
    start_date: string;
    end_date: string;
  }) {
    const { data, error } = await supabase
      .from('examinations')
      .insert({ ...payload, status: 'scheduled' })
      .select('*, exam_types(name)')
      .single();
    if (error) throw error;
    return data as Examination;
  },

  async updateExam(
    examId: string,
    payload: { exam_type_id?: string | null; name: string; start_date: string; end_date: string }
  ) {
    const { data, error } = await supabase
      .from('examinations')
      .update(payload)
      .eq('id', examId)
      .select('*, exam_types(name)')
      .single();
    if (error) throw error;
    return data as Examination;
  },

  async deleteExam(examId: string) {
    const { error } = await supabase.from('examinations').delete().eq('id', examId);
    if (error) throw error;
  },

  async getExamSubjects(examinationId?: string): Promise<ExamSubjectRow[]> {
    let q = supabase
      .from('exam_subjects')
      .select('*, classes(name), subjects(name, code), examinations(name, status)')
      .order('created_at', { ascending: false });
    if (examinationId) q = q.eq('examination_id', examinationId);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as unknown as ExamSubjectRow[];
  },

  async createExamSubject(payload: {
    school_id: string;
    examination_id: string;
    class_id: string;
    subject_id: string;
    max_marks: number;
    pass_marks: number;
  }) {
    const { data, error } = await supabase
      .from('exam_subjects')
      .insert(payload)
      .select('*, classes(name), subjects(name, code), examinations(name, status)')
      .single();
    if (error) throw error;
    return data as unknown as ExamSubjectRow;
  },

  async deleteExamSubject(examSubjectId: string) {
    const { error } = await supabase.from('exam_subjects').delete().eq('id', examSubjectId);
    if (error) throw error;
  },

  async getMarks(examSubjectId: string): Promise<MarkRow[]> {
    const { data, error } = await supabase
      .from('marks')
      .select('id, exam_subject_id, student_id, obtained_marks, is_absent, remarks, students(first_name, last_name, admission_number)')
      .eq('exam_subject_id', examSubjectId);
    if (error) throw error;
    return (data ?? []) as unknown as MarkRow[];
  },

  async saveMarks(
    examSubjectId: string,
    entries: Array<{ student_id: string; obtained_marks?: number | string | null; is_absent?: boolean; remarks?: string }>
  ) {
    const { data, error } = await supabase.rpc('save_marks', {
      p_exam_subject_id: examSubjectId,
      p_entries: entries,
    });
    if (error) throw error;
    return data as { saved_count: number };
  },

  async getReportCards(studentId?: string): Promise<ReportCard[]> {
    let q = supabase
      .from('report_cards')
      .select('*, examinations(name), students(first_name, last_name, admission_number)')
      .order('created_at', { ascending: false });
    if (studentId) q = q.eq('student_id', studentId);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as ReportCard[];
  },

  async generateReportCard(examinationId: string, studentId: string) {
    const { data, error } = await supabase.rpc('generate_report_card', {
      p_examination_id: examinationId,
      p_student_id: studentId,
    });
    if (error) throw error;
    return data;
  },

  async publishResults(examinationId: string) {
    const { data, error } = await supabase.rpc('publish_results', {
      p_examination_id: examinationId,
    });
    if (error) throw error;
    return data;
  },
};

export const homeworkService = {
  async list(sectionId?: string | null): Promise<HomeworkItem[]> {
    let q = supabase
      .from('homework')
      .select('*, classes(name), sections(name), subjects(name), staff(name), homework_submissions(count)')
      .order('due_date', { ascending: true });
    if (sectionId === null) {
      q = q.is('section_id', null);
    } else if (sectionId) {
      q = q.eq('section_id', sectionId);
    }
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map((row) => {
      const raw = row as HomeworkItem & { homework_submissions?: Array<{ count?: number }> | null };
      const count = Array.isArray(raw.homework_submissions)
        ? Number(raw.homework_submissions[0]?.count ?? 0)
        : 0;
      const { homework_submissions: _ignored, ...rest } = raw;
      return { ...rest, submission_count: Number.isFinite(count) ? count : 0 };
    }) as HomeworkItem[];
  },

  async createHomework(payload: {
    school_id: string;
    session_id?: string | null;
    teacher_id: string;
    class_id: string;
    section_id?: string | null;
    subject_id: string;
    title: string;
    description: string;
    issue_date: string;
    due_date: string;
    max_marks?: number | null;
  }) {
    const { data, error } = await supabase
      .from('homework')
      .insert({ ...payload, section_id: payload.section_id || null, allow_submission: true })
      .select('*, classes(name), sections(name), subjects(name), staff(name)')
      .single();
    if (error) throw error;
    return data as HomeworkItem;
  },

  async updateHomework(
    homeworkId: string,
    payload: {
      teacher_id: string;
      class_id: string;
      section_id?: string | null;
      subject_id: string;
      title: string;
      description: string;
      due_date: string;
      max_marks?: number | null;
    }
  ) {
    const { data, error } = await supabase
      .from('homework')
      .update({ ...payload, section_id: payload.section_id || null })
      .eq('id', homeworkId)
      .select('*, classes(name), sections(name), subjects(name), staff(name)')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      throw new Error(
        'Could not update this homework. Make sure your account is linked to the assigned teacher (or ask an Admin to update it).'
      );
    }
    return data as HomeworkItem;
  },

  async deleteHomework(homeworkId: string) {
    const { error } = await supabase.from('homework').delete().eq('id', homeworkId);
    if (error) throw error;
  },

  async getSubmissions(homeworkId: string): Promise<HomeworkSubmissionRow[]> {
    const { data, error } = await supabase
      .from('homework_submissions')
      .select('id, homework_id, student_id, content, file_path, submitted_at, status, students(first_name, last_name, admission_number), homework_feedback(comments, marks, created_at)')
      .eq('homework_id', homeworkId)
      .order('submitted_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as unknown as HomeworkSubmissionRow[];
  },

  async getMySubmissions(studentId: string): Promise<HomeworkSubmissionRow[]> {
    const { data, error } = await supabase
      .from('homework_submissions')
      .select('id, homework_id, student_id, content, file_path, submitted_at, status, homework_feedback(comments, marks, created_at)')
      .eq('student_id', studentId)
      .order('submitted_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as unknown as HomeworkSubmissionRow[];
  },

  async submitHomework(payload: {
    school_id: string;
    homework_id: string;
    student_id: string;
    content: string | null;
    file_path?: string | null;
    is_late?: boolean;
  }): Promise<HomeworkSubmissionRow> {
    const { data, error } = await supabase
      .from('homework_submissions')
      .upsert(
        {
          school_id: payload.school_id,
          homework_id: payload.homework_id,
          student_id: payload.student_id,
          content: payload.content,
          file_path: payload.file_path ?? null,
          submitted_at: new Date().toISOString(),
          status: payload.is_late ? 'late' : 'submitted',
        },
        { onConflict: 'homework_id,student_id' }
      )
      .select('id, homework_id, student_id, content, file_path, submitted_at, status, homework_feedback(comments, marks, created_at)')
      .single();
    if (error) throw error;
    return data as unknown as HomeworkSubmissionRow;
  },

  async getMaterials(): Promise<LearningMaterial[]> {
    const { data, error } = await supabase
      .from('learning_materials')
      .select('*, classes(name), subjects(name)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as LearningMaterial[];
  },

  async createMaterial(payload: {
    school_id: string;
    class_id: string;
    subject_id: string;
    title: string;
    description?: string | null;
    material_type: 'document' | 'video_link' | 'notes' | 'worksheet';
    external_url?: string | null;
  }) {
    const { data, error } = await supabase
      .from('learning_materials')
      .insert(payload)
      .select('*, classes(name), subjects(name)')
      .single();
    if (error) throw error;
    return data as LearningMaterial;
  },

  async updateMaterial(
    materialId: string,
    payload: {
      class_id: string;
      subject_id: string;
      title: string;
      description?: string | null;
      material_type: 'document' | 'video_link' | 'notes' | 'worksheet';
      external_url?: string | null;
    }
  ) {
    const { data, error } = await supabase
      .from('learning_materials')
      .update(payload)
      .eq('id', materialId)
      .select('*, classes(name), subjects(name)')
      .single();
    if (error) throw error;
    return data as LearningMaterial;
  },

  async deleteMaterial(materialId: string) {
    const { error } = await supabase.from('learning_materials').delete().eq('id', materialId);
    if (error) throw error;
  },
};

// -----------------------------------------------------------------------------
// Library, Transport, Communication, Inventory & Audit
// -----------------------------------------------------------------------------
export interface AvailableBookCopy {
  id: string;
  book_id: string;
  accession_number: string;
  status: string;
  books?: { title: string; author: string } | null;
}

export interface VehicleRow {
  id: string;
  school_id: string;
  vehicle_number: string;
  vehicle_type: string;
  capacity: number;
  is_active: boolean;
}

export interface DriverRow {
  id: string;
  school_id: string;
  full_name: string;
  phone: string;
  license_number: string;
  is_active: boolean;
}

export interface StudentTransportRow {
  id: string;
  student_id: string;
  session_id: string;
  route_id: string;
  is_active: boolean;
  students?: { first_name: string; last_name: string; admission_number: string } | null;
  transport_routes?: { name: string; monthly_fee: number } | null;
}

export interface CertificateTemplateRow {
  id: string;
  school_id: string;
  name: string;
  certificate_type: 'bonafide' | 'transfer' | 'character' | 'completion' | 'custom';
  template_body: string;
  is_active: boolean;
}

export interface IssuedCertificateRow {
  id: string;
  certificate_number: string;
  issued_date: string;
  template_id: string;
  student_id: string;
  file_path?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string;
  certificate_templates?: {
    name: string;
    certificate_type: string;
    template_body?: string;
  } | null;
  students?: {
    first_name: string;
    last_name: string;
    admission_number: string;
    dob?: string | null;
    gender?: string | null;
    emergency_contact_name?: string | null;
  } | null;
}

export interface CertificateStudentContext {
  className?: string;
  sectionName?: string;
  rollNumber?: string;
  sessionName?: string;
  guardianName?: string;
  dob?: string;
  admissionNumber?: string;
  studentName?: string;
}

export interface StockTransactionRow {
  id: string;
  item_id: string;
  transaction_type: 'stock_in' | 'stock_out' | 'adjustment';
  quantity: number;
  notes: string | null;
  created_at: string;
  inventory_items?: { name: string; unit: string } | null;
}

export const libraryService = {
  async getBooks(search?: string): Promise<BookItem[]> {
    let q = supabase.from('books').select('*').order('title');
    if (search?.trim()) {
      const term = search.trim();
      q = q.or(`title.ilike.%${term}%,author.ilike.%${term}%,isbn.ilike.%${term}%`);
    }
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as BookItem[];
  },

  async createBook(payload: {
    school_id: string;
    title: string;
    author: string;
    isbn?: string | null;
    category?: string | null;
    shelf_location?: string | null;
    copies: number;
  }) {
    const copiesCount = Math.max(Math.floor(payload.copies || 1), 1);
    const { data: book, error } = await supabase
      .from('books')
      .insert({
        school_id: payload.school_id,
        title: payload.title.trim(),
        author: payload.author.trim(),
        isbn: payload.isbn || null,
        category: payload.category || null,
        shelf_location: payload.shelf_location || null,
        total_copies: copiesCount,
        available_copies: copiesCount,
      })
      .select()
      .single();
    if (error) throw error;

    // Auto-create physical book copies with unique accession numbers
    const suffix = Date.now().toString().slice(-5);
    const copiesRows = Array.from({ length: copiesCount }, (_, idx) => ({
      school_id: payload.school_id,
      book_id: book.id,
      accession_number: `ACC-${suffix}-${idx + 1}`,
      status: 'available',
    }));
    const { error: cpErr } = await supabase.from('book_copies').insert(copiesRows);
    if (cpErr) throw cpErr;
    return book as BookItem;
  },

  async updateBook(
    bookId: string,
    payload: {
      title: string;
      author: string;
      isbn?: string | null;
      category?: string | null;
      shelf_location?: string | null;
    }
  ) {
    const { data, error } = await supabase
      .from('books')
      .update(payload)
      .eq('id', bookId)
      .select()
      .single();
    if (error) throw error;
    return data as BookItem;
  },

  async deleteBook(bookId: string) {
    const { error } = await supabase.from('books').delete().eq('id', bookId);
    if (error) throw error;
  },

  async getAvailableCopies(): Promise<AvailableBookCopy[]> {
    const { data, error } = await supabase
      .from('book_copies')
      .select('id, book_id, accession_number, status, books(title, author)')
      .eq('status', 'available')
      .order('accession_number');
    if (error) throw error;
    return (data ?? []) as unknown as AvailableBookCopy[];
  },

  async getIssues(): Promise<BookIssue[]> {
    const { data, error } = await supabase
      .from('book_issues')
      .select('*, book_copies(accession_number, books(title)), profiles!book_issues_borrower_profile_id_fkey(full_name)')
      .order('issue_date', { ascending: false });
    if (error) throw error;
    return (data ?? []) as BookIssue[];
  },

  async issueBook(bookCopyId: string, borrowerProfileId: string, dueDate: string) {
    const { data, error } = await supabase.rpc('issue_book', {
      p_book_copy_id: bookCopyId,
      p_borrower_profile_id: borrowerProfileId,
      p_due_date: dueDate,
    });
    if (error) throw error;
    return data;
  },

  async returnBook(issueId: string, finePerDay = 5) {
    const { data, error } = await supabase.rpc('return_book', {
      p_issue_id: issueId,
      p_fine_per_day: finePerDay,
    });
    if (error) throw error;
    return data;
  },
};

export const transportService = {
  async getRoutes(): Promise<TransportRoute[]> {
    const { data, error } = await supabase
      .from('transport_routes')
      .select('*, vehicles(vehicle_number, capacity), drivers(full_name, phone)')
      .order('name');
    if (error) throw error;
    return (data ?? []) as TransportRoute[];
  },

  async createRoute(payload: {
    school_id: string;
    name: string;
    vehicle_id?: string | null;
    driver_id?: string | null;
    monthly_fee: number;
  }) {
    const { data, error } = await supabase
      .from('transport_routes')
      .insert({ ...payload, is_active: true })
      .select('*, vehicles(vehicle_number, capacity), drivers(full_name, phone)')
      .single();
    if (error) throw error;
    return data as TransportRoute;
  },

  async updateRoute(
    routeId: string,
    payload: { name: string; vehicle_id?: string | null; driver_id?: string | null; monthly_fee: number }
  ) {
    const { data, error } = await supabase
      .from('transport_routes')
      .update(payload)
      .eq('id', routeId)
      .select('*, vehicles(vehicle_number, capacity), drivers(full_name, phone)')
      .single();
    if (error) throw error;
    return data as TransportRoute;
  },

  async deleteRoute(routeId: string) {
    const { error } = await supabase.from('transport_routes').delete().eq('id', routeId);
    if (error) throw error;
  },

  async getVehicles(): Promise<VehicleRow[]> {
    const { data, error } = await supabase.from('vehicles').select('*').order('vehicle_number');
    if (error) throw error;
    return (data ?? []) as VehicleRow[];
  },

  async createVehicle(payload: {
    school_id: string;
    vehicle_number: string;
    vehicle_type: string;
    capacity: number;
  }) {
    const { data, error } = await supabase.from('vehicles').insert({ ...payload, is_active: true }).select().single();
    if (error) throw error;
    return data as VehicleRow;
  },

  async deleteVehicle(vehicleId: string) {
    const { error } = await supabase.from('vehicles').delete().eq('id', vehicleId);
    if (error) throw error;
  },

  async getDrivers(): Promise<DriverRow[]> {
    const { data, error } = await supabase.from('drivers').select('*').order('full_name');
    if (error) throw error;
    return (data ?? []) as DriverRow[];
  },

  async createDriver(payload: {
    school_id: string;
    full_name: string;
    phone: string;
    license_number: string;
  }) {
    const { data, error } = await supabase.from('drivers').insert({ ...payload, is_active: true }).select().single();
    if (error) throw error;
    return data as DriverRow;
  },

  async deleteDriver(driverId: string) {
    const { error } = await supabase.from('drivers').delete().eq('id', driverId);
    if (error) throw error;
  },

  async getStudentAssignments(): Promise<StudentTransportRow[]> {
    const { data, error } = await supabase
      .from('student_transport')
      .select('id, student_id, session_id, route_id, is_active, students(first_name, last_name, admission_number), transport_routes(name, monthly_fee)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as unknown as StudentTransportRow[];
  },

  async assignStudent(payload: { school_id: string; session_id: string; student_id: string; route_id: string }) {
    const { data, error } = await supabase
      .from('student_transport')
      .upsert({ ...payload, is_active: true }, { onConflict: 'student_id,session_id' })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async removeStudentAssignment(assignmentId: string) {
    const { error } = await supabase.from('student_transport').delete().eq('id', assignmentId);
    if (error) throw error;
  },
};

export const communicationService = {
  async getAnnouncements(): Promise<AnnouncementItem[]> {
    const { data, error } = await supabase
      .from('announcements')
      .select('*')
      .order('published_at', { ascending: false, nullsFirst: false });
    if (error) throw error;
    return (data ?? []) as AnnouncementItem[];
  },

  async createAnnouncement(payload: {
    school_id: string;
    title: string;
    body: string;
    priority: 'low' | 'normal' | 'high' | 'urgent';
    target_scope: 'all' | 'role' | 'class' | 'section' | 'individual';
  }) {
    const { data, error } = await supabase
      .from('announcements')
      .insert({ ...payload, status: 'published', published_at: new Date().toISOString() })
      .select()
      .single();
    if (error) throw error;
    return data as AnnouncementItem;
  },

  async updateAnnouncement(
    announcementId: string,
    payload: {
      title: string;
      body: string;
      priority: 'low' | 'normal' | 'high' | 'urgent';
      target_scope: 'all' | 'role' | 'class' | 'section' | 'individual';
    }
  ) {
    const { data, error } = await supabase
      .from('announcements')
      .update(payload)
      .eq('id', announcementId)
      .select()
      .single();
    if (error) throw error;
    return data as AnnouncementItem;
  },

  async deleteAnnouncement(announcementId: string) {
    const { error } = await supabase.from('announcements').delete().eq('id', announcementId);
    if (error) throw error;
  },

  async dispatchPush(payload: {
    recipient_profile_ids: string[];
    title: string;
    message: string;
    category?: string;
  }) {
    const { data, error } = await supabase.functions.invoke('send-notification', {
      body: { ...payload, channels: ['in_app', 'push'] },
    });
    if (error) throw await unwrapFunctionError(error, 'Failed to dispatch push notification.');
    return data as { persisted: number; push_sent: number };
  },

  async getNotifications(): Promise<NotificationItem[]> {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return (data ?? []) as NotificationItem[];
  },

  async markRead(notificationId: string) {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', notificationId);
    if (error) throw error;
  },
};

export const reportsService = {
  async getInventoryCategories() {
    const { data, error } = await supabase.from('inventory_categories').select('id, name').order('name');
    if (error) throw error;
    return (data ?? []) as Array<{ id: string; name: string }>;
  },

  async createInventoryCategory(schoolId: string, name: string) {
    const { data, error } = await supabase
      .from('inventory_categories')
      .insert({ school_id: schoolId, name: name.trim() })
      .select('id, name')
      .single();
    if (error) throw error;
    return data as { id: string; name: string };
  },

  async getInventory(): Promise<InventoryItem[]> {
    const { data, error } = await supabase
      .from('inventory_items')
      .select('*, inventory_categories(name)')
      .order('name');
    if (error) throw error;
    return (data ?? []) as InventoryItem[];
  },

  async createInventoryItem(payload: {
    school_id: string;
    category_id: string;
    name: string;
    sku?: string | null;
    unit: string;
    quantity_on_hand: number;
    reorder_level: number;
    unit_cost: number;
  }) {
    const { data, error } = await supabase
      .from('inventory_items')
      .insert(payload)
      .select('*, inventory_categories(name)')
      .single();
    if (error) throw error;
    return data as InventoryItem;
  },

  async updateInventoryItem(
    itemId: string,
    payload: {
      category_id: string;
      name: string;
      sku?: string | null;
      unit: string;
      reorder_level: number;
      unit_cost: number;
    }
  ) {
    const { data, error } = await supabase
      .from('inventory_items')
      .update(payload)
      .eq('id', itemId)
      .select('*, inventory_categories(name)')
      .single();
    if (error) throw error;
    return data as InventoryItem;
  },

  async deleteInventoryItem(itemId: string) {
    const { error } = await supabase.from('inventory_items').delete().eq('id', itemId);
    if (error) throw error;
  },

  async getStockTransactions(): Promise<StockTransactionRow[]> {
    const { data, error } = await supabase
      .from('stock_transactions')
      .select('*, inventory_items(name, unit)')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return (data ?? []) as unknown as StockTransactionRow[];
  },

  async recordStockTransaction(payload: {
    school_id: string;
    item_id: string;
    current_qty: number;
    transaction_type: 'stock_in' | 'stock_out' | 'adjustment';
    quantity: number;
    notes?: string | null;
  }) {
    const delta = payload.transaction_type === 'stock_out' ? -payload.quantity : payload.quantity;
    const nextQty = payload.transaction_type === 'adjustment' ? payload.quantity : payload.current_qty + delta;
    if (nextQty < 0) throw new Error('Insufficient stock on hand for stock out.');

    const { error: txErr } = await supabase.from('stock_transactions').insert({
      school_id: payload.school_id,
      item_id: payload.item_id,
      transaction_type: payload.transaction_type,
      quantity: payload.quantity,
      notes: payload.notes || null,
    });
    if (txErr) throw txErr;

    const { error: itemErr } = await supabase
      .from('inventory_items')
      .update({ quantity_on_hand: nextQty })
      .eq('id', payload.item_id);
    if (itemErr) throw itemErr;
  },

  async getCertificateTemplates(): Promise<CertificateTemplateRow[]> {
    const { data, error } = await supabase.from('certificate_templates').select('*').order('name');
    if (error) throw error;
    return (data ?? []) as CertificateTemplateRow[];
  },

  async createCertificateTemplate(payload: {
    school_id: string;
    name: string;
    certificate_type: CertificateTemplateRow['certificate_type'];
    template_body: string;
  }) {
    const { data, error } = await supabase
      .from('certificate_templates')
      .insert({ ...payload, is_active: true })
      .select()
      .single();
    if (error) throw error;
    return data as CertificateTemplateRow;
  },

  async updateCertificateTemplate(
    templateId: string,
    payload: {
      name: string;
      certificate_type: CertificateTemplateRow['certificate_type'];
      template_body: string;
      is_active?: boolean;
    }
  ): Promise<CertificateTemplateRow> {
    const { data, error } = await supabase
      .from('certificate_templates')
      .update(payload)
      .eq('id', templateId)
      .select()
      .single();
    if (error) throw error;
    return data as CertificateTemplateRow;
  },

  async deleteCertificateTemplate(templateId: string) {
    const { error } = await supabase.from('certificate_templates').delete().eq('id', templateId);
    if (error) throw error;
  },

  async getIssuedCertificates(): Promise<IssuedCertificateRow[]> {
    const { data, error } = await supabase
      .from('issued_certificates')
      .select(
        'id, certificate_number, issued_date, template_id, student_id, file_path, metadata, created_at, certificate_templates(name, certificate_type, template_body), students(first_name, last_name, admission_number, dob, gender, emergency_contact_name)'
      )
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as unknown as IssuedCertificateRow[];
  },

  async getCertificateStudentContext(studentId: string): Promise<CertificateStudentContext> {
    const [studentRes, enrollRes, guardRes] = await Promise.all([
      supabase
        .from('students')
        .select('first_name, last_name, admission_number, dob, emergency_contact_name')
        .eq('id', studentId)
        .maybeSingle(),
      supabase
        .from('student_enrollments')
        .select('roll_number, classes(name), sections(name), academic_sessions(name)')
        .eq('student_id', studentId)
        .order('enrolled_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('student_guardians')
        .select('is_primary, guardians(full_name)')
        .eq('student_id', studentId)
        .order('is_primary', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const s = studentRes.data as {
      first_name?: string;
      last_name?: string;
      admission_number?: string;
      dob?: string | null;
      emergency_contact_name?: string | null;
    } | null;
    const e = enrollRes.data as {
      roll_number?: string | null;
      classes?: { name?: string } | null;
      sections?: { name?: string } | null;
      academic_sessions?: { name?: string } | null;
    } | null;
    const g = guardRes.data as {
      guardians?: { full_name?: string } | null;
    } | null;

    return {
      studentName: s ? `${s.first_name ?? ''} ${s.last_name ?? ''}`.trim() : undefined,
      admissionNumber: s?.admission_number ?? undefined,
      dob: s?.dob ?? undefined,
      className: e?.classes?.name ?? undefined,
      sectionName: e?.sections?.name ?? undefined,
      rollNumber: e?.roll_number ?? undefined,
      sessionName: e?.academic_sessions?.name ?? undefined,
      guardianName: g?.guardians?.full_name ?? s?.emergency_contact_name ?? undefined,
    };
  },

  async issueCertificate(payload: {
    school_id: string;
    template_id: string;
    student_id: string;
    issued_date: string;
  }) {
    const { data: certNo, error: seqErr } = await supabase.rpc('next_document_number', {
      p_school_id: payload.school_id,
      p_sequence_key: 'certificate_number',
      p_default_prefix: 'VG-CERT-',
    });
    if (seqErr) throw seqErr;

    const { data, error } = await supabase
      .from('issued_certificates')
      .insert({ ...payload, certificate_number: String(certNo) })
      .select(
        'id, certificate_number, issued_date, template_id, student_id, file_path, metadata, created_at, certificate_templates(name, certificate_type, template_body), students(first_name, last_name, admission_number, dob, gender, emergency_contact_name)'
      )
      .single();
    if (error) throw error;
    return data as unknown as IssuedCertificateRow;
  },

  async getAuditLogs(params?: {
    entities?: string[];
    actionSuffix?: 'created' | 'updated' | 'deleted';
    limit?: number;
  }): Promise<AuditLogItem[]> {
    let q = supabase
      .from('audit_logs')
      .select('*, profiles(full_name)')
      .order('created_at', { ascending: false })
      .limit(params?.limit ?? 100);

    if (params?.entities && params.entities.length > 0) {
      q = q.in('entity', params.entities);
    }
    if (params?.actionSuffix) {
      q = q.ilike('action', `%.${params.actionSuffix}`);
    }

    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as AuditLogItem[];
  },

  async exportReport(reportType: 'fee_dues' | 'monthly_attendance' | 'students', params = {}) {
    const { data, error } = await supabase.functions.invoke('generate-report', {
      body: { report_type: reportType, params },
    });
    if (error) throw error;
    return data as { report_type: string; row_count: number; csv: string };
  },
};
