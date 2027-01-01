import React, { useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, MessageSquareText } from 'lucide-react-native';
import { attendanceService, dashboardService, schoolService } from '@/services/api';
import { useAuth } from '@/providers/AuthProvider';
import { TeacherSelfAttendanceView } from '@/components/TeacherSelfAttendanceView';
import type { AttendanceStatus } from '@/types/database';
import { calculateAttendancePercentage, getMonthWorkingDays, toIsoWeekday } from '@/utils/attendanceStats';
import { formatDate, getErrorMessage, todayIsoDate } from '@/utils/format';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
} from '@/components/ui';
import { AttendanceDonutCard } from '@/components/AttendanceDonutCard';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const STATUS_META: Record<
  AttendanceStatus,
  { short: string; label: string; bg: string; border: string; text: string }
> = {
  present: { short: 'P', label: 'Present', bg: '#ECFDF5', border: '#6EE7B7', text: '#047857' },
  absent: { short: 'A', label: 'Absent', bg: '#FEF2F2', border: '#FCA5A5', text: '#B91C1C' },
  late: { short: 'L', label: 'Late', bg: '#FFFBEB', border: '#FCD34D', text: '#B45309' },
  half_day: { short: 'HD', label: 'Half Day', bg: '#F0F9FF', border: '#7DD3FC', text: '#0369A1' },
  leave: { short: 'LV', label: 'Leave', bg: '#EFF4FF', border: '#7FA7FA', text: '#001F5E' },
};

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

export default function MyAttendanceScreen() {
  const { activeRole } = useAuth();
  if (activeRole === 'teacher') {
    return <TeacherSelfAttendanceView />;
  }
  return <StudentMyAttendanceView />;
}

function StudentMyAttendanceView() {
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  const todayIso = todayIsoDate();

  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState(currentMonth);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  const studentDashQ = useQuery({
    queryKey: ['dashboard', 'student'],
    queryFn: () => dashboardService.getStudentDashboard(),
  });

  const student = studentDashQ.data?.student;
  const studentId = student?.id;

  const attendanceQ = useQuery({
    queryKey: ['student-my-attendance', studentId, year, month],
    enabled: Boolean(studentId),
    queryFn: () => attendanceService.getStudentMonthlyDates(studentId!, year, month),
  });

  const holidaysQ = useQuery({
    queryKey: ['holidays'],
    queryFn: () => schoolService.getHolidays(),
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
    const map = new Map<
      string,
      { id: string; attendance_date: string; status: AttendanceStatus; remarks: string | null }
    >();
    for (const r of attendanceQ.data ?? []) {
      map.set(r.attendance_date, r);
    }
    return map;
  }, [attendanceQ.data]);

  const summary = useMemo(() => {
    const counts = { present: 0, absent: 0, late: 0, half_day: 0, leave: 0 };
    for (const r of attendanceQ.data ?? []) {
      if (r.status in counts) {
        counts[r.status] += 1;
      }
    }
    const total = counts.present + counts.absent + counts.late + counts.half_day + counts.leave;
    const pct = calculateAttendancePercentage({
      present: counts.present,
      absent: counts.absent,
      leave: counts.leave,
      late: counts.late,
      halfDay: counts.half_day,
      workingDays: monthStats.totalWorkingDays,
    });
    return { ...counts, total, pct };
  }, [attendanceQ.data, monthStats.totalWorkingDays]);

  const calendarCells = useMemo(() => buildCalendarCells(year, month), [year, month]);

  const isCurrentMonth = year === currentYear && month === currentMonth;

  const stepMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1);
    const nextY = next.getFullYear();
    const nextM = next.getMonth() + 1;
    setYear(nextY);
    setMonth(nextM);
    if (nextY === currentYear && nextM === currentMonth) {
      setSelectedDate(todayIso);
    } else {
      setSelectedDate(`${nextY}-${String(nextM).padStart(2, '0')}-01`);
    }
  };

  const jumpToToday = () => {
    setYear(currentYear);
    setMonth(currentMonth);
    setSelectedDate(todayIso);
  };

  const selectedRecord = selectedDate ? recordsByDate.get(selectedDate) : undefined;
  const selectedMeta = selectedRecord ? STATUS_META[selectedRecord.status] : null;
  const selectedHolidayTitle = selectedDate ? monthStats.holidayMap.get(selectedDate) : undefined;

  if (studentDashQ.isLoading) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <LoadingState />
      </Screen>
    );
  }

  if (studentDashQ.error) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <ErrorState
          message={getErrorMessage(studentDashQ.error)}
          onRetry={() => void studentDashQ.refetch()}
        />
      </Screen>
    );
  }

  if (!studentId) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <EmptyState
          title="Student profile not linked"
          description="Ask your school administrator to link your account to your student record to view your attendance calendar."
        />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {/* Month Switcher */}
      <Card className="mb-3 p-3">
        <View className="flex-row items-center justify-between">
          <TouchableOpacity
            onPress={() => stepMonth(-1)}
            hitSlop={8}
            accessibilityLabel="Previous month"
            className="h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50"
          >
            <ChevronLeft size={18} color="#002776" />
          </TouchableOpacity>

          <View className="items-center px-2">
            <Text className="text-base font-extrabold text-slate-900">
              {MONTH_NAMES[month - 1]} {year}
            </Text>
            <Text className="text-[11px] text-slate-500">
              {student.name}
              {student.admission_number ? ` · ${student.admission_number}` : ''}
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => stepMonth(1)}
            hitSlop={8}
            accessibilityLabel="Next month"
            className="h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50"
          >
            <ChevronRight size={18} color="#002776" />
          </TouchableOpacity>
        </View>

        {!isCurrentMonth ? (
          <TouchableOpacity
            onPress={jumpToToday}
            className="mt-2 self-center rounded-full bg-indigo-50 px-3 py-1"
          >
            <Text className="text-[11px] font-bold text-indigo-700">Jump to Current Month</Text>
          </TouchableOpacity>
        ) : null}
      </Card>

      {/* Monthly Attendance Donut Summary */}
      <AttendanceDonutCard
        title="Monthly Summary"
        monthLabel={`${MONTH_NAMES[month - 1].slice(0, 3)} ${year}`}
        present={summary.present}
        absent={summary.absent}
        leave={summary.leave}
        late={summary.late}
        halfDay={summary.half_day}
        workingDays={monthStats.totalWorkingDays}
        percentage={summary.pct}
      />

      {attendanceQ.isLoading ? (
        <LoadingState message="Loading attendance calendar..." />
      ) : attendanceQ.error ? (
        <ErrorState
          message={getErrorMessage(attendanceQ.error)}
          onRetry={() => void attendanceQ.refetch()}
        />
      ) : (
        <>
          {/* Calendar Grid */}
          <Card className="mb-3 p-2.5">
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

            {Array.from({ length: calendarCells.length / 7 }).map((_, rowIdx) => (
              <View key={`row-${rowIdx}`} className="flex-row">
                {calendarCells.slice(rowIdx * 7, rowIdx * 7 + 7).map((cell) => {
                  if (cell.day === null || !cell.iso) {
                    return <View key={cell.key} style={{ flex: 1, margin: 2, height: 46 }} />;
                  }
                  const rec = recordsByDate.get(cell.iso);
                  const meta = rec ? STATUS_META[rec.status] : null;
                  const isHoliday = monthStats.holidayMap.has(cell.iso);
                  const cellDate = new Date(year, month - 1, cell.day);
                  const isOffDay = !monthStats.workingDaysSet.has(toIsoWeekday(cellDate.getDay()));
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
                        height: 46,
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
                          : isOffDay
                          ? '#F1F5F9'
                          : isToday
                          ? '#EFF4FF'
                          : '#FFFFFF',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: isSelected || isToday ? '800' : '600',
                          color: meta
                            ? meta.text
                            : isHoliday
                            ? '#6D28D9'
                            : isOffDay
                            ? '#94A3B8'
                            : '#334155',
                        }}
                      >
                        {cell.day}
                      </Text>
                      {meta ? (
                        <Text
                          style={{
                            fontSize: 9,
                            fontWeight: '800',
                            color: meta.text,
                            marginTop: 1,
                          }}
                        >
                          {meta.short}
                        </Text>
                      ) : isHoliday ? (
                        <Text
                          style={{
                            fontSize: 8.5,
                            fontWeight: '800',
                            color: '#6D28D9',
                            marginTop: 1,
                          }}
                        >
                          HOL
                        </Text>
                      ) : isOffDay ? (
                        <Text
                          style={{
                            fontSize: 8.5,
                            fontWeight: '600',
                            color: '#94A3B8',
                            marginTop: 1,
                          }}
                        >
                          OFF
                        </Text>
                      ) : isToday ? (
                        <View
                          style={{
                            width: 4,
                            height: 4,
                            borderRadius: 2,
                            backgroundColor: '#002776',
                            marginTop: 2,
                          }}
                        />
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </Card>

          {/* Selected Day Detail */}
          <Card className="mb-3 p-3.5">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <CalendarDays size={16} color="#002776" />
                <Text className="text-sm font-bold text-slate-900">
                  {formatDate(selectedDate)}
                </Text>
              </View>
              {selectedMeta ? (
                <View
                  style={{
                    backgroundColor: selectedMeta.bg,
                    borderColor: selectedMeta.border,
                    borderWidth: 1,
                    borderRadius: 999,
                    paddingHorizontal: 10,
                    paddingVertical: 3,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: selectedMeta.text }}>
                    {selectedMeta.label}
                  </Text>
                </View>
              ) : selectedHolidayTitle ? (
                <Badge label={`Holiday`} tone="brand" />
              ) : (
                <Badge label="No Record" tone="neutral" />
              )}
            </View>

            {selectedRecord?.remarks ? (
              <View className="mt-2.5 flex-row items-start gap-2 rounded-lg bg-slate-50 px-3 py-2">
                <MessageSquareText size={14} color="#64748B" style={{ marginTop: 1 }} />
                <Text className="flex-1 text-xs text-slate-700">{selectedRecord.remarks}</Text>
              </View>
            ) : selectedHolidayTitle ? (
              <Text className="mt-1.5 text-xs font-medium text-purple-700">
                School holiday: {selectedHolidayTitle} (excluded from working days)
              </Text>
            ) : !selectedRecord ? (
              <Text className="mt-1.5 text-xs text-slate-500">
                No attendance was marked for this date.
              </Text>
            ) : null}
          </Card>

          {/* Legend */}
          <View className="mb-2 flex-row flex-wrap items-center justify-center gap-2">
            {(Object.keys(STATUS_META) as AttendanceStatus[]).map((status) => {
              const m = STATUS_META[status];
              return (
                <View
                  key={status}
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
