import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LogIn,
  LogOut,
  MessageSquareText,
} from 'lucide-react-native';
import {
  schoolService,
  staffService,
  type StaffAttendanceRow,
  type StaffAttendanceStatus,
} from '@/services/api';
import { useAuth } from '@/providers/AuthProvider';
import {
  calculateAttendancePercentage,
  getMonthWorkingDays,
  toIsoWeekday,
} from '@/utils/attendanceStats';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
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
import { AttendanceDonutCard } from '@/components/AttendanceDonutCard';
import { PersonAvatar } from '@/components/PersonSelectField';
import { useAppToast } from '@/hooks/useAppToast';
import { useAutoCheckoutSync } from '@/hooks/useAutoCheckoutSync';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const STATUS_META: Record<
  StaffAttendanceStatus,
  { short: string; label: string; bg: string; border: string; text: string }
> = {
  present: { short: 'P', label: 'Present', bg: '#ECFDF5', border: '#6EE7B7', text: '#047857' },
  absent: { short: 'A', label: 'Absent', bg: '#FEF2F2', border: '#FCA5A5', text: '#B91C1C' },
  late: { short: 'L', label: 'Late', bg: '#FFFBEB', border: '#FCD34D', text: '#B45309' },
  half_day: { short: 'HD', label: 'Half Day', bg: '#F0F9FF', border: '#7DD3FC', text: '#0369A1' },
  leave: { short: 'LV', label: 'Leave', bg: '#EFF4FF', border: '#7FA7FA', text: '#001F5E' },
};

function formatTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function buildCalendarCells(year: number, month: number) {
  const firstDow = (new Date(year, month - 1, 1).getDay() + 6) % 7; // 0=Mon..6=Sun
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells: Array<{ key: string; day: number | null; iso: string | null }> = [];
  for (let i = 0; i < firstDow; i++) {
    cells.push({ key: `pad-start-${i}`, day: null, iso: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ key: iso, day: d, iso });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ key: `pad-end-${cells.length}`, day: null, iso: null });
  }
  return cells;
}

export function TeacherSelfAttendanceView() {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();

  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  const todayIso = todayIsoDate();

  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState(currentMonth);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [remark, setRemark] = useState('');

  const myStaffQ = useQuery({
    queryKey: ['my-staff-profile', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: () => staffService.getMyStaffProfile(profile!.id),
  });

  const staff = myStaffQ.data;
  const staffId = staff?.id;

  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const monthDays = new Date(year, month, 0).getDate();
  const monthEnd = `${year}-${String(month).padStart(2, '0')}-${String(monthDays).padStart(2, '0')}`;

  const attendanceQ = useQuery({
    queryKey: ['teacher-my-attendance', staffId, monthStart, monthEnd],
    enabled: Boolean(staffId),
    queryFn: () => staffService.getMyAttendanceMonth(staffId!, monthStart, monthEnd),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // Always fetch today's own record even when browsing a past month
  const todayRecQ = useQuery({
    queryKey: ['teacher-my-attendance-today', staffId, todayIso],
    enabled: Boolean(staffId),
    queryFn: () => staffService.getMyAttendanceMonth(staffId!, todayIso, todayIso),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const approvedLeaveTodayQ = useQuery({
    queryKey: ['staff-approved-leaves', todayIso],
    enabled: Boolean(staffId),
    queryFn: () => staffService.getApprovedLeavesForDate(todayIso),
  });

  const holidaysQ = useQuery({
    queryKey: ['holidays'],
    queryFn: () => schoolService.getHolidays(),
  });

  const todayRecord: StaffAttendanceRow | null = todayRecQ.data?.[0] ?? null;
  const { autoCheckoutLabel } = useAutoCheckoutSync(Boolean(staffId));

  const todayHoliday = useMemo(
    () =>
      (holidaysQ.data ?? []).find(
        (h) => h.holiday_date <= todayIso && (h.end_date ?? h.holiday_date) >= todayIso
      ) ?? null,
    [holidaysQ.data, todayIso]
  );

  const isTodaySunday = useMemo(() => {
    const [y, m, d] = todayIso.split('-').map(Number);
    return toIsoWeekday(new Date(y, (m || 1) - 1, d || 1).getDay()) === 7;
  }, [todayIso]);

  const myApprovedLeaveToday = useMemo(
    () => (approvedLeaveTodayQ.data ?? []).find((lv) => lv.staff_id === staffId) ?? null,
    [approvedLeaveTodayQ.data, staffId]
  );

  const isTodayBlocked = Boolean(todayHoliday) || isTodaySunday || Boolean(myApprovedLeaveToday);

  const isCheckedIn = Boolean(
    todayRecord &&
      ['present', 'late', 'half_day'].includes(todayRecord.status) &&
      todayRecord.check_in
  );
  const isMarkedPresentWithoutTime = Boolean(
    todayRecord && ['present', 'late', 'half_day'].includes(todayRecord.status)
  );
  const isCheckedOut = Boolean(todayRecord?.check_out);

  const selfMarkMut = useMutation({
    mutationFn: (action: 'check_in' | 'check_out') =>
      staffService.markSelfAttendance(action, remark),
    onSuccess: async (_, action) => {
      setRemark('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['teacher-my-attendance'] }),
        qc.invalidateQueries({ queryKey: ['teacher-my-attendance-today'] }),
        qc.invalidateQueries({ queryKey: ['staff-attendance'] }),
        qc.invalidateQueries({ queryKey: ['staff-attendance-monthly'] }),
        qc.invalidateQueries({ queryKey: ['staff-attendance-history'] }),
      ]);
      appToast.success(
        action === 'check_in'
          ? 'Checked in! Your attendance is marked Present.'
          : 'Checked out! Have a great rest of your day.'
      );
    },
    onError: (e) => appToast.error(getErrorMessage(e)),
  });

  const monthStats = useMemo(
    () =>
      getMonthWorkingDays({
        year,
        month,
        holidays: holidaysQ.data ?? [],
      }),
    [year, month, holidaysQ.data]
  );

  const recordsByDate = useMemo(() => {
    const map = new Map<string, StaffAttendanceRow>();
    for (const r of attendanceQ.data ?? []) {
      map.set(r.attendance_date, r);
    }
    return map;
  }, [attendanceQ.data]);

  const summary = useMemo(() => {
    const counts = { present: 0, absent: 0, late: 0, half_day: 0, leave: 0 };
    for (const r of attendanceQ.data ?? []) {
      if (r.status in counts) counts[r.status] += 1;
    }
    const pct = calculateAttendancePercentage({
      present: counts.present,
      absent: counts.absent,
      leave: counts.leave,
      late: counts.late,
      halfDay: counts.half_day,
      workingDays: monthStats.totalWorkingDays,
    });
    return { ...counts, pct };
  }, [attendanceQ.data, monthStats.totalWorkingDays]);

  const cells = useMemo(() => buildCalendarCells(year, month), [year, month]);

  const stepMonth = (delta: number) => {
    let nextMonth = month + delta;
    let nextYear = year;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    setYear(nextYear);
    setMonth(nextMonth);
    const padM = String(nextMonth).padStart(2, '0');
    setSelectedDate(
      nextYear === currentYear && nextMonth === currentMonth ? todayIso : `${nextYear}-${padM}-01`
    );
  };

  const selectedRecord = recordsByDate.get(selectedDate) ?? null;
  const selectedMeta = selectedRecord ? STATUS_META[selectedRecord.status] : null;
  const selectedHolidayTitle = monthStats.holidayMap.get(selectedDate) ?? null;
  const isSelectedSunday = (() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    return toIsoWeekday(new Date(y, (m || 1) - 1, d || 1).getDay()) === 7;
  })();

  if (myStaffQ.isLoading) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <LoadingState message="Loading your staff profile..." />
      </Screen>
    );
  }

  if (myStaffQ.error) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <ErrorState
          message={getErrorMessage(myStaffQ.error)}
          onRetry={() => void myStaffQ.refetch()}
        />
      </Screen>
    );
  }

  if (!staff) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <EmptyState
          title="Staff profile not linked"
          description="Ask your administrator to link your login account to your Staff profile in Admin → Users to mark your attendance."
        />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {/* Today's Self Attendance Card */}
      <View
        className="mb-3 rounded-2xl border border-indigo-100 bg-white p-4"
        style={{
          shadowColor: '#002776',
          shadowOpacity: 0.06,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 3 },
          elevation: 2,
        }}
      >
        <View className="flex-row items-center justify-between">
          <View className="flex-1 flex-row items-center pr-2">
            <PersonAvatar name={staff.name} size={42} />
            <View className="ml-3 flex-1">
              <Text className="text-sm font-extrabold text-slate-900" numberOfLines={1}>
                {staff.name}
              </Text>
              <Text className="text-[11px] font-medium text-slate-500">
                {staff.employee_code}
                {staff.designations?.name ? ` · ${staff.designations.name}` : ''}
              </Text>
            </View>
          </View>
          <Badge
            label={
              todayRecord
                ? titleCaseStatus(todayRecord.status)
                : todayHoliday
                ? 'Holiday'
                : isTodaySunday
                ? 'Weekly Off'
                : myApprovedLeaveToday
                ? 'On Leave'
                : 'Not Marked'
            }
            tone={
              todayRecord
                ? statusTone(todayRecord.status)
                : todayHoliday
                ? 'brand'
                : myApprovedLeaveToday
                ? 'warning'
                : 'neutral'
            }
          />
        </View>

        <View className="mt-3 flex-row items-center justify-between rounded-xl bg-[#F4F9FF] px-3 py-2">
          <View className="flex-row items-center">
            <CalendarDays size={13} color="#002776" />
            <Text className="ml-1.5 text-xs font-bold text-[#002776]">
              Today · {formatDate(todayIso)}
            </Text>
          </View>
          {isCheckedOut ? (
            <View className="flex-row items-center">
              <CheckCircle2 size={13} color="#047857" />
              <Text className="ml-1 text-[11px] font-bold text-emerald-700">Done</Text>
            </View>
          ) : null}
        </View>

        {/* Check-in / Check-out Times */}
        <View className="mt-2.5 flex-row gap-2">
          <View className="flex-1 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
            <View className="flex-row items-center">
              <LogIn size={12} color="#047857" />
              <Text className="ml-1 text-[10px] font-bold uppercase text-emerald-700">
                Check In
              </Text>
            </View>
            <Text className="mt-0.5 text-sm font-extrabold text-emerald-900">
              {formatTime(todayRecord?.check_in)}
            </Text>
          </View>
          <View className="flex-1 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2">
            <View className="flex-row items-center">
              <LogOut size={12} color="#DC2626" />
              <Text className="ml-1 text-[10px] font-bold uppercase text-red-700">
                Check Out
              </Text>
            </View>
            <Text className="mt-0.5 text-sm font-extrabold text-red-800">
              {formatTime(todayRecord?.check_out)}
            </Text>
          </View>
        </View>

        {/* Action Area */}
        {isTodayBlocked && !isMarkedPresentWithoutTime ? (
          <View className="mt-3 flex-row items-center gap-2 rounded-xl border border-slate-200 bg-slate-100 p-3">
            <CalendarOff size={16} color="#475569" />
            <Text className="flex-1 text-xs font-semibold text-slate-700">
              {todayHoliday
                ? `School holiday: ${todayHoliday.title}. Self attendance is closed today.`
                : isTodaySunday
                ? 'Weekly off day (Sunday). Self attendance is closed today.'
                : `You are on approved ${myApprovedLeaveToday?.leave_types?.name ?? 'leave'} today.`}
            </Text>
          </View>
        ) : isCheckedOut ? (
          <View className="mt-3 flex-row items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
            <CheckCircle2 size={15} color="#047857" />
            <Text className="ml-1.5 text-xs font-bold text-emerald-800">
              Attendance completed for today
            </Text>
          </View>
        ) : (
          <View className="mt-3">
            <View className="mb-2.5 flex-row items-center rounded-xl border border-slate-200 bg-slate-50 px-3">
              <MessageSquareText size={14} color="#64748B" />
              <TextInput
                value={remark}
                onChangeText={setRemark}
                placeholder="Optional note (e.g. morning duty, extra class)..."
                placeholderTextColor="#94A3B8"
                className="ml-2 min-h-[38px] flex-1 text-xs text-slate-900"
              />
            </View>
            {isMarkedPresentWithoutTime || isCheckedIn ? (
              <>
                <Button
                  label="Check Out"
                  variant="danger"
                  loading={selfMarkMut.isPending}
                  onPress={() => selfMarkMut.mutate('check_out')}
                  icon={<LogOut size={16} color="#FFFFFF" />}
                  className="bg-red-600"
                />
                {autoCheckoutLabel ? (
                  <Text className="mt-1.5 text-center text-[10.5px] font-medium text-slate-500">
                    Auto check-out at {autoCheckoutLabel} (15 min after school close)
                  </Text>
                ) : null}
              </>
            ) : (
              <Button
                label="Check In · Mark Present"
                loading={selfMarkMut.isPending}
                onPress={() => selfMarkMut.mutate('check_in')}
                icon={<LogIn size={16} color="#FFFFFF" />}
              />
            )}
          </View>
        )}
      </View>

      {/* Monthly Donut Summary */}
      <AttendanceDonutCard
        title="This Month Attendance"
        monthLabel={`${MONTH_NAMES[month - 1]} ${year}`}
        percentage={summary.pct}
        present={summary.present}
        absent={summary.absent}
        leave={summary.leave}
      />

      {/* Month Switcher */}
      <View className="mb-2.5 flex-row items-center justify-between rounded-xl border border-slate-200 bg-white px-2 py-2">
        <TouchableOpacity
          onPress={() => stepMonth(-1)}
          className="h-8 w-8 items-center justify-center rounded-lg bg-slate-100"
        >
          <ChevronLeft size={16} color="#334155" />
        </TouchableOpacity>
        <View className="items-center">
          <Text className="text-sm font-extrabold text-slate-900">
            {MONTH_NAMES[month - 1]} {year}
          </Text>
          <Text className="text-[10px] font-medium text-slate-500">
            {monthStats.totalWorkingDays} working days
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => stepMonth(1)}
          disabled={year === currentYear && month === currentMonth}
          className="h-8 w-8 items-center justify-center rounded-lg bg-slate-100"
          style={{ opacity: year === currentYear && month === currentMonth ? 0.4 : 1 }}
        >
          <ChevronRight size={16} color="#334155" />
        </TouchableOpacity>
      </View>

      {attendanceQ.isLoading ? (
        <LoadingState message="Loading monthly calendar..." />
      ) : attendanceQ.error ? (
        <ErrorState
          message={getErrorMessage(attendanceQ.error)}
          onRetry={() => void attendanceQ.refetch()}
        />
      ) : (
        <>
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

          {/* Monday-First Calendar Grid */}
          <View className="mb-3 rounded-2xl border border-slate-200 bg-white p-1.5">
            {Array.from({ length: cells.length / 7 }).map((_, rowIdx) => (
              <View key={`row-${rowIdx}`} className="flex-row">
                {cells.slice(rowIdx * 7, rowIdx * 7 + 7).map((cell) => {
                  if (cell.day === null || !cell.iso) {
                    return <View key={cell.key} style={{ flex: 1, margin: 2, height: 44 }} />;
                  }
                  const rec = recordsByDate.get(cell.iso);
                  const meta = rec ? STATUS_META[rec.status] : null;
                  const holidayTitle = monthStats.holidayMap.get(cell.iso);
                  const [cy, cm, cd] = cell.iso.split('-').map(Number);
                  const isSunday = toIsoWeekday(new Date(cy, (cm || 1) - 1, cd || 1).getDay()) === 7;
                  const isSelected = selectedDate === cell.iso;
                  const isToday = cell.iso === todayIso;

                  return (
                    <TouchableOpacity
                      key={cell.key}
                      activeOpacity={0.8}
                      onPress={() => setSelectedDate(cell.iso!)}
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
                          : holidayTitle
                          ? '#C4B5FD'
                          : isToday
                          ? '#3F78E8'
                          : '#E2E8F0',
                        backgroundColor: meta
                          ? meta.bg
                          : holidayTitle
                          ? '#F5F3FF'
                          : isSunday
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
                            : holidayTitle
                            ? '#6D28D9'
                            : isSunday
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
                      ) : holidayTitle ? (
                        <Text style={{ fontSize: 8, fontWeight: '800', color: '#6D28D9', marginTop: 1 }}>
                          HOL
                        </Text>
                      ) : isSunday ? (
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

          {/* Selected Date Detail Card */}
          <Card className="mb-3 p-3">
            <View className="flex-row items-center justify-between">
              <Text className="text-sm font-extrabold text-slate-900">
                {formatDate(selectedDate)}
              </Text>
              {selectedMeta ? (
                <View
                  className="rounded-full border px-2.5 py-0.5"
                  style={{ backgroundColor: selectedMeta.bg, borderColor: selectedMeta.border }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '800', color: selectedMeta.text }}>
                    {selectedMeta.label}
                  </Text>
                </View>
              ) : selectedHolidayTitle ? (
                <Badge label="Holiday" tone="brand" />
              ) : isSelectedSunday ? (
                <Badge label="OFF" tone="neutral" />
              ) : (
                <Badge label="No Record" tone="neutral" />
              )}
            </View>

            {selectedRecord ? (
              <View className="mt-2 flex-row items-center gap-3">
                <View className="flex-row items-center">
                  <Clock size={12} color="#64748B" />
                  <Text className="ml-1 text-xs font-medium text-slate-600">
                    In: {formatTime(selectedRecord.check_in)}
                  </Text>
                </View>
                <View className="flex-row items-center">
                  <Clock size={12} color="#64748B" />
                  <Text className="ml-1 text-xs font-medium text-slate-600">
                    Out: {formatTime(selectedRecord.check_out)}
                  </Text>
                </View>
              </View>
            ) : null}

            {selectedRecord?.remarks ? (
              <View className="mt-2 flex-row items-start gap-2 rounded-lg bg-slate-50 px-3 py-2">
                <MessageSquareText size={14} color="#64748B" style={{ marginTop: 1 }} />
                <Text className="flex-1 text-xs text-slate-700">{selectedRecord.remarks}</Text>
              </View>
            ) : selectedHolidayTitle ? (
              <Text className="mt-1.5 text-xs font-medium text-purple-700">
                School holiday: {selectedHolidayTitle}
              </Text>
            ) : isSelectedSunday ? (
              <Text className="mt-1.5 text-xs text-slate-500">Weekly off day (Sunday).</Text>
            ) : !selectedRecord ? (
              <Text className="mt-1.5 text-xs text-slate-500">
                No attendance was marked for this date.
              </Text>
            ) : null}
          </Card>

          {/* Compact Legend */}
          <View className="mb-2 flex-row flex-wrap items-center justify-center gap-2">
            {(['present', 'absent', 'leave'] as StaffAttendanceStatus[]).map((st) => {
              const m = STATUS_META[st];
              return (
                <View
                  key={st}
                  className="flex-row items-center rounded-full border px-2.5 py-1"
                  style={{ backgroundColor: m.bg, borderColor: m.border }}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: m.text }}>{m.short}</Text>
                  <Text style={{ fontSize: 10, fontWeight: '600', color: m.text, marginLeft: 4 }}>
                    {m.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      )}
    </Screen>
  );
}
