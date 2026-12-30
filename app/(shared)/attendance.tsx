import React, { useEffect, useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ChevronLeft, ChevronRight, CloudUpload, RefreshCw, Search, X } from 'lucide-react-native';
import { attendanceService, schoolService, studentsService, type AttendanceCorrectionRow } from '@/services/api';
import { offlineAttendanceQueue, type AttendanceDraft } from '@/features/attendance/offlineQueue';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
import type { AttendanceStatus } from '@/types/database';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, Screen, statusTone } from '@/components/ui';
import { LoadMoreBar } from '@/components/BottomDrawer';
import { DatePickerField } from '@/components/DateTimePickerField';
import { useAppToast } from '@/hooks/useAppToast';

type AttendanceTab = 'mark' | 'corrections' | 'monthly' | 'queue';
type ToastState = { kind: 'success' | 'error'; message: string } | null;

const STATUS_OPTIONS: AttendanceStatus[] = ['present', 'absent', 'late', 'half_day', 'leave'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PAGE_SIZE = 20;

export default function AttendanceScreen() {
  const { hasPermission } = useAuth();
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
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [marksMap, setMarksMap] = useState<Record<string, AttendanceStatus>>({});
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterLimit, setRosterLimit] = useState(PAGE_SIZE);

  // Corrections state
  const [corrFilter, setCorrFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [corrSearch, setCorrSearch] = useState('');
  const [corrLimit, setCorrLimit] = useState(PAGE_SIZE);

  // Monthly state
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [monthlySectionId, setMonthlySectionId] = useState<string | undefined>(undefined);
  const [monthlySearch, setMonthlySearch] = useState('');
  const [monthlyLimit, setMonthlyLimit] = useState(PAGE_SIZE);

  // Queue state
  const [drafts, setDrafts] = useState<AttendanceDraft[]>([]);
  const [queueFilter, setQueueFilter] = useState<string>('all');
  const [queueLimit, setQueueLimit] = useState(PAGE_SIZE);
  const [syncing, setSyncing] = useState(false);

  const sessionsQ = useQuery({ queryKey: ['sessions'], queryFn: () => schoolService.getSessions(), staleTime: 0 });
  const classesQ = useQuery({ queryKey: ['classes'], queryFn: () => schoolService.getClasses(), staleTime: 0 });
  const sectionsQ = useQuery({ queryKey: ['sections'], queryFn: () => schoolService.getSections(), staleTime: 0 });
  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active);
  const activeClass = (classesQ.data ?? []).find((c) => c.id === selectedClassId) ?? classesQ.data?.[0];
  const classSections = useMemo(
    () => (sectionsQ.data ?? []).filter((s) => activeClass && s.class_id === activeClass.id),
    [sectionsQ.data, activeClass]
  );
  const activeSection = selectedSectionId
    ? classSections.find((s) => s.id === selectedSectionId) ?? null
    : null;

  const rosterQ = useQuery({
    queryKey: ['roster', activeClass?.id, activeSection?.id ?? 'none', activeSession?.id],
    queryFn: () => studentsService.getRoster(activeClass!.id, activeSection?.id ?? null, activeSession?.id),
    enabled: Boolean(activeClass?.id) && tab === 'mark',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const summaryQ = useQuery({
    queryKey: ['attendance-daily', date, activeSection?.id ?? 'all'],
    queryFn: () => attendanceService.getDailySummary(date, activeSection?.id),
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

  const monthlyQ = useQuery({
    queryKey: ['attendance-monthly', year, month, monthlySectionId],
    queryFn: () => attendanceService.getMonthlyReport(year, month, monthlySectionId),
    enabled: tab === 'monthly',
    staleTime: 0,
    refetchOnMount: 'always',
  });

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

  const handleMarkAllPresent = () => {
    const next: Record<string, AttendanceStatus> = { ...marksMap };
    for (const enr of rosterQ.data ?? []) {
      next[enr.id] = 'present';
    }
    setMarksMap(next);
    setToast({ kind: 'success', message: `Marked ${(rosterQ.data ?? []).length} students as Present.` });
  };

  const saveDraftAndSyncMut = useMutation({
    mutationFn: async () => {
      if (!activeSession || !activeClass || !rosterQ.data?.length) {
        throw new Error('Select a class with enrolled students first.');
      }
      const entries = rosterQ.data.map((enr) => ({
        enrollment_id: enr.id,
        student_name: `${enr.students?.first_name ?? ''} ${enr.students?.last_name ?? ''}`.trim(),
        status: marksMap[enr.id] ?? 'present',
      }));
      await offlineAttendanceQueue.saveDraft({
        session_id: activeSession.id,
        class_id: activeClass.id,
        section_id: activeSection?.id ?? null,
        section_label: activeSection
          ? `${activeClass.name} - ${activeSection.name}`
          : `${activeClass.name} (All / No Section)`,
        attendance_date: date,
        entries,
      });
      return offlineAttendanceQueue.syncPending();
    },
    onSuccess: async (res) => {
      await loadDrafts();
      await qc.invalidateQueries({ queryKey: ['attendance-daily'] });
      await qc.refetchQueries({ queryKey: ['attendance-daily'] });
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

  const tabs: Array<{ key: AttendanceTab; label: string }> = [
    { key: 'mark', label: 'Mark' },
    { key: 'corrections', label: 'Corrections' },
    { key: 'monthly', label: 'Monthly' },
    { key: 'queue', label: 'Offline' },
  ];

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {/* Top Segmented Tabs */}
      <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => setTab(t.key)}
              className={`flex-1 items-center rounded-lg py-2.5 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-[11px] font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* MARK TAB */}
      {tab === 'mark' ? (
        <>
          {summaryQ.error ? (
            <View className="mb-4">
              <ErrorState message={getErrorMessage(summaryQ.error)} onRetry={() => void summaryQ.refetch()} />
            </View>
          ) : summaryQ.data ? (
            <Card className="mb-4 flex-row justify-between">
              <View className="flex-1 items-center">
                <Text className="text-lg font-bold text-emerald-700">{summaryQ.data.present}</Text>
                <Text className="text-[11px] text-slate-500">Present</Text>
              </View>
              <View className="flex-1 items-center">
                <Text className="text-lg font-bold text-red-600">{summaryQ.data.absent}</Text>
                <Text className="text-[11px] text-slate-500">Absent</Text>
              </View>
              <View className="flex-1 items-center">
                <Text className="text-lg font-bold text-amber-600">{summaryQ.data.late}</Text>
                <Text className="text-[11px] text-slate-500">Late</Text>
              </View>
              <View className="flex-1 items-center">
                <Text className="text-lg font-bold text-indigo-700">{summaryQ.data.percentage}%</Text>
                <Text className="text-[11px] text-slate-500">Rate</Text>
              </View>
            </Card>
          ) : null}

          <DatePickerField label="Attendance Date" value={date} onChange={setDate} maximumDate={new Date()} />

          {sessionsQ.error ? (
            <ErrorState message={getErrorMessage(sessionsQ.error)} onRetry={() => void sessionsQ.refetch()} />
          ) : classesQ.error ? (
            <ErrorState message={getErrorMessage(classesQ.error)} onRetry={() => void classesQ.refetch()} />
          ) : (
            <>
              <Text className="mb-1.5 text-xs font-semibold text-slate-600">Class</Text>
              <View className="mb-3 flex-row flex-wrap gap-2">
                {(classesQ.data ?? []).map((cls) => {
                  const active = cls.id === activeClass?.id;
                  return (
                    <TouchableOpacity
                      key={cls.id}
                      onPress={() => {
                        setSelectedClassId(cls.id);
                        setSelectedSectionId(null);
                        setRosterLimit(PAGE_SIZE);
                      }}
                      className={`rounded-xl border px-3 py-2 ${
                        active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                      }`}
                    >
                      <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                        {cls.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text className="mb-1.5 text-xs font-semibold text-slate-600">Section (Optional)</Text>
              <View className="mb-3 flex-row flex-wrap gap-2">
                <TouchableOpacity
                  onPress={() => { setSelectedSectionId(null); setRosterLimit(PAGE_SIZE); }}
                  className={`rounded-xl border px-3 py-1.5 ${
                    !activeSection ? 'border-teal-700 bg-teal-700' : 'border-slate-300 bg-white'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${!activeSection ? 'text-white' : 'text-slate-700'}`}>
                    All / No Section
                  </Text>
                </TouchableOpacity>
                {classSections.map((sec) => {
                  const active = sec.id === activeSection?.id;
                  return (
                    <TouchableOpacity
                      key={sec.id}
                      onPress={() => { setSelectedSectionId(sec.id); setRosterLimit(PAGE_SIZE); }}
                      className={`rounded-xl border px-3 py-1.5 ${
                        active ? 'border-teal-700 bg-teal-700' : 'border-slate-300 bg-white'
                      }`}
                    >
                      <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                        {sec.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          {renderSearch(rosterSearch, (v) => { setRosterSearch(v); setRosterLimit(PAGE_SIZE); }, 'Search student name, roll #, admission #...')}

          {(rosterQ.data ?? []).length > 0 ? (
            <View className="mb-3 flex-row items-center gap-2">
              <Button
                label="Mark All Present"
                variant="secondary"
                onPress={handleMarkAllPresent}
                icon={<CheckCircle2 size={15} color="#047857" />}
                className="min-h-[42px] flex-1 py-2"
              />
              <Button
                label="Submit"
                onPress={() => saveDraftAndSyncMut.mutate()}
                loading={saveDraftAndSyncMut.isPending}
                icon={<CloudUpload size={15} color="#FFFFFF" />}
                className="min-h-[42px] flex-1 py-2"
              />
            </View>
          ) : null}

          {rosterQ.isLoading ? (
            <LoadingState message="Loading section roster..." />
          ) : rosterQ.error ? (
            <ErrorState message={getErrorMessage(rosterQ.error)} onRetry={() => void rosterQ.refetch()} />
          ) : filteredRoster.length === 0 ? (
            <EmptyState
              title="No active enrollments found"
              description={rosterSearch ? 'No students match your search.' : 'Enroll students in this class to mark attendance.'}
            />
          ) : (
            <>
              {filteredRoster.slice(0, rosterLimit).map((enr) => {
                const current = marksMap[enr.id] ?? 'present';
                return (
                  <Card key={enr.id} className="mb-3">
                    <View className="mb-2 flex-row items-center justify-between">
                      <Text className="text-sm font-bold text-slate-900">
                        {enr.students?.first_name} {enr.students?.last_name}
                      </Text>
                      <Text className="text-xs text-slate-500">Roll #{enr.roll_number ?? '—'}</Text>
                    </View>
                    <View className="flex-row flex-wrap gap-1.5">
                      {STATUS_OPTIONS.map((st) => {
                        const picked = current === st;
                        return (
                          <TouchableOpacity
                            key={st}
                            onPress={() => setMarksMap((m) => ({ ...m, [enr.id]: st }))}
                            className={`rounded-lg border px-2.5 py-1.5 ${
                              picked ? 'border-indigo-700 bg-indigo-50' : 'border-slate-200 bg-white'
                            }`}
                          >
                            <Text className={`text-xs font-semibold ${picked ? 'text-indigo-800' : 'text-slate-600'}`}>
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
          <View className="mb-3 flex-row flex-wrap gap-2">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => { setCorrFilter(f); setCorrLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${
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
                          loading={reviewCorrectionMut.isPending}
                          onPress={() => reviewCorrectionMut.mutate({ corr: c, status: 'approved' })}
                          className="min-h-[40px] flex-1 py-2"
                        />
                        <Button
                          label="Reject"
                          variant="danger"
                          loading={reviewCorrectionMut.isPending}
                          onPress={() => reviewCorrectionMut.mutate({ corr: c, status: 'rejected' })}
                          className="min-h-[40px] flex-1 py-2"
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
          <Card className="mb-3 flex-row items-center justify-between">
            <TouchableOpacity
              onPress={() => stepMonth(-1)}
              className="h-10 w-10 items-center justify-center rounded-xl bg-slate-100"
            >
              <ChevronLeft size={18} color="#334155" />
            </TouchableOpacity>
            <View className="items-center">
              <Text className="text-base font-extrabold text-slate-900">
                {MONTH_NAMES[month - 1]} {year}
              </Text>
              <Text className="text-[11px] text-slate-500">Monthly Attendance Summary</Text>
            </View>
            <TouchableOpacity
              onPress={() => stepMonth(1)}
              className="h-10 w-10 items-center justify-center rounded-xl bg-slate-100"
            >
              <ChevronRight size={18} color="#334155" />
            </TouchableOpacity>
          </Card>

          <View className="mb-3 flex-row flex-wrap gap-2">
            <TouchableOpacity
              onPress={() => { setMonthlySectionId(undefined); setMonthlyLimit(PAGE_SIZE); }}
              className={`rounded-full border px-3 py-1.5 ${
                !monthlySectionId ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
              }`}
            >
              <Text className={`text-xs font-semibold ${!monthlySectionId ? 'text-white' : 'text-slate-700'}`}>
                All Sections
              </Text>
            </TouchableOpacity>
            {(sectionsQ.data ?? []).map((sec) => {
              const active = monthlySectionId === sec.id;
              return (
                <TouchableOpacity
                  key={sec.id}
                  onPress={() => { setMonthlySectionId(sec.id); setMonthlyLimit(PAGE_SIZE); }}
                  className={`rounded-full border px-3 py-1.5 ${
                    active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                  }`}
                >
                  <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                    {sec.classes?.name}-{sec.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {renderSearch(monthlySearch, (v) => { setMonthlySearch(v); setMonthlyLimit(PAGE_SIZE); }, 'Search student name or admission #...')}

          {monthlyQ.isLoading ? (
            <LoadingState />
          ) : monthlyQ.error ? (
            <ErrorState message={getErrorMessage(monthlyQ.error)} onRetry={() => void monthlyQ.refetch()} />
          ) : filteredMonthly.length === 0 ? (
            <EmptyState title="No monthly data" description="No attendance records found for this month." />
          ) : (
            <>
              {filteredMonthly.slice(0, monthlyLimit).map((row) => (
                <Card key={row.student_id} className="mb-2.5 flex-row items-center justify-between">
                  <View className="flex-1 pr-2">
                    <Text className="text-sm font-bold text-slate-900">{row.student_name}</Text>
                    <Text className="text-xs text-slate-500">
                      {row.admission_number} · P: {row.present_days} · A: {row.absent_days} · L: {row.late_days} / {row.total_days}d
                    </Text>
                  </View>
                  <Badge
                    label={`${row.percentage}%`}
                    tone={row.percentage >= 85 ? 'success' : row.percentage >= 70 ? 'warning' : 'danger'}
                  />
                </Card>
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
              loading={syncing}
              onPress={handleManualSync}
              icon={<RefreshCw size={14} color="#334155" />}
              className="min-h-[40px] py-2"
            />
          </Card>

          <View className="mb-3 flex-row flex-wrap gap-2">
            {['all', 'pending', 'local', 'synced', 'conflict', 'failed'].map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => { setQueueFilter(st); setQueueLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${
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
            <EmptyState title="No local attendance drafts" description="Offline drafts will appear here with sync status." />
          ) : (
            <>
              {filteredDrafts.slice(0, queueLimit).map((d) => (
                <Card key={d.id} className="mb-2.5 flex-row items-center justify-between">
                  <View className="flex-1 pr-2">
                    <Text className="text-sm font-bold text-slate-900">{d.section_label}</Text>
                    <Text className="text-xs text-slate-500">
                      {formatDate(d.attendance_date)} · {d.entries.length} students
                    </Text>
                    {d.last_error ? <Text className="mt-1 text-[11px] text-red-600">{d.last_error}</Text> : null}
                  </View>
                  <Badge label={titleCaseStatus(d.sync_state)} tone={statusTone(d.sync_state)} />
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
    </Screen>
  );
}
