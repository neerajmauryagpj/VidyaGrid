import React, { useMemo, useState } from 'react';
import { ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Eye, Mail, Phone, Search, X } from 'lucide-react-native';
import { schoolService, staffService, usersService, type TeacherAssignmentRow } from '@/services/api';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import type { LeaveApplication, PayrollRecord, StaffMember } from '@/types/database';
import { formatCurrency, formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  Screen,
  statusTone,
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { DatePickerField } from '@/components/DateTimePickerField';
import { PersonAvatar, PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { SelectDropdown, type DropdownOption } from '@/components/SelectDropdown';
import { useAppToast } from '@/hooks/useAppToast';
import { StaffAttendanceTab } from '@/components/StaffAttendanceTab';

type StaffTab = 'directory' | 'attendance' | 'leaves' | 'assignments' | 'payroll';
type ToastState = { kind: 'success' | 'error'; message: string } | null;

const PAGE_SIZE = 15;

export default function StaffScreen() {
  const { profile, hasPermission } = useAuth();
  const qc = useQueryClient();
  const schoolId = profile?.school_id ?? '';
  const canManage = hasPermission(PERMISSIONS.STAFF_MANAGE);
  const canPayroll = hasPermission(PERMISSIONS.PAYROLL_VIEW);
  const canManagePayroll = hasPermission(PERMISSIONS.PAYROLL_MANAGE) || canManage;

  const params = useLocalSearchParams<{ tab?: string }>();
  const initialTab: StaffTab =
    params.tab === 'attendance' ||
    params.tab === 'leaves' ||
    params.tab === 'assignments' ||
    (params.tab === 'payroll' && canPayroll)
      ? params.tab
      : 'directory';
  const [tab, setTab] = useState<StaffTab>(initialTab);

  // Filters & Pagination
  const [staffSearch, setStaffSearch] = useState('');
  const [staffFilter, setStaffFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [staffLimit, setStaffLimit] = useState(PAGE_SIZE);

  const [leaveSearch, setLeaveSearch] = useState('');
  const [leaveFilter, setLeaveFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [leaveLimit, setLeaveLimit] = useState(PAGE_SIZE);

  const [assignSearch, setAssignSearch] = useState('');
  const [assignLimit, setAssignLimit] = useState(PAGE_SIZE);

  const [payrollSearch, setPayrollSearch] = useState('');
  const [payrollFilter, setPayrollFilter] = useState<'all' | 'draft' | 'processed' | 'paid'>('all');
  const [payrollLimit, setPayrollLimit] = useState(PAGE_SIZE);

  // Drawer states
  const [staffDrawerOpen, setStaffDrawerOpen] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [viewingStaffId, setViewingStaffId] = useState<string | null>(null);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [staffForm, setStaffForm] = useState({
    profile_id: '',
    name: '',
    email: '',
    phone: '',
    qualification: '',
    joining_date: todayIsoDate(),
    department_id: '',
    designation_id: '',
    is_active: true,
  });

  const [leaveDrawerOpen, setLeaveDrawerOpen] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [leaveForm, setLeaveForm] = useState({
    staff_id: '',
    leave_type_id: '',
    from_date: todayIsoDate(),
    to_date: todayIsoDate(),
    reason: '',
  });

  const [assignDrawerOpen, setAssignDrawerOpen] = useState(false);
  const [editingAssignId, setEditingAssignId] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignForm, setAssignForm] = useState({
    staff_id: '',
    class_id: '',
    section_id: '',
    subject_id: '',
  });

  const [payrollDrawerOpen, setPayrollDrawerOpen] = useState(false);
  const [editingPayrollId, setEditingPayrollId] = useState<string | null>(null);
  const [payrollError, setPayrollError] = useState<string | null>(null);
  const [payrollForm, setPayrollForm] = useState({
    staff_id: '',
    payroll_month: todayIsoDate(),
    gross_salary: '',
    allowances: '0',
    deductions: '0',
    status: 'draft' as PayrollRecord['status'],
  });

  // Delete confirm state
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'staff'; item: StaffMember }
    | { kind: 'leave'; item: LeaveApplication }
    | { kind: 'assignment'; item: TeacherAssignmentRow }
    | { kind: 'payroll'; item: PayrollRecord }
    | null
  >(null);

  const appToast = useAppToast();
  const showToast = (kind: 'success' | 'error', message: string) => {
    if (kind === 'success') appToast.success(message);
    else appToast.error(message);
  };

  // Queries (staleTime: 0 for immediate live updates)
  const staffQ = useQuery({
    queryKey: ['staff'],
    queryFn: () => staffService.list(),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const usersQ = useQuery({
    queryKey: ['managed-users-link'],
    queryFn: () => usersService.listUsers(),
    enabled: staffDrawerOpen || Boolean(viewingStaffId),
    staleTime: 0,
  });
  const departmentsQ = useQuery({
    queryKey: ['departments'],
    queryFn: () => staffService.getDepartments(),
    staleTime: 0,
  });
  const designationsQ = useQuery({
    queryKey: ['designations'],
    queryFn: () => staffService.getDesignations(),
    staleTime: 0,
  });
  const leavesQ = useQuery({
    queryKey: ['leaves'],
    queryFn: () => staffService.getLeaves(),
    enabled: tab === 'leaves',
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const leaveTypesQ = useQuery({
    queryKey: ['leave-types'],
    queryFn: () => staffService.getLeaveTypes(),
    enabled: tab === 'leaves' || leaveDrawerOpen,
    staleTime: 0,
  });
  const assignmentsQ = useQuery({
    queryKey: ['teacher-assignments'],
    queryFn: () => staffService.getAssignments(),
    enabled: tab === 'assignments',
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const sessionsQ = useQuery({
    queryKey: ['sessions'],
    queryFn: () => schoolService.getSessions(),
    enabled: tab === 'assignments' || assignDrawerOpen,
    staleTime: 0,
  });
  const classesQ = useQuery({
    queryKey: ['classes'],
    queryFn: () => schoolService.getClasses(),
    enabled: tab === 'assignments' || assignDrawerOpen,
    staleTime: 0,
  });
  const sectionsQ = useQuery({
    queryKey: ['sections'],
    queryFn: () => schoolService.getSections(),
    enabled: tab === 'assignments' || assignDrawerOpen,
    staleTime: 0,
  });
  const subjectsQ = useQuery({
    queryKey: ['subjects'],
    queryFn: () => schoolService.getSubjects(),
    enabled: tab === 'assignments' || assignDrawerOpen,
    staleTime: 0,
  });
  const payrollQ = useQuery({
    queryKey: ['payroll'],
    queryFn: () => staffService.getPayroll(),
    enabled: tab === 'payroll' && canPayroll,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active) ?? sessionsQ.data?.[0];
  const viewingStaff = useMemo(
    () => (staffQ.data ?? []).find((s) => s.id === viewingStaffId) ?? null,
    [staffQ.data, viewingStaffId]
  );

  const activeStaffOptions = useMemo<PersonOption[]>(
    () =>
      (staffQ.data ?? [])
        .filter((s) => s.is_active)
        .map((st) => ({
          id: st.id,
          name: st.name,
          subtitle: `${st.employee_code} · ${st.designations?.name ?? st.departments?.name ?? 'Staff'}`,
          badge: st.departments?.name ?? null,
          searchText: `${st.email ?? ''} ${st.phone ?? ''}`,
        })),
    [staffQ.data]
  );

  const allStaffOptions = useMemo<PersonOption[]>(
    () =>
      (staffQ.data ?? []).map((st) => ({
        id: st.id,
        name: st.name,
        subtitle: `${st.employee_code} · ${st.designations?.name ?? st.departments?.name ?? 'Staff'}`,
        badge: st.is_active ? 'Active' : 'Inactive',
        searchText: `${st.email ?? ''} ${st.phone ?? ''}`,
      })),
    [staffQ.data]
  );

  const subjectOptions = useMemo<DropdownOption[]>(
    () =>
      (subjectsQ.data ?? []).map((sub) => ({
        id: sub.id,
        label: sub.name,
        badge: sub.code,
        subtitle: sub.is_optional ? 'Optional subject' : 'Core subject',
      })),
    [subjectsQ.data]
  );

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return (staffQ.data ?? []).filter((s) => {
      if (staffFilter === 'active' && !s.is_active) return false;
      if (staffFilter === 'inactive' && s.is_active) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.employee_code.toLowerCase().includes(q) ||
        (s.email ?? '').toLowerCase().includes(q) ||
        (s.phone ?? '').toLowerCase().includes(q) ||
        (s.departments?.name ?? '').toLowerCase().includes(q) ||
        (s.designations?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [staffQ.data, staffSearch, staffFilter]);

  const filteredLeaves = useMemo(() => {
    const q = leaveSearch.trim().toLowerCase();
    return (leavesQ.data ?? []).filter((lv) => {
      if (leaveFilter !== 'all' && lv.status !== leaveFilter) return false;
      if (!q) return true;
      return (
        (lv.staff?.name ?? '').toLowerCase().includes(q) ||
        (lv.leave_types?.name ?? '').toLowerCase().includes(q) ||
        (lv.reason ?? '').toLowerCase().includes(q)
      );
    });
  }, [leavesQ.data, leaveSearch, leaveFilter]);

  const filteredAssignments = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return (assignmentsQ.data ?? []).filter((a) => {
      if (!q) return true;
      return (
        (a.staff?.name ?? '').toLowerCase().includes(q) ||
        (a.classes?.name ?? '').toLowerCase().includes(q) ||
        (a.sections?.name ?? '').toLowerCase().includes(q) ||
        (a.subjects?.name ?? '').toLowerCase().includes(q) ||
        (a.subjects?.code ?? '').toLowerCase().includes(q)
      );
    });
  }, [assignmentsQ.data, assignSearch]);

  const filteredPayroll = useMemo(() => {
    const q = payrollSearch.trim().toLowerCase();
    return (payrollQ.data ?? []).filter((pr) => {
      if (payrollFilter !== 'all' && pr.status !== payrollFilter) return false;
      if (!q) return true;
      return (
        (pr.staff?.name ?? '').toLowerCase().includes(q) ||
        (pr.staff?.employee_code ?? '').toLowerCase().includes(q) ||
        pr.payroll_month.includes(q)
      );
    });
  }, [payrollQ.data, payrollSearch, payrollFilter]);

  const availableSectionsForAssign = useMemo(
    () => (sectionsQ.data ?? []).filter((sec) => !assignForm.class_id || sec.class_id === assignForm.class_id),
    [sectionsQ.data, assignForm.class_id]
  );

  const previewNetSalary = useMemo(() => {
    const gross = Number(payrollForm.gross_salary) || 0;
    const allow = Number(payrollForm.allowances) || 0;
    const ded = Number(payrollForm.deductions) || 0;
    return Math.max(gross + allow - ded, 0);
  }, [payrollForm.gross_salary, payrollForm.allowances, payrollForm.deductions]);

  const refreshKey = async (key: string[]) => {
    await qc.invalidateQueries({ queryKey: key });
    await qc.refetchQueries({ queryKey: key });
  };

  // Mutations
  const saveStaffMut = useMutation({
    mutationFn: async () => {
      if (!staffForm.name.trim()) throw new Error('Staff full name is required.');
      if (!staffForm.joining_date) throw new Error('Joining date is required.');
      const payload = {
        profile_id: staffForm.profile_id || null,
        name: staffForm.name.trim(),
        email: staffForm.email.trim() || null,
        phone: staffForm.phone.trim() || null,
        qualification: staffForm.qualification.trim() || null,
        joining_date: staffForm.joining_date,
        department_id: staffForm.department_id || null,
        designation_id: staffForm.designation_id || null,
      };
      if (editingStaffId) {
        return staffService.updateStaff(editingStaffId, { ...payload, is_active: staffForm.is_active });
      }
      if (!schoolId) throw new Error('School context is missing.');
      return staffService.createStaff({ school_id: schoolId, ...payload });
    },
    onSuccess: async () => {
      await refreshKey(['staff']);
      setStaffDrawerOpen(false);
      setStaffError(null);
      showToast('success', editingStaffId ? 'Staff profile updated.' : 'Staff member added.');
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setStaffError(msg);
      appToast.error(msg);
    },
  });

  const createLeaveMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School context is missing.');
      if (!leaveForm.staff_id) throw new Error('Select a staff member.');
      if (!leaveForm.leave_type_id) throw new Error('Select a leave type.');
      if (!leaveForm.from_date || !leaveForm.to_date) throw new Error('Select start and end dates.');
      if (leaveForm.to_date < leaveForm.from_date) throw new Error('End date cannot be earlier than start date.');
      if (!leaveForm.reason.trim()) throw new Error('Enter a reason for leave.');
      return staffService.createLeave({
        school_id: schoolId,
        staff_id: leaveForm.staff_id,
        leave_type_id: leaveForm.leave_type_id,
        from_date: leaveForm.from_date,
        to_date: leaveForm.to_date,
        reason: leaveForm.reason.trim(),
      });
    },
    onSuccess: async () => {
      await refreshKey(['leaves']);
      setLeaveDrawerOpen(false);
      setLeaveError(null);
      showToast('success', 'Leave application submitted.');
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setLeaveError(msg);
      appToast.error(msg);
    },
  });

  const leaveStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'rejected' }) =>
      staffService.updateLeaveStatus(id, status),
    onSuccess: async (_, vars) => {
      await refreshKey(['leaves']);
      showToast('success', `Leave ${vars.status}.`);
    },
    onError: (e) => showToast('error', getErrorMessage(e)),
  });

  const createAssignMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School context is missing.');
      if (!activeSession?.id) throw new Error('No active academic session found.');
      if (!assignForm.staff_id) throw new Error('Select a teacher.');
      if (!assignForm.class_id) throw new Error('Select a class.');
      if (!assignForm.subject_id) throw new Error('Select a subject.');
      if (editingAssignId) {
        return staffService.updateAssignment(editingAssignId, {
          staff_id: assignForm.staff_id,
          class_id: assignForm.class_id,
          section_id: assignForm.section_id || null,
          subject_id: assignForm.subject_id,
        });
      }
      return staffService.createAssignment({
        school_id: schoolId,
        session_id: activeSession.id,
        staff_id: assignForm.staff_id,
        class_id: assignForm.class_id,
        section_id: assignForm.section_id || null,
        subject_id: assignForm.subject_id,
      });
    },
    onSuccess: async () => {
      await refreshKey(['teacher-assignments']);
      setAssignDrawerOpen(false);
      setEditingAssignId(null);
      setAssignError(null);
      showToast('success', editingAssignId ? 'Teacher assignment updated.' : 'Teacher assigned to class and subject.');
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setAssignError(msg);
      appToast.error(msg);
    },
  });

  const savePayrollMut = useMutation({
    mutationFn: async () => {
      const gross = Number(payrollForm.gross_salary);
      const allowances = Number(payrollForm.allowances || '0');
      const deductions = Number(payrollForm.deductions || '0');
      if (!Number.isFinite(gross) || gross <= 0) throw new Error('Enter a valid gross salary.');
      if (!Number.isFinite(allowances) || allowances < 0) throw new Error('Allowances cannot be negative.');
      if (!Number.isFinite(deductions) || deductions < 0) throw new Error('Deductions cannot be negative.');
      if (editingPayrollId) {
        return staffService.updatePayroll(editingPayrollId, {
          gross_salary: gross,
          allowances,
          deductions,
          status: payrollForm.status,
        });
      }
      if (!schoolId) throw new Error('School context is missing.');
      if (!payrollForm.staff_id) throw new Error('Select a staff member.');
      if (!payrollForm.payroll_month) throw new Error('Select a payroll month.');
      return staffService.createPayroll({
        school_id: schoolId,
        staff_id: payrollForm.staff_id,
        payroll_month: payrollForm.payroll_month,
        gross_salary: gross,
        allowances,
        deductions,
        status: payrollForm.status,
      });
    },
    onSuccess: async () => {
      await refreshKey(['payroll']);
      setPayrollDrawerOpen(false);
      setPayrollError(null);
      showToast('success', editingPayrollId ? 'Payroll record updated.' : 'Payroll record added.');
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setPayrollError(msg);
      appToast.error(msg);
    },
  });

  const confirmDeleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) return null;
      if (deleteTarget.kind === 'staff') {
        return staffService.deleteOrDeactivateStaff(deleteTarget.item.id);
      }
      if (deleteTarget.kind === 'leave') {
        await staffService.deleteLeave(deleteTarget.item.id);
        return { deleted: true, deactivated: false };
      }
      if (deleteTarget.kind === 'assignment') {
        await staffService.deleteAssignment(deleteTarget.item.id);
        return { deleted: true, deactivated: false };
      }
      await staffService.deletePayroll(deleteTarget.item.id);
      return { deleted: true, deactivated: false };
    },
    onSuccess: async (res) => {
      const kind = deleteTarget?.kind;
      setDeleteTarget(null);
      if (kind === 'staff') {
        setViewingStaffId(null);
        await refreshKey(['staff']);
        showToast('success', res?.deactivated ? 'Staff member deactivated to preserve records.' : 'Staff member deleted.');
      } else if (kind === 'leave') {
        await refreshKey(['leaves']);
        showToast('success', 'Leave application deleted.');
      } else if (kind === 'assignment') {
        await refreshKey(['teacher-assignments']);
        showToast('success', 'Teacher assignment removed.');
      } else if (kind === 'payroll') {
        await refreshKey(['payroll']);
        showToast('success', 'Payroll record deleted.');
      }
    },
    onError: (e) => {
      setDeleteTarget(null);
      showToast('error', getErrorMessage(e));
    },
  });

  // Open drawer helpers
  const openCreateStaff = () => {
    setEditingStaffId(null);
    setStaffError(null);
    setStaffForm({
      profile_id: '',
      name: '',
      email: '',
      phone: '',
      qualification: '',
      joining_date: todayIsoDate(),
      department_id: '',
      designation_id: '',
      is_active: true,
    });
    setStaffDrawerOpen(true);
  };

  const openEditStaff = (st: StaffMember) => {
    setViewingStaffId(null);
    setEditingStaffId(st.id);
    setStaffError(null);
    setStaffForm({
      profile_id: st.profile_id ?? '',
      name: st.name,
      email: st.email ?? '',
      phone: st.phone ?? '',
      qualification: st.qualification ?? '',
      joining_date: st.joining_date || todayIsoDate(),
      department_id: st.department_id ?? '',
      designation_id: st.designation_id ?? '',
      is_active: st.is_active,
    });
    setStaffDrawerOpen(true);
  };

  const linkedStaffProfileIds = useMemo(() => {
    const taken = new Set<string>();
    for (const s of staffQ.data ?? []) {
      if (s.profile_id && s.id !== editingStaffId) taken.add(s.profile_id);
    }
    return taken;
  }, [staffQ.data, editingStaffId]);

  const staffUserOptions = useMemo<PersonOption[]>(() => {
    return (usersQ.data ?? [])
      .filter((u) => !linkedStaffProfileIds.has(u.id))
      .sort((a, b) => {
        const aRole = a.user_roles?.[0]?.roles?.name ?? '';
        const bRole = b.user_roles?.[0]?.roles?.name ?? '';
        const aPref = aRole === 'teacher' ? 0 : aRole === 'student' || aRole === 'parent' ? 2 : 1;
        const bPref = bRole === 'teacher' ? 0 : bRole === 'student' || bRole === 'parent' ? 2 : 1;
        return aPref - bPref || a.full_name.localeCompare(b.full_name);
      })
      .map((u) => ({
        id: u.id,
        name: u.full_name,
        subtitle: u.email,
        badge: u.user_roles?.[0]?.roles?.display_name ?? null,
        searchText: `${u.full_name} ${u.email} ${u.phone ?? ''}`,
      }));
  }, [usersQ.data, linkedStaffProfileIds]);

  const linkedViewingUser = useMemo(() => {
    if (!viewingStaff?.profile_id) return null;
    return (usersQ.data ?? []).find((u) => u.id === viewingStaff.profile_id) ?? null;
  }, [viewingStaff?.profile_id, usersQ.data]);

  const openCreateLeave = () => {
    setLeaveError(null);
    setLeaveForm({
      staff_id: staffQ.data?.[0]?.id ?? '',
      leave_type_id: leaveTypesQ.data?.[0]?.id ?? '',
      from_date: todayIsoDate(),
      to_date: todayIsoDate(),
      reason: '',
    });
    setLeaveDrawerOpen(true);
  };

  const openCreateAssign = () => {
    const firstClass = classesQ.data?.[0]?.id ?? '';
    setEditingAssignId(null);
    setAssignError(null);
    setAssignForm({
      staff_id: staffQ.data?.[0]?.id ?? '',
      class_id: firstClass,
      section_id: '',
      subject_id: subjectsQ.data?.[0]?.id ?? '',
    });
    setAssignDrawerOpen(true);
  };

  const openEditAssign = (a: TeacherAssignmentRow) => {
    setEditingAssignId(a.id);
    setAssignError(null);
    setAssignForm({
      staff_id: a.staff_id,
      class_id: a.class_id,
      section_id: a.section_id ?? '',
      subject_id: a.subject_id,
    });
    setAssignDrawerOpen(true);
  };

  const openCreatePayroll = () => {
    setEditingPayrollId(null);
    setPayrollError(null);
    setPayrollForm({
      staff_id: staffQ.data?.[0]?.id ?? '',
      payroll_month: todayIsoDate(),
      gross_salary: '',
      allowances: '0',
      deductions: '0',
      status: 'draft',
    });
    setPayrollDrawerOpen(true);
  };

  const openEditPayroll = (pr: PayrollRecord) => {
    setEditingPayrollId(pr.id);
    setPayrollError(null);
    setPayrollForm({
      staff_id: pr.staff_id,
      payroll_month: pr.payroll_month,
      gross_salary: String(pr.gross_salary),
      allowances: String(pr.allowances ?? 0),
      deductions: String(pr.deductions ?? 0),
      status: pr.status,
    });
    setPayrollDrawerOpen(true);
  };

  const tabs: Array<{ key: StaffTab; label: string }> = canPayroll
    ? [
        { key: 'directory', label: 'Directory' },
        { key: 'attendance', label: 'Attendance' },
        { key: 'leaves', label: 'Leaves' },
        { key: 'assignments', label: 'Assignments' },
        { key: 'payroll', label: 'Payroll' },
      ]
    : [
        { key: 'directory', label: 'Directory' },
        { key: 'attendance', label: 'Attendance' },
        { key: 'leaves', label: 'Leaves' },
        { key: 'assignments', label: 'Assignments' },
      ];

  const renderSearch = (value: string, onChange: (v: string) => void, placeholder: string) => (
    <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
      <Search size={16} color="#64748B" />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#94A3B8"
        className="ml-2 min-h-[44px] flex-1 text-sm text-slate-900"
      />
      {value ? (
        <TouchableOpacity onPress={() => onChange('')} hitSlop={8}>
          <X size={16} color="#64748B" />
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {/* Top Segmented Tabs (scrollable so all 5 tabs stay crisp on narrow phones) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mb-4 flex-grow-0 rounded-xl bg-slate-200 p-1"
        contentContainerStyle={{ flexGrow: 1, flexDirection: 'row', gap: 2 }}
      >
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => setTab(t.key)}
              className={`min-w-[78px] flex-1 items-center rounded-lg px-3 py-2.5 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-[11px] font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`} numberOfLines={1}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* STAFF ATTENDANCE TAB */}
      {tab === 'attendance' ? (
        <StaffAttendanceTab
          staffList={staffQ.data ?? []}
          schoolId={schoolId}
          profileId={profile?.id}
          canManage={canManage}
        />
      ) : null}

      {/* DIRECTORY TAB */}
      {tab === 'directory' ? (
        <>
          <ModuleTopBar
            title="Staff Directory"
            subtitle={`${filteredStaff.length} staff member${filteredStaff.length === 1 ? '' : 's'}`}
            actionLabel="Add Staff"
            onAction={openCreateStaff}
            hideAction={!canManage}
          />
          {renderSearch(staffSearch, (v) => { setStaffSearch(v); setStaffLimit(PAGE_SIZE); }, 'Search name, code, dept, phone...')}
          <View className="mb-3 flex-row flex-wrap gap-2">
            {(['all', 'active', 'inactive'] as const).map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => { setStaffFilter(f); setStaffLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${
                  staffFilter === f ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold capitalize ${staffFilter === f ? 'text-white' : 'text-slate-700'}`}>
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {staffQ.isLoading ? (
            <LoadingState />
          ) : staffQ.error ? (
            <ErrorState message={getErrorMessage(staffQ.error)} onRetry={() => void staffQ.refetch()} />
          ) : filteredStaff.length === 0 ? (
            <EmptyState
              title="No staff records"
              description={staffSearch ? 'Try adjusting your search or filter.' : 'Tap Add Staff to create the first employee record.'}
            />
          ) : (
            <>
              {filteredStaff.slice(0, staffLimit).map((st) => (
                <Card key={st.id} className="mb-3">
                  <View className="flex-row items-start justify-between">
                    <TouchableOpacity onPress={() => setViewingStaffId(st.id)} className="flex-1 flex-row items-center pr-2">
                      <PersonAvatar name={st.name} size={40} />
                      <View className="ml-2.5 flex-1">
                        <Text className="text-sm font-bold text-slate-900">{st.name}</Text>
                        <Text className="mt-0.5 text-xs text-slate-500">
                          {st.employee_code} · {st.designations?.name ?? 'Staff'} · {st.departments?.name ?? 'General'}
                        </Text>
                        <Text className="mt-0.5 text-[11px] text-slate-400">
                          Joined {formatDate(st.joining_date)}{st.phone ? ` · ${st.phone}` : ''}
                        </Text>
                      </View>
                    </TouchableOpacity>
                    <Badge label={st.is_active ? 'Active' : 'Inactive'} tone={st.is_active ? 'success' : 'neutral'} />
                  </View>

                  <View className="mt-3 flex-row items-center justify-between border-t border-slate-100 pt-2.5">
                    <TouchableOpacity
                      onPress={() => setViewingStaffId(st.id)}
                      className="flex-row items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                    >
                      <Eye size={13} color="#334155" />
                      <Text className="ml-1 text-[11px] font-bold text-slate-700">View</Text>
                    </TouchableOpacity>
                    {canManage ? (
                      <RowActions
                        onEdit={() => openEditStaff(st)}
                        onDelete={() => setDeleteTarget({ kind: 'staff', item: st })}
                      />
                    ) : null}
                  </View>
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(staffLimit, filteredStaff.length)}
                total={filteredStaff.length}
                hasMore={staffLimit < filteredStaff.length}
                onLoadMore={() => setStaffLimit((n) => n + PAGE_SIZE)}
                label="staff"
              />
            </>
          )}
        </>
      ) : null}

      {/* LEAVES TAB */}
      {tab === 'leaves' ? (
        <>
          <ModuleTopBar
            title="Leave Applications"
            subtitle={`${filteredLeaves.length} application${filteredLeaves.length === 1 ? '' : 's'}`}
            actionLabel="Apply Leave"
            onAction={openCreateLeave}
          />
          {renderSearch(leaveSearch, (v) => { setLeaveSearch(v); setLeaveLimit(PAGE_SIZE); }, 'Search staff, leave type, reason...')}
          <View className="mb-3 flex-row flex-wrap gap-2">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => { setLeaveFilter(f); setLeaveLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${
                  leaveFilter === f ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold capitalize ${leaveFilter === f ? 'text-white' : 'text-slate-700'}`}>
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {leavesQ.isLoading ? (
            <LoadingState />
          ) : leavesQ.error ? (
            <ErrorState message={getErrorMessage(leavesQ.error)} onRetry={() => void leavesQ.refetch()} />
          ) : filteredLeaves.length === 0 ? (
            <EmptyState title="No leave applications" description="Submit a leave request using the top button." />
          ) : (
            <>
              {filteredLeaves.slice(0, leaveLimit).map((lv) => (
                <Card key={lv.id} className="mb-3">
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-sm font-bold text-slate-900">{lv.staff?.name ?? 'Staff'}</Text>
                      <Text className="text-xs text-slate-500">
                        {lv.leave_types?.name ?? 'Leave'} · {formatDate(lv.from_date)} – {formatDate(lv.to_date)}
                      </Text>
                      <Text className="mt-1 text-xs text-slate-600">{lv.reason}</Text>
                    </View>
                    <Badge label={titleCaseStatus(lv.status)} tone={statusTone(lv.status)} />
                  </View>
                  {lv.status === 'pending' && canManage ? (
                    <View className="mt-3 flex-row items-center gap-2 border-t border-slate-100 pt-2.5">
                      <Button
                        label="Approve"
                        loading={leaveStatusMut.isPending}
                        onPress={() => leaveStatusMut.mutate({ id: lv.id, status: 'approved' })}
                        className="flex-1 min-h-[40px] py-2"
                      />
                      <Button
                        label="Reject"
                        variant="danger"
                        loading={leaveStatusMut.isPending}
                        onPress={() => leaveStatusMut.mutate({ id: lv.id, status: 'rejected' })}
                        className="flex-1 min-h-[40px] py-2"
                      />
                      <RowActions compact onDelete={() => setDeleteTarget({ kind: 'leave', item: lv })} />
                    </View>
                  ) : null}
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(leaveLimit, filteredLeaves.length)}
                total={filteredLeaves.length}
                hasMore={leaveLimit < filteredLeaves.length}
                onLoadMore={() => setLeaveLimit((n) => n + PAGE_SIZE)}
                label="leaves"
              />
            </>
          )}
        </>
      ) : null}

      {/* ASSIGNMENTS TAB */}
      {tab === 'assignments' ? (
        <>
          <ModuleTopBar
            title="Teacher Assignments"
            subtitle={activeSession ? `Session ${activeSession.name} · ${filteredAssignments.length} mapped` : `${filteredAssignments.length} mapped`}
            actionLabel="Assign Teacher"
            onAction={openCreateAssign}
            hideAction={!canManage}
          />
          {renderSearch(assignSearch, (v) => { setAssignSearch(v); setAssignLimit(PAGE_SIZE); }, 'Search teacher, class, section, subject...')}

          {assignmentsQ.isLoading ? (
            <LoadingState />
          ) : assignmentsQ.error ? (
            <ErrorState message={getErrorMessage(assignmentsQ.error)} onRetry={() => void assignmentsQ.refetch()} />
          ) : filteredAssignments.length === 0 ? (
            <EmptyState title="No teacher assignments" description="Map teachers to classes, sections, and subjects." />
          ) : (
            <>
              {filteredAssignments.slice(0, assignLimit).map((a) => (
                <Card key={a.id} className="mb-3 flex-row items-center justify-between">
                  <View className="flex-1 pr-2">
                    <Text className="text-sm font-bold text-slate-900">{a.staff?.name ?? 'Teacher'}</Text>
                    <Text className="mt-0.5 text-xs text-slate-600">
                      {a.subjects?.name ?? 'Subject'}{a.subjects?.code ? ` (${a.subjects.code})` : ''}
                    </Text>
                    <Text className="mt-0.5 text-[11px] text-slate-500">
                      {a.classes?.name ?? 'Class'}{a.sections?.name ? ` – ${a.sections.name}` : ' (All / No Section)'}
                    </Text>
                  </View>
                  {canManage ? (
                    <RowActions
                      compact
                      onEdit={() => openEditAssign(a)}
                      onDelete={() => setDeleteTarget({ kind: 'assignment', item: a })}
                    />
                  ) : null}
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(assignLimit, filteredAssignments.length)}
                total={filteredAssignments.length}
                hasMore={assignLimit < filteredAssignments.length}
                onLoadMore={() => setAssignLimit((n) => n + PAGE_SIZE)}
                label="assignments"
              />
            </>
          )}
        </>
      ) : null}

      {/* PAYROLL TAB */}
      {tab === 'payroll' && canPayroll ? (
        <>
          <ModuleTopBar
            title="Payroll Records"
            subtitle={`${filteredPayroll.length} restricted record${filteredPayroll.length === 1 ? '' : 's'}`}
            actionLabel="Add Payroll"
            onAction={openCreatePayroll}
            hideAction={!canManagePayroll}
          />
          {renderSearch(payrollSearch, (v) => { setPayrollSearch(v); setPayrollLimit(PAGE_SIZE); }, 'Search employee, code, month...')}
          <View className="mb-3 flex-row flex-wrap gap-2">
            {(['all', 'draft', 'processed', 'paid'] as const).map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => { setPayrollFilter(f); setPayrollLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${
                  payrollFilter === f ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold capitalize ${payrollFilter === f ? 'text-white' : 'text-slate-700'}`}>
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {payrollQ.isLoading ? (
            <LoadingState />
          ) : payrollQ.error ? (
            <ErrorState message={getErrorMessage(payrollQ.error)} onRetry={() => void payrollQ.refetch()} />
          ) : filteredPayroll.length === 0 ? (
            <EmptyState
              title="No payroll records"
              description="Confidential payroll records are restricted to authorized finance/admin roles."
            />
          ) : (
            <>
              {filteredPayroll.slice(0, payrollLimit).map((pr) => (
                <Card key={pr.id} className="mb-3">
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-sm font-bold text-slate-900">{pr.staff?.name ?? 'Employee'}</Text>
                      <Text className="text-xs text-slate-500">
                        {formatDate(pr.payroll_month)} · Gross {formatCurrency(pr.gross_salary)}
                      </Text>
                      <Text className="mt-0.5 text-[11px] text-slate-400">
                        +Allowances {formatCurrency(pr.allowances)} · −Deductions {formatCurrency(pr.deductions)}
                      </Text>
                    </View>
                    <View className="items-end">
                      <Text className="text-sm font-bold text-emerald-700">{formatCurrency(pr.net_salary)}</Text>
                      <View className="mt-1">
                        <Badge label={titleCaseStatus(pr.status)} tone={statusTone(pr.status)} />
                      </View>
                    </View>
                  </View>
                  {canManagePayroll ? (
                    <View className="mt-3 flex-row justify-end border-t border-slate-100 pt-2.5">
                      <RowActions
                        onEdit={() => openEditPayroll(pr)}
                        onDelete={() => setDeleteTarget({ kind: 'payroll', item: pr })}
                      />
                    </View>
                  ) : null}
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(payrollLimit, filteredPayroll.length)}
                total={filteredPayroll.length}
                hasMore={payrollLimit < filteredPayroll.length}
                onLoadMore={() => setPayrollLimit((n) => n + PAGE_SIZE)}
                label="payroll records"
              />
            </>
          )}
        </>
      ) : null}

      {/* VIEW STAFF DRAWER */}
      <BottomDrawer
        visible={Boolean(viewingStaff)}
        title={viewingStaff?.name ?? 'Staff Profile'}
        subtitle={viewingStaff ? `${viewingStaff.employee_code} · ${viewingStaff.designations?.name ?? 'Staff'}` : undefined}
        onClose={() => setViewingStaffId(null)}
        footer={
          viewingStaff && canManage ? (
            <View className="flex-row gap-3">
              <Button label="Edit Profile" onPress={() => openEditStaff(viewingStaff)} className="flex-1" />
              <Button
                label="Delete"
                variant="danger"
                onPress={() => setDeleteTarget({ kind: 'staff', item: viewingStaff })}
                className="flex-1"
              />
            </View>
          ) : undefined
        }
      >
        {viewingStaff ? (
          <View className="gap-3">
            <View className="flex-row items-center justify-between rounded-xl bg-slate-50 p-3">
              <Text className="text-xs font-semibold text-slate-600">Status</Text>
              <Badge label={viewingStaff.is_active ? 'Active' : 'Inactive'} tone={viewingStaff.is_active ? 'success' : 'neutral'} />
            </View>
            <View className="flex-row items-center justify-between rounded-xl bg-slate-50 p-3">
              <Text className="text-xs font-semibold text-slate-600">Department</Text>
              <Text className="text-xs font-bold text-slate-900">{viewingStaff.departments?.name ?? 'General'}</Text>
            </View>
            <View className="flex-row items-center justify-between rounded-xl bg-slate-50 p-3">
              <View className="flex-row items-center gap-1.5">
                <Calendar size={14} color="#64748B" />
                <Text className="text-xs font-semibold text-slate-600">Joining Date</Text>
              </View>
              <Text className="text-xs font-bold text-slate-900">{formatDate(viewingStaff.joining_date)}</Text>
            </View>
            <View className="flex-row items-center justify-between rounded-xl bg-slate-50 p-3">
              <View className="flex-row items-center gap-1.5">
                <Mail size={14} color="#64748B" />
                <Text className="text-xs font-semibold text-slate-600">Email</Text>
              </View>
              <Text className="text-xs font-bold text-slate-900">{viewingStaff.email ?? '—'}</Text>
            </View>
            <View className="flex-row items-center justify-between rounded-xl bg-slate-50 p-3">
              <View className="flex-row items-center gap-1.5">
                <Phone size={14} color="#64748B" />
                <Text className="text-xs font-semibold text-slate-600">Phone</Text>
              </View>
              <Text className="text-xs font-bold text-slate-900">{viewingStaff.phone ?? '—'}</Text>
            </View>
            <View className="flex-row items-center justify-between rounded-xl bg-slate-50 p-3">
              <Text className="text-xs font-semibold text-slate-600">Qualification</Text>
              <Text className="text-xs font-bold text-slate-900">{viewingStaff.qualification ?? '—'}</Text>
            </View>
            <View className="flex-row items-center justify-between rounded-xl bg-indigo-50/70 p-3">
              <Text className="text-xs font-semibold text-indigo-800">Linked Login Account</Text>
              <Text className="max-w-[58%] text-right text-xs font-bold text-indigo-900" numberOfLines={1}>
                {linkedViewingUser ? linkedViewingUser.email : viewingStaff.profile_id ? 'Linked' : 'Not linked'}
              </Text>
            </View>
          </View>
        ) : null}
      </BottomDrawer>

      {/* CREATE / EDIT STAFF DRAWER */}
      <BottomDrawer
        visible={staffDrawerOpen}
        title={editingStaffId ? 'Edit Staff Member' : 'Add Staff Member'}
        subtitle={editingStaffId ? 'Update employee details and active status' : 'Employee code (VG-EMP-XXXX) is auto-generated'}
        error={staffError}
        onClose={() => setStaffDrawerOpen(false)}
        footer={
          <Button
            label={editingStaffId ? 'Save Changes' : 'Create Staff Member'}
            loading={saveStaffMut.isPending}
            onPress={() => saveStaffMut.mutate()}
          />
        }
      >
        <PersonSelectField
          label="Linked Login Account (Optional)"
          modalTitle="Link Staff / Teacher User Account"
          value={staffForm.profile_id}
          onChange={(id) => {
            const picked = (usersQ.data ?? []).find((u) => u.id === id);
            setStaffForm((f) => ({
              ...f,
              profile_id: id,
              name: !editingStaffId && !f.name.trim() && picked ? picked.full_name : f.name,
              email: !editingStaffId && !f.email.trim() && picked ? picked.email : f.email,
              phone: !editingStaffId && !f.phone.trim() && picked?.phone ? picked.phone : f.phone,
            }));
          }}
          options={staffUserOptions}
          placeholder="Select user account to link"
          searchPlaceholder="Search by name, email, or phone..."
          emptyText="No unlinked user accounts available"
          allowClear
          clearLabel="No login account linked"
        />
        <FormField
          label="Full Name *"
          value={staffForm.name}
          onChangeText={(v) => setStaffForm((f) => ({ ...f, name: v }))}
          placeholder="e.g. Priya Sharma"
        />
        <FormField
          label="Email"
          value={staffForm.email}
          onChangeText={(v) => setStaffForm((f) => ({ ...f, email: v }))}
          placeholder="priya@school.edu"
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <FormField
          label="Phone"
          value={staffForm.phone}
          onChangeText={(v) => setStaffForm((f) => ({ ...f, phone: v }))}
          placeholder="10-digit mobile"
          keyboardType="phone-pad"
        />
        <DatePickerField
          label="Joining Date *"
          value={staffForm.joining_date}
          onChange={(v) => setStaffForm((f) => ({ ...f, joining_date: v }))}
        />
        <FormField
          label="Qualification"
          value={staffForm.qualification}
          onChangeText={(v) => setStaffForm((f) => ({ ...f, qualification: v }))}
          placeholder="e.g. M.Sc., B.Ed."
        />

        <Text className="mb-1 text-xs font-semibold text-slate-600">Department</Text>
        <View className="mb-4 flex-row flex-wrap gap-2">
          <TouchableOpacity
            onPress={() => setStaffForm((f) => ({ ...f, department_id: '' }))}
            className={`rounded-lg border px-3 py-1.5 ${
              !staffForm.department_id ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'
            }`}
          >
            <Text className={`text-xs font-semibold ${!staffForm.department_id ? 'text-indigo-700' : 'text-slate-600'}`}>
              None
            </Text>
          </TouchableOpacity>
          {(departmentsQ.data ?? []).map((d) => {
            const active = staffForm.department_id === d.id;
            return (
              <TouchableOpacity
                key={d.id}
                onPress={() => setStaffForm((f) => ({ ...f, department_id: d.id }))}
                className={`rounded-lg border px-3 py-1.5 ${
                  active ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
                  {d.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text className="mb-1 text-xs font-semibold text-slate-600">Designation</Text>
        <View className="mb-4 flex-row flex-wrap gap-2">
          <TouchableOpacity
            onPress={() => setStaffForm((f) => ({ ...f, designation_id: '' }))}
            className={`rounded-lg border px-3 py-1.5 ${
              !staffForm.designation_id ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'
            }`}
          >
            <Text className={`text-xs font-semibold ${!staffForm.designation_id ? 'text-indigo-700' : 'text-slate-600'}`}>
              None
            </Text>
          </TouchableOpacity>
          {(designationsQ.data ?? []).map((d) => {
            const active = staffForm.designation_id === d.id;
            return (
              <TouchableOpacity
                key={d.id}
                onPress={() => setStaffForm((f) => ({ ...f, designation_id: d.id }))}
                className={`rounded-lg border px-3 py-1.5 ${
                  active ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
                  {d.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {editingStaffId ? (
          <View className="mb-2 flex-row items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <View>
              <Text className="text-sm font-semibold text-slate-800">Active Employee</Text>
              <Text className="text-[11px] text-slate-500">Inactive staff remain in historical records</Text>
            </View>
            <Switch
              value={staffForm.is_active}
              onValueChange={(v) => setStaffForm((f) => ({ ...f, is_active: v }))}
            />
          </View>
        ) : null}
      </BottomDrawer>

      {/* APPLY LEAVE DRAWER */}
      <BottomDrawer
        visible={leaveDrawerOpen}
        title="Apply Leave"
        subtitle="Submit a new leave request for review"
        error={leaveError}
        onClose={() => setLeaveDrawerOpen(false)}
        footer={
          <Button
            label="Submit Leave Request"
            loading={createLeaveMut.isPending}
            onPress={() => createLeaveMut.mutate()}
          />
        }
      >
        <PersonSelectField
          label="Staff Member *"
          modalTitle="Select Staff Member"
          value={leaveForm.staff_id}
          onChange={(id) => setLeaveForm((f) => ({ ...f, staff_id: id }))}
          options={activeStaffOptions}
          placeholder="Select staff member"
          searchPlaceholder="Search staff by name, code, or dept..."
        />

        <Text className="mb-1 text-xs font-semibold text-slate-600">Leave Type *</Text>
        <View className="mb-4 flex-row flex-wrap gap-2">
          {(leaveTypesQ.data ?? []).map((lt) => {
            const active = leaveForm.leave_type_id === lt.id;
            return (
              <TouchableOpacity
                key={lt.id}
                onPress={() => setLeaveForm((f) => ({ ...f, leave_type_id: lt.id }))}
                className={`rounded-lg border px-3 py-1.5 ${
                  active ? 'border-teal-700 bg-teal-50' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold ${active ? 'text-teal-800' : 'text-slate-600'}`}>
                  {lt.name} ({lt.annual_quota}d)
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <DatePickerField
          label="From Date *"
          value={leaveForm.from_date}
          onChange={(v) => setLeaveForm((f) => ({ ...f, from_date: v }))}
        />
        <DatePickerField
          label="To Date *"
          value={leaveForm.to_date}
          onChange={(v) => setLeaveForm((f) => ({ ...f, to_date: v }))}
        />
        <FormField
          label="Reason *"
          value={leaveForm.reason}
          onChangeText={(v) => setLeaveForm((f) => ({ ...f, reason: v }))}
          placeholder="Brief reason for leave"
          multiline
          numberOfLines={3}
        />
      </BottomDrawer>

      {/* ASSIGN / EDIT TEACHER DRAWER */}
      <BottomDrawer
        visible={assignDrawerOpen}
        title={editingAssignId ? 'Edit Teacher Assignment' : 'Assign Teacher'}
        subtitle={activeSession ? `Active Session: ${activeSession.name}` : 'Map teacher to section and subject'}
        error={assignError}
        onClose={() => {
          setAssignDrawerOpen(false);
          setEditingAssignId(null);
        }}
        footer={
          <Button
            label={editingAssignId ? 'Update Assignment' : 'Save Assignment'}
            loading={createAssignMut.isPending}
            onPress={() => createAssignMut.mutate()}
          />
        }
      >
        <PersonSelectField
          label="Teacher *"
          modalTitle="Select Teacher"
          value={assignForm.staff_id}
          onChange={(id) => setAssignForm((f) => ({ ...f, staff_id: id }))}
          options={activeStaffOptions}
          placeholder="Select teacher"
          searchPlaceholder="Search teacher by name or code..."
        />

        <Text className="mb-1 text-xs font-semibold text-slate-600">Class *</Text>
        <View className="mb-4 flex-row flex-wrap gap-2">
          {(classesQ.data ?? []).map((cls) => {
            const active = assignForm.class_id === cls.id;
            return (
              <TouchableOpacity
                key={cls.id}
                onPress={() => {
                  setAssignForm((f) => ({ ...f, class_id: cls.id, section_id: '' }));
                }}
                className={`rounded-lg border px-3 py-1.5 ${
                  active ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
                  {cls.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text className="mb-1 text-xs font-semibold text-slate-600">Section (Optional)</Text>
        <View className="mb-4 flex-row flex-wrap gap-2">
          <TouchableOpacity
            onPress={() => setAssignForm((f) => ({ ...f, section_id: '' }))}
            className={`rounded-lg border px-3 py-1.5 ${
              !assignForm.section_id ? 'border-teal-700 bg-teal-50' : 'border-slate-300 bg-white'
            }`}
          >
            <Text className={`text-xs font-semibold ${!assignForm.section_id ? 'text-teal-800' : 'text-slate-600'}`}>
              No Section (Class-level)
            </Text>
          </TouchableOpacity>
          {availableSectionsForAssign.map((sec) => {
            const active = assignForm.section_id === sec.id;
            return (
              <TouchableOpacity
                key={sec.id}
                onPress={() => setAssignForm((f) => ({ ...f, section_id: sec.id }))}
                className={`rounded-lg border px-3 py-1.5 ${
                  active ? 'border-teal-700 bg-teal-50' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold ${active ? 'text-teal-800' : 'text-slate-600'}`}>
                  {sec.classes?.name ? `${sec.classes.name} - ` : ''}{sec.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <SelectDropdown
          label="Subject *"
          modalTitle="Select Subject"
          value={assignForm.subject_id}
          onChange={(id) => setAssignForm((f) => ({ ...f, subject_id: id }))}
          options={subjectOptions}
          placeholder="Select subject"
          searchPlaceholder="Search subject by name or code..."
        />
      </BottomDrawer>

      {/* CREATE / EDIT PAYROLL DRAWER */}
      <BottomDrawer
        visible={payrollDrawerOpen}
        title={editingPayrollId ? 'Edit Payroll Record' : 'Add Payroll Record'}
        subtitle="Net salary is calculated automatically"
        error={payrollError}
        onClose={() => setPayrollDrawerOpen(false)}
        footer={
          <Button
            label={editingPayrollId ? 'Update Payroll' : 'Save Payroll'}
            loading={savePayrollMut.isPending}
            onPress={() => savePayrollMut.mutate()}
          />
        }
      >
        {!editingPayrollId ? (
          <>
            <PersonSelectField
              label="Staff Member *"
              modalTitle="Select Staff Member"
              value={payrollForm.staff_id}
              onChange={(id) => setPayrollForm((f) => ({ ...f, staff_id: id }))}
              options={allStaffOptions}
              placeholder="Select employee"
              searchPlaceholder="Search employee by name or code..."
            />
            <DatePickerField
              label="Payroll Month *"
              value={payrollForm.payroll_month}
              onChange={(v) => setPayrollForm((f) => ({ ...f, payroll_month: v }))}
            />
          </>
        ) : null}

        <FormField
          label="Gross Salary *"
          value={payrollForm.gross_salary}
          onChangeText={(v) => setPayrollForm((f) => ({ ...f, gross_salary: v }))}
          placeholder="e.g. 45000"
          keyboardType="numeric"
        />
        <FormField
          label="Allowances"
          value={payrollForm.allowances}
          onChangeText={(v) => setPayrollForm((f) => ({ ...f, allowances: v }))}
          placeholder="0"
          keyboardType="numeric"
        />
        <FormField
          label="Deductions"
          value={payrollForm.deductions}
          onChangeText={(v) => setPayrollForm((f) => ({ ...f, deductions: v }))}
          placeholder="0"
          keyboardType="numeric"
        />

        <View className="mb-4 flex-row items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
          <Text className="text-xs font-bold text-emerald-800">Net Salary Preview</Text>
          <Text className="text-base font-extrabold text-emerald-700">{formatCurrency(previewNetSalary)}</Text>
        </View>

        <Text className="mb-1 text-xs font-semibold text-slate-600">Status</Text>
        <View className="mb-2 flex-row gap-2">
          {(['draft', 'processed', 'paid'] as const).map((st) => {
            const active = payrollForm.status === st;
            return (
              <TouchableOpacity
                key={st}
                onPress={() => setPayrollForm((f) => ({ ...f, status: st }))}
                className={`flex-1 items-center rounded-lg border py-2 ${
                  active ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-bold capitalize ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
                  {st}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomDrawer>

      {/* CONFIRM DELETE DIALOG */}
      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'staff'
            ? 'Delete Staff Member?'
            : deleteTarget?.kind === 'leave'
            ? 'Delete Leave Request?'
            : deleteTarget?.kind === 'assignment'
            ? 'Remove Assignment?'
            : 'Delete Payroll Record?'
        }
        message={
          deleteTarget?.kind === 'staff'
            ? `Remove ${deleteTarget.item.name}? If linked records exist, they will be safely deactivated instead.`
            : 'This action cannot be undone.'
        }
        confirmLabel="Delete"
        destructive
        loading={confirmDeleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => confirmDeleteMut.mutate()}
      />
    </Screen>
  );
}
