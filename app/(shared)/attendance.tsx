import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';
import {
  attendanceService,
  dashboardService,
  schoolService,
  studentsService,
  type AttendanceCorrectionRow,
} from '@/services/api';
import { offlineAttendanceQueue, type AttendanceDraft } from '@/features/attendance/offlineQueue';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
import { getMonthWorkingDays, toIsoWeekday } from '@/utils/attendanceStats';
import type { AttendanceStatus, StudentEnrollment, TeacherAssignedClassItem } from '@/types/database';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  statusTone,
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar } from '@/components/BottomDrawer';
import { DatePickerField } from '@/components/DateTimePickerField';
import { useAppToast } from '@/hooks/useAppToast';

type AttendanceTab = 'mark' | 'corrections' | 'monthly' | 'queue';
// 'all' => all students in class (mixed sections allowed, saved per enrollment section),
// 'none' => strictly class-level students with NO section (section_id IS NULL),
// <uuid> => strictly that section
type SectionFilterValue = 'all' | 'none' | string;
type ToastState = { kind: 'success' | 'error'; message: string } | null;

const STATUS_OPTIONS: AttendanceStatus[] = ['present', 'absent'];
const CYCLE_NEXT: Record<AttendanceStatus, AttendanceStatus> = {
  absent: 'present',
  present: 'absent',
  leave: 'present',
  late: 'present',
  half_day: 'present',
};
const STATUS_META: Record<
  AttendanceStatus,
  { short: string; label: string; bg: string; border: string; text: string }
> = {
  present: { short: 'P', label: 'Present', bg: '#DCFCE7', border: '#16A34A', text: '#15803D' },
  absent: { short: 'A', label: 'Absent', bg: '#FEE2E2', border: '#DC2626', text: '#B91C1C' },
  late: { short: 'L', label: 'Late', bg: '#FEF3C7', border: '#D97706', text: '#B45309' },
  half_day: { short: 'HD', label: 'Half Day', bg: '#E0F2FE', border: '#0284C7', text: '#0369A1' },
  leave: { short: 'LV', label: 'Leave', bg: '#EFF4FF', border: '#002776', text: '#001F5E' },
};
const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PAGE_SIZE = 20;
const BOARD_ROW_HEIGHT = 54;
const BOARD_HEADER_HEIGHT = 44;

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

export default function AttendanceScreen() {
  const { activeRole, hasPermission } = useAuth();
  const isTeacher = activeRole === 'teacher';
  const qc = useQueryClient();
  const appToast = useAppToast();
  const canReviewCorrections =
    hasPermission(PERMISSIONS.ATTENDANCE_APPROVE) || hasPermission(PERMISSIONS.ATTENDANCE_EDIT);

  const [tab, setTab] = useState<AttendanceTab>('mark');
  const setToast = (t: ToastState) => {
    if (!t) return;
    if (t.kind === 'success') appToast.success(t.message);
    else appToast.error(t.message);
  };

  // Mark state
  const [date, setDate] = useState(todayIsoDate());
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [sectionFilter, setSectionFilter] = useState<SectionFilterValue>('all');
  const [marksMap, setMarksMap] = useState<Record<string, AttendanceStatus>>({});
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterLimit, setRosterLimit] = useState(PAGE_SIZE);
  const [markViewMode, setMarkViewMode] = useState<'board' | 'cards'>('board');
  const [pickerStudent, setPickerStudent] = useState<StudentEnrollment | null>(null);
  const historyScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // Mark Filter Drawer state
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftClassId, setDraftClassId] = useState<string | null>(null);
  const [draftSectionFilter, setDraftSectionFilter] = useState<SectionFilterValue>('all');

  // Corrections state
  const [corrFilter, setCorrFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [corrSearch, setCorrSearch] = useState('');
  const [corrLimit, setCorrLimit] = useState(PAGE_SIZE);

  // Monthly state
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [monthlySectionFilter, setMonthlySectionFilter] = useState<SectionFilterValue>('all');
  const [monthlyFilterOpen, setMonthlyFilterOpen] = useState(false);
  const [draftMonthlySection, setDraftMonthlySection] = useState<SectionFilterValue>('all');
  const [monthlySearch, setMonthlySearch] = useState('');
  const [monthlyLimit, setMonthlyLimit] = useState(PAGE_SIZE);
  const [calendarStudent, setCalendarStudent] = useState<{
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
  } | null>(null);
  const [selectedCalDate, setSelectedCalDate] = useState<string | null>(null);

  // Queue state
  const [drafts, setDrafts] = useState<AttendanceDraft[]>([]);
  const [queueFilter, setQueueFilter] = useState<string>('all');
  const [queueLimit, setQueueLimit] = useState(PAGE_SIZE);
  const [syncing, setSyncing] = useState(false);

  const teacherDashQ = useQuery({
    queryKey: ['dashboard', 'teacher'],
    queryFn: () => dashboardService.getTeacherDashboard(),
    enabled: isTeacher,
  });

  const assignedUnits = useMemo(
    () => (isTeacher ? teacherDashQ.data?.assigned_class_items ?? [] : []),
    [isTeacher, teacherDashQ.data]
  );

  const matchesUnit = (
    u: TeacherAssignedClassItem,
    clsId: string | null,
    secVal: SectionFilterValue
  ) => u.class_id === clsId && (u.section_id ?? 'none') === secVal;

  const activeAssignedUnit = useMemo(() => {
    if (!isTeacher || assignedUnits.length === 0) return null;
    return (
      assignedUnits.find((u) => matchesUnit(u, selectedClassId, sectionFilter)) ??
      assignedUnits[0]
    );
  }, [isTeacher, assignedUnits, selectedClassId, sectionFilter]);

  useEffect(() => {
    if (!isTeacher || assignedUnits.length === 0) return;
    const alreadyValid = assignedUnits.some((u) => matchesUnit(u, selectedClassId, sectionFilter));
    if (!alreadyValid) {
      const first = assignedUnits[0];
      setSelectedClassId(first.class_id);
      setSectionFilter(first.section_id ?? 'none');
      setMonthlySectionFilter(first.section_id ?? 'none');
      setMarksMap({});
    }
  }, [isTeacher, assignedUnits, selectedClassId, sectionFilter]);

  const selectTeacherUnit = (unit: TeacherAssignedClassItem) => {
    setSelectedClassId(unit.class_id);
    setSectionFilter(unit.section_id ?? 'none');
    setMonthlySectionFilter(unit.section_id ?? 'none');
    setMarksMap({});
    setRosterLimit(PAGE_SIZE);
    setMonthlyLimit(PAGE_SIZE);
  };

  const sessionsQ = useQuery({ queryKey: ['sessions'], queryFn: () => schoolService.getSessions(), staleTime: 0 });
  const classesQ = useQuery({ queryKey: ['classes'], queryFn: () => schoolService.getClasses(), staleTime: 0 });
  const sectionsQ = useQuery({ queryKey: ['sections'], queryFn: () => schoolService.getSections(), staleTime: 0 });
  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active);
  const activeClass = isTeacher
    ? activeAssignedUnit
      ? (classesQ.data ?? []).find((c) => c.id === activeAssignedUnit.class_id) ?? null
      : null
    : (classesQ.data ?? []).find((c) => c.id === selectedClassId) ?? classesQ.data?.[0] ?? null;

  const effectiveClassId = isTeacher ? activeAssignedUnit?.class_id ?? null : activeClass?.id ?? null;
  const effectiveSectionFilter: SectionFilterValue = isTeacher
    ? activeAssignedUnit
      ? activeAssignedUnit.section_id ?? 'none'
      : 'none'
    : sectionFilter;

  const classSections = useMemo(
    () => (sectionsQ.data ?? []).filter((s) => activeClass && s.class_id === activeClass.id),
    [sectionsQ.data, activeClass]
  );

  const draftClassObj = (classesQ.data ?? []).find((c) => c.id === draftClassId) ?? activeClass;
  const draftClassSections = useMemo(
    () => (sectionsQ.data ?? []).filter((s) => draftClassObj && s.class_id === draftClassObj.id),
    [sectionsQ.data, draftClassObj]
  );

  const activeSection =
    effectiveSectionFilter !== 'all' && effectiveSectionFilter !== 'none'
      ? classSections.find((s) => s.id === effectiveSectionFilter) ?? null
      : null;

  // Map sectionFilter -> getRoster param:
  // 'all' => undefined (all sections + no section), 'none' => null (strictly no section), uuid => exact section
  const rosterSectionParam: string | null | undefined = isTeacher
    ? activeAssignedUnit?.section_id ?? null
    : sectionFilter === 'all'
    ? undefined
    : sectionFilter === 'none'
    ? null
    : activeSection?.id ?? null;

  const rosterQ = useQuery({
    queryKey: ['roster', effectiveClassId, effectiveSectionFilter, activeSession?.id],
    queryFn: () => studentsService.getRoster(effectiveClassId!, rosterSectionParam, activeSession?.id),
    enabled: Boolean(effectiveClassId) && tab === 'mark' && (!isTeacher || Boolean(activeAssignedUnit)),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const summarySectionId = isTeacher
    ? activeAssignedUnit?.section_id ?? undefined
    : activeSection?.id;

  const summaryQ = useQuery({
    queryKey: ['attendance-daily', date, summarySectionId ?? 'all'],
    queryFn: () => attendanceService.getDailySummary(date, summarySectionId),
    enabled: tab === 'mark',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const correctionsQ = useQuery({
    queryKey: ['attendance-corrections', corrFilter],
    queryFn: () => attendanceService.getCorrections(corrFilter),
    enabled: tab === 'corrections',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const effectiveMonthlyClassId = isTeacher ? activeAssignedUnit?.class_id : undefined;
  const effectiveMonthlySection: SectionFilterValue = isTeacher
    ? activeAssignedUnit
      ? activeAssignedUnit.section_id ?? 'none'
      : 'none'
    : monthlySectionFilter;

  const monthlyQ = useQuery({
    queryKey: ['attendance-monthly', year, month, effectiveMonthlyClassId ?? 'all', effectiveMonthlySection],
    queryFn: () =>
      attendanceService.getMonthlyReport(
        year,
        month,
        effectiveMonthlySection,
        undefined,
        effectiveMonthlyClassId
      ),
    enabled: tab === 'monthly' && (!isTeacher || Boolean(activeAssignedUnit)),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const holidaysQ = useQuery({
    queryKey: ['holidays'],
    queryFn: () => schoolService.getHolidays(),
  });

  const selectedDateStatus = useMemo(() => {
    const holiday =
      (holidaysQ.data ?? []).find(
        (h) => h.holiday_date <= date && (h.end_date ?? h.holiday_date) >= date
      ) ?? null;
    const dObj = parseIsoDate(date);
    const isOffDay = toIsoWeekday(dObj.getDay()) === 7; // Sunday weekly off
    return {
      holiday,
      isOffDay,
      isBlocked: Boolean(holiday) || isOffDay,
    };
  }, [date, holidaysQ.data]);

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

  const rosterEnrollmentIds = useMemo(
    () => (rosterQ.data ?? []).map((enr) => enr.id),
    [rosterQ.data]
  );

  const historyQ = useQuery({
    queryKey: ['attendance-history', effectiveClassId, effectiveSectionFilter, historyStartDate, date, rosterEnrollmentIds.length],
    queryFn: () => attendanceService.getAttendanceRange(rosterEnrollmentIds, historyStartDate, date),
    enabled: tab === 'mark' && rosterEnrollmentIds.length > 0,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const historyByEnrollment = useMemo(() => {
    const map = new Map<string, Map<string, { status: AttendanceStatus; remarks: string | null }>>();
    for (const r of historyQ.data ?? []) {
      let inner = map.get(r.enrollment_id);
      if (!inner) {
        inner = new Map();
        map.set(r.enrollment_id, inner);
      }
      inner.set(r.attendance_date, { status: r.status, remarks: r.remarks });
    }
    return map;
  }, [historyQ.data]);

  // Clear local unsaved overrides when changing date or class/section scope
  useEffect(() => {
    setMarksMap({});
  }, [date, effectiveClassId, effectiveSectionFilter]);

  const getStatusForEnrollment = (enrollmentId: string): AttendanceStatus =>
    marksMap[enrollmentId] ?? historyByEnrollment.get(enrollmentId)?.get(date)?.status ?? 'absent';

  const cycleEnrollmentStatus = (enrollmentId: string) => {
    if (selectedDateStatus.isBlocked) return;
    const current = getStatusForEnrollment(enrollmentId);
    const next = CYCLE_NEXT[current];
    setMarksMap((m) => ({ ...m, [enrollmentId]: next }));
  };

  const liveTodayCounts = useMemo(() => {
    const counts = { present: 0, absent: 0, late: 0, half_day: 0, leave: 0, saved: 0 };
    for (const enr of rosterQ.data ?? []) {
      const savedRec = historyByEnrollment.get(enr.id)?.get(date);
      if (savedRec) counts.saved += 1;
      const st = marksMap[enr.id] ?? savedRec?.status ?? 'absent';
      counts[st] += 1;
    }
    return counts;
  }, [rosterQ.data, historyByEnrollment, date, marksMap]);

  const changedCount = useMemo(() => {
    let n = 0;
    for (const enr of rosterQ.data ?? []) {
      const local = marksMap[enr.id];
      if (local === undefined) continue;
      const baseline: AttendanceStatus =
        historyByEnrollment.get(enr.id)?.get(date)?.status ?? 'absent';
      if (local !== baseline) n += 1;
    }
    return n;
  }, [rosterQ.data, marksMap, historyByEnrollment, date]);

  const hasAttendanceChanges = changedCount > 0;

  const getPrevAbsentCount = (enrollmentId: string): number => {
    const inner = historyByEnrollment.get(enrollmentId);
    if (!inner) return 0;
    let count = 0;
    for (const d of prev6Days) {
      if (inner.get(d.iso)?.status === 'absent') count += 1;
    }
    return count;
  };

  const monthStats = useMemo(
    () =>
      getMonthWorkingDays({
        year,
        month,
        holidays: holidaysQ.data ?? [],
      }),
    [year, month, holidaysQ.data]
  );

  const studentCalQ = useQuery({
    queryKey: ['student-monthly-dates', calendarStudent?.student_id ?? '', year, month],
    queryFn: () => attendanceService.getStudentMonthlyDates(calendarStudent!.student_id, year, month),
    enabled: Boolean(calendarStudent?.student_id),
    staleTime: 0,
  });

  const studentCalMap = useMemo(() => {
    const map = new Map<string, { id: string; attendance_date: string; status: AttendanceStatus; remarks: string | null }>();
    for (const r of studentCalQ.data ?? []) {
      map.set(r.attendance_date, r);
    }
    return map;
  }, [studentCalQ.data]);

  const calendarCells = useMemo(() => {
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7; // 0=Mon..6=Sun
    const cells: Array<{ key: string; day: number | null; iso?: string; isSunday?: boolean }> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push({ key: `pad-${i}`, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ key: iso, day: d, iso, isSunday: (firstWeekday + d - 1) % 7 === 6 });
    }
    while (cells.length % 7 !== 0) cells.push({ key: `tail-${cells.length}`, day: null });
    return cells;
  }, [year, month]);

  const selectedStudentCalRec = selectedCalDate ? studentCalMap.get(selectedCalDate) ?? null : null;

  const loadDrafts = async () => {
    const list = await offlineAttendanceQueue.listDrafts();
    setDrafts(list);
  };

  useEffect(() => {
    void loadDrafts();
  }, []);

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return (rosterQ.data ?? []).filter((enr) => {
      if (!q) return true;
      const fullName = `${enr.students?.first_name ?? ''} ${enr.students?.last_name ?? ''}`.toLowerCase();
      return (
        fullName.includes(q) ||
        (enr.roll_number ?? '').toLowerCase().includes(q) ||
        (enr.students?.admission_number ?? '').toLowerCase().includes(q)
      );
    });
  }, [rosterQ.data, rosterSearch]);

  const filteredCorrections = useMemo(() => {
    const q = corrSearch.trim().toLowerCase();
    return (correctionsQ.data ?? []).filter((c) => {
      if (!q) return true;
      const st = c.student_attendance?.students;
      const name = `${st?.first_name ?? ''} ${st?.last_name ?? ''}`.toLowerCase();
      return (
        name.includes(q) ||
        (st?.admission_number ?? '').toLowerCase().includes(q) ||
        (c.reason ?? '').toLowerCase().includes(q)
      );
    });
  }, [correctionsQ.data, corrSearch]);

  const filteredMonthly = useMemo(() => {
    const q = monthlySearch.trim().toLowerCase();
    return (monthlyQ.data?.records ?? []).filter((r) => {
      if (!q) return true;
      return r.student_name.toLowerCase().includes(q) || r.admission_number.toLowerCase().includes(q);
    });
  }, [monthlyQ.data, monthlySearch]);

  const filteredDrafts = useMemo(() => {
    if (queueFilter === 'all') return drafts;
    return drafts.filter((d) => d.sync_state === queueFilter);
  }, [drafts, queueFilter]);

  const activeMarkFilterCount = (sectionFilter !== 'all' ? 1 : 0) + (activeClass ? 1 : 0);
  const activeMonthlyFilterCount = monthlySectionFilter !== 'all' ? 1 : 0;

  const openMarkFilterDrawer = () => {
    setDraftClassId(activeClass?.id ?? null);
    setDraftSectionFilter(sectionFilter);
    setFilterOpen(true);
  };

  const applyMarkFilters = () => {
    setSelectedClassId(draftClassObj?.id ?? null);
    setSectionFilter(draftSectionFilter);
    setRosterLimit(PAGE_SIZE);
    setFilterOpen(false);
  };

  const resetMarkFilters = () => {
    setDraftClassId(classesQ.data?.[0]?.id ?? null);
    setDraftSectionFilter('all');
  };

  const sectionLabelFor = (val: SectionFilterValue) => {
    if (val === 'all') return 'All';
    if (val === 'none') return 'No Section';
    const found = (sectionsQ.data ?? []).find((s) => s.id === val);
    return found ? `Sec ${found.name}` : 'Section';
  };

  const saveDraftAndSyncMut = useMutation({
    mutationFn: async () => {
      if (selectedDateStatus.isBlocked) {
        throw new Error(
          selectedDateStatus.holiday
            ? `Cannot mark attendance on holiday: ${selectedDateStatus.holiday.title}.`
            : 'Cannot mark attendance on a weekly off day (Sunday).'
        );
      }
      if (!activeSession || !effectiveClassId || !rosterQ.data?.length) {
        throw new Error('Select a class with enrolled students first.');
      }
      const clsName = activeClass?.name ?? activeAssignedUnit?.label ?? 'Class';
      // Group strictly by each enrollment's own section_id (NULL vs UUID) so
      // class-only and section-level attendance sessions never mix even in 'All' mode.
      const groups = new Map<string, typeof rosterQ.data>();
      for (const enr of rosterQ.data) {
        const key = enr.section_id ?? 'none';
        const list = groups.get(key) ?? [];
        list.push(enr);
        groups.set(key, list);
      }

      for (const [secKey, list] of groups.entries()) {
        const secId = secKey === 'none' ? null : secKey;
        const secName = secId ? list[0]?.sections?.name : null;
        await offlineAttendanceQueue.saveDraft({
          session_id: activeSession.id,
          class_id: effectiveClassId,
          section_id: secId,
          section_label: secName ? `${clsName} - ${secName}` : `${clsName} (No Section)`,
          attendance_date: date,
          entries: list.map((enr) => ({
            enrollment_id: enr.id,
            student_name: `${enr.students?.first_name ?? ''} ${enr.students?.last_name ?? ''}`.trim(),
            status: getStatusForEnrollment(enr.id),
          })),
        });
      }
      return offlineAttendanceQueue.syncPending();
    },
    onSuccess: async (res) => {
      await loadDrafts();
      await qc.invalidateQueries({ queryKey: ['attendance-daily'] });
      await qc.invalidateQueries({ queryKey: ['attendance-history'] });
      await qc.refetchQueries({ queryKey: ['attendance-daily'] });
      await qc.refetchQueries({ queryKey: ['attendance-history'] });
      if (res.failed === 0) {
        setMarksMap({});
      }
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setToast({
        kind: res.failed > 0 ? 'error' : 'success',
        message: `Synced: ${res.synced} · Conflicts: ${res.conflicts} · Failed/Queued: ${res.failed}`,
      });
    },
    onError: (e) => setToast({ kind: 'error', message: getErrorMessage(e) }),
  });

  const reviewCorrectionMut = useMutation({
    mutationFn: ({ corr, status }: { corr: AttendanceCorrectionRow; status: 'approved' | 'rejected' }) =>
      attendanceService.reviewCorrection(corr, status),
    onSuccess: async (_, vars) => {
      await qc.invalidateQueries({ queryKey: ['attendance-corrections'] });
      await qc.refetchQueries({ queryKey: ['attendance-corrections'] });
      void qc.invalidateQueries({ queryKey: ['attendance-daily'] });
      void qc.invalidateQueries({ queryKey: ['attendance-history'] });
      setToast({ kind: 'success', message: `Correction ${vars.status}.` });
    },
    onError: (e) => setToast({ kind: 'error', message: getErrorMessage(e) }),
  });

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      const res = await offlineAttendanceQueue.syncPending();
      await loadDrafts();
      await qc.invalidateQueries({ queryKey: ['attendance-daily'] });
      await qc.invalidateQueries({ queryKey: ['attendance-history'] });
      setToast({
        kind: res.failed > 0 ? 'error' : 'success',
        message: `Sync complete — Synced: ${res.synced} · Conflicts: ${res.conflicts} · Failed: ${res.failed}`,
      });
    } catch (e) {
      setToast({ kind: 'error', message: getErrorMessage(e) });
    } finally {
      setSyncing(false);
    }
  };

  const stepMonth = (delta: number) => {
    let m = month + delta;
    let y = year;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setMonth(m);
    setYear(y);
    setMonthlyLimit(PAGE_SIZE);
  };

  const renderSearch = (
    value: string,
    onChange: (v: string) => void,
    placeholder: string,
    filterButton?: { count: number; onPress: () => void }
  ) => (
    <View className="mb-2.5 flex-row items-center gap-2">
      <View className="min-h-[40px] flex-1 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
        <Search size={15} color="#64748B" />
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor="#94A3B8"
          className="ml-2 min-h-[38px] flex-1 text-xs text-slate-900"
        />
        {value ? (
          <TouchableOpacity onPress={() => onChange('')} hitSlop={8}>
            <X size={14} color="#64748B" />
          </TouchableOpacity>
        ) : null}
      </View>
      {filterButton ? (
        <TouchableOpacity
          onPress={filterButton.onPress}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="Open filters"
          className={`h-[40px] w-[40px] items-center justify-center rounded-xl border ${
            filterButton.count > 0
              ? 'border-indigo-700 bg-indigo-50'
              : 'border-slate-300 bg-white'
          }`}
        >
          <SlidersHorizontal
            size={16}
            color={filterButton.count > 0 ? '#002776' : '#475569'}
          />
          {filterButton.count > 0 ? (
            <View className="absolute -right-1 -top-1 h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-700 px-1">
              <Text className="text-[9px] font-extrabold text-white">{filterButton.count}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      ) : null}
    </View>
  );

  const renderTeacherUnitSelector = () => {
    if (!isTeacher || assignedUnits.length === 0) return null;
    if (assignedUnits.length === 1) {
      const unit = assignedUnits[0];
      return (
        <View className="mb-3 flex-row items-center gap-1.5">
          <View className="flex-row items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1">
            <Text className="text-[11px] font-bold text-indigo-800">{unit.label}</Text>
          </View>
          <View className="flex-row items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1">
            <Text className="text-[10px] font-semibold text-slate-600">My Assigned Class</Text>
          </View>
        </View>
      );
    }
    return (
      <View className="mb-3 flex-row flex-wrap items-center gap-1.5">
        {assignedUnits.map((unit) => {
          const key = `${unit.class_id}-${unit.section_id ?? 'none'}`;
          const active =
            activeAssignedUnit?.class_id === unit.class_id &&
            (activeAssignedUnit?.section_id ?? 'none') === (unit.section_id ?? 'none');
          return (
            <TouchableOpacity
              key={key}
              activeOpacity={0.8}
              onPress={() => selectTeacherUnit(unit)}
              className={`flex-row items-center rounded-full border px-3 py-1 ${
                active ? 'border-indigo-700 bg-indigo-700' : 'border-indigo-200 bg-indigo-50'
              }`}
            >
              {active ? <Check size={11} color="#FFFFFF" style={{ marginRight: 4 }} /> : null}
              <Text
                className={`text-[11px] font-semibold ${active ? 'text-white' : 'text-indigo-800'}`}
              >
                {unit.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  const tabs: Array<{ key: AttendanceTab; label: string }> = [
    { key: 'mark', label: 'Mark' },
    { key: 'corrections', label: 'Corrections' },
    { key: 'monthly', label: 'Monthly' },
    { key: 'queue', label: 'Offline' },
  ];

  const stickyTopBar = (
    <View>
      {/* Top Segmented Tabs */}
      <View className="mb-2.5 flex-row rounded-xl bg-slate-200 p-1">
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => setTab(t.key)}
              className={`flex-1 items-center rounded-lg py-2 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-[11px] font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Sticky Submit Attendance Bar (Mark tab only) */}
      {tab === 'mark' && (rosterQ.data ?? []).length > 0 ? (
        <View
          className="mb-2 flex-row items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
          style={{ elevation: 2 }}
        >
          <View className="flex-1 flex-row flex-wrap items-center gap-1.5">
            <View className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5">
              <Text className="text-[10px] font-bold text-emerald-700">P {liveTodayCounts.present}</Text>
            </View>
            <View className="rounded-md border border-red-200 bg-red-50 px-1.5 py-0.5">
              <Text className="text-[10px] font-bold text-red-700">A {liveTodayCounts.absent}</Text>
            </View>
            {liveTodayCounts.leave > 0 ? (
              <View className="rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5">
                <Text className="text-[10px] font-bold text-indigo-800">LV {liveTodayCounts.leave}</Text>
              </View>
            ) : null}
            {liveTodayCounts.late > 0 ? (
              <View className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5">
                <Text className="text-[10px] font-bold text-amber-700">L {liveTodayCounts.late}</Text>
              </View>
            ) : null}
            {liveTodayCounts.half_day > 0 ? (
              <View className="rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5">
                <Text className="text-[10px] font-bold text-sky-700">HD {liveTodayCounts.half_day}</Text>
              </View>
            ) : null}
            {hasAttendanceChanges ? (
              <View className="rounded-full bg-amber-100 px-2 py-0.5">
                <Text className="text-[10px] font-bold text-amber-800">{changedCount} changed</Text>
              </View>
            ) : liveTodayCounts.saved > 0 ? (
              <Text className="text-[10px] font-semibold text-slate-500">
                {liveTodayCounts.saved}/{rosterQ.data!.length} saved
              </Text>
            ) : null}
          </View>
          <Button
            label={hasAttendanceChanges ? `Submit (${changedCount})` : 'Submit Attendance'}
            size="sm"
            disabled={selectedDateStatus.isBlocked || !hasAttendanceChanges}
            onPress={() => saveDraftAndSyncMut.mutate()}
            loading={saveDraftAndSyncMut.isPending}
            icon={
              <CloudUpload
                size={14}
                color={selectedDateStatus.isBlocked || !hasAttendanceChanges ? '#94A3B8' : '#FFFFFF'}
              />
            }
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen edges={['bottom', 'left', 'right']} stickyHeader={stickyTopBar}>
      {/* MARK TAB */}
      {tab === 'mark' ? (
        <>
          {summaryQ.error ? (
            <View className="mb-3">
              <ErrorState message={getErrorMessage(summaryQ.error)} onRetry={() => void summaryQ.refetch()} />
            </View>
          ) : summaryQ.data ? (
            <Card className="mb-3 flex-row justify-between py-3">
              <View className="flex-1 items-center">
                <Text className="text-lg font-bold text-emerald-700">{summaryQ.data.present}</Text>
                <Text className="text-[10px] text-slate-500">Present</Text>
              </View>
              <View className="flex-1 items-center">
                <Text className="text-lg font-bold text-red-600">{summaryQ.data.absent}</Text>
                <Text className="text-[10px] text-slate-500">Absent</Text>
              </View>
              <View className="flex-1 items-center">
                <Text className="text-lg font-bold text-amber-600">{summaryQ.data.late}</Text>
                <Text className="text-[10px] text-slate-500">Late</Text>
              </View>
              <View className="flex-1 items-center">
                <Text className="text-lg font-bold text-indigo-700">{summaryQ.data.percentage}%</Text>
                <Text className="text-[10px] text-slate-500">Rate</Text>
              </View>
            </Card>
          ) : null}

          <DatePickerField label="Attendance Date" value={date} onChange={setDate} maximumDate={new Date()} />

          {selectedDateStatus.isBlocked ? (
            <Card
              className={`mb-3 flex-row items-center gap-2.5 border p-3 ${
                selectedDateStatus.holiday
                  ? 'border-purple-200 bg-purple-50'
                  : 'border-slate-300 bg-slate-100'
              }`}
            >
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  backgroundColor: selectedDateStatus.holiday ? '#EDE9FE' : '#E2E8F0',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CalendarOff
                  size={17}
                  color={selectedDateStatus.holiday ? '#6D28D9' : '#475569'}
                />
              </View>
              <View className="flex-1">
                <View className="flex-row items-center gap-1.5">
                  <Text
                    className={`text-xs font-extrabold ${
                      selectedDateStatus.holiday ? 'text-purple-900' : 'text-slate-800'
                    }`}
                  >
                    {selectedDateStatus.holiday
                      ? `Holiday: ${selectedDateStatus.holiday.title}`
                      : 'Weekly Off Day (Sunday)'}
                  </Text>
                  <Badge
                    label={selectedDateStatus.holiday ? 'HOL' : 'OFF'}
                    tone={selectedDateStatus.holiday ? 'brand' : 'neutral'}
                  />
                </View>
                <Text
                  className={`mt-0.5 text-[11px] ${
                    selectedDateStatus.holiday ? 'text-purple-700' : 'text-slate-600'
                  }`}
                >
                  Attendance marking is disabled for this date. Select a working day to mark attendance.
                </Text>
              </View>
            </Card>
          ) : null}

          {sessionsQ.error ? (
            <ErrorState message={getErrorMessage(sessionsQ.error)} onRetry={() => void sessionsQ.refetch()} />
          ) : classesQ.error ? (
            <ErrorState message={getErrorMessage(classesQ.error)} onRetry={() => void classesQ.refetch()} />
          ) : null}

          {renderSearch(
            rosterSearch,
            (v) => { setRosterSearch(v); setRosterLimit(PAGE_SIZE); },
            'Search student, roll #, admission #...',
            isTeacher ? undefined : { count: activeMarkFilterCount, onPress: openMarkFilterDrawer }
          )}

          {/* Teacher: strictly own assigned class/section (no filter drawer). Admin/Principal: active filter chips */}
          {isTeacher ? (
            renderTeacherUnitSelector()
          ) : (
            <View className="mb-3 flex-row flex-wrap items-center gap-1.5">
              {activeClass ? (
                <TouchableOpacity
                  onPress={openMarkFilterDrawer}
                  className="flex-row items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1"
                >
                  <Text className="text-[11px] font-semibold text-indigo-700">{activeClass.name}</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => (sectionFilter === 'all' ? openMarkFilterDrawer() : setSectionFilter('all'))}
                className={`flex-row items-center rounded-full border px-2.5 py-1 ${
                  sectionFilter === 'all'
                    ? 'border-slate-200 bg-slate-100'
                    : 'border-teal-200 bg-teal-50'
                }`}
              >
                <Text
                  className={`text-[11px] font-semibold ${
                    sectionFilter === 'all' ? 'text-slate-600' : 'text-teal-800'
                  }`}
                >
                  {sectionLabelFor(sectionFilter)}
                </Text>
                {sectionFilter !== 'all' ? (
                  <X size={11} color="#115E59" style={{ marginLeft: 4 }} />
                ) : null}
              </TouchableOpacity>
              {sectionFilter !== 'all' ? (
                <TouchableOpacity onPress={() => setSectionFilter('all')}>
                  <Text className="ml-1 text-[11px] font-bold text-indigo-700">Clear</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}

          {(rosterQ.data ?? []).length > 0 ? (
            <View className="mb-2.5 flex-row items-center justify-between gap-2">
              <Text className="flex-1 text-[10px] font-semibold text-slate-500">
                {hasAttendanceChanges
                  ? `${changedCount} unsaved change${changedCount === 1 ? '' : 's'} — tap Submit above`
                  : 'Default: Absent · Tap a student to mark Present'}
              </Text>

              <View className="flex-row rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <TouchableOpacity
                  onPress={() => setMarkViewMode('board')}
                  accessibilityRole="button"
                  accessibilityLabel="7-day board view"
                  className={`flex-row items-center rounded-md px-2 py-1 ${
                    markViewMode === 'board' ? 'bg-white' : 'bg-transparent'
                  }`}
                >
                  <LayoutGrid size={12} color={markViewMode === 'board' ? '#002776' : '#64748B'} />
                  <Text
                    className={`ml-1 text-[10px] font-bold ${
                      markViewMode === 'board' ? 'text-indigo-800' : 'text-slate-500'
                    }`}
                  >
                    Board
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setMarkViewMode('cards')}
                  accessibilityRole="button"
                  accessibilityLabel="Card view"
                  className={`flex-row items-center rounded-md px-2 py-1 ${
                    markViewMode === 'cards' ? 'bg-white' : 'bg-transparent'
                  }`}
                >
                  <List size={12} color={markViewMode === 'cards' ? '#002776' : '#64748B'} />
                  <Text
                    className={`ml-1 text-[10px] font-bold ${
                      markViewMode === 'cards' ? 'text-indigo-800' : 'text-slate-500'
                    }`}
                  >
                    Cards
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {isTeacher && teacherDashQ.isLoading ? (
            <LoadingState message="Loading your assigned classes..." />
          ) : isTeacher && teacherDashQ.error ? (
            <ErrorState message={getErrorMessage(teacherDashQ.error)} onRetry={() => void teacherDashQ.refetch()} />
          ) : isTeacher && assignedUnits.length === 0 ? (
            <EmptyState
              title={
                (teacherDashQ.data?.assigned_class_labels ?? []).length > 0
                  ? 'Assigned class list unavailable'
                  : 'No class assigned yet'
              }
              description={
                (teacherDashQ.data?.assigned_class_labels ?? []).length > 0
                  ? 'Please apply the latest database migration (0017) to load your assigned class & section roster.'
                  : 'Ask your administrator to assign a class and section to your teacher profile.'
              }
            />
          ) : rosterQ.isLoading ? (
            <LoadingState message="Loading class roster..." />
          ) : rosterQ.error ? (
            <ErrorState message={getErrorMessage(rosterQ.error)} onRetry={() => void rosterQ.refetch()} />
          ) : filteredRoster.length === 0 ? (
            <EmptyState
              title="No active enrollments found"
              description={
                rosterSearch
                  ? 'No students match your search.'
                  : isTeacher
                  ? 'No students are enrolled in your assigned class/section yet.'
                  : 'Change filters or enroll students in this class.'
              }
            />
          ) : markViewMode === 'board' ? (
            <>
              {/* 7-Day Attendance Board */}
              <View className="mb-2 flex-row items-center justify-between px-0.5">
                <Text className="text-[10px] font-semibold text-slate-500">
                  Last 6 days + {selectedDayCol.iso === todayIsoDate() ? 'Today' : formatDate(selectedDayCol.iso)}
                </Text>
                <Text className="text-[10px] font-semibold text-indigo-700">
                  {historyQ.isFetching ? 'Loading history...' : 'Tap cell to toggle · Name for options'}
                </Text>
              </View>

              <View className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <View className="flex-row">
                  {/* Pinned Left: Student Column */}
                  <View style={{ width: 108, borderRightWidth: 1, borderRightColor: '#E2E8F0' }}>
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
                        Student
                      </Text>
                      <Text className="text-[9px] font-medium text-slate-500">
                        {filteredRoster.length} total
                      </Text>
                    </View>
                    {filteredRoster.slice(0, rosterLimit).map((enr, idx) => {
                      const prevAbsent = getPrevAbsentCount(enr.id);
                      const fullName = `${enr.students?.first_name ?? ''} ${enr.students?.last_name ?? ''}`.trim();
                      const showSec = !isTeacher && sectionFilter === 'all' && enr.sections?.name;
                      return (
                        <TouchableOpacity
                          key={enr.id}
                          activeOpacity={0.75}
                          onPress={() => setPickerStudent(enr)}
                          style={{
                            height: BOARD_ROW_HEIGHT,
                            backgroundColor: idx % 2 === 1 ? '#FAFBFD' : '#FFFFFF',
                            borderBottomWidth: idx === Math.min(rosterLimit, filteredRoster.length) - 1 ? 0 : 1,
                            borderBottomColor: '#F1F5F9',
                            justifyContent: 'center',
                            paddingHorizontal: 8,
                          }}
                        >
                          <Text className="text-[11px] font-bold text-slate-900" numberOfLines={1}>
                            {fullName || 'Student'}
                          </Text>
                          <View className="mt-0.5 flex-row items-center gap-1">
                            <Text className="text-[9px] font-medium text-slate-500" numberOfLines={1}>
                              {showSec ? `${enr.sections!.name} · ` : ''}#{enr.roll_number ?? '—'}
                            </Text>
                            {prevAbsent >= 2 ? (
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
                      {/* Prev 6 Days Header */}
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

                      {/* Prev 6 Days Rows */}
                      {filteredRoster.slice(0, rosterLimit).map((enr, idx) => {
                        const inner = historyByEnrollment.get(enr.id);
                        return (
                          <View
                            key={enr.id}
                            style={{
                              height: BOARD_ROW_HEIGHT,
                              flexDirection: 'row',
                              backgroundColor: idx % 2 === 1 ? '#FAFBFD' : '#FFFFFF',
                              borderBottomWidth: idx === Math.min(rosterLimit, filteredRoster.length) - 1 ? 0 : 1,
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
                                        backgroundColor: meta.bg,
                                        borderWidth: 1,
                                        borderColor: meta.border,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                      }}
                                    >
                                      <Text style={{ fontSize: 9, fontWeight: '800', color: meta.text }}>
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

                  {/* Pinned Right: Current / Selected Date Column */}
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

                    {filteredRoster.slice(0, rosterLimit).map((enr, idx) => {
                      const current = getStatusForEnrollment(enr.id);
                      const meta = STATUS_META[current];
                      const hasLocalEdit = marksMap[enr.id] !== undefined;
                      const isSaved = Boolean(historyByEnrollment.get(enr.id)?.has(date));
                      return (
                        <View
                          key={enr.id}
                          style={{
                            height: BOARD_ROW_HEIGHT,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: idx % 2 === 1 ? '#EDF4FF' : '#F4F9FF',
                            borderBottomWidth: idx === Math.min(rosterLimit, filteredRoster.length) - 1 ? 0 : 1,
                            borderBottomColor: '#DBEAFE',
                          }}
                        >
                          {selectedDateStatus.isBlocked ? (
                            <View
                              style={{
                                width: 40,
                                height: 30,
                                borderRadius: 8,
                                backgroundColor: selectedDateStatus.holiday ? '#F5F3FF' : '#E2E8F0',
                                borderWidth: 1,
                                borderColor: selectedDateStatus.holiday ? '#C4B5FD' : '#CBD5E1',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: 9,
                                  fontWeight: '800',
                                  color: selectedDateStatus.holiday ? '#6D28D9' : '#64748B',
                                }}
                              >
                                {selectedDateStatus.holiday ? 'HOL' : 'OFF'}
                              </Text>
                            </View>
                          ) : (
                            <TouchableOpacity
                              activeOpacity={0.72}
                              onPress={() => cycleEnrollmentStatus(enr.id)}
                              onLongPress={() => setPickerStudent(enr)}
                              accessibilityRole="button"
                              accessibilityLabel={`Mark ${enr.students?.first_name ?? 'student'} as ${meta.label}`}
                              style={{
                                width: 40,
                                height: 32,
                                borderRadius: 9,
                                backgroundColor: meta.bg,
                                borderWidth: hasLocalEdit ? 2 : 1.5,
                                borderColor: meta.border,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '900', color: meta.text }}>
                                {meta.short}
                              </Text>
                              {isSaved && !hasLocalEdit ? (
                                <View
                                  style={{
                                    position: 'absolute',
                                    top: 2,
                                    right: 2,
                                    width: 5,
                                    height: 5,
                                    borderRadius: 3,
                                    backgroundColor: meta.border,
                                  }}
                                />
                              ) : null}
                            </TouchableOpacity>
                          )}
                        </View>
                      );
                    })}
                  </View>
                </View>
              </View>

              {/* Compact Legend */}
              <View className="mt-2.5 mb-2 flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1">
                {STATUS_OPTIONS.map((st) => {
                  const meta = STATUS_META[st];
                  return (
                    <View key={st} className="flex-row items-center">
                      <View
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 3,
                          backgroundColor: meta.bg,
                          borderWidth: 1,
                          borderColor: meta.border,
                        }}
                      />
                      <Text className="ml-1 text-[9px] font-semibold text-slate-600">
                        {meta.short}: {meta.label}
                      </Text>
                    </View>
                  );
                })}
                <Text className="text-[9px] font-semibold text-purple-700">HOL: Holiday</Text>
                <Text className="text-[9px] font-semibold text-slate-500">OFF: Sun</Text>
              </View>

              <LoadMoreBar
                shown={Math.min(rosterLimit, filteredRoster.length)}
                total={filteredRoster.length}
                hasMore={rosterLimit < filteredRoster.length}
                onLoadMore={() => setRosterLimit((n) => n + PAGE_SIZE)}
                label="students"
              />
            </>
          ) : (
            <>
              {filteredRoster.slice(0, rosterLimit).map((enr) => {
                const current = getStatusForEnrollment(enr.id);
                const inner = historyByEnrollment.get(enr.id);
                return (
                  <Card key={enr.id} className="mb-2.5 p-3">
                    <View className="mb-2 flex-row items-center justify-between">
                      <View className="flex-1 pr-2">
                        <Text className="text-sm font-bold text-slate-900" numberOfLines={1}>
                          {enr.students?.first_name} {enr.students?.last_name}
                        </Text>
                        <Text className="text-[10px] text-slate-500">
                          {enr.sections?.name ? `Sec ${enr.sections.name}` : 'No Section'}
                        </Text>
                      </View>
                      <View className="items-end">
                        <Text className="text-xs font-medium text-slate-500">
                          Roll #{enr.roll_number ?? '—'}
                        </Text>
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
                                    ? m.bg
                                    : d.holidayTitle
                                    ? '#F5F3FF'
                                    : d.isSunday
                                    ? '#F1F5F9'
                                    : '#F8FAFC',
                                  borderWidth: 1,
                                  borderColor: m ? m.border : '#E2E8F0',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 7,
                                    fontWeight: '800',
                                    color: m ? m.text : '#94A3B8',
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
                    <View className="flex-row flex-wrap gap-1.5" style={{ opacity: selectedDateStatus.isBlocked ? 0.5 : 1 }}>
                      {STATUS_OPTIONS.map((st) => {
                        const picked = current === st;
                        const m = STATUS_META[st];
                        return (
                          <TouchableOpacity
                            key={st}
                            disabled={selectedDateStatus.isBlocked}
                            onPress={() => setMarksMap((prev) => ({ ...prev, [enr.id]: st }))}
                            style={
                              picked
                                ? { backgroundColor: m.bg, borderColor: m.border }
                                : undefined
                            }
                            className={`rounded-lg border px-2.5 py-1 ${
                              picked ? '' : 'border-slate-200 bg-white'
                            }`}
                          >
                            <Text
                              style={picked ? { color: m.text } : undefined}
                              className={`text-[11px] font-semibold ${picked ? '' : 'text-slate-600'}`}
                            >
                              {titleCaseStatus(st)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </Card>
                );
              })}

              <LoadMoreBar
                shown={Math.min(rosterLimit, filteredRoster.length)}
                total={filteredRoster.length}
                hasMore={rosterLimit < filteredRoster.length}
                onLoadMore={() => setRosterLimit((n) => n + PAGE_SIZE)}
                label="students"
              />
            </>
          )}
        </>
      ) : null}

      {/* CORRECTIONS TAB */}
      {tab === 'corrections' ? (
        <>
          {renderSearch(corrSearch, (v) => { setCorrSearch(v); setCorrLimit(PAGE_SIZE); }, 'Search student name, admission #, reason...')}
          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => { setCorrFilter(f); setCorrLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1 ${
                  corrFilter === f ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold capitalize ${corrFilter === f ? 'text-white' : 'text-slate-700'}`}>
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {correctionsQ.isLoading ? (
            <LoadingState />
          ) : correctionsQ.error ? (
            <ErrorState message={getErrorMessage(correctionsQ.error)} onRetry={() => void correctionsQ.refetch()} />
          ) : filteredCorrections.length === 0 ? (
            <EmptyState title="No correction requests" description="Attendance change requests will appear here for approval." />
          ) : (
            <>
              {filteredCorrections.slice(0, corrLimit).map((c) => {
                const st = c.student_attendance?.students;
                return (
                  <Card key={c.id} className="mb-3">
                    <View className="flex-row items-start justify-between">
                      <View className="flex-1 pr-2">
                        <Text className="text-sm font-bold text-slate-900">
                          {st ? `${st.first_name} ${st.last_name}` : 'Student'}
                        </Text>
                        <Text className="text-xs text-slate-500">
                          {formatDate(c.student_attendance?.attendance_date)} · {titleCaseStatus(c.old_status)} → {titleCaseStatus(c.new_status)}
                        </Text>
                        <Text className="mt-1 text-xs text-slate-600">{c.reason}</Text>
                      </View>
                      <Badge label={titleCaseStatus(c.status)} tone={statusTone(c.status)} />
                    </View>
                    {c.status === 'pending' && canReviewCorrections ? (
                      <View className="mt-3 flex-row gap-2 border-t border-slate-100 pt-2.5">
                        <Button
                          label="Approve"
                          size="sm"
                          loading={reviewCorrectionMut.isPending}
                          onPress={() => reviewCorrectionMut.mutate({ corr: c, status: 'approved' })}
                          className="flex-1"
                        />
                        <Button
                          label="Reject"
                          variant="danger"
                          size="sm"
                          loading={reviewCorrectionMut.isPending}
                          onPress={() => reviewCorrectionMut.mutate({ corr: c, status: 'rejected' })}
                          className="flex-1"
                        />
                      </View>
                    ) : null}
                  </Card>
                );
              })}
              <LoadMoreBar
                shown={Math.min(corrLimit, filteredCorrections.length)}
                total={filteredCorrections.length}
                hasMore={corrLimit < filteredCorrections.length}
                onLoadMore={() => setCorrLimit((n) => n + PAGE_SIZE)}
                label="corrections"
              />
            </>
          )}
        </>
      ) : null}

      {/* MONTHLY REPORT TAB */}
      {tab === 'monthly' ? (
        <>
          <Card className="mb-3 flex-row items-center justify-between py-2.5">
            <TouchableOpacity
              onPress={() => stepMonth(-1)}
              className="h-9 w-9 items-center justify-center rounded-xl bg-slate-100"
            >
              <ChevronLeft size={17} color="#334155" />
            </TouchableOpacity>
            <View className="items-center">
              <Text className="text-sm font-extrabold text-slate-900">
                {MONTH_NAMES[month - 1]} {year}
              </Text>
              <Text className="text-[10px] text-slate-500">Monthly Attendance Summary</Text>
            </View>
            <TouchableOpacity
              onPress={() => stepMonth(1)}
              className="h-9 w-9 items-center justify-center rounded-xl bg-slate-100"
            >
              <ChevronRight size={17} color="#334155" />
            </TouchableOpacity>
          </Card>

          {renderSearch(
            monthlySearch,
            (v) => { setMonthlySearch(v); setMonthlyLimit(PAGE_SIZE); },
            'Search student name or admission #...',
            isTeacher
              ? undefined
              : {
                  count: activeMonthlyFilterCount,
                  onPress: () => {
                    setDraftMonthlySection(monthlySectionFilter);
                    setMonthlyFilterOpen(true);
                  },
                }
          )}

          {isTeacher ? (
            renderTeacherUnitSelector()
          ) : monthlySectionFilter !== 'all' ? (
            <View className="mb-3 flex-row items-center gap-1.5">
              <TouchableOpacity
                onPress={() => setMonthlySectionFilter('all')}
                className="flex-row items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1"
              >
                <Text className="text-[11px] font-semibold text-indigo-700">
                  {sectionLabelFor(monthlySectionFilter)}
                </Text>
                <X size={11} color="#002776" style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            </View>
          ) : null}

          {isTeacher && teacherDashQ.isLoading ? (
            <LoadingState message="Loading your assigned classes..." />
          ) : isTeacher && teacherDashQ.error ? (
            <ErrorState message={getErrorMessage(teacherDashQ.error)} onRetry={() => void teacherDashQ.refetch()} />
          ) : isTeacher && assignedUnits.length === 0 ? (
            <EmptyState
              title={
                (teacherDashQ.data?.assigned_class_labels ?? []).length > 0
                  ? 'Assigned class list unavailable'
                  : 'No class assigned yet'
              }
              description={
                (teacherDashQ.data?.assigned_class_labels ?? []).length > 0
                  ? 'Please apply the latest database migration (0017) to load your assigned class & section summary.'
                  : 'Ask your administrator to assign a class and section to your teacher profile.'
              }
            />
          ) : monthlyQ.isLoading ? (
            <LoadingState />
          ) : monthlyQ.error ? (
            <ErrorState message={getErrorMessage(monthlyQ.error)} onRetry={() => void monthlyQ.refetch()} />
          ) : filteredMonthly.length === 0 ? (
            <EmptyState title="No monthly data" description="No attendance records found for this month." />
          ) : (
            <>
              {filteredMonthly.slice(0, monthlyLimit).map((row) => (
                <TouchableOpacity
                  key={row.student_id}
                  activeOpacity={0.82}
                  onPress={() => {
                    setCalendarStudent(row);
                    const today = todayIsoDate();
                    const prefix = `${year}-${String(month).padStart(2, '0')}-`;
                    setSelectedCalDate(today.startsWith(prefix) ? today : `${prefix}01`);
                  }}
                >
                  <Card className="mb-2.5 p-3">
                    <View className="flex-row items-center justify-between">
                      <View className="flex-1 pr-2">
                        <Text className="text-sm font-bold text-slate-900" numberOfLines={1}>
                          {row.student_name}
                        </Text>
                        <Text className="text-[11px] text-slate-500" numberOfLines={1}>
                          {row.admission_number}
                          {row.class_label ? ` · ${row.class_label}` : ''}
                          {` · ${row.total_days}d`}
                        </Text>
                      </View>
                      <View className="flex-row items-center gap-1.5">
                        <Badge
                          label={`${row.percentage}%`}
                          tone={row.percentage >= 85 ? 'success' : row.percentage >= 70 ? 'warning' : 'danger'}
                        />
                        <ChevronRight size={15} color="#94A3B8" />
                      </View>
                    </View>
                    <View className="mt-2 flex-row justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-1.5">
                      <Text className="text-[11px] font-bold text-emerald-700">P: {row.present_days}</Text>
                      <Text className="text-[11px] font-bold text-red-600">A: {row.absent_days}</Text>
                      <Text className="text-[11px] font-bold text-amber-600">L: {row.late_days}</Text>
                      <Text className="text-[11px] font-bold text-sky-700">HD: {row.half_days}</Text>
                      <Text className="text-[11px] font-bold text-indigo-700">LV: {row.leave_days}</Text>
                    </View>
                    <View className="mt-1.5 flex-row items-center justify-end">
                      <CalendarDays size={12} color="#002776" />
                      <Text className="ml-1 text-[10px] font-semibold text-indigo-700">
                        Tap to view monthly calendar
                      </Text>
                    </View>
                  </Card>
                </TouchableOpacity>
              ))}
              <LoadMoreBar
                shown={Math.min(monthlyLimit, filteredMonthly.length)}
                total={filteredMonthly.length}
                hasMore={monthlyLimit < filteredMonthly.length}
                onLoadMore={() => setMonthlyLimit((n) => n + PAGE_SIZE)}
                label="students"
              />
            </>
          )}
        </>
      ) : null}

      {/* OFFLINE QUEUE TAB */}
      {tab === 'queue' ? (
        <>
          <Card className="mb-3 flex-row items-center justify-between">
            <View className="flex-1 pr-2">
              <Text className="text-sm font-extrabold text-slate-900">Offline Sync Queue</Text>
              <Text className="text-xs text-slate-500">Idempotent drafts with conflict detection</Text>
            </View>
            <Button
              label="Sync Now"
              variant="secondary"
              size="sm"
              loading={syncing}
              onPress={handleManualSync}
              icon={<RefreshCw size={14} color="#334155" />}
            />
          </Card>

          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {['all', 'pending', 'local', 'synced', 'conflict', 'failed'].map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => { setQueueFilter(st); setQueueLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1 ${
                  queueFilter === st ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold capitalize ${queueFilter === st ? 'text-white' : 'text-slate-700'}`}>
                  {st}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {filteredDrafts.length === 0 ? (
            <EmptyState
              title="No queued drafts"
              description="Attendance saved while offline will appear here for retry or conflict resolution."
            />
          ) : (
            <>
              {filteredDrafts.slice(0, queueLimit).map((d) => (
                <Card key={d.id} className="mb-3">
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-sm font-bold text-slate-900">{d.section_label}</Text>
                      <Text className="text-xs text-slate-500">
                        {formatDate(d.attendance_date)} · {d.entries.length} students
                      </Text>
                      {d.last_error ? (
                        <Text className="mt-1 text-xs text-red-600">{d.last_error}</Text>
                      ) : null}
                    </View>
                    <Badge label={titleCaseStatus(d.sync_state)} tone={statusTone(d.sync_state)} />
                  </View>
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(queueLimit, filteredDrafts.length)}
                total={filteredDrafts.length}
                hasMore={queueLimit < filteredDrafts.length}
                onLoadMore={() => setQueueLimit((n) => n + PAGE_SIZE)}
                label="drafts"
              />
            </>
          )}
        </>
      ) : null}

      {/* Student Monthly Attendance Calendar Bottom Drawer */}
      <BottomDrawer
        visible={Boolean(calendarStudent)}
        title={calendarStudent?.student_name ?? 'Student Attendance'}
        subtitle={
          calendarStudent
            ? `${calendarStudent.admission_number} · ${MONTH_NAMES[month - 1]} ${year}`
            : undefined
        }
        maxHeightPct="92%"
        onClose={() => {
          setCalendarStudent(null);
          setSelectedCalDate(null);
        }}
        footer={
          <Button
            label="Close"
            variant="secondary"
            size="sm"
            onPress={() => {
              setCalendarStudent(null);
              setSelectedCalDate(null);
            }}
          />
        }
      >
        {calendarStudent ? (
          <>
            <View className="mb-3 flex-row items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              <View className="items-center">
                <Text className="text-sm font-extrabold text-emerald-700">{calendarStudent.present_days}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">P</Text>
              </View>
              <View className="items-center">
                <Text className="text-sm font-extrabold text-red-600">{calendarStudent.absent_days}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">A</Text>
              </View>
              <View className="items-center">
                <Text className="text-sm font-extrabold text-amber-600">{calendarStudent.late_days}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">L</Text>
              </View>
              <View className="items-center">
                <Text className="text-sm font-extrabold text-sky-700">{calendarStudent.half_days}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">HD</Text>
              </View>
              <View className="items-center">
                <Text className="text-sm font-extrabold text-indigo-700">{calendarStudent.leave_days}</Text>
                <Text className="text-[10px] font-semibold text-slate-500">LV</Text>
              </View>
              <Badge
                label={`${calendarStudent.percentage}%`}
                tone={calendarStudent.percentage >= 85 ? 'success' : calendarStudent.percentage >= 70 ? 'warning' : 'danger'}
              />
            </View>

            {studentCalQ.isLoading ? (
              <LoadingState message="Loading calendar..." />
            ) : (
              <>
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
                        const rec = studentCalMap.get(cell.iso);
                        const meta = rec ? STATUS_META[rec.status] : null;
                        const isHoliday = Boolean(cell.iso && monthStats.holidayMap.has(cell.iso));
                        const isSelected = selectedCalDate === cell.iso;
                        const isToday = cell.iso === todayIsoDate();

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
                              borderColor: isSelected
                                ? '#002776'
                                : meta
                                ? meta.border
                                : isHoliday
                                ? '#C4B5FD'
                                : isToday
                                ? '#3F78E8'
                                : '#E2E8F0',
                              backgroundColor: meta
                                ? meta.bg
                                : isHoliday
                                ? '#F5F3FF'
                                : cell.isSunday
                                ? '#F1F5F9'
                                : '#FFFFFF',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 12,
                                fontWeight: '700',
                                color: meta
                                  ? meta.text
                                  : isHoliday
                                  ? '#6D28D9'
                                  : cell.isSunday
                                  ? '#94A3B8'
                                  : '#334155',
                              }}
                            >
                              {cell.day}
                            </Text>
                            {meta ? (
                              <Text style={{ fontSize: 8, fontWeight: '800', color: meta.text, marginTop: 1 }}>
                                {meta.short}
                              </Text>
                            ) : isHoliday ? (
                              <Text style={{ fontSize: 8, fontWeight: '800', color: '#6D28D9', marginTop: 1 }}>
                                HOL
                              </Text>
                            ) : cell.isSunday ? (
                              <Text style={{ fontSize: 8, fontWeight: '600', color: '#94A3B8', marginTop: 1 }}>
                                OFF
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
                        <Text className="mt-0.5 text-[11px] text-slate-600">
                          {selectedStudentCalRec
                            ? selectedStudentCalRec.remarks || 'Recorded attendance entry.'
                            : monthStats.holidayMap.has(selectedCalDate)
                            ? `School holiday: ${monthStats.holidayMap.get(selectedCalDate)}`
                            : toIsoWeekday(
                                new Date(
                                  Number(selectedCalDate.slice(0, 4)),
                                  Number(selectedCalDate.slice(5, 7)) - 1,
                                  Number(selectedCalDate.slice(8, 10))
                                ).getDay()
                              ) === 7
                            ? 'Weekly off day (Sunday).'
                            : 'No attendance recorded on this date.'}
                        </Text>
                      </View>
                      {selectedStudentCalRec ? (
                        <Badge
                          label={titleCaseStatus(selectedStudentCalRec.status)}
                          tone={statusTone(selectedStudentCalRec.status)}
                        />
                      ) : monthStats.holidayMap.has(selectedCalDate) ? (
                        <Badge label="Holiday" tone="brand" />
                      ) : toIsoWeekday(
                          new Date(
                            Number(selectedCalDate.slice(0, 4)),
                            Number(selectedCalDate.slice(5, 7)) - 1,
                            Number(selectedCalDate.slice(8, 10))
                          ).getDay()
                        ) === 7 ? (
                        <Badge label="OFF" tone="neutral" />
                      ) : (
                        <Badge label="Unmarked" tone="neutral" />
                      )}
                    </View>
                  </View>
                ) : null}

                <View className="mt-3 flex-row flex-wrap justify-between gap-2 px-1">
                  {STATUS_OPTIONS.map((st) => {
                    const meta = STATUS_META[st];
                    return (
                      <View key={st} className="flex-row items-center">
                        <View
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 3,
                            backgroundColor: meta.bg,
                            borderWidth: 1,
                            borderColor: meta.border,
                          }}
                        />
                        <Text className="ml-1 text-[10px] font-semibold text-slate-600">
                          {meta.short}: {meta.label}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </>
            )}
          </>
        ) : null}
      </BottomDrawer>

      {/* STUDENT QUICK STATUS PICKER DRAWER (Last 7 days + direct status select) */}
      <BottomDrawer
        visible={Boolean(pickerStudent)}
        title={
          pickerStudent
            ? `${pickerStudent.students?.first_name ?? ''} ${pickerStudent.students?.last_name ?? ''}`.trim()
            : 'Mark Attendance'
        }
        subtitle={
          pickerStudent
            ? `Roll #${pickerStudent.roll_number ?? '—'} · ${
                pickerStudent.sections?.name ? `Sec ${pickerStudent.sections.name}` : 'No Section'
              } · ${formatDate(date)}`
            : undefined
        }
        onClose={() => setPickerStudent(null)}
        footer={
          <Button
            label="Done"
            variant="secondary"
            size="sm"
            onPress={() => setPickerStudent(null)}
          />
        }
      >
        {pickerStudent ? (() => {
          const inner = historyByEnrollment.get(pickerStudent.id);
          const current = getStatusForEnrollment(pickerStudent.id);
          const savedToday = inner?.get(date);
          return (
            <>
              <Text className="mb-1.5 text-xs font-semibold text-slate-600">Last 7 Days</Text>
              <View className="mb-4 flex-row justify-between gap-1">
                {last7Days.map((d) => {
                  const rec = d.isSelected ? undefined : inner?.get(d.iso);
                  const activeStatus = d.isSelected && !selectedDateStatus.isBlocked ? current : rec?.status;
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
                          ? meta.border
                          : d.holidayTitle
                          ? '#C4B5FD'
                          : '#E2E8F0',
                        backgroundColor: meta
                          ? meta.bg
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
                          color: meta ? meta.text : d.holidayTitle ? '#6D28D9' : '#334155',
                        }}
                      >
                        {d.dayNum}
                      </Text>
                      <Text
                        style={{
                          fontSize: 8,
                          fontWeight: '800',
                          color: meta ? meta.text : d.holidayTitle ? '#6D28D9' : '#94A3B8',
                          marginTop: 1,
                        }}
                      >
                        {meta ? meta.short : d.holidayTitle ? 'HOL' : d.isSunday ? 'OFF' : '—'}
                      </Text>
                    </View>
                  );
                })}
              </View>

              <Text className="mb-1.5 text-xs font-semibold text-slate-600">
                Mark for {formatDate(date)}
              </Text>
              {selectedDateStatus.isBlocked ? (
                <View className="mb-2 rounded-xl border border-slate-200 bg-slate-100 p-3">
                  <Text className="text-xs font-semibold text-slate-600">
                    {selectedDateStatus.holiday
                      ? `Holiday: ${selectedDateStatus.holiday.title}`
                      : 'Weekly off day (Sunday)'}{' '}
                    — marking disabled.
                  </Text>
                </View>
              ) : (
                <View className="mb-2 flex-row flex-wrap gap-2">
                  {STATUS_OPTIONS.map((st) => {
                    const meta = STATUS_META[st];
                    const picked = current === st;
                    return (
                      <TouchableOpacity
                        key={st}
                        activeOpacity={0.78}
                        onPress={() => {
                          setMarksMap((m) => ({ ...m, [pickerStudent.id]: st }));
                          setPickerStudent(null);
                        }}
                        style={{
                          backgroundColor: picked ? meta.bg : '#FFFFFF',
                          borderColor: picked ? meta.border : '#CBD5E1',
                          borderWidth: picked ? 2 : 1,
                        }}
                        className="min-h-[40px] flex-row items-center rounded-xl px-3.5 py-2"
                      >
                        <Text
                          style={{ color: picked ? meta.text : '#334155' }}
                          className="text-xs font-bold"
                        >
                          {meta.short} · {meta.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {savedToday?.remarks ? (
                <Text className="mt-2 text-[11px] text-slate-500">
                  Saved remark: {savedToday.remarks}
                </Text>
              ) : null}
            </>
          );
        })() : null}
      </BottomDrawer>

      {/* MARK & MONTHLY FILTER BOTTOM DRAWERS (Admin / Principal only — hidden for teachers) */}
      {!isTeacher ? (
        <>
          <BottomDrawer
            visible={filterOpen}
            title="Filter Attendance"
            subtitle="Select class and section scope"
            onClose={() => setFilterOpen(false)}
            footer={
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Button
                    label="Reset"
                    variant="secondary"
                    size="sm"
                    onPress={resetMarkFilters}
                  />
                </View>
                <View className="flex-1">
                  <Button
                    label="Apply Filters"
                    size="sm"
                    onPress={applyMarkFilters}
                  />
                </View>
              </View>
            }
          >
            <Text className="mb-1.5 text-xs font-semibold text-slate-600">Class</Text>
            <View className="mb-4 flex-row flex-wrap gap-2">
              {(classesQ.data ?? []).map((cls) => {
                const active = cls.id === draftClassObj?.id;
                return (
                  <TouchableOpacity
                    key={cls.id}
                    onPress={() => {
                      setDraftClassId(cls.id);
                      setDraftSectionFilter('all');
                    }}
                    className={`min-h-[34px] flex-row items-center rounded-xl border px-3 py-1.5 ${
                      active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-200 bg-white'
                    }`}
                  >
                    {active ? <Check size={12} color="#FFFFFF" style={{ marginRight: 4 }} /> : null}
                    <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                      {cls.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text className="mb-1.5 text-xs font-semibold text-slate-600">Section</Text>
            <View className="mb-2 flex-row flex-wrap gap-2">
              <TouchableOpacity
                onPress={() => setDraftSectionFilter('all')}
                className={`min-h-[34px] flex-row items-center rounded-xl border px-3 py-1.5 ${
                  draftSectionFilter === 'all' ? 'border-indigo-700 bg-indigo-700' : 'border-slate-200 bg-white'
                }`}
              >
                {draftSectionFilter === 'all' ? <Check size={12} color="#FFFFFF" style={{ marginRight: 4 }} /> : null}
                <Text className={`text-xs font-semibold ${draftSectionFilter === 'all' ? 'text-white' : 'text-slate-700'}`}>
                  All
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setDraftSectionFilter('none')}
                className={`min-h-[34px] flex-row items-center rounded-xl border px-3 py-1.5 ${
                  draftSectionFilter === 'none' ? 'border-teal-700 bg-teal-50' : 'border-slate-200 bg-white'
                }`}
              >
                {draftSectionFilter === 'none' ? <Check size={12} color="#0F766E" style={{ marginRight: 4 }} /> : null}
                <Text className={`text-xs font-semibold ${draftSectionFilter === 'none' ? 'text-teal-800' : 'text-slate-700'}`}>
                  No Section
                </Text>
              </TouchableOpacity>
              {draftClassSections.map((sec) => {
                const active = draftSectionFilter === sec.id;
                return (
                  <TouchableOpacity
                    key={sec.id}
                    onPress={() => setDraftSectionFilter(sec.id)}
                    className={`min-h-[34px] flex-row items-center rounded-xl border px-3 py-1.5 ${
                      active ? 'border-teal-700 bg-teal-50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    {active ? <Check size={12} color="#0F766E" style={{ marginRight: 4 }} /> : null}
                    <Text className={`text-xs font-semibold ${active ? 'text-teal-800' : 'text-slate-700'}`}>
                      Sec {sec.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </BottomDrawer>

          <BottomDrawer
            visible={monthlyFilterOpen}
            title="Filter Monthly Report"
            subtitle="Filter attendance summary by section"
            onClose={() => setMonthlyFilterOpen(false)}
            footer={
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Button
                    label="Reset"
                    variant="secondary"
                    size="sm"
                    onPress={() => setDraftMonthlySection('all')}
                  />
                </View>
                <View className="flex-1">
                  <Button
                    label="Apply Filters"
                    size="sm"
                    onPress={() => {
                      setMonthlySectionFilter(draftMonthlySection);
                      setMonthlyLimit(PAGE_SIZE);
                      setMonthlyFilterOpen(false);
                    }}
                  />
                </View>
              </View>
            }
          >
            <Text className="mb-1.5 text-xs font-semibold text-slate-600">Section</Text>
            <View className="mb-2 flex-row flex-wrap gap-2">
              <TouchableOpacity
                onPress={() => setDraftMonthlySection('all')}
                className={`min-h-[34px] flex-row items-center rounded-xl border px-3 py-1.5 ${
                  draftMonthlySection === 'all' ? 'border-indigo-700 bg-indigo-700' : 'border-slate-200 bg-white'
                }`}
              >
                {draftMonthlySection === 'all' ? <Check size={12} color="#FFFFFF" style={{ marginRight: 4 }} /> : null}
                <Text className={`text-xs font-semibold ${draftMonthlySection === 'all' ? 'text-white' : 'text-slate-700'}`}>
                  All
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setDraftMonthlySection('none')}
                className={`min-h-[34px] flex-row items-center rounded-xl border px-3 py-1.5 ${
                  draftMonthlySection === 'none' ? 'border-teal-700 bg-teal-50' : 'border-slate-200 bg-white'
                }`}
              >
                {draftMonthlySection === 'none' ? <Check size={12} color="#0F766E" style={{ marginRight: 4 }} /> : null}
                <Text className={`text-xs font-semibold ${draftMonthlySection === 'none' ? 'text-teal-800' : 'text-slate-700'}`}>
                  No Section
                </Text>
              </TouchableOpacity>
              {(sectionsQ.data ?? []).map((sec) => {
                const active = draftMonthlySection === sec.id;
                return (
                  <TouchableOpacity
                    key={sec.id}
                    onPress={() => setDraftMonthlySection(sec.id)}
                    className={`min-h-[34px] flex-row items-center rounded-xl border px-3 py-1.5 ${
                      active ? 'border-teal-700 bg-teal-50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    {active ? <Check size={12} color="#0F766E" style={{ marginRight: 4 }} /> : null}
                    <Text className={`text-xs font-semibold ${active ? 'text-teal-800' : 'text-slate-700'}`}>
                      {sec.classes?.name}-{sec.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </BottomDrawer>
        </>
      ) : null}
    </Screen>
  );
}
