import React, { useEffect, useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarDays, Check, CheckCheck, ChevronRight, Clock, Save, Search, SlidersHorizontal, X } from 'lucide-react-native';
import {
  staffService,
  type ApprovedLeaveOnDate,
  type StaffAttendanceRow,
  type StaffAttendanceStatus,
} from '@/services/api';
import type { StaffMember } from '@/types/database';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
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

const PAGE_SIZE = 15;

const STATUS_OPTIONS: Array<{
  key: StaffAttendanceStatus;
  short: string;
  label: string;
  activeBg: string;
  activeBorder: string;
  activeText: string;
}> = [
  { key: 'present', short: 'P', label: 'Present', activeBg: '#DCFCE7', activeBorder: '#16A34A', activeText: '#15803D' },
  { key: 'absent', short: 'A', label: 'Absent', activeBg: '#FEE2E2', activeBorder: '#DC2626', activeText: '#B91C1C' },
  { key: 'late', short: 'L', label: 'Late', activeBg: '#FEF3C7', activeBorder: '#D97706', activeText: '#B45309' },
  { key: 'half_day', short: 'HD', label: 'Half Day', activeBg: '#E0F2FE', activeBorder: '#0284C7', activeText: '#0369A1' },
  { key: 'leave', short: 'LV', label: 'Leave', activeBg: '#EFF4FF', activeBorder: '#002776', activeText: '#001F5E' },
];

type DraftEntry = {
  status: StaffAttendanceStatus;
  check_in: string; // HH:MM
  check_out: string; // HH:MM
  remarks: string;
  existingId?: string;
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

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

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

  const [mode, setMode] = useState<'daily' | 'monthly'>('daily');
  const [date, setDate] = useState(todayIsoDate());
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>({});
  const [dirtyIds, setDirtyIds] = useState<Record<string, boolean>>({});
  const [overriddenLeaveIds, setOverriddenLeaveIds] = useState<Record<string, boolean>>({});

  // Compact Filter Bottom Drawer state
  type StaffStatusFilter = 'all' | 'on_leave' | 'unmarked' | StaffAttendanceStatus;
  const [appliedStatus, setAppliedStatus] = useState<StaffStatusFilter>('all');
  const [appliedDept, setAppliedDept] = useState<string>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<StaffStatusFilter>('all');
  const [draftDept, setDraftDept] = useState<string>('all');

  // Confirmation alert when trying to mark a staff member on approved leave as Present
  const [leaveAlertTarget, setLeaveAlertTarget] = useState<{
    staff: StaffMember;
    leave: ApprovedLeaveOnDate;
    nextStatus: StaffAttendanceStatus;
    source: 'card' | 'drawer';
  } | null>(null);

  // Detail drawer for check-in / check-out / remarks
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [detailErr, setDetailErr] = useState<string | null>(null);
  const [detailForm, setDetailForm] = useState<DraftEntry>({
    status: 'present',
    check_in: '',
    check_out: '',
    remarks: '',
  });
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  // Monthly Attendance Calendar drawer state
  const [calendarStaffId, setCalendarStaffId] = useState<string | null>(null);
  const [selectedCalDate, setSelectedCalDate] = useState<string | null>(null);

  const monthBounds = useMemo(() => getMonthBounds(date), [date]);

  const dailyQ = useQuery({
    queryKey: ['staff-attendance', date],
    queryFn: () => staffService.getAttendance(date),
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

  const approvedLeaveMap = useMemo(() => {
    const map = new Map<string, ApprovedLeaveOnDate>();
    for (const lv of approvedLeavesQ.data ?? []) {
      map.set(lv.staff_id, lv);
    }
    return map;
  }, [approvedLeavesQ.data]);

  // Sync fetched daily records + approved leaves into editable draft map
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

  const activeStaff = useMemo(
    () => staffList.filter((s) => s.is_active),
    [staffList]
  );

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
        if (appliedStatus === 'unmarked' && drafts[s.id]) return false;
        if (
          appliedStatus !== 'all' &&
          appliedStatus !== 'on_leave' &&
          appliedStatus !== 'unmarked' &&
          drafts[s.id]?.status !== appliedStatus
        ) {
          return false;
        }
        if (!qLower) return true;
        return (
          s.name.toLowerCase().includes(qLower) ||
          (s.employee_code ?? '').toLowerCase().includes(qLower)
        );
      }),
    [activeStaff, qLower, appliedDept, appliedStatus, approvedLeaveMap, drafts]
  );

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let lateOrHalf = 0;
    let leave = 0;
    for (const s of activeStaff) {
      const st = drafts[s.id]?.status;
      if (st === 'present') present++;
      else if (st === 'absent') absent++;
      else if (st === 'late' || st === 'half_day') lateOrHalf++;
      else if (st === 'leave') leave++;
    }
    return { present, absent, lateOrHalf, leave };
  }, [activeStaff, drafts]);

  const applyStatus = (staffId: string, status: StaffAttendanceStatus) => {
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
    setDirtyIds((prev) => ({ ...prev, [staffId]: true }));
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

  const markAllPresent = () => {
    if (!canManage || filteredStaff.length === 0) return;
    let markedCount = 0;
    let skippedLeaveCount = 0;
    const nextDrafts = { ...drafts };
    const nextDirty = { ...dirtyIds };

    for (const s of filteredStaff) {
      const onLeave = approvedLeaveMap.has(s.id) && !overriddenLeaveIds[s.id];
      if (onLeave) {
        skippedLeaveCount++;
        if (!nextDrafts[s.id]) {
          const lv = approvedLeaveMap.get(s.id)!;
          nextDrafts[s.id] = {
            status: 'leave',
            check_in: '',
            check_out: '',
            remarks: `Approved ${lv.leave_types?.name ?? 'Leave'}`,
          };
          nextDirty[s.id] = true;
        }
        continue;
      }
      markedCount++;
      nextDrafts[s.id] = {
        status: 'present',
        check_in: nextDrafts[s.id]?.check_in ?? '',
        check_out: nextDrafts[s.id]?.check_out ?? '',
        remarks: nextDrafts[s.id]?.remarks ?? '',
        existingId: nextDrafts[s.id]?.existingId,
      };
      nextDirty[s.id] = true;
    }

    setDrafts(nextDrafts);
    setDirtyIds(nextDirty);
    if (skippedLeaveCount > 0) {
      appToast.warning(
        `Marked ${markedCount} staff Present. ${skippedLeaveCount} on approved leave kept as Leave.`
      );
    } else {
      appToast.info(`Marked ${markedCount} staff as Present (tap Save to persist).`);
    }
  };

  const saveBulkMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School context missing.');
      const ids = Object.keys(dirtyIds).filter((id) => dirtyIds[id] && drafts[id]);
      if (ids.length === 0) {
        throw new Error('No unsaved changes. Mark at least one staff member first.');
      }
      const rows = ids.map((staff_id) => {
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
      setDirtyIds({});
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['staff-attendance', date] }),
        qc.invalidateQueries({ queryKey: ['staff-attendance-monthly'] }),
      ]);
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

  const dirtyCount = Object.values(dirtyIds).filter(Boolean).length;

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

  return (
    <>
      {/* Sub-mode Toggle */}
      <View className="mb-3 flex-row rounded-xl bg-slate-100 p-1">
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
            <View className="mb-3 flex-row items-start rounded-xl border border-amber-300 bg-amber-50 p-3">
              <AlertTriangle size={16} color="#B45309" style={{ marginTop: 1 }} />
              <View className="ml-2 flex-1">
                <Text className="text-xs font-bold text-amber-900">
                  {onLeaveTodayCount} staff member{onLeaveTodayCount === 1 ? '' : 's'} on approved leave
                </Text>
                <Text className="mt-0.5 text-[11px] text-amber-800">
                  Showing Leave only for them. Overriding to Present requires confirmation.
                </Text>
              </View>
            </View>
          ) : null}

          {/* Compact Summary Strip */}
          <Card className="mb-3 p-3">
            <View className="flex-row items-center justify-between">
              <View className="flex-1 items-center">
                <Text className="text-lg font-extrabold text-emerald-700">{counts.present}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">Present</Text>
              </View>
              <View className="h-7 w-px bg-slate-200" />
              <View className="flex-1 items-center">
                <Text className="text-lg font-extrabold text-red-600">{counts.absent}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">Absent</Text>
              </View>
              <View className="h-7 w-px bg-slate-200" />
              <View className="flex-1 items-center">
                <Text className="text-lg font-extrabold text-amber-600">{counts.lateOrHalf}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">Late / Half</Text>
              </View>
              <View className="h-7 w-px bg-slate-200" />
              <View className="flex-1 items-center">
                <Text className="text-lg font-extrabold text-indigo-700">{counts.leave}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">Leave</Text>
              </View>
            </View>
          </Card>

          {/* Action Row */}
          {canManage ? (
            <View className="mb-3 flex-row gap-2">
              <View className="flex-1">
                <Button
                  label="Mark All Present"
                  variant="secondary"
                  size="sm"
                  icon={<CheckCheck size={14} color="#334155" />}
                  onPress={markAllPresent}
                  disabled={filteredStaff.length === 0}
                />
              </View>
              <View className="flex-1">
                <Button
                  label={dirtyCount > 0 ? `Save (${dirtyCount})` : 'Save'}
                  size="sm"
                  icon={<Save size={14} color="#FFFFFF" />}
                  loading={saveBulkMut.isPending}
                  onPress={() => saveBulkMut.mutate()}
                  disabled={dirtyCount === 0}
                />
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
          ) : (
            <>
              {filteredStaff.slice(0, limit).map((s) => {
                const draft = drafts[s.id];
                const isDirty = Boolean(dirtyIds[s.id]);
                const approvedLeave = approvedLeaveMap.get(s.id);
                const leaveLocked = Boolean(
                  approvedLeave &&
                    !overriddenLeaveIds[s.id] &&
                    (!draft || draft.status === 'leave')
                );
                const leaveOpt = STATUS_OPTIONS.find((o) => o.key === 'leave')!;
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
                      <View className="flex-row items-center gap-1.5">
                        {draft ? (
                          <Badge
                            label={isDirty ? `${titleCaseStatus(draft.status)}*` : titleCaseStatus(draft.status)}
                            tone={statusTone(draft.status)}
                          />
                        ) : (
                          <Badge label="Unmarked" tone="neutral" />
                        )}
                      </View>
                    </View>

                    {/* Approved Leave Banner */}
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

                    {/* Status Pill Selector: show Leave ONLY when staff has approved leave */}
                    {leaveLocked ? (
                      <View className="mt-2.5 flex-row items-center justify-between gap-2">
                        <View
                          className="flex-1 flex-row items-center justify-center rounded-lg border py-1.5"
                          style={{
                            backgroundColor: leaveOpt.activeBg,
                            borderColor: leaveOpt.activeBorder,
                          }}
                        >
                          <Text className="text-[11px] font-bold" style={{ color: leaveOpt.activeText }}>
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
                      <View className="mt-2.5 flex-row gap-1.5">
                        {STATUS_OPTIONS.map((opt) => {
                          const selected = draft?.status === opt.key;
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
                                className="text-[11px] font-bold"
                                style={{ color: selected ? opt.activeText : '#475569' }}
                              >
                                {opt.short}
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
                          onPress={() => {
                            setDetailErr(null);
                            setEditingStaff(s);
                            setDetailForm(
                              draft
                                ? { ...draft }
                                : { status: 'present', check_in: '', check_out: '', remarks: '' }
                            );
                          }}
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
                            onEdit={() => {
                              setDetailErr(null);
                              setEditingStaff(s);
                              setDetailForm({ ...draft });
                            }}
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

      {/* Detail Edit Drawer (Status, Check-in, Check-out, Remarks) */}
      <BottomDrawer
        visible={Boolean(editingStaff)}
        title={editingStaff?.name ?? 'Staff Attendance'}
        subtitle={editingStaff ? `${editingStaff.employee_code} · ${formatDate(date)}` : undefined}
        error={detailErr}
        onClose={() => setEditingStaff(null)}
        footer={
          <Button
            label="Save Attendance"
            size="sm"
            loading={saveSingleMut.isPending}
            onPress={() => saveSingleMut.mutate()}
          />
        }
      >
        <Text className="mb-1 text-xs font-semibold text-slate-600">Status *</Text>
        {editingStaff && approvedLeaveMap.has(editingStaff.id) && !overriddenLeaveIds[editingStaff.id] && detailForm.status === 'leave' ? (
          <View className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
            <Text className="text-xs font-bold text-amber-900">
              On Approved {approvedLeaveMap.get(editingStaff.id)?.leave_types?.name ?? 'Leave'}
            </Text>
            <Text className="mt-0.5 text-[11px] text-amber-800">
              Only Leave is shown by default. Tap below to confirm overriding to Present.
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
          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {STATUS_OPTIONS.map((opt) => {
              const selected = detailForm.status === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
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
                  className="rounded-lg border px-3 py-1.5"
                  style={{
                    backgroundColor: selected ? opt.activeBg : '#FFFFFF',
                    borderColor: selected ? opt.activeBorder : '#CBD5E1',
                  }}
                >
                  <Text
                    className="text-xs font-semibold"
                    style={{ color: selected ? opt.activeText : '#475569' }}
                  >
                    {opt.label}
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
          placeholder="Optional note (e.g. half day approval, traffic delay)"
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
            {/* Monthly Counts Strip */}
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

            {/* Weekday Headers */}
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

            {/* Calendar Grid */}
            <View className="rounded-2xl border border-slate-200 bg-white p-1.5">
              {Array.from({ length: calendarCells.length / 7 }).map((_, rowIdx) => (
                <View key={`row-${rowIdx}`} className="flex-row">
                  {calendarCells.slice(rowIdx * 7, rowIdx * 7 + 7).map((cell) => {
                    if (cell.day === null || !cell.iso) {
                      return <View key={cell.key} style={{ flex: 1, margin: 2, height: 44 }} />;
                    }
                    const rec = calendarRecordMap.get(cell.iso);
                    const opt = rec ? STATUS_OPTIONS.find((o) => o.key === rec.status) : null;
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

            {/* Selected Day Details */}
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
                            : { status: 'present', check_in: '', check_out: '', remarks: '' }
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

            {/* Legend */}
            <View className="mt-3 flex-row flex-wrap justify-between gap-2 px-1">
              {STATUS_OPTIONS.map((opt) => (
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
              {([
                'all',
                'on_leave',
                'unmarked',
                'present',
                'absent',
                'late',
                'half_day',
                'leave',
              ] as StaffStatusFilter[]).map((st) => {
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
            `Leave overridden for ${staff.name}. Tap Save to confirm ${titleCaseStatus(nextStatus)}.`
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
    </>
  );
}
