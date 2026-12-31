import React, { useMemo, useState } from 'react';
import { Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, GraduationCap, Layers, Search, X } from 'lucide-react-native';
import { schoolService, staffService, timetableService, type TimetablePeriodRow } from '@/services/api';
import { DAYS_OF_WEEK, PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { formatTime, getErrorMessage } from '@/utils/format';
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
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { TimePickerField } from '@/components/DateTimePickerField';
import { PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { SelectDropdown, type DropdownOption } from '@/components/SelectDropdown';
import { useAppToast } from '@/hooks/useAppToast';

type TimetableTab = 'my' | 'schedule' | 'periods';
type ToastState = { kind: 'success' | 'error'; message: string } | null;

type EntryRow = {
  id: string;
  period_id: string;
  subject_id: string;
  teacher_id: string;
  room_number: string | null;
  timetable_periods?: { period_number: number; label: string; start_time: string; end_time: string; is_break: boolean };
  subjects?: { name: string; code: string };
  staff?: { name: string };
};

const PAGE_SIZE = 15;

export default function TimetableScreen() {
  const { profile, activeRole, hasPermission } = useAuth();
  const qc = useQueryClient();
  const schoolId = profile?.school_id ?? '';
  const canManage = hasPermission(PERMISSIONS.TIMETABLE_MANAGE);
  const defaultPersonal =
    activeRole === 'teacher' || activeRole === 'student' || activeRole === 'parent';

  const [tab, setTab] = useState<TimetableTab>(defaultPersonal ? 'my' : 'schedule');
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const appToast = useAppToast();
  const setToast = (t: ToastState) => {
    if (!t) return;
    if (t.kind === 'success') appToast.success(t.message);
    else appToast.error(t.message);
  };

  // Schedule filters
  const [classId, setClassId] = useState<string | null>(null);
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [day, setDay] = useState<number>(Math.min(Math.max(new Date().getDay(), 1), 6));
  const [entryLimit, setEntryLimit] = useState(PAGE_SIZE);

  // Periods filters
  const [periodSearch, setPeriodSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'class' | 'break'>('all');
  const [periodLimit, setPeriodLimit] = useState(PAGE_SIZE);

  // Entry drawer + live conflict check
  const [entryDrawerOpen, setEntryDrawerOpen] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [conflictStatus, setConflictStatus] = useState<{
    checked: boolean;
    checking: boolean;
    teacher_conflict: boolean;
    room_conflict: boolean;
  }>({ checked: false, checking: false, teacher_conflict: false, room_conflict: false });
  const [entryForm, setEntryForm] = useState({
    period_id: '',
    subject_id: '',
    teacher_id: '',
    room_number: '',
  });

  // Period drawer
  const [periodDrawerOpen, setPeriodDrawerOpen] = useState(false);
  const [editingPeriodId, setEditingPeriodId] = useState<string | null>(null);
  const [periodError, setPeriodError] = useState<string | null>(null);
  const [periodForm, setPeriodForm] = useState({
    period_number: '1',
    label: '',
    start_time: '08:00',
    end_time: '08:45',
    is_break: false,
  });

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'entry'; id: string; label: string }
    | { kind: 'period'; item: TimetablePeriodRow }
    | null
  >(null);

  // Queries
  const sessionsQ = useQuery({ queryKey: ['sessions'], queryFn: () => schoolService.getSessions(), staleTime: 0 });
  const classesQ = useQuery({ queryKey: ['classes'], queryFn: () => schoolService.getClasses(), staleTime: 0 });
  const sectionsQ = useQuery({ queryKey: ['sections'], queryFn: () => schoolService.getSections(), staleTime: 0 });
  const periodsQ = useQuery({ queryKey: ['timetable-periods'], queryFn: () => timetableService.getPeriods(), staleTime: 0, refetchOnMount: 'always' });
  const subjectsQ = useQuery({ queryKey: ['subjects'], queryFn: () => schoolService.getSubjects(), staleTime: 0 });
  const staffQ = useQuery({ queryKey: ['staff'], queryFn: () => staffService.list(), staleTime: 0 });

  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active) ?? sessionsQ.data?.[0];
  const activeClass = (classesQ.data ?? []).find((c) => c.id === classId) ?? classesQ.data?.[0];
  const classSections = useMemo(
    () => (sectionsQ.data ?? []).filter((s) => activeClass && s.class_id === activeClass.id),
    [sectionsQ.data, activeClass]
  );
  const activeSection = sectionId
    ? classSections.find((s) => s.id === sectionId) ?? null
    : null;

  const ttQ = useQuery({
    queryKey: ['timetable', activeClass?.id, activeSection?.id ?? 'none', day],
    queryFn: () => timetableService.getForClass(activeClass!.id, activeSection?.id ?? null, day),
    enabled: Boolean(activeClass?.id) && tab === 'schedule',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const myTtQ = useQuery({
    queryKey: ['my-timetable', profile?.id, activeRole, day, selectedChildId],
    queryFn: () =>
      timetableService.getMyTimetable({
        profileId: profile!.id,
        role: activeRole,
        dayOfWeek: day,
        childStudentId: selectedChildId,
      }),
    enabled: Boolean(profile?.id) && tab === 'my',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const teacherOptions = useMemo<PersonOption[]>(
    () =>
      (staffQ.data ?? [])
        .filter((st) => st.is_active)
        .map((st) => ({
          id: st.id,
          name: st.name,
          subtitle: `${st.employee_code} · ${st.designations?.name ?? st.departments?.name ?? 'Teacher'}`,
          badge: st.departments?.name ?? null,
          searchText: `${st.email ?? ''} ${st.phone ?? ''}`,
        })),
    [staffQ.data]
  );

  const classOptions = useMemo<DropdownOption[]>(
    () =>
      (classesQ.data ?? []).map((cls) => ({
        id: cls.id,
        label: cls.name,
        badge: cls.code ?? null,
      })),
    [classesQ.data]
  );

  const sectionOptions = useMemo<DropdownOption[]>(
    () =>
      classSections.map((sec) => ({
        id: sec.id,
        label: `Section ${sec.name}`,
        subtitle: sec.room_number ? `Room ${sec.room_number}` : null,
      })),
    [classSections]
  );

  const subjectOptions = useMemo<DropdownOption[]>(
    () =>
      (subjectsQ.data ?? []).map((s) => ({
        id: s.id,
        label: s.name,
        badge: s.code,
        subtitle: s.is_optional ? 'Optional subject' : 'Core subject',
      })),
    [subjectsQ.data]
  );

  const entries = useMemo(() => {
    const raw = (ttQ.data?.[0]?.timetable_entries ?? []) as EntryRow[];
    return [...raw].sort(
      (a, b) => (a.timetable_periods?.period_number ?? 999) - (b.timetable_periods?.period_number ?? 999)
    );
  }, [ttQ.data]);

  const bookedPeriodIds = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.id !== editingEntryId) set.add(e.period_id);
    }
    return set;
  }, [entries, editingEntryId]);

  const selectedPeriodBooked = Boolean(entryForm.period_id && bookedPeriodIds.has(entryForm.period_id));

  const filteredPeriods = useMemo(() => {
    const q = periodSearch.trim().toLowerCase();
    return (periodsQ.data ?? []).filter((p) => {
      if (periodFilter === 'class' && p.is_break) return false;
      if (periodFilter === 'break' && !p.is_break) return false;
      if (!q) return true;
      return p.label.toLowerCase().includes(q) || String(p.period_number).includes(q);
    });
  }, [periodsQ.data, periodSearch, periodFilter]);

  const runConflictCheck = async (form = entryForm, excludeId: string | null = editingEntryId) => {
    if (!activeSession?.id || !form.period_id || !form.teacher_id) {
      setConflictStatus({ checked: false, checking: false, teacher_conflict: false, room_conflict: false });
      return null;
    }
    setConflictStatus((s) => ({ ...s, checking: true }));
    try {
      const res = await timetableService.checkConflicts({
        session_id: activeSession.id,
        day_of_week: day,
        period_id: form.period_id,
        teacher_id: form.teacher_id,
        room_number: form.room_number.trim() || null,
        exclude_entry_id: excludeId,
      });
      setConflictStatus({
        checked: true,
        checking: false,
        teacher_conflict: Boolean(res.teacher_conflict),
        room_conflict: Boolean(res.room_conflict),
      });
      return res;
    } catch (e) {
      setConflictStatus({ checked: false, checking: false, teacher_conflict: false, room_conflict: false });
      setEntryError(getErrorMessage(e));
      return null;
    }
  };

  // Mutations
  const addEntryMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School context is missing.');
      if (!activeSession?.id) throw new Error('No active academic session.');
      if (!activeClass?.id) throw new Error('Select a class first.');
      if (!entryForm.period_id) throw new Error('Select a period.');
      if (!entryForm.subject_id) throw new Error('Select a subject.');
      if (!entryForm.teacher_id) throw new Error('Select a teacher.');

      const duplicateEntry = entries.find(
        (e) => e.period_id === entryForm.period_id && e.id !== editingEntryId
      );
      if (duplicateEntry) {
        const p = (periodsQ.data ?? []).find((x) => x.id === entryForm.period_id);
        const pLabel = p ? `${p.label} (${formatTime(p.start_time)})` : 'This period';
        const scope = `${activeClass.name}${activeSection ? `-${activeSection.name}` : ''}`;
        throw new Error(
          `${pLabel} is already scheduled for ${scope} on ${DAYS_OF_WEEK[day]} (${duplicateEntry.subjects?.name ?? 'existing entry'}). Edit the existing entry or select another period.`
        );
      }

      const conflict = await timetableService.checkConflicts({
        session_id: activeSession.id,
        day_of_week: day,
        period_id: entryForm.period_id,
        teacher_id: entryForm.teacher_id,
        room_number: entryForm.room_number.trim() || null,
        exclude_entry_id: editingEntryId,
      });
      setConflictStatus({
        checked: true,
        checking: false,
        teacher_conflict: Boolean(conflict.teacher_conflict),
        room_conflict: Boolean(conflict.room_conflict),
      });
      if (conflict.teacher_conflict && conflict.room_conflict) {
        throw new Error('Both teacher and room are already booked for this period.');
      }
      if (conflict.teacher_conflict) {
        throw new Error('Teacher conflict: selected teacher is already scheduled in this period.');
      }
      if (conflict.room_conflict) {
        throw new Error('Room conflict: selected room is already occupied in this period.');
      }

      if (editingEntryId) {
        return timetableService.updateEntry(editingEntryId, {
          period_id: entryForm.period_id,
          subject_id: entryForm.subject_id,
          teacher_id: entryForm.teacher_id,
          room_number: entryForm.room_number.trim() || null,
        });
      }

      return timetableService.addEntry({
        school_id: schoolId,
        session_id: activeSession.id,
        class_id: activeClass.id,
        section_id: activeSection?.id ?? null,
        day_of_week: day,
        period_id: entryForm.period_id,
        subject_id: entryForm.subject_id,
        teacher_id: entryForm.teacher_id,
        room_number: entryForm.room_number.trim() || null,
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['timetable'] });
      await qc.refetchQueries({ queryKey: ['timetable'] });
      const wasEdit = Boolean(editingEntryId);
      setEntryDrawerOpen(false);
      setEditingEntryId(null);
      setEntryError(null);
      setToast({
        kind: 'success',
        message: wasEdit ? 'Timetable entry updated.' : 'Timetable entry scheduled.',
      });
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setEntryError(msg);
      appToast.error(msg);
    },
  });

  const savePeriodMut = useMutation({
    mutationFn: async () => {
      const pNum = Number(periodForm.period_number);
      if (!Number.isInteger(pNum) || pNum <= 0) throw new Error('Enter a valid positive period number.');
      if (!periodForm.label.trim()) throw new Error('Period label is required.');
      if (!periodForm.start_time || !periodForm.end_time) throw new Error('Select start and end times.');
      if (periodForm.end_time <= periodForm.start_time) {
        throw new Error('End time must be later than start time.');
      }
      const payload = {
        period_number: pNum,
        label: periodForm.label.trim(),
        start_time: periodForm.start_time,
        end_time: periodForm.end_time,
        is_break: periodForm.is_break,
      };
      if (editingPeriodId) {
        return timetableService.updatePeriod(editingPeriodId, payload);
      }
      if (!schoolId) throw new Error('School context is missing.');
      return timetableService.createPeriod({ school_id: schoolId, ...payload });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['timetable-periods'] });
      await qc.refetchQueries({ queryKey: ['timetable-periods'] });
      void qc.invalidateQueries({ queryKey: ['timetable'] });
      setPeriodDrawerOpen(false);
      setPeriodError(null);
      setToast({ kind: 'success', message: editingPeriodId ? 'Period updated.' : 'Period created.' });
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setPeriodError(msg);
      appToast.error(msg);
    },
  });

  const confirmDeleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) return;
      if (deleteTarget.kind === 'entry') {
        await timetableService.deleteEntry(deleteTarget.id);
      } else {
        await timetableService.deletePeriod(deleteTarget.item.id);
      }
    },
    onSuccess: async () => {
      const kind = deleteTarget?.kind;
      setDeleteTarget(null);
      if (kind === 'entry') {
        await qc.invalidateQueries({ queryKey: ['timetable'] });
        await qc.refetchQueries({ queryKey: ['timetable'] });
        setToast({ kind: 'success', message: 'Timetable entry removed.' });
      } else {
        await qc.invalidateQueries({ queryKey: ['timetable-periods'] });
        await qc.refetchQueries({ queryKey: ['timetable-periods'] });
        void qc.invalidateQueries({ queryKey: ['timetable'] });
        setToast({ kind: 'success', message: 'Period deleted.' });
      }
    },
    onError: (e) => {
      setDeleteTarget(null);
      setToast({ kind: 'error', message: getErrorMessage(e) });
    },
  });

  const openAddEntry = () => {
    const classPeriods = (periodsQ.data ?? []).filter((p) => !p.is_break);
    const takenIds = new Set(entries.map((e) => e.period_id));
    const firstFree = classPeriods.find((p) => !takenIds.has(p.id)) ?? classPeriods[0];
    const nextForm = {
      period_id: firstFree?.id ?? '',
      subject_id: subjectsQ.data?.[0]?.id ?? '',
      teacher_id: (staffQ.data ?? []).find((s) => s.is_active)?.id ?? '',
      room_number: activeSection?.room_number ?? '',
    };
    setEditingEntryId(null);
    setEntryForm(nextForm);
    setEntryError(null);
    setConflictStatus({ checked: false, checking: false, teacher_conflict: false, room_conflict: false });
    setEntryDrawerOpen(true);
    void runConflictCheck(nextForm, null);
  };

  const openEditEntry = (entry: EntryRow) => {
    const nextForm = {
      period_id: entry.period_id,
      subject_id: entry.subject_id,
      teacher_id: entry.teacher_id,
      room_number: entry.room_number ?? '',
    };
    setEditingEntryId(entry.id);
    setEntryForm(nextForm);
    setEntryError(null);
    setConflictStatus({ checked: false, checking: false, teacher_conflict: false, room_conflict: false });
    setEntryDrawerOpen(true);
    void runConflictCheck(nextForm, entry.id);
  };

  const openCreatePeriod = () => {
    const nextNum = ((periodsQ.data ?? []).reduce((m, p) => Math.max(m, p.period_number), 0) || 0) + 1;
    setEditingPeriodId(null);
    setPeriodError(null);
    setPeriodForm({
      period_number: String(nextNum),
      label: `Period ${nextNum}`,
      start_time: '09:00',
      end_time: '09:45',
      is_break: false,
    });
    setPeriodDrawerOpen(true);
  };

  const openEditPeriod = (p: TimetablePeriodRow) => {
    setEditingPeriodId(p.id);
    setPeriodError(null);
    setPeriodForm({
      period_number: String(p.period_number),
      label: p.label,
      start_time: p.start_time.slice(0, 5),
      end_time: p.end_time.slice(0, 5),
      is_break: p.is_break,
    });
    setPeriodDrawerOpen(true);
  };

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {/* Tabs */}
      <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
        {([
          { key: 'my', label: 'My Timetable' },
          { key: 'schedule', label: 'Class Schedule' },
          ...(canManage ? ([{ key: 'periods', label: 'Periods' }] as const) : []),
        ] as Array<{ key: TimetableTab; label: string }>).map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => setTab(t.key)}
              className={`flex-1 items-center rounded-lg py-2.5 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-[11px] font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`} numberOfLines={1}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* MY TIMETABLE TAB */}
      {tab === 'my' ? (
        <>
          <ModuleTopBar
            title="My Timetable"
            subtitle={myTtQ.data ? `${myTtQ.data.title} · ${DAYS_OF_WEEK[day]}` : DAYS_OF_WEEK[day]}
            hideAction
          />

          {/* Full-width Day Selector */}
          <View className="mb-3 flex-row gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((d) => {
              const active = day === d;
              return (
                <TouchableOpacity
                  key={d}
                  onPress={() => setDay(d)}
                  className={`flex-1 items-center rounded-xl border py-2 ${
                    active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                  }`}
                >
                  <Text className={`text-xs font-bold ${active ? 'text-white' : 'text-slate-700'}`}>
                    {DAYS_OF_WEEK[d].slice(0, 3)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {myTtQ.data?.children && myTtQ.data.children.length > 1 ? (
            <View className="mb-3 flex-row flex-wrap gap-1.5">
              {myTtQ.data.children.map((ch) => {
                const active = (myTtQ.data?.selectedChildId ?? '') === ch.id;
                return (
                  <TouchableOpacity
                    key={ch.id}
                    onPress={() => setSelectedChildId(ch.id)}
                    className={`rounded-full border px-3 py-1.5 ${
                      active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                    }`}
                  >
                    <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                      {ch.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          {myTtQ.isLoading ? (
            <LoadingState message="Loading your timetable..." />
          ) : myTtQ.error ? (
            <ErrorState message={getErrorMessage(myTtQ.error)} onRetry={() => void myTtQ.refetch()} />
          ) : !myTtQ.data || myTtQ.data.kind === 'unlinked' ? (
            <EmptyState
              title={myTtQ.data?.title ?? 'Account Not Linked'}
              description={
                myTtQ.data?.subtitle ??
                'Ask your School Admin to link your login account under Users & Permissions.'
              }
            />
          ) : (
            <>
              <Card className="mb-3 flex-row items-center justify-between bg-indigo-50/70">
                <View className="flex-1 pr-2">
                  <Text className="text-sm font-bold text-indigo-950">{myTtQ.data.title}</Text>
                  <Text className="mt-0.5 text-[11px] text-indigo-800">{myTtQ.data.subtitle}</Text>
                </View>
                <Badge
                  label={
                    myTtQ.data.kind === 'teacher'
                      ? 'Teacher'
                      : myTtQ.data.kind === 'parent'
                      ? 'Child Schedule'
                      : 'Student'
                  }
                  tone="brand"
                />
              </Card>

              {myTtQ.data.entries.length === 0 ? (
                <EmptyState
                  title={`No periods on ${DAYS_OF_WEEK[day]}`}
                  description="Your schedule for this day is clear."
                />
              ) : (
                myTtQ.data.entries.map((entry) => {
                  const isBreak = Boolean(entry.period?.is_break);
                  return (
                    <Card key={entry.id} className="mb-3">
                      <View className="flex-row items-start justify-between">
                        <View className="flex-1 pr-2">
                          <View className="flex-row items-center gap-2">
                            <Badge
                              label={entry.period?.label ?? `P${entry.period?.period_number ?? '-'}`}
                              tone={isBreak ? 'warning' : 'brand'}
                            />
                            {entry.period?.start_time && entry.period?.end_time ? (
                              <Text className="text-[11px] font-semibold text-slate-500">
                                {formatTime(entry.period.start_time)} – {formatTime(entry.period.end_time)}
                              </Text>
                            ) : null}
                          </View>
                          <Text className="mt-2 text-sm font-bold text-slate-900">
                            {isBreak
                              ? entry.period?.label ?? 'Break'
                              : entry.subject?.name ?? 'Subject'}
                            {!isBreak && entry.subject?.code ? ` (${entry.subject.code})` : ''}
                          </Text>
                          <Text className="mt-0.5 text-xs text-slate-500">
                            {myTtQ.data.kind === 'teacher'
                              ? `${entry.class_name ?? 'Class'}${entry.section_name ? ` · Sec ${entry.section_name}` : ''}`
                              : `Teacher: ${entry.teacher_name ?? 'TBA'}`}
                            {entry.room_number ? ` · Room ${entry.room_number}` : ''}
                          </Text>
                        </View>
                      </View>
                    </Card>
                  );
                })
              )}
            </>
          )}
        </>
      ) : null}

      {/* SCHEDULE TAB */}
      {tab === 'schedule' ? (
        <>
          <ModuleTopBar
            title="Class Timetable"
            subtitle={
              activeClass
                ? `${activeClass.name}${activeSection ? `-${activeSection.name}` : ' (Class-level)'} · ${DAYS_OF_WEEK[day]}`
                : DAYS_OF_WEEK[day]
            }
            actionLabel="Add Entry"
            onAction={openAddEntry}
            hideAction={!canManage}
          />

          {classesQ.error ? (
            <ErrorState message={getErrorMessage(classesQ.error)} onRetry={() => void classesQ.refetch()} />
          ) : (
            <View className="flex-row gap-2.5">
              <View className="flex-1">
                <SelectDropdown
                  label="Class"
                  modalTitle="Select Class"
                  value={activeClass?.id ?? ''}
                  onChange={(id) => {
                    setClassId(id);
                    setSectionId(null);
                    setEntryLimit(PAGE_SIZE);
                  }}
                  options={classOptions}
                  placeholder="Select class"
                  searchPlaceholder="Search class..."
                  icon={<GraduationCap size={15} color="#002776" />}
                />
              </View>

              <View className="flex-1">
                <SelectDropdown
                  label="Section (Optional)"
                  modalTitle="Select Section"
                  value={activeSection?.id ?? ''}
                  onChange={(id) => {
                    setSectionId(id || null);
                    setEntryLimit(PAGE_SIZE);
                  }}
                  options={sectionOptions}
                  placeholder="No Section"
                  searchPlaceholder="Search section..."
                  allowClear
                  clearLabel="No Section (Class-level)"
                  icon={<Layers size={15} color={activeSection ? '#002776' : '#94A3B8'} />}
                />
              </View>
            </View>
          )}

          <View className="mb-4 w-full flex-row gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((d) => {
              const active = day === d;
              return (
                <TouchableOpacity
                  key={d}
                  onPress={() => { setDay(d); setEntryLimit(PAGE_SIZE); }}
                  activeOpacity={0.8}
                  className={`flex-1 items-center justify-center rounded-xl border py-2.5 ${
                    active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-200 bg-white'
                  }`}
                >
                  <Text className={`text-xs font-bold ${active ? 'text-white' : 'text-slate-700'}`}>
                    {DAYS_OF_WEEK[d].slice(0, 3)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {ttQ.isLoading ? (
            <LoadingState />
          ) : ttQ.error ? (
            <ErrorState message={getErrorMessage(ttQ.error)} onRetry={() => void ttQ.refetch()} />
          ) : entries.length === 0 ? (
            <EmptyState
              title={`No classes on ${DAYS_OF_WEEK[day]}`}
              description="Tap Add Entry above to schedule periods with automatic conflict checks."
            />
          ) : (
            <>
              {entries.slice(0, entryLimit).map((entry) => (
                <Card key={entry.id} className="mb-3">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-sm font-bold text-slate-900">
                        {entry.subjects?.name ?? entry.timetable_periods?.label}
                      </Text>
                      <Text className="text-xs text-slate-500">
                        {entry.timetable_periods?.label ?? 'Period'} · {entry.staff?.name ?? '—'}
                        {entry.room_number ? ` · Room ${entry.room_number}` : ''}
                      </Text>
                    </View>
                    <Badge
                      label={`${formatTime(entry.timetable_periods?.start_time)} – ${formatTime(entry.timetable_periods?.end_time)}`}
                      tone="brand"
                    />
                  </View>
                  {canManage ? (
                    <View className="mt-2.5 flex-row justify-end border-t border-slate-100 pt-2">
                      <RowActions
                        onEdit={() => openEditEntry(entry)}
                        onDelete={() =>
                          setDeleteTarget({
                            kind: 'entry',
                            id: entry.id,
                            label: entry.subjects?.name ?? entry.timetable_periods?.label ?? 'entry',
                          })
                        }
                      />
                    </View>
                  ) : null}
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(entryLimit, entries.length)}
                total={entries.length}
                hasMore={entryLimit < entries.length}
                onLoadMore={() => setEntryLimit((n) => n + PAGE_SIZE)}
                label="entries"
              />
            </>
          )}
        </>
      ) : null}

      {/* PERIODS TAB */}
      {tab === 'periods' ? (
        <>
          <ModuleTopBar
            title="Timetable Periods"
            subtitle={`${filteredPeriods.length} configured slot${filteredPeriods.length === 1 ? '' : 's'}`}
            actionLabel="Add Period"
            onAction={openCreatePeriod}
            hideAction={!canManage}
          />

          <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
            <Search size={16} color="#64748B" />
            <TextInput
              value={periodSearch}
              onChangeText={(v) => { setPeriodSearch(v); setPeriodLimit(PAGE_SIZE); }}
              placeholder="Search period label or number..."
              placeholderTextColor="#94A3B8"
              className="ml-2 min-h-[44px] flex-1 text-sm text-slate-900"
            />
            {periodSearch ? (
              <TouchableOpacity onPress={() => setPeriodSearch('')} hitSlop={8}>
                <X size={16} color="#64748B" />
              </TouchableOpacity>
            ) : null}
          </View>

          <View className="mb-3 flex-row gap-2">
            {(['all', 'class', 'break'] as const).map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => { setPeriodFilter(f); setPeriodLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${
                  periodFilter === f ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold capitalize ${periodFilter === f ? 'text-white' : 'text-slate-700'}`}>
                  {f}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {periodsQ.isLoading ? (
            <LoadingState />
          ) : periodsQ.error ? (
            <ErrorState message={getErrorMessage(periodsQ.error)} onRetry={() => void periodsQ.refetch()} />
          ) : filteredPeriods.length === 0 ? (
            <EmptyState title="No periods configured" description="Add school period timings using time pickers." />
          ) : (
            <>
              {filteredPeriods.slice(0, periodLimit).map((p) => (
                <Card key={p.id} className="mb-3">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-sm font-bold text-slate-900">
                        #{p.period_number} · {p.label}
                      </Text>
                      <Text className="mt-0.5 text-xs text-slate-500">
                        {formatTime(p.start_time)} – {formatTime(p.end_time)}
                      </Text>
                    </View>
                    <Badge label={p.is_break ? 'Break' : 'Class'} tone={p.is_break ? 'warning' : 'brand'} />
                  </View>
                  {canManage ? (
                    <View className="mt-2.5 flex-row justify-end border-t border-slate-100 pt-2">
                      <RowActions
                        onEdit={() => openEditPeriod(p)}
                        onDelete={() => setDeleteTarget({ kind: 'period', item: p })}
                      />
                    </View>
                  ) : null}
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(periodLimit, filteredPeriods.length)}
                total={filteredPeriods.length}
                hasMore={periodLimit < filteredPeriods.length}
                onLoadMore={() => setPeriodLimit((n) => n + PAGE_SIZE)}
                label="periods"
              />
            </>
          )}
        </>
      ) : null}

      {/* ADD / EDIT ENTRY DRAWER */}
      <BottomDrawer
        visible={entryDrawerOpen}
        title={editingEntryId ? 'Edit Timetable Entry' : 'Add Timetable Entry'}
        subtitle={`${activeClass?.name ?? ''}${activeSection ? `-${activeSection.name}` : ' (Class-level)'} · ${DAYS_OF_WEEK[day]}`}
        error={entryError}
        onClose={() => {
          setEntryDrawerOpen(false);
          setEditingEntryId(null);
        }}
        footer={
          <Button
            label={editingEntryId ? 'Update Schedule Entry' : 'Save Schedule Entry'}
            loading={addEntryMut.isPending}
            onPress={() => addEntryMut.mutate()}
          />
        }
      >
        <Text className="mb-1 text-xs font-semibold text-slate-600">Period *</Text>
        <View className="mb-4 flex-row flex-wrap gap-2">
          {(periodsQ.data ?? []).filter((p) => !p.is_break).map((p) => {
            const active = entryForm.period_id === p.id;
            const isBooked = bookedPeriodIds.has(p.id);
            return (
              <TouchableOpacity
                key={p.id}
                onPress={() => {
                  const next = { ...entryForm, period_id: p.id };
                  setEntryForm(next);
                  setEntryError(null);
                  void runConflictCheck(next);
                }}
                className={`rounded-lg border px-3 py-1.5 ${
                  active
                    ? isBooked
                      ? 'border-amber-500 bg-amber-50'
                      : 'border-indigo-700 bg-indigo-50'
                    : isBooked
                    ? 'border-amber-200 bg-amber-50/50'
                    : 'border-slate-300 bg-white'
                }`}
              >
                <Text
                  className={`text-xs font-semibold ${
                    active
                      ? isBooked
                        ? 'text-amber-800'
                        : 'text-indigo-700'
                      : isBooked
                      ? 'text-amber-700'
                      : 'text-slate-600'
                  }`}
                >
                  {p.label} ({formatTime(p.start_time)}){isBooked ? ' · Booked' : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <SelectDropdown
          label="Subject *"
          modalTitle="Select Subject"
          value={entryForm.subject_id}
          onChange={(id) => setEntryForm((f) => ({ ...f, subject_id: id }))}
          options={subjectOptions}
          placeholder="Select subject"
          searchPlaceholder="Search subject by name or code..."
        />

        <PersonSelectField
          label="Teacher *"
          modalTitle="Select Teacher"
          value={entryForm.teacher_id}
          onChange={(id) => {
            const next = { ...entryForm, teacher_id: id };
            setEntryForm(next);
            setEntryError(null);
            void runConflictCheck(next);
          }}
          options={teacherOptions}
          placeholder="Select teacher"
          searchPlaceholder="Search teacher by name, code, or dept..."
        />

        <FormField
          label="Room Number"
          value={entryForm.room_number}
          onChangeText={(v) => setEntryForm((f) => ({ ...f, room_number: v }))}
          onBlur={() => void runConflictCheck(entryForm)}
          placeholder="e.g. 101"
        />

        {/* Live Conflict Indicator */}
        {selectedPeriodBooked ? (
          <View className="mb-2 flex-row items-start rounded-xl border border-amber-300 bg-amber-50 p-3">
            <AlertTriangle size={16} color="#B45309" />
            <Text className="ml-2 flex-1 text-xs font-semibold text-amber-900">
              This period is already scheduled for {activeClass?.name ?? 'this class'} on {DAYS_OF_WEEK[day]}. Pick an available period or edit the existing entry.
            </Text>
          </View>
        ) : conflictStatus.checking ? (
          <View className="mb-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <Text className="text-xs font-semibold text-slate-600">Checking teacher and room conflicts...</Text>
          </View>
        ) : conflictStatus.checked ? (
          conflictStatus.teacher_conflict || conflictStatus.room_conflict ? (
            <View className="mb-2 flex-row items-start rounded-xl border border-red-200 bg-red-50 p-3">
              <AlertTriangle size={16} color="#DC2626" />
              <Text className="ml-2 flex-1 text-xs font-semibold text-red-700">
                {conflictStatus.teacher_conflict && conflictStatus.room_conflict
                  ? 'Conflict: Both teacher and room are already booked for this period.'
                  : conflictStatus.teacher_conflict
                  ? 'Teacher conflict: This teacher is already teaching another class in this period.'
                  : 'Room conflict: This room is already booked for another class in this period.'}
              </Text>
            </View>
          ) : (
            <View className="mb-2 flex-row items-center rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <CheckCircle2 size={16} color="#059669" />
              <Text className="ml-2 text-xs font-semibold text-emerald-800">
                No conflicts detected — slot is available.
              </Text>
            </View>
          )
        ) : null}
      </BottomDrawer>

      {/* CREATE / EDIT PERIOD DRAWER */}
      <BottomDrawer
        visible={periodDrawerOpen}
        title={editingPeriodId ? 'Edit Period' : 'Add Period'}
        subtitle="Use time pickers to set exact start and end times"
        error={periodError}
        onClose={() => setPeriodDrawerOpen(false)}
        footer={
          <Button
            label={editingPeriodId ? 'Update Period' : 'Create Period'}
            loading={savePeriodMut.isPending}
            onPress={() => savePeriodMut.mutate()}
          />
        }
      >
        <FormField
          label="Period Number *"
          value={periodForm.period_number}
          onChangeText={(v) => setPeriodForm((f) => ({ ...f, period_number: v }))}
          placeholder="1"
          keyboardType="number-pad"
        />
        <FormField
          label="Label *"
          value={periodForm.label}
          onChangeText={(v) => setPeriodForm((f) => ({ ...f, label: v }))}
          placeholder="e.g. Period 1 or Lunch Break"
        />
        <TimePickerField
          label="Start Time *"
          value={periodForm.start_time}
          onChange={(v) => setPeriodForm((f) => ({ ...f, start_time: v }))}
        />
        <TimePickerField
          label="End Time *"
          value={periodForm.end_time}
          onChange={(v) => setPeriodForm((f) => ({ ...f, end_time: v }))}
        />
        <View className="mb-2 flex-row items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <View>
            <Text className="text-sm font-semibold text-slate-800">Break Period</Text>
            <Text className="text-[11px] text-slate-500">Marks recess or lunch slot</Text>
          </View>
          <Switch
            value={periodForm.is_break}
            onValueChange={(v) => setPeriodForm((f) => ({ ...f, is_break: v }))}
          />
        </View>
      </BottomDrawer>

      {/* CONFIRM DELETE */}
      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title={deleteTarget?.kind === 'entry' ? 'Remove Timetable Entry?' : 'Delete Period?'}
        message={
          deleteTarget?.kind === 'entry'
            ? `Remove ${deleteTarget.label} from ${DAYS_OF_WEEK[day]}'s timetable?`
            : `Delete ${deleteTarget?.item.label ?? 'this period'}? Scheduled entries using it may be affected.`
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
