import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  CloudUpload,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';
import {
  schoolService,
  staffService,
  type ApprovedLeaveOnDate,
  type StaffAttendanceRow,
  type StaffAttendanceStatus,
} from '@/services/api';
import type { StaffMember } from '@/types/database';
import { THEME_COLORS } from '@/constants';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
import { toIsoWeekday } from '@/utils/attendanceStats';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  statusTone,
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar, RowActions } from '@/components/BottomDrawer';
import { DatePickerField, TimePickerField } from '@/components/DateTimePickerField';
import { PersonAvatar } from '@/components/PersonSelectField';
import { useAppToast } from '@/hooks/useAppToast';
import { useAutoCheckoutSync } from '@/hooks/useAutoCheckoutSync';

const PAGE_SIZE = 20;
const BOARD_ROW_HEIGHT = 54;
const BOARD_HEADER_HEIGHT = 44;
const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type StatusMetaEntry = {
  key: StaffAttendanceStatus;
  short: string;
  label: string;
  activeBg: string;
  activeBorder: string;
  activeText: string;
};

// Keep metadata for all statuses so historical records render properly
const STATUS_META: Record<StaffAttendanceStatus, StatusMetaEntry> = {
  present: { key: 'present', short: 'P', label: 'Present', activeBg: '#DCFCE7', activeBorder: '#16A34A', activeText: '#15803D' },
  absent: { key: 'absent', short: 'A', label: 'Absent', activeBg: '#FEE2E2', activeBorder: '#DC2626', activeText: '#B91C1C' },
  late: { key: 'late', short: 'L', label: 'Late', activeBg: '#FEF3C7', activeBorder: '#D97706', activeText: '#B45309' },
  half_day: { key: 'half_day', short: 'HD', label: 'Half Day', activeBg: '#E0F2FE', activeBorder: '#0284C7', activeText: '#0369A1' },
  leave: { key: 'leave', short: 'LV', label: 'Leave', activeBg: '#EFF4FF', activeBorder: '#002776', activeText: '#001F5E' },
};

// Only 2 editable states: Present & Absent (defaults to Absent when unmarked)
const MARK_OPTIONS: StatusMetaEntry[] = [STATUS_META.present, STATUS_META.absent];

const CYCLE_NEXT: Record<StaffAttendanceStatus, StaffAttendanceStatus> = {
  absent: 'present',
  present: 'absent',
  leave: 'present',
  late: 'present',
  half_day: 'present',
};

type DraftEntry = {
  status: StaffAttendanceStatus;
  check_in: string; // HH:MM
  check_out: string; // HH:MM
  remarks: string;
  existingId?: string;
};

const parseIsoDate = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const formatIsoLocal = (dt: Date): string =>
  `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

const addDaysIso = (iso: string, delta: number): string => {
  const dt = parseIsoDate(iso);
  dt.setDate(dt.getDate() + delta);
  return formatIsoLocal(dt);
};

function isoToHHMM(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function combineDateAndTime(isoDate: string, hhmm: string): string | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
  const [h, m] = hhmm.trim().split(':').map(Number);
  const [y, mo, day] = isoDate.split('-').map(Number);
  const d = new Date(y, mo - 1, day, h, m, 0);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function getMonthBounds(isoDate: string): {
  year: number;
  month: number;
  daysInMonth: number;
  firstWeekday: number;
  start: string;
  end: string;
  label: string;
} {
  const [yStr, mStr] = (isoDate || todayIsoDate()).split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const daysInMonth = new Date(y, m, 0).getDate();
  const firstWeekday = (new Date(y, m - 1, 1).getDay() + 6) % 7; // 0 = Mon..6 = Sun
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const end = `${y}-${String(m).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
  const label = new Date(y, m - 1, 15).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
  return { year: y, month: m, daysInMonth, firstWeekday, start, end, label };
}

export function StaffAttendanceTab({
  staffList,
  schoolId,
  profileId,
  canManage,
}: {
  staffList: StaffMember[];
  schoolId: string;
  profileId?: string;
  canManage: boolean;
}) {
  const qc = useQueryClient();
  const appToast = useAppToast();
  useAutoCheckoutSync(true);
  const historyScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [mode, setMode] = useState<'daily' | 'monthly'>('daily');
  const [viewMode, setViewMode] = useState<'board' | 'cards'>('board');
  const [date, setDate] = useState(todayIsoDate());
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>({});
  const [dirtyIds, setDirtyIds] = useState<Record<string, boolean>>({});
  const [overriddenLeaveIds, setOverriddenLeaveIds] = useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);

  // Compact Filter Bottom Drawer state
  type StaffStatusFilter = 'all' | 'on_leave' | 'unmarked' | StaffAttendanceStatus;
  const [appliedStatus, setAppliedStatus] = useState<StaffStatusFilter>('all');
  const [appliedDept, setAppliedDept] = useState<string>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<StaffStatusFilter>('all');
  const [draftDept, setDraftDept] = useState<string>('all');

  // Confirmation alert when trying to override approved leave
  const [leaveAlertTarget, setLeaveAlertTarget] = useState<{
    staff: StaffMember;
    leave: ApprovedLeaveOnDate;
    nextStatus: StaffAttendanceStatus;
    source: 'card' | 'drawer';
  } | null>(null);

  // Detail drawer for quick status / check-in / check-out / remarks
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [detailErr, setDetailErr] = useState<string | null>(null);
  const [detailForm, setDetailForm] = useState<DraftEntry>({
    status: 'absent',
    check_in: '',
    check_out: '',
    remarks: '',
  });
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  // Monthly Attendance Calendar drawer state
  const [calendarStaffId, setCalendarStaffId] = useState<string | null>(null);
  const [selectedCalDate, setSelectedCalDate] = useState<string | null>(null);

  const monthBounds = useMemo(() => getMonthBounds(date), [date]);

  const holidaysQ = useQuery({
    queryKey: ['holidays'],
    queryFn: () => schoolService.getHolidays(),
  });

  // 7-day window ending on selected `date` (6 previous days + selected day)
  const last7Days = useMemo(() => {
    const items: Array<{
      iso: string;
      dayNum: number;
      weekdayShort: string;
      isSunday: boolean;
      holidayTitle: string | null;
      isSelected: boolean;
    }> = [];
    for (let offset = -6; offset <= 0; offset++) {
      const iso = addDaysIso(date, offset);
      const dt = parseIsoDate(iso);
      const holiday =
        (holidaysQ.data ?? []).find(
          (h) => h.holiday_date <= iso && (h.end_date ?? h.holiday_date) >= iso
        ) ?? null;
      items.push({
        iso,
        dayNum: dt.getDate(),
        weekdayShort: WEEKDAY_SHORT[dt.getDay()],
        isSunday: toIsoWeekday(dt.getDay()) === 7,
        holidayTitle: holiday?.title ?? null,
        isSelected: offset === 0,
      });
    }
    return items;
  }, [date, holidaysQ.data]);

  const prev6Days = useMemo(() => last7Days.slice(0, 6), [last7Days]);
  const selectedDayCol = last7Days[6];
  const historyStartDate = last7Days[0].iso;

  const dailyQ = useQuery({
    queryKey: ['staff-attendance', date],
    queryFn: () => staffService.getAttendance(date),
    enabled: mode === 'daily',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const historyQ = useQuery({
    queryKey: ['staff-attendance-history', historyStartDate, date],
    queryFn: () => staffService.getAttendanceMonthly(historyStartDate, date),
    enabled: mode === 'daily',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const approvedLeavesQ = useQuery({
    queryKey: ['staff-approved-leaves', date],
    queryFn: () => staffService.getApprovedLeavesForDate(date),
    enabled: mode === 'daily',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const monthlyQ = useQuery({
    queryKey: ['staff-attendance-monthly', monthBounds.start, monthBounds.end],
    queryFn: () => staffService.getAttendanceMonthly(monthBounds.start, monthBounds.end),
    enabled: mode === 'monthly',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const historyByStaff = useMemo(() => {
    const map = new Map<string, Map<string, StaffAttendanceRow>>();
    for (const r of historyQ.data ?? []) {
      let inner = map.get(r.staff_id);
      if (!inner) {
        inner = new Map();
        map.set(r.staff_id, inner);
      }
      inner.set(r.attendance_date, r);
    }
    return map;
  }, [historyQ.data]);

  const savedDailyMap = useMemo(() => {
    const map = new Map<string, StaffAttendanceRow>();
    for (const row of dailyQ.data ?? []) {
      map.set(row.staff_id, row);
    }
    return map;
  }, [dailyQ.data]);

  const approvedLeaveMap = useMemo(() => {
    const map = new Map<string, ApprovedLeaveOnDate>();
    for (const lv of approvedLeavesQ.data ?? []) {
      map.set(lv.staff_id, lv);
    }
    return map;
  }, [approvedLeavesQ.data]);

  // Reset local edits when switching dates or fresh data loads
  useEffect(() => {
    if (!dailyQ.data) return;
    const next: Record<string, DraftEntry> = {};
    for (const row of dailyQ.data) {
      next[row.staff_id] = {
        status: row.status,
        check_in: isoToHHMM(row.check_in),
        check_out: isoToHHMM(row.check_out),
        remarks: row.remarks ?? '',
        existingId: row.id,
      };
    }
    for (const lv of approvedLeavesQ.data ?? []) {
      if (!next[lv.staff_id]) {
        next[lv.staff_id] = {
          status: 'leave',
          check_in: '',
          check_out: '',
          remarks: `Approved ${lv.leave_types?.name ?? 'Leave'}`,
        };
      }
    }
    setDrafts(next);
    setDirtyIds({});
    setOverriddenLeaveIds({});
  }, [dailyQ.data, approvedLeavesQ.data, date]);

  const activeStaff = useMemo(() => staffList.filter((s) => s.is_active), [staffList]);

  const getBaselineStatus = (staffId: string): StaffAttendanceStatus =>
    savedDailyMap.get(staffId)?.status ?? (approvedLeaveMap.has(staffId) ? 'leave' : 'absent');

  const getEffectiveStatus = (staffId: string): StaffAttendanceStatus =>
    drafts[staffId]?.status ?? getBaselineStatus(staffId);

  const getPrevAbsentCount = (staffId: string): number => {
    const inner = historyByStaff.get(staffId);
    if (!inner) return 0;
    let count = 0;
    for (const d of prev6Days) {
      if (inner.get(d.iso)?.status === 'absent') count += 1;
    }
    return count;
  };

  // Track ONLY staff whose status actually differs from baseline
  const changedStaffIds = useMemo(() => {
    const ids: string[] = [];
    for (const s of activeStaff) {
      if (!dirtyIds[s.id] || !drafts[s.id]) continue;
      if (drafts[s.id].status !== getBaselineStatus(s.id)) {
        ids.push(s.id);
      }
    }
    return ids;
  }, [activeStaff, dirtyIds, drafts, savedDailyMap, approvedLeaveMap]);

  const dirtyCount = changedStaffIds.length;
  const hasChanges = dirtyCount > 0;

  const departmentOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of staffList) {
      if (s.department_id && s.departments?.name) {
        map.set(s.department_id, s.departments.name);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [staffList]);

  const activeFilterCount =
    (mode === 'daily' && appliedStatus !== 'all' ? 1 : 0) + (appliedDept !== 'all' ? 1 : 0);

  const deptLabelFor = (id: string) =>
    departmentOptions.find((d) => d.id === id)?.name ?? 'Department';

  const statusFilterLabelFor = (st: StaffStatusFilter) => {
    if (st === 'all') return 'All';
    if (st === 'on_leave') return 'On Approved Leave';
    if (st === 'unmarked') return 'Unmarked';
    return titleCaseStatus(st);
  };

  const openFilterDrawer = () => {
    setDraftStatus(appliedStatus);
    setDraftDept(appliedDept);
    setFilterOpen(true);
  };

  const qLower = search.trim().toLowerCase();
  const filteredStaff = useMemo(
    () =>
      activeStaff.filter((s) => {
        if (appliedDept !== 'all' && s.department_id !== appliedDept) return false;
        if (appliedStatus === 'on_leave' && !approvedLeaveMap.has(s.id)) return false;
        if (appliedStatus === 'unmarked' && savedDailyMap.has(s.id)) return false;
        if (
          appliedStatus !== 'all' &&
          appliedStatus !== 'on_leave' &&
          appliedStatus !== 'unmarked' &&
          getEffectiveStatus(s.id) !== appliedStatus
        ) {
          return false;
        }
        if (!qLower) return true;
        return (
          s.name.toLowerCase().includes(qLower) ||
          (s.employee_code ?? '').toLowerCase().includes(qLower)
        );
      }),
    [activeStaff, qLower, appliedDept, appliedStatus, approvedLeaveMap, savedDailyMap, drafts]
  );

  const counts = useMemo(() => {
    const c = { present: 0, absent: 0, late: 0, half_day: 0, leave: 0, saved: 0 };
    for (const s of activeStaff) {
      if (savedDailyMap.has(s.id)) c.saved += 1;
      const st = getEffectiveStatus(s.id);
      c[st] += 1;
    }
    return c;
  }, [activeStaff, drafts, savedDailyMap, approvedLeaveMap]);

  const applyStatus = (staffId: string, status: StaffAttendanceStatus) => {
    const baseline = getBaselineStatus(staffId);
    setDrafts((prev) => ({
      ...prev,
      [staffId]: {
        status,
        check_in: prev[staffId]?.check_in ?? '',
        check_out: prev[staffId]?.check_out ?? '',
        remarks: prev[staffId]?.remarks ?? '',
        existingId: prev[staffId]?.existingId,
      },
    }));
    setDirtyIds((prev) => ({ ...prev, [staffId]: status !== baseline }));
  };

  const setStatus = (staff: StaffMember, status: StaffAttendanceStatus) => {
    if (!canManage) return;
    const activeLeave = approvedLeaveMap.get(staff.id);
    if (activeLeave && status !== 'leave' && !overriddenLeaveIds[staff.id]) {
      setLeaveAlertTarget({ staff, leave: activeLeave, nextStatus: status, source: 'card' });
      return;
    }
    if (status === 'leave') {
      setOverriddenLeaveIds((prev) => ({ ...prev, [staff.id]: false }));
    }
    applyStatus(staff.id, status);
  };

  const cycleStaffStatus = (staff: StaffMember) => {
    if (!canManage) return;
    const current = getEffectiveStatus(staff.id);
    const next = CYCLE_NEXT[current];
    setStatus(staff, next);
  };

  const saveBulkMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School context missing.');
      if (changedStaffIds.length === 0) {
        throw new Error('No unsaved changes. Update at least one staff member first.');
      }
      const rows = changedStaffIds.map((staff_id) => {
        const d = drafts[staff_id];
        return {
          school_id: schoolId,
          staff_id,
          attendance_date: date,
          status: d.status,
          check_in: combineDateAndTime(date, d.check_in),
          check_out: combineDateAndTime(date, d.check_out),
          remarks: d.remarks.trim() || null,
          marked_by: profileId ?? null,
        };
      });
      await staffService.upsertAttendance(rows);
      return rows.length;
    },
    onSuccess: async (count) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['staff-attendance', date] }),
        qc.invalidateQueries({ queryKey: ['staff-attendance-history'] }),
        qc.invalidateQueries({ queryKey: ['staff-attendance-monthly'] }),
      ]);
      await Promise.all([
        qc.refetchQueries({ queryKey: ['staff-attendance', date] }),
        qc.refetchQueries({ queryKey: ['staff-attendance-history'] }),
      ]);
      setDirtyIds({});
      appToast.success(`Saved attendance for ${count} staff member${count === 1 ? '' : 's'}.`);
    },
    onError: (e) => appToast.error(getErrorMessage(e)),
  });

  const saveSingleMut = useMutation({
    mutationFn: async () => {
      if (!schoolId || !editingStaff) throw new Error('Missing staff context.');
      await staffService.upsertAttendance([
        {
          school_id: schoolId,
          staff_id: editingStaff.id,
          attendance_date: date,
          status: detailForm.status,
          check_in: combineDateAndTime(date, detailForm.check_in),
          check_out: combineDateAndTime(date, detailForm.check_out),
          remarks: detailForm.remarks.trim() || null,
          marked_by: profileId ?? null,
        },
      ]);
    },
    onSuccess: async () => {
      setEditingStaff(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['staff-attendance', date] }),
        qc.invalidateQueries({ queryKey: ['staff-attendance-history'] }),
        qc.invalidateQueries({ queryKey: ['staff-attendance-monthly'] }),
      ]);
      appToast.success('Staff attendance details saved.');
    },
    onError: (e) => setDetailErr(getErrorMessage(e)),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => staffService.deleteAttendance(id),
    onSuccess: async () => {
      setDeleteTarget(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['staff-attendance', date] }),
        qc.invalidateQueries({ queryKey: ['staff-attendance-history'] }),
        qc.invalidateQueries({ queryKey: ['staff-attendance-monthly'] }),
      ]);
      appToast.success('Attendance entry removed.');
    },
    onError: (e) => {
      setDeleteTarget(null);
      appToast.error(getErrorMessage(e));
    },
  });

  const onLeaveTodayCount = useMemo(
    () => activeStaff.filter((s) => approvedLeaveMap.has(s.id)).length,
    [activeStaff, approvedLeaveMap]
  );

  // Monthly aggregation per staff
  const monthlySummary = useMemo(() => {
    const map = new Map<
      string,
      {
        staff_id: string;
        name: string;
        employee_code: string;
        present: number;
        absent: number;
        late: number;
        half_day: number;
        leave: number;
        total: number;
      }
    >();
    const rows: StaffAttendanceRow[] = monthlyQ.data ?? [];
    for (const r of rows) {
      const existing = map.get(r.staff_id) ?? {
        staff_id: r.staff_id,
        name: r.staff?.name ?? 'Staff',
        employee_code: r.staff?.employee_code ?? '',
        present: 0,
        absent: 0,
        late: 0,
        half_day: 0,
        leave: 0,
        total: 0,
      };
      existing[r.status]++;
      existing.total++;
      map.set(r.staff_id, existing);
    }
    return Array.from(map.values())
      .filter((m) => {
        if (appliedDept !== 'all') {
          const stObj = staffList.find((s) => s.id === m.staff_id);
          if (!stObj || stObj.department_id !== appliedDept) return false;
        }
        if (!qLower) return true;
        return (
          m.name.toLowerCase().includes(qLower) ||
          m.employee_code.toLowerCase().includes(qLower)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [monthlyQ.data, qLower, appliedDept, staffList]);

  const calendarStaffSummary = useMemo(
    () => (calendarStaffId ? monthlySummary.find((m) => m.staff_id === calendarStaffId) ?? null : null),
    [calendarStaffId, monthlySummary]
  );

  const calendarRecordMap = useMemo(() => {
    const map = new Map<string, StaffAttendanceRow>();
    if (!calendarStaffId) return map;
    for (const r of monthlyQ.data ?? []) {
      if (r.staff_id === calendarStaffId) {
        map.set(r.attendance_date, r);
      }
    }
    return map;
  }, [calendarStaffId, monthlyQ.data]);

  const calendarCells = useMemo(() => {
    const cells: Array<{ key: string; day: number | null; iso?: string; isSunday?: boolean }> = [];
    for (let i = 0; i < monthBounds.firstWeekday; i++) {
      cells.push({ key: `pad-${i}`, day: null });
    }
    for (let d = 1; d <= monthBounds.daysInMonth; d++) {
      const iso = `${monthBounds.year}-${String(monthBounds.month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const weekday = (monthBounds.firstWeekday + d - 1) % 7;
      cells.push({ key: iso, day: d, iso, isSunday: weekday === 6 });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: `tail-${cells.length}`, day: null });
    }
    return cells;
  }, [monthBounds]);

  const selectedCalRecord = selectedCalDate ? calendarRecordMap.get(selectedCalDate) ?? null : null;

  const openStaffCalendar = (staffId: string) => {
    setCalendarStaffId(staffId);
    const today = todayIsoDate();
    if (today >= monthBounds.start && today <= monthBounds.end) {
      setSelectedCalDate(today);
    } else {
      const firstRow = (monthlyQ.data ?? []).find((r) => r.staff_id === staffId);
      setSelectedCalDate(firstRow?.attendance_date ?? monthBounds.start);
    }
  };

  const openDetailDrawer = (staff: StaffMember) => {
    setDetailErr(null);
    setEditingStaff(staff);
    const existing = drafts[staff.id];
    const currentStatus = getEffectiveStatus(staff.id);
    setDetailForm(
      existing
        ? { ...existing, status: currentStatus }
        : { status: currentStatus, check_in: '', check_out: '', remarks: '' }
    );
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await qc.refetchQueries({ type: 'active' });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Sticky Top Section: Sub-mode Toggle + Sticky Submit Bar */}
      <View style={{ zIndex: 10 }}>
        <View className="mb-2.5 flex-row rounded-xl bg-slate-100 p-1">
          {([
            { key: 'daily', label: 'Daily Marking' },
            { key: 'monthly', label: 'Monthly Summary' },
          ] as const).map((m) => {
            const active = mode === m.key;
            return (
              <TouchableOpacity
                key={m.key}
                onPress={() => {
                  setMode(m.key);
                  setLimit(PAGE_SIZE);
                }}
                className={`flex-1 items-center rounded-lg py-1.5 ${active ? 'bg-white' : 'bg-transparent'}`}
                style={active ? { elevation: 1 } : undefined}
              >
                <Text className={`text-xs font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
                  {m.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {mode === 'daily' && canManage && activeStaff.length > 0 ? (
          <View
            className="mb-2 flex-row items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
            style={{ elevation: 2 }}
          >
            <View className="flex-1 flex-row flex-wrap items-center gap-1.5">
              <View className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5">
                <Text className="text-[10px] font-bold text-emerald-700">P {counts.present}</Text>
              </View>
              <View className="rounded-md border border-red-200 bg-red-50 px-1.5 py-0.5">
                <Text className="text-[10px] font-bold text-red-700">A {counts.absent}</Text>
              </View>
              {counts.leave > 0 ? (
                <View className="rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5">
                  <Text className="text-[10px] font-bold text-indigo-800">LV {counts.leave}</Text>
                </View>
              ) : null}
              {counts.late > 0 ? (
                <View className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5">
                  <Text className="text-[10px] font-bold text-amber-700">L {counts.late}</Text>
                </View>
              ) : null}
              {counts.half_day > 0 ? (
                <View className="rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5">
                  <Text className="text-[10px] font-bold text-sky-700">HD {counts.half_day}</Text>
                </View>
              ) : null}
              {hasChanges ? (
                <View className="rounded-full bg-amber-100 px-2 py-0.5">
                  <Text className="text-[10px] font-bold text-amber-800">{dirtyCount} changed</Text>
                </View>
              ) : counts.saved > 0 ? (
                <Text className="text-[10px] font-semibold text-slate-500">
                  {counts.saved}/{activeStaff.length} saved
                </Text>
              ) : null}
            </View>
            <Button
              label={hasChanges ? `Submit (${dirtyCount})` : 'Submit Attendance'}
              size="sm"
              disabled={!hasChanges}
              loading={saveBulkMut.isPending}
              onPress={() => saveBulkMut.mutate()}
              icon={<CloudUpload size={14} color={hasChanges ? '#FFFFFF' : '#94A3B8'} />}
            />
          </View>
        ) : null}
      </View>

      {/* Scrollable Body */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 96, paddingTop: 2 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            colors={[THEME_COLORS.primary]}
            tintColor={THEME_COLORS.primary}
          />
        }
      >
        {/* Date Picker */}
        <DatePickerField
          label={mode === 'daily' ? 'Attendance Date' : `Month (${monthBounds.label})`}
          value={date}
          onChange={(d) => {
            setDate(d);
            setLimit(PAGE_SIZE);
          }}
        />

        {/* Search + Filter Icon Single Row */}
        <View className="mb-2.5 flex-row items-center gap-2">
          <View className="min-h-[40px] flex-1 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
            <Search size={15} color="#64748B" />
            <TextInput
              value={search}
              onChangeText={(v) => {
                setSearch(v);
                setLimit(PAGE_SIZE);
              }}
              placeholder="Search staff name or employee code..."
              placeholderTextColor="#94A3B8"
              className="ml-2 min-h-[38px] flex-1 text-xs text-slate-900"
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                <X size={14} color="#64748B" />
              </TouchableOpacity>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={openFilterDrawer}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Open staff attendance filters"
            className={`h-[40px] w-[40px] items-center justify-center rounded-xl border ${
              activeFilterCount > 0
                ? 'border-indigo-700 bg-indigo-50'
                : 'border-slate-300 bg-white'
            }`}
          >
            <SlidersHorizontal
              size={16}
              color={activeFilterCount > 0 ? '#002776' : '#475569'}
            />
            {activeFilterCount > 0 ? (
              <View className="absolute -right-1 -top-1 h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-700 px-1">
                <Text className="text-[9px] font-extrabold text-white">{activeFilterCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>

        {/* Active Filter Chips */}
        {activeFilterCount > 0 ? (
          <View className="mb-3 flex-row flex-wrap items-center gap-1.5">
            {mode === 'daily' && appliedStatus !== 'all' ? (
              <TouchableOpacity
                onPress={() => setAppliedStatus('all')}
                className="flex-row items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1"
              >
                <Text className="text-[11px] font-semibold text-indigo-700">
                  {statusFilterLabelFor(appliedStatus)}
                </Text>
                <X size={11} color="#002776" style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            ) : null}
            {appliedDept !== 'all' ? (
              <TouchableOpacity
                onPress={() => setAppliedDept('all')}
                className="flex-row items-center rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1"
              >
                <Text className="text-[11px] font-semibold text-teal-800">
                  {deptLabelFor(appliedDept)}
                </Text>
                <X size={11} color="#115E59" style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={() => {
                setAppliedStatus('all');
                setAppliedDept('all');
              }}
            >
              <Text className="ml-1 text-[11px] font-bold text-indigo-700">Clear All</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {mode === 'daily' ? (
          <>
            {/* Approved Leave Alert Banner */}
            {onLeaveTodayCount > 0 ? (
              <View className="mb-2.5 flex-row items-start rounded-xl border border-amber-300 bg-amber-50 p-3">
                <AlertTriangle size={16} color="#B45309" style={{ marginTop: 1 }} />
                <View className="ml-2 flex-1">
                  <Text className="text-xs font-bold text-amber-900">
                    {onLeaveTodayCount} staff member{onLeaveTodayCount === 1 ? '' : 's'} on approved leave
                  </Text>
                  <Text className="mt-0.5 text-[11px] text-amber-800">
                    Overriding Leave to Present requires confirmation.
                  </Text>
                </View>
              </View>
            ) : null}

            {/* View Toggle & Hint */}
            {filteredStaff.length > 0 ? (
              <View className="mb-2 flex-row items-center justify-between gap-2">
                <Text className="flex-1 text-[10px] font-semibold text-slate-500">
                  {hasChanges
                    ? `${dirtyCount} unsaved change${dirtyCount === 1 ? '' : 's'} — tap Submit above`
                    : 'Default: Absent · Tap cell to toggle · Name for details'}
                </Text>
                <View className="flex-row rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                  <TouchableOpacity
                    onPress={() => setViewMode('board')}
                    accessibilityRole="button"
                    accessibilityLabel="7-day board view"
                    className={`flex-row items-center rounded-md px-2 py-1 ${
                      viewMode === 'board' ? 'bg-white' : 'bg-transparent'
                    }`}
                  >
                    <LayoutGrid size={12} color={viewMode === 'board' ? '#002776' : '#64748B'} />
                    <Text
                      className={`ml-1 text-[10px] font-bold ${
                        viewMode === 'board' ? 'text-indigo-800' : 'text-slate-500'
                      }`}
                    >
                      Board
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setViewMode('cards')}
                    accessibilityRole="button"
                    accessibilityLabel="Card view"
                    className={`flex-row items-center rounded-md px-2 py-1 ${
                      viewMode === 'cards' ? 'bg-white' : 'bg-transparent'
                    }`}
                  >
                    <List size={12} color={viewMode === 'cards' ? '#002776' : '#64748B'} />
                    <Text
                      className={`ml-1 text-[10px] font-bold ${
                        viewMode === 'cards' ? 'text-indigo-800' : 'text-slate-500'
                      }`}
                    >
                      Cards
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {dailyQ.isLoading ? (
              <LoadingState message="Loading staff attendance..." />
            ) : dailyQ.error ? (
              <ErrorState message={getErrorMessage(dailyQ.error)} onRetry={() => void dailyQ.refetch()} />
            ) : filteredStaff.length === 0 ? (
              <EmptyState
                title="No active staff found"
                description="Add active employees in the Directory tab to mark attendance."
              />
            ) : viewMode === 'board' ? (
              <>
                {/* 7-Day Staff Attendance Board */}
                <View className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <View className="flex-row">
                    {/* Pinned Left: Staff Column */}
                    <View style={{ width: 112, borderRightWidth: 1, borderRightColor: '#E2E8F0' }}>
                      <View
                        style={{
                          height: BOARD_HEADER_HEIGHT,
                          backgroundColor: '#F4F9FF',
                          borderBottomWidth: 1,
                          borderBottomColor: '#CBD5E1',
                          justifyContent: 'center',
                          paddingHorizontal: 8,
                        }}
                      >
                        <Text className="text-[10px] font-extrabold uppercase text-slate-700">
                          Staff
                        </Text>
                        <Text className="text-[9px] font-medium text-slate-500">
                          {filteredStaff.length} total
                        </Text>
                      </View>
                      {filteredStaff.slice(0, limit).map((s, idx) => {
                        const prevAbsent = getPrevAbsentCount(s.id);
                        const onLeave = approvedLeaveMap.has(s.id);
                        return (
                          <TouchableOpacity
                            key={s.id}
                            activeOpacity={0.75}
                            onPress={() => openDetailDrawer(s)}
                            style={{
                              height: BOARD_ROW_HEIGHT,
                              backgroundColor: idx % 2 === 1 ? '#FAFBFD' : '#FFFFFF',
                              borderBottomWidth: idx === Math.min(limit, filteredStaff.length) - 1 ? 0 : 1,
                              borderBottomColor: '#F1F5F9',
                              justifyContent: 'center',
                              paddingHorizontal: 8,
                            }}
                          >
                            <Text className="text-[11px] font-bold text-slate-900" numberOfLines={1}>
                              {s.name}
                            </Text>
                            <View className="mt-0.5 flex-row items-center gap-1">
                              <Text className="text-[9px] font-medium text-slate-500" numberOfLines={1}>
                                {s.employee_code}
                              </Text>
                              {onLeave ? (
                                <View className="rounded bg-amber-100 px-1 py-0">
                                  <Text className="text-[8px] font-extrabold text-amber-800">LV</Text>
                                </View>
                              ) : prevAbsent >= 2 ? (
                                <View className="rounded bg-red-100 px-1 py-0">
                                  <Text className="text-[8px] font-extrabold text-red-700">
                                    {prevAbsent}A
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {/* Middle Scrollable: Previous 6 Days */}
                    <ScrollView
                      ref={historyScrollRef}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={{ flex: 1 }}
                      contentContainerStyle={{ flexGrow: 1 }}
                      onContentSizeChange={() => historyScrollRef.current?.scrollToEnd({ animated: false })}
                    >
                      <View style={{ flex: 1 }}>
                        <View
                          style={{
                            height: BOARD_HEADER_HEIGHT,
                            flexDirection: 'row',
                            backgroundColor: '#F4F9FF',
                            borderBottomWidth: 1,
                            borderBottomColor: '#CBD5E1',
                          }}
                        >
                          {prev6Days.map((d) => (
                            <View
                              key={d.iso}
                              style={{
                                flex: 1,
                                minWidth: 33,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: d.holidayTitle
                                  ? '#F5F3FF'
                                  : d.isSunday
                                  ? '#F1F5F9'
                                  : 'transparent',
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: 9,
                                  fontWeight: '700',
                                  color: d.holidayTitle ? '#6D28D9' : d.isSunday ? '#DC2626' : '#64748B',
                                }}
                              >
                                {d.weekdayShort.slice(0, 2)}
                              </Text>
                              <Text
                                style={{
                                  fontSize: 11,
                                  fontWeight: '800',
                                  color: d.holidayTitle ? '#6D28D9' : d.isSunday ? '#94A3B8' : '#334155',
                                }}
                              >
                                {d.dayNum}
                              </Text>
                            </View>
                          ))}
                        </View>

                        {filteredStaff.slice(0, limit).map((s, idx) => {
                          const inner = historyByStaff.get(s.id);
                          return (
                            <View
                              key={s.id}
                              style={{
                                height: BOARD_ROW_HEIGHT,
                                flexDirection: 'row',
                                backgroundColor: idx % 2 === 1 ? '#FAFBFD' : '#FFFFFF',
                                borderBottomWidth: idx === Math.min(limit, filteredStaff.length) - 1 ? 0 : 1,
                                borderBottomColor: '#F1F5F9',
                              }}
                            >
                              {prev6Days.map((d) => {
                                const rec = inner?.get(d.iso);
                                const meta = rec ? STATUS_META[rec.status] : null;
                                return (
                                  <View
                                    key={d.iso}
                                    style={{
                                      flex: 1,
                                      minWidth: 33,
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      backgroundColor: d.holidayTitle
                                        ? '#FAF5FF'
                                        : d.isSunday
                                        ? '#F8FAFC'
                                        : 'transparent',
                                    }}
                                  >
                                    {meta ? (
                                      <View
                                        style={{
                                          width: 24,
                                          height: 24,
                                          borderRadius: 7,
                                          backgroundColor: meta.activeBg,
                                          borderWidth: 1,
                                          borderColor: meta.activeBorder,
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                        }}
                                      >
                                        <Text style={{ fontSize: 9, fontWeight: '800', color: meta.activeText }}>
                                          {meta.short}
                                        </Text>
                                      </View>
                                    ) : d.holidayTitle ? (
                                      <Text style={{ fontSize: 8, fontWeight: '800', color: '#7C3AED' }}>
                                        HOL
                                      </Text>
                                    ) : d.isSunday ? (
                                      <Text style={{ fontSize: 8, fontWeight: '700', color: '#94A3B8' }}>
                                        OFF
                                      </Text>
                                    ) : (
                                      <Text style={{ fontSize: 11, fontWeight: '600', color: '#CBD5E1' }}>
                                        ·
                                      </Text>
                                    )}
                                  </View>
                                );
                              })}
                            </View>
                          );
                        })}
                      </View>
                    </ScrollView>

                    {/* Pinned Right: Selected Day Column */}
                    <View
                      style={{
                        width: 56,
                        borderLeftWidth: 1.5,
                        borderLeftColor: '#93C5FD',
                        backgroundColor: '#F4F9FF',
                      }}
                    >
                      <View
                        style={{
                          height: BOARD_HEADER_HEIGHT,
                          backgroundColor: '#E8F0FE',
                          borderBottomWidth: 1,
                          borderBottomColor: '#93C5FD',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text style={{ fontSize: 8, fontWeight: '800', color: '#002776' }}>
                          {selectedDayCol.iso === todayIsoDate()
                            ? 'TODAY'
                            : selectedDayCol.weekdayShort.toUpperCase()}
                        </Text>
                        <Text style={{ fontSize: 12, fontWeight: '900', color: '#002776' }}>
                          {selectedDayCol.dayNum}
                        </Text>
                      </View>

                      {filteredStaff.slice(0, limit).map((s, idx) => {
                        const current = getEffectiveStatus(s.id);
                        const meta = STATUS_META[current];
                        const isChanged = Boolean(dirtyIds[s.id] && drafts[s.id]?.status !== getBaselineStatus(s.id));
                        const isSaved = savedDailyMap.has(s.id);
                        return (
                          <View
                            key={s.id}
                            style={{
                              height: BOARD_ROW_HEIGHT,
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: idx % 2 === 1 ? '#EDF4FF' : '#F4F9FF',
                              borderBottomWidth: idx === Math.min(limit, filteredStaff.length) - 1 ? 0 : 1,
                              borderBottomColor: '#DBEAFE',
                            }}
                          >
                            <TouchableOpacity
                              activeOpacity={0.72}
                              disabled={!canManage}
                              onPress={() => cycleStaffStatus(s)}
                              onLongPress={() => openDetailDrawer(s)}
                              accessibilityRole="button"
                              accessibilityLabel={`Mark ${s.name} as ${meta.label}`}
                              style={{
                                width: 40,
                                height: 32,
                                borderRadius: 9,
                                backgroundColor: meta.activeBg,
                                borderWidth: isChanged ? 2 : 1.5,
                                borderColor: meta.activeBorder,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '900', color: meta.activeText }}>
                                {meta.short}
                              </Text>
                              {isSaved && !isChanged ? (
                                <View
                                  style={{
                                    position: 'absolute',
                                    top: 2,
                                    right: 2,
                                    width: 5,
                                    height: 5,
                                    borderRadius: 3,
                                    backgroundColor: meta.activeBorder,
                                  }}
                                />
                              ) : null}
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                </View>

                {/* Compact Legend */}
                <View className="mt-2.5 mb-2 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
                  {MARK_OPTIONS.map((opt) => (
                    <View key={opt.key} className="flex-row items-center">
                      <View
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 3,
                          backgroundColor: opt.activeBg,
                          borderWidth: 1,
                          borderColor: opt.activeBorder,
                        }}
                      />
                      <Text className="ml-1 text-[9px] font-semibold text-slate-600">
                        {opt.short}: {opt.label}
                      </Text>
                    </View>
                  ))}
                  <Text className="text-[9px] font-semibold text-indigo-700">LV: Leave</Text>
                  <Text className="text-[9px] font-semibold text-purple-700">HOL: Holiday</Text>
                  <Text className="text-[9px] font-semibold text-slate-500">OFF: Sun</Text>
                </View>

                <LoadMoreBar
                  shown={Math.min(limit, filteredStaff.length)}
                  total={filteredStaff.length}
                  hasMore={limit < filteredStaff.length}
                  onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                  label="staff members"
                />
              </>
            ) : (
              <>
                {filteredStaff.slice(0, limit).map((s) => {
                  const draft = drafts[s.id];
                  const currentStatus = getEffectiveStatus(s.id);
                  const isDirty = Boolean(dirtyIds[s.id] && draft?.status !== getBaselineStatus(s.id));
                  const isSaved = savedDailyMap.has(s.id);
                  const approvedLeave = approvedLeaveMap.get(s.id);
                  const leaveLocked = Boolean(
                    approvedLeave && !overriddenLeaveIds[s.id] && currentStatus === 'leave'
                  );
                  const inner = historyByStaff.get(s.id);
                  return (
                    <Card key={s.id} className="mb-3">
                      <View className="flex-row items-center justify-between">
                        <View className="flex-1 flex-row items-center pr-2">
                          <PersonAvatar name={s.name} size={36} />
                          <View className="ml-2.5 flex-1">
                            <Text className="text-sm font-bold text-slate-900" numberOfLines={1}>
                              {s.name}
                            </Text>
                            <Text className="text-[11px] text-slate-500" numberOfLines={1}>
                              {s.employee_code}
                              {draft?.check_in ? ` · In ${draft.check_in}` : ''}
                              {draft?.check_out ? ` · Out ${draft.check_out}` : ''}
                            </Text>
                          </View>
                        </View>
                        <View className="items-end">
                          <Badge
                            label={
                              isDirty
                                ? `${titleCaseStatus(currentStatus)}*`
                                : isSaved
                                ? titleCaseStatus(currentStatus)
                                : `${titleCaseStatus(currentStatus)} (default)`
                            }
                            tone={statusTone(currentStatus)}
                          />
                          <View className="mt-1 flex-row gap-1">
                            {prev6Days.map((d) => {
                              const rec = inner?.get(d.iso);
                              const m = rec ? STATUS_META[rec.status] : null;
                              return (
                                <View
                                  key={d.iso}
                                  style={{
                                    width: 14,
                                    height: 14,
                                    borderRadius: 4,
                                    backgroundColor: m
                                      ? m.activeBg
                                      : d.holidayTitle
                                      ? '#F5F3FF'
                                      : d.isSunday
                                      ? '#F1F5F9'
                                      : '#F8FAFC',
                                    borderWidth: 1,
                                    borderColor: m ? m.activeBorder : '#E2E8F0',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontSize: 7,
                                      fontWeight: '800',
                                      color: m ? m.activeText : '#94A3B8',
                                    }}
                                  >
                                    {m ? m.short.slice(0, 1) : d.holidayTitle ? 'H' : d.isSunday ? 'O' : '·'}
                                  </Text>
                                </View>
                              );
                            })}
                          </View>
                        </View>
                      </View>

                      {approvedLeave ? (
                        <View className="mt-2.5 flex-row items-start rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2">
                          <AlertTriangle size={13} color="#B45309" style={{ marginTop: 1 }} />
                          <View className="ml-1.5 flex-1">
                            <Text className="text-[11px] font-bold text-amber-900">
                              On Approved {approvedLeave.leave_types?.name ?? 'Leave'}
                            </Text>
                            <Text className="text-[10px] text-amber-800">
                              {formatDate(approvedLeave.from_date)} – {formatDate(approvedLeave.to_date)}
                              {approvedLeave.reason ? ` · ${approvedLeave.reason}` : ''}
                            </Text>
                          </View>
                        </View>
                      ) : null}

                      {leaveLocked ? (
                        <View className="mt-2.5 flex-row items-center justify-between gap-2">
                          <View
                            className="flex-1 flex-row items-center justify-center rounded-lg border py-1.5"
                            style={{
                              backgroundColor: STATUS_META.leave.activeBg,
                              borderColor: STATUS_META.leave.activeBorder,
                            }}
                          >
                            <Text className="text-[11px] font-bold" style={{ color: STATUS_META.leave.activeText }}>
                              Leave (Approved)
                            </Text>
                          </View>
                          {canManage ? (
                            <TouchableOpacity
                              onPress={() => setStatus(s, 'present')}
                              className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5"
                            >
                              <Text className="text-[11px] font-bold text-amber-800">
                                Mark Present?
                              </Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      ) : (
                        <View className="mt-2.5 flex-row gap-2">
                          {MARK_OPTIONS.map((opt) => {
                            const selected = currentStatus === opt.key;
                            return (
                              <TouchableOpacity
                                key={opt.key}
                                disabled={!canManage}
                                onPress={() => setStatus(s, opt.key)}
                                className="flex-1 items-center rounded-lg border py-1.5"
                                style={{
                                  backgroundColor: selected ? opt.activeBg : '#FFFFFF',
                                  borderColor: selected ? opt.activeBorder : '#CBD5E1',
                                }}
                              >
                                <Text
                                  className="text-xs font-bold"
                                  style={{ color: selected ? opt.activeText : '#475569' }}
                                >
                                  {opt.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      )}

                      {draft?.remarks ? (
                        <Text className="mt-2 text-[11px] italic text-slate-500" numberOfLines={2}>
                          Note: {draft.remarks}
                        </Text>
                      ) : null}

                      {canManage ? (
                        <View className="mt-2.5 flex-row items-center justify-between border-t border-slate-100 pt-2">
                          <TouchableOpacity
                            onPress={() => openDetailDrawer(s)}
                            className="flex-row items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1"
                          >
                            <Clock size={12} color="#475569" />
                            <Text className="ml-1 text-[11px] font-semibold text-slate-700">
                              Time / Note
                            </Text>
                          </TouchableOpacity>
                          {draft?.existingId ? (
                            <RowActions
                              compact
                              onEdit={() => openDetailDrawer(s)}
                              onDelete={() => setDeleteTarget({ id: draft.existingId!, name: s.name })}
                            />
                          ) : null}
                        </View>
                      ) : null}
                    </Card>
                  );
                })}
                <LoadMoreBar
                  shown={Math.min(limit, filteredStaff.length)}
                  total={filteredStaff.length}
                  hasMore={limit < filteredStaff.length}
                  onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                  label="staff members"
                />
              </>
            )}
          </>
        ) : (
          <>
            {monthlyQ.isLoading ? (
              <LoadingState message="Calculating monthly staff summary..." />
            ) : monthlyQ.error ? (
              <ErrorState message={getErrorMessage(monthlyQ.error)} onRetry={() => void monthlyQ.refetch()} />
            ) : monthlySummary.length === 0 ? (
              <EmptyState
                title="No attendance recorded"
                description={`No staff attendance logs found for ${monthBounds.label}.`}
              />
            ) : (
              <>
                {monthlySummary.slice(0, limit).map((m) => {
                  const attended = m.present + m.late + m.half_day * 0.5;
                  const pct = m.total > 0 ? Math.round((attended / m.total) * 100) : 0;
                  return (
                    <TouchableOpacity
                      key={m.staff_id}
                      activeOpacity={0.82}
                      onPress={() => openStaffCalendar(m.staff_id)}
                    >
                      <Card className="mb-3">
                        <View className="flex-row items-center justify-between">
                          <View className="flex-1 flex-row items-center pr-2">
                            <PersonAvatar name={m.name} size={36} />
                            <View className="ml-2.5 flex-1">
                              <Text className="text-sm font-bold text-slate-900" numberOfLines={1}>
                                {m.name}
                              </Text>
                              <Text className="text-[11px] text-slate-500">
                                {m.employee_code} · {m.total} day{m.total === 1 ? '' : 's'} logged
                              </Text>
                            </View>
                          </View>
                          <View className="flex-row items-center gap-1.5">
                            <Badge
                              label={`${pct}%`}
                              tone={pct >= 90 ? 'success' : pct >= 75 ? 'warning' : 'danger'}
                            />
                            <ChevronRight size={15} color="#94A3B8" />
                          </View>
                        </View>
                        <View className="mt-2.5 flex-row justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                          <Text className="text-[11px] font-bold text-emerald-700">P: {m.present}</Text>
                          <Text className="text-[11px] font-bold text-red-600">A: {m.absent}</Text>
                          <Text className="text-[11px] font-bold text-amber-600">L: {m.late}</Text>
                          <Text className="text-[11px] font-bold text-sky-700">HD: {m.half_day}</Text>
                          <Text className="text-[11px] font-bold text-indigo-700">LV: {m.leave}</Text>
                        </View>
                        <View className="mt-2 flex-row items-center justify-end">
                          <CalendarDays size={12} color="#002776" />
                          <Text className="ml-1 text-[10px] font-semibold text-indigo-700">
                            Tap to view monthly calendar
                          </Text>
                        </View>
                      </Card>
                    </TouchableOpacity>
                  );
                })}
                <LoadMoreBar
                  shown={Math.min(limit, monthlySummary.length)}
                  total={monthlySummary.length}
                  hasMore={limit < monthlySummary.length}
                  onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                  label="staff summaries"
                />
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* Detail / Quick Picker Drawer (7-day history, Present/Absent, Check-in/out, Remarks) */}
      <BottomDrawer
        visible={Boolean(editingStaff)}
        title={editingStaff?.name ?? 'Staff Attendance'}
        subtitle={editingStaff ? `${editingStaff.employee_code} · ${formatDate(date)}` : undefined}
        error={detailErr}
        onClose={() => setEditingStaff(null)}
        footer={
          canManage ? (
            <View className="flex-row gap-2">
              {detailForm.existingId ? (
                <Button
                  label="Delete"
                  variant="danger"
                  size="sm"
                  onPress={() => {
                    const target = { id: detailForm.existingId!, name: editingStaff!.name };
                    setEditingStaff(null);
                    setDeleteTarget(target);
                  }}
                />
              ) : null}
              <View className="flex-1">
                <Button
                  label="Save Attendance"
                  size="sm"
                  loading={saveSingleMut.isPending}
                  onPress={() => saveSingleMut.mutate()}
                />
              </View>
            </View>
          ) : (
            <Button label="Close" variant="secondary" size="sm" onPress={() => setEditingStaff(null)} />
          )
        }
      >
        {editingStaff ? (
          <>
            <Text className="mb-1.5 text-xs font-semibold text-slate-600">Last 7 Days</Text>
            <View className="mb-4 flex-row justify-between gap-1">
              {last7Days.map((d) => {
                const inner = historyByStaff.get(editingStaff.id);
                const rec = d.isSelected ? undefined : inner?.get(d.iso);
                const activeStatus = d.isSelected ? detailForm.status : rec?.status;
                const meta = activeStatus ? STATUS_META[activeStatus] : null;
                return (
                  <View
                    key={d.iso}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingVertical: 6,
                      borderRadius: 10,
                      borderWidth: d.isSelected ? 1.5 : 1,
                      borderColor: d.isSelected
                        ? '#002776'
                        : meta
                        ? meta.activeBorder
                        : d.holidayTitle
                        ? '#C4B5FD'
                        : '#E2E8F0',
                      backgroundColor: meta
                        ? meta.activeBg
                        : d.holidayTitle
                        ? '#F5F3FF'
                        : d.isSunday
                        ? '#F1F5F9'
                        : '#F8FAFC',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 8,
                        fontWeight: '700',
                        color: d.isSelected ? '#002776' : '#64748B',
                      }}
                    >
                      {d.weekdayShort.slice(0, 2)}
                    </Text>
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '800',
                        color: meta ? meta.activeText : d.holidayTitle ? '#6D28D9' : '#334155',
                      }}
                    >
                      {d.dayNum}
                    </Text>
                    <Text
                      style={{
                        fontSize: 8,
                        fontWeight: '800',
                        color: meta ? meta.activeText : d.holidayTitle ? '#6D28D9' : '#94A3B8',
                        marginTop: 1,
                      }}
                    >
                      {meta ? meta.short : d.holidayTitle ? 'HOL' : d.isSunday ? 'OFF' : '—'}
                    </Text>
                  </View>
                );
              })}
            </View>
          </>
        ) : null}

        <Text className="mb-1 text-xs font-semibold text-slate-600">Status *</Text>
        {editingStaff &&
        approvedLeaveMap.has(editingStaff.id) &&
        !overriddenLeaveIds[editingStaff.id] &&
        detailForm.status === 'leave' ? (
          <View className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
            <Text className="text-xs font-bold text-amber-900">
              On Approved {approvedLeaveMap.get(editingStaff.id)?.leave_types?.name ?? 'Leave'}
            </Text>
            <Text className="mt-0.5 text-[11px] text-amber-800">
              Tap below to confirm overriding Leave to Present.
            </Text>
            <TouchableOpacity
              onPress={() =>
                setLeaveAlertTarget({
                  staff: editingStaff,
                  leave: approvedLeaveMap.get(editingStaff.id)!,
                  nextStatus: 'present',
                  source: 'drawer',
                })
              }
              className="mt-2 self-start rounded-lg border border-amber-400 bg-white px-3 py-1.5"
            >
              <Text className="text-xs font-bold text-amber-900">Override & Mark Present</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View className="mb-3 flex-row gap-2">
            {MARK_OPTIONS.map((opt) => {
              const selected = detailForm.status === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  disabled={!canManage}
                  onPress={() => {
                    if (
                      editingStaff &&
                      approvedLeaveMap.has(editingStaff.id) &&
                      opt.key !== 'leave' &&
                      !overriddenLeaveIds[editingStaff.id]
                    ) {
                      setLeaveAlertTarget({
                        staff: editingStaff,
                        leave: approvedLeaveMap.get(editingStaff.id)!,
                        nextStatus: opt.key,
                        source: 'drawer',
                      });
                      return;
                    }
                    setDetailForm((f) => ({ ...f, status: opt.key }));
                  }}
                  className="flex-1 items-center rounded-xl border py-2.5"
                  style={{
                    backgroundColor: selected ? opt.activeBg : '#FFFFFF',
                    borderColor: selected ? opt.activeBorder : '#CBD5E1',
                    borderWidth: selected ? 2 : 1,
                  }}
                >
                  <Text
                    className="text-xs font-bold"
                    style={{ color: selected ? opt.activeText : '#475569' }}
                  >
                    {opt.short} · {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <View className="flex-row gap-2">
          <View className="flex-1">
            <TimePickerField
              label="Check-in Time"
              value={detailForm.check_in}
              onChange={(v) => setDetailForm((f) => ({ ...f, check_in: v }))}
            />
          </View>
          <View className="flex-1">
            <TimePickerField
              label="Check-out Time"
              value={detailForm.check_out}
              onChange={(v) => setDetailForm((f) => ({ ...f, check_out: v }))}
            />
          </View>
        </View>
        <FormField
          label="Remarks"
          value={detailForm.remarks}
          onChangeText={(v) => setDetailForm((f) => ({ ...f, remarks: v }))}
          placeholder="Optional note"
          multiline
          numberOfLines={2}
        />
      </BottomDrawer>

      {/* Monthly Attendance Calendar Bottom Drawer */}
      <BottomDrawer
        visible={Boolean(calendarStaffSummary)}
        title={calendarStaffSummary?.name ?? 'Attendance Calendar'}
        subtitle={
          calendarStaffSummary
            ? `${calendarStaffSummary.employee_code} · ${monthBounds.label}`
            : monthBounds.label
        }
        maxHeightPct="92%"
        onClose={() => {
          setCalendarStaffId(null);
          setSelectedCalDate(null);
        }}
        footer={
          <Button
            label="Close"
            variant="secondary"
            size="sm"
            onPress={() => {
              setCalendarStaffId(null);
              setSelectedCalDate(null);
            }}
          />
        }
      >
        {calendarStaffSummary ? (
          <>
            <View className="mb-3 flex-row items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              <View className="items-center">
                <Text className="text-sm font-extrabold text-emerald-700">{calendarStaffSummary.present}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">P</Text>
              </View>
              <View className="items-center">
                <Text className="text-sm font-extrabold text-red-600">{calendarStaffSummary.absent}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">A</Text>
              </View>
              <View className="items-center">
                <Text className="text-sm font-extrabold text-amber-600">{calendarStaffSummary.late}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">L</Text>
              </View>
              <View className="items-center">
                <Text className="text-sm font-extrabold text-sky-700">{calendarStaffSummary.half_day}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">HD</Text>
              </View>
              <View className="items-center">
                <Text className="text-sm font-extrabold text-indigo-700">{calendarStaffSummary.leave}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">LV</Text>
              </View>
              <Badge
                label={`${
                  calendarStaffSummary.total > 0
                    ? Math.round(
                        ((calendarStaffSummary.present +
                          calendarStaffSummary.late +
                          calendarStaffSummary.half_day * 0.5) /
                          calendarStaffSummary.total) *
                          100
                      )
                    : 0
                }%`}
                tone="brand"
              />
            </View>

            <View className="mb-1.5 flex-row">
              {WEEKDAY_HEADERS.map((wd, idx) => (
                <View key={wd} style={{ flex: 1, alignItems: 'center' }}>
                  <Text
                    className={`text-[10px] font-bold uppercase ${
                      idx === 6 ? 'text-red-500' : 'text-slate-500'
                    }`}
                  >
                    {wd}
                  </Text>
                </View>
              ))}
            </View>

            <View className="rounded-2xl border border-slate-200 bg-white p-1.5">
              {Array.from({ length: calendarCells.length / 7 }).map((_, rowIdx) => (
                <View key={`row-${rowIdx}`} className="flex-row">
                  {calendarCells.slice(rowIdx * 7, rowIdx * 7 + 7).map((cell) => {
                    if (cell.day === null || !cell.iso) {
                      return <View key={cell.key} style={{ flex: 1, margin: 2, height: 44 }} />;
                    }
                    const rec = calendarRecordMap.get(cell.iso);
                    const opt = rec ? STATUS_META[rec.status] : null;
                    const isSelected = selectedCalDate === cell.iso;
                    const isToday = cell.iso === todayIsoDate();

                    const bg = opt ? opt.activeBg : cell.isSunday ? '#F8FAFC' : '#FFFFFF';
                    const border = isSelected
                      ? '#002776'
                      : opt
                      ? opt.activeBorder
                      : isToday
                      ? '#6366F1'
                      : '#E2E8F0';
                    const textColor = opt ? opt.activeText : cell.isSunday ? '#94A3B8' : '#334155';

                    return (
                      <TouchableOpacity
                        key={cell.key}
                        activeOpacity={0.8}
                        onPress={() => setSelectedCalDate(cell.iso!)}
                        style={{
                          flex: 1,
                          margin: 2,
                          height: 44,
                          borderRadius: 10,
                          borderWidth: isSelected ? 2 : 1,
                          borderColor: border,
                          backgroundColor: bg,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: textColor }}>
                          {cell.day}
                        </Text>
                        {opt ? (
                          <Text style={{ fontSize: 8, fontWeight: '800', color: opt.activeText, marginTop: 1 }}>
                            {opt.short}
                          </Text>
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>

            {selectedCalDate ? (
              <View className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <View className="flex-row items-center justify-between">
                  <View className="flex-1 pr-2">
                    <Text className="text-xs font-extrabold text-slate-900">
                      {formatDate(selectedCalDate)}
                    </Text>
                    {selectedCalRecord ? (
                      <Text className="mt-0.5 text-[11px] text-slate-600">
                        {selectedCalRecord.check_in
                          ? `In: ${isoToHHMM(selectedCalRecord.check_in)}`
                          : 'In: —'}
                        {' · '}
                        {selectedCalRecord.check_out
                          ? `Out: ${isoToHHMM(selectedCalRecord.check_out)}`
                          : 'Out: —'}
                      </Text>
                    ) : (
                      <Text className="mt-0.5 text-[11px] text-slate-500">
                        No attendance recorded on this date.
                      </Text>
                    )}
                    {selectedCalRecord?.remarks ? (
                      <Text className="mt-1 text-[11px] italic text-slate-600">
                        Note: {selectedCalRecord.remarks}
                      </Text>
                    ) : null}
                  </View>
                  {selectedCalRecord ? (
                    <Badge
                      label={titleCaseStatus(selectedCalRecord.status)}
                      tone={statusTone(selectedCalRecord.status)}
                    />
                  ) : (
                    <Badge label="Unmarked" tone="neutral" />
                  )}
                </View>

                {canManage ? (
                  <View className="mt-2.5 flex-row justify-end">
                    <TouchableOpacity
                      onPress={() => {
                        const targetStaff = staffList.find((s) => s.id === calendarStaffSummary.staff_id);
                        if (!targetStaff) return;
                        setCalendarStaffId(null);
                        setDate(selectedCalDate);
                        setDetailErr(null);
                        setEditingStaff(targetStaff);
                        setDetailForm(
                          selectedCalRecord
                            ? {
                                status: selectedCalRecord.status,
                                check_in: isoToHHMM(selectedCalRecord.check_in),
                                check_out: isoToHHMM(selectedCalRecord.check_out),
                                remarks: selectedCalRecord.remarks ?? '',
                                existingId: selectedCalRecord.id,
                              }
                            : { status: 'absent', check_in: '', check_out: '', remarks: '' }
                        );
                      }}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5"
                    >
                      <Text className="text-[11px] font-bold text-indigo-700">
                        {selectedCalRecord ? 'Edit This Day' : 'Mark This Day'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            ) : null}

            <View className="mt-3 flex-row flex-wrap justify-between gap-2 px-1">
              {MARK_OPTIONS.map((opt) => (
                <View key={opt.key} className="flex-row items-center">
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 3,
                      backgroundColor: opt.activeBg,
                      borderWidth: 1,
                      borderColor: opt.activeBorder,
                    }}
                  />
                  <Text className="ml-1 text-[10px] font-semibold text-slate-600">
                    {opt.short}: {opt.label}
                  </Text>
                </View>
              ))}
              <Text className="text-[10px] font-semibold text-indigo-700">LV: Leave</Text>
            </View>
          </>
        ) : null}
      </BottomDrawer>

      {/* Filter Staff Attendance Bottom Drawer */}
      <BottomDrawer
        visible={filterOpen}
        title="Filter Staff Attendance"
        subtitle={mode === 'daily' ? 'Filter by status and department' : 'Filter monthly summary by department'}
        onClose={() => setFilterOpen(false)}
        footer={
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button
                label="Reset"
                variant="secondary"
                size="sm"
                onPress={() => {
                  setDraftStatus('all');
                  setDraftDept('all');
                }}
              />
            </View>
            <View className="flex-1">
              <Button
                label="Apply Filters"
                size="sm"
                onPress={() => {
                  setAppliedStatus(draftStatus);
                  setAppliedDept(draftDept);
                  setLimit(PAGE_SIZE);
                  setFilterOpen(false);
                }}
              />
            </View>
          </View>
        }
      >
        {mode === 'daily' ? (
          <>
            <Text className="mb-1.5 text-xs font-semibold text-slate-600">Status</Text>
            <View className="mb-4 flex-row flex-wrap gap-2">
              {(['all', 'on_leave', 'unmarked', 'present', 'absent'] as StaffStatusFilter[]).map((st) => {
                const active = draftStatus === st;
                return (
                  <TouchableOpacity
                    key={st}
                    onPress={() => setDraftStatus(st)}
                    className={`min-h-[34px] flex-row items-center rounded-xl border px-3 py-1.5 ${
                      active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-200 bg-white'
                    }`}
                  >
                    {active ? <Check size={12} color="#FFFFFF" style={{ marginRight: 4 }} /> : null}
                    <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                      {statusFilterLabelFor(st)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : null}

        <Text className="mb-1.5 text-xs font-semibold text-slate-600">Department</Text>
        <View className="mb-2 flex-row flex-wrap gap-2">
          <TouchableOpacity
            onPress={() => setDraftDept('all')}
            className={`min-h-[34px] flex-row items-center rounded-xl border px-3 py-1.5 ${
              draftDept === 'all' ? 'border-indigo-700 bg-indigo-700' : 'border-slate-200 bg-white'
            }`}
          >
            {draftDept === 'all' ? <Check size={12} color="#FFFFFF" style={{ marginRight: 4 }} /> : null}
            <Text className={`text-xs font-semibold ${draftDept === 'all' ? 'text-white' : 'text-slate-700'}`}>
              All Departments
            </Text>
          </TouchableOpacity>
          {departmentOptions.map((dept) => {
            const active = draftDept === dept.id;
            return (
              <TouchableOpacity
                key={dept.id}
                onPress={() => setDraftDept(dept.id)}
                className={`min-h-[34px] flex-row items-center rounded-xl border px-3 py-1.5 ${
                  active ? 'border-teal-700 bg-teal-50' : 'border-slate-200 bg-white'
                }`}
              >
                {active ? <Check size={12} color="#0F766E" style={{ marginRight: 4 }} /> : null}
                <Text className={`text-xs font-semibold ${active ? 'text-teal-800' : 'text-slate-700'}`}>
                  {dept.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(leaveAlertTarget)}
        title="Staff Is On Approved Leave"
        message={
          leaveAlertTarget
            ? `${leaveAlertTarget.staff.name} has an approved ${
                leaveAlertTarget.leave.leave_types?.name ?? 'leave'
              } (${formatDate(leaveAlertTarget.leave.from_date)} – ${formatDate(
                leaveAlertTarget.leave.to_date
              )}). Are you sure you want to override Leave and mark ${titleCaseStatus(
                leaveAlertTarget.nextStatus
              )}?`
            : ''
        }
        confirmLabel={
          leaveAlertTarget ? `Yes, Mark ${titleCaseStatus(leaveAlertTarget.nextStatus)}` : 'Confirm'
        }
        cancelLabel="Keep Leave"
        onCancel={() => setLeaveAlertTarget(null)}
        onConfirm={() => {
          if (!leaveAlertTarget) return;
          const { staff, nextStatus, source } = leaveAlertTarget;
          setOverriddenLeaveIds((prev) => ({ ...prev, [staff.id]: true }));
          if (source === 'drawer') {
            setDetailForm((f) => ({ ...f, status: nextStatus }));
          } else {
            applyStatus(staff.id, nextStatus);
          }
          setLeaveAlertTarget(null);
          appToast.warning(
            `Leave overridden for ${staff.name}. Tap Submit to confirm ${titleCaseStatus(nextStatus)}.`
          );
        }}
      />

      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title="Remove Attendance Record?"
        message={`Delete attendance entry for ${deleteTarget?.name ?? ''} on ${formatDate(date)}?`}
        confirmLabel="Delete"
        destructive
        loading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
      />
    </View>
  );
}
