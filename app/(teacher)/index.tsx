import React, { useMemo } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CalendarClock,
  CalendarOff,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  LogIn,
  LogOut,
  Megaphone,
  Users,
} from 'lucide-react-native';
import { attendanceService, dashboardService, schoolService, staffService } from '@/services/api';
import { useAuth } from '@/providers/AuthProvider';
import { toIsoWeekday } from '@/utils/attendanceStats';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  LoadingState,
  ModuleTile,
  Screen,
  SectionHeader,
  statusTone,
} from '@/components/ui';
import { DashboardHeader } from '@/components/DashboardHeader';
import { useAppToast } from '@/hooks/useAppToast';
import { useAutoCheckoutSync } from '@/hooks/useAutoCheckoutSync';

function formatShortTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export default function TeacherDashboardScreen() {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();
  const todayIso = todayIsoDate();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'teacher'],
    queryFn: () => dashboardService.getTeacherDashboard(),
  });

  const assignedItems = data?.assigned_class_items ?? [];
  const summarySectionId =
    assignedItems.length === 1 ? (assignedItems[0]?.section_id ?? undefined) : undefined;

  const classSummaryQ = useQuery({
    queryKey: ['attendance-daily', todayIso, summarySectionId ?? 'all'],
    queryFn: () => attendanceService.getDailySummary(todayIso, summarySectionId),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const myStaffQ = useQuery({
    queryKey: ['my-staff-profile', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: () => staffService.getMyStaffProfile(profile!.id),
  });

  const myTodayQ = useQuery({
    queryKey: ['teacher-my-attendance-today', myStaffQ.data?.id, todayIso],
    enabled: Boolean(myStaffQ.data?.id),
    queryFn: () => staffService.getMyAttendanceMonth(myStaffQ.data!.id, todayIso, todayIso),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const approvedLeaveTodayQ = useQuery({
    queryKey: ['staff-approved-leaves', todayIso],
    enabled: Boolean(myStaffQ.data?.id),
    queryFn: () => staffService.getApprovedLeavesForDate(todayIso),
  });

  const holidaysQ = useQuery({
    queryKey: ['holidays'],
    queryFn: () => schoolService.getHolidays(),
  });

  const myToday = myTodayQ.data?.[0] ?? null;
  const { autoCheckoutLabel } = useAutoCheckoutSync(Boolean(myStaffQ.data?.id));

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
    () => (approvedLeaveTodayQ.data ?? []).find((lv) => lv.staff_id === myStaffQ.data?.id) ?? null,
    [approvedLeaveTodayQ.data, myStaffQ.data?.id]
  );

  const isTodayBlocked = Boolean(todayHoliday) || isTodaySunday || Boolean(myApprovedLeaveToday);
  const isMarkedPresent = Boolean(
    myToday && ['present', 'late', 'half_day'].includes(myToday.status)
  );
  const isCheckedOut = Boolean(myToday?.check_out);

  const selfMarkMut = useMutation({
    mutationFn: (action: 'check_in' | 'check_out') => staffService.markSelfAttendance(action),
    onSuccess: async (_, action) => {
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

  const classSummary = classSummaryQ.data;
  const totalAssignedStudents = assignedItems.reduce((sum, item) => sum + (item.student_count ?? 0), 0);
  const nav = (p: string) => router.push(p as never);

  const kpis = [
    {
      key: 'classes',
      label: 'Assigned Classes',
      value: String(data?.assigned_classes ?? 0),
      hint: totalAssignedStudents > 0 ? `${totalAssignedStudents} students total` : 'Classes & sections',
      bg: '#EFF4FF',
      border: '#B6CDFD',
      circle: 'rgba(0, 39, 118, 0.10)',
      accent: '#002776',
      icon: <Users size={21} color="#002776" strokeWidth={2.2} />,
      onPress: () => nav('/(shared)/students'),
    },
    {
      key: 'periods',
      label: 'Periods Today',
      value: String(data?.today_periods ?? 0),
      hint: 'View my timetable',
      bg: '#F0FDFA',
      border: '#99F6E4',
      circle: 'rgba(13, 148, 136, 0.12)',
      accent: '#0D9488',
      icon: <CalendarClock size={21} color="#0D9488" strokeWidth={2.2} />,
      onPress: () => nav('/(shared)/timetable'),
    },
    {
      key: 'homework',
      label: 'Pending Reviews',
      value: String(data?.pending_homework_reviews ?? 0),
      hint: 'Homework submissions',
      bg: '#F5F3FF',
      border: '#DDD6FE',
      circle: 'rgba(124, 58, 237, 0.12)',
      accent: '#7C3AED',
      icon: <BookOpen size={21} color="#7C3AED" strokeWidth={2.2} />,
      onPress: () => nav('/(shared)/homework'),
    },
    {
      key: 'exams',
      label: 'Upcoming Exams',
      value: String(data?.upcoming_exams ?? 0),
      hint: 'Schedule & marks',
      bg: '#FEF2F2',
      border: '#FECACA',
      circle: 'rgba(220, 38, 38, 0.10)',
      accent: '#DC2626',
      icon: <FileSpreadsheet size={21} color="#DC2626" strokeWidth={2.2} />,
      onPress: () => nav('/(shared)/exams'),
    },
  ];

  return (
    <Screen headerGradient stickyHeader={<DashboardHeader subtitle="Teacher · Daily Workspace" />}>
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : (
        <>
          {/* Enhanced Pastel KPI Grid */}
          <View className="mb-1 flex-row flex-wrap justify-between">
            {kpis.map((item) => (
              <TouchableOpacity
                key={item.key}
                activeOpacity={0.82}
                onPress={item.onPress}
                className="mb-2.5 w-[48.5%] overflow-hidden rounded-2xl p-3.5"
                style={{
                  minHeight: 112,
                  justifyContent: 'space-between',
                  backgroundColor: item.bg,
                  borderWidth: 1,
                  borderColor: item.border,
                  shadowColor: item.accent,
                  shadowOpacity: 0.08,
                  shadowRadius: 8,
                  shadowOffset: { width: 0, height: 3 },
                  elevation: 2,
                }}
              >
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    right: -14,
                    top: -14,
                    width: 64,
                    height: 64,
                    borderRadius: 32,
                    backgroundColor: item.circle,
                  }}
                />
                <View className="flex-row items-center justify-between gap-2">
                  <View
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 13,
                      backgroundColor: '#FFFFFF',
                      borderWidth: 1,
                      borderColor: item.border,
                      alignItems: 'center',
                      justifyContent: 'center',
                      shadowColor: item.accent,
                      shadowOpacity: 0.12,
                      shadowRadius: 6,
                      shadowOffset: { width: 0, height: 2 },
                      elevation: 2,
                    }}
                  >
                    {item.icon}
                  </View>
                  <Text
                    className="flex-1 text-right text-[24px] font-extrabold tracking-tight text-slate-900"
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.68}
                  >
                    {item.value}
                  </Text>
                </View>

                <View className="mt-3">
                  <Text
                    className="text-[12.5px] font-extrabold tracking-tight text-slate-800"
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                  <Text
                    className="mt-0.5 text-[10.5px] font-semibold"
                    style={{ color: item.accent }}
                    numberOfLines={1}
                  >
                    {item.hint}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>

          {/* Direct Self Check-In / Check-Out Card */}
          <View
            className="mb-3 overflow-hidden rounded-2xl border border-emerald-200 bg-white p-4"
            style={{
              shadowColor: '#047857',
              shadowOpacity: 0.06,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 3 },
              elevation: 2,
            }}
          >
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                right: -20,
                top: -20,
                width: 84,
                height: 84,
                borderRadius: 42,
                backgroundColor: 'rgba(5, 150, 105, 0.06)',
              }}
            />

            <View className="flex-row items-center justify-between border-b border-slate-100 pb-2.5">
              <View className="flex-row items-center gap-2">
                <View
                  className="h-8 w-8 items-center justify-center rounded-xl"
                  style={{ backgroundColor: isMarkedPresent ? '#ECFDF5' : '#EFF4FF' }}
                >
                  {isCheckedOut ? (
                    <CheckCircle2 size={16} color="#047857" />
                  ) : isMarkedPresent ? (
                    <LogOut size={16} color="#DC2626" />
                  ) : (
                    <LogIn size={16} color="#002776" />
                  )}
                </View>
                <View>
                  <Text className="text-[13.5px] font-extrabold tracking-tight text-slate-900">
                    My Check-In
                  </Text>
                  <Text className="text-[10.5px] font-medium text-slate-500">
                    {formatDate(todayIso)}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => nav('/(shared)/my-attendance')}
                className="flex-row items-center gap-1"
              >
                <Badge
                  label={
                    myToday
                      ? titleCaseStatus(myToday.status)
                      : todayHoliday
                      ? 'Holiday'
                      : isTodaySunday
                      ? 'OFF'
                      : myApprovedLeaveToday
                      ? 'On Leave'
                      : 'Not Marked'
                  }
                  tone={
                    myToday
                      ? statusTone(myToday.status)
                      : todayHoliday
                      ? 'brand'
                      : myApprovedLeaveToday
                      ? 'warning'
                      : 'neutral'
                  }
                />
                <ChevronRight size={15} color="#047857" />
              </TouchableOpacity>
            </View>

            {/* In / Out Times */}
            <View className="mt-3 flex-row gap-2">
              <View className="flex-1 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                <View className="flex-row items-center">
                  <LogIn size={12} color="#047857" />
                  <Text className="ml-1 text-[10px] font-bold uppercase text-emerald-700">
                    Check In
                  </Text>
                </View>
                <Text className="mt-0.5 text-sm font-extrabold text-emerald-900">
                  {formatShortTime(myToday?.check_in)}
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
                  {formatShortTime(myToday?.check_out)}
                </Text>
              </View>
            </View>

            {/* One-tap Action */}
            {!myStaffQ.isLoading && !myStaffQ.data ? (
              <TouchableOpacity
                onPress={() => nav('/(shared)/my-attendance')}
                className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2"
              >
                <Text className="text-center text-[11px] font-semibold text-amber-800">
                  Link your Staff profile in Admin → Users to check in
                </Text>
              </TouchableOpacity>
            ) : isTodayBlocked && !isMarkedPresent ? (
              <View className="mt-3 flex-row items-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2">
                <CalendarOff size={15} color="#475569" />
                <Text className="flex-1 text-[11px] font-semibold text-slate-700">
                  {todayHoliday
                    ? `Holiday: ${todayHoliday.title}`
                    : isTodaySunday
                    ? 'Weekly off day (Sunday)'
                    : `On approved ${myApprovedLeaveToday?.leave_types?.name ?? 'leave'} today`}
                </Text>
              </View>
            ) : isCheckedOut ? (
              <TouchableOpacity
                onPress={() => nav('/(shared)/my-attendance')}
                className="mt-3 flex-row items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2"
              >
                <CheckCircle2 size={14} color="#047857" />
                <Text className="ml-1.5 text-xs font-bold text-emerald-800">
                  Attendance completed · View calendar
                </Text>
              </TouchableOpacity>
            ) : (
              <View className="mt-3">
                {isMarkedPresent ? (
                  <>
                    <Button
                      label="Check Out"
                      variant="danger"
                      size="sm"
                      loading={selfMarkMut.isPending}
                      onPress={() => selfMarkMut.mutate('check_out')}
                      icon={<LogOut size={15} color="#FFFFFF" />}
                      className="bg-red-600"
                    />
                    {autoCheckoutLabel ? (
                      <Text className="mt-1.5 text-center text-[10px] font-medium text-slate-500">
                        Auto check-out at {autoCheckoutLabel} (15 min after school close)
                      </Text>
                    ) : null}
                  </>
                ) : (
                  <Button
                    label="Check In · Mark Present"
                    size="sm"
                    loading={selfMarkMut.isPending}
                    onPress={() => selfMarkMut.mutate('check_in')}
                    icon={<LogIn size={15} color="#FFFFFF" />}
                  />
                )}
              </View>
            )}
          </View>

          {/* Class Attendance Summary Card */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => nav('/(shared)/attendance')}
            className="mb-3 overflow-hidden rounded-2xl border border-indigo-100 bg-white p-4"
            style={{
              shadowColor: '#002776',
              shadowOpacity: 0.06,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 3 },
              elevation: 2,
            }}
          >
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                right: -20,
                top: -20,
                width: 84,
                height: 84,
                borderRadius: 42,
                backgroundColor: 'rgba(0, 39, 118, 0.04)',
              }}
            />

            <View className="flex-row items-center justify-between border-b border-slate-100 pb-2.5">
              <View className="flex-row items-center gap-2">
                <View className="h-8 w-8 items-center justify-center rounded-xl bg-[#EFF4FF]">
                  <ClipboardCheck size={16} color="#002776" />
                </View>
                <View>
                  <Text className="text-[13.5px] font-extrabold tracking-tight text-slate-900">
                    Class Attendance
                  </Text>
                  <Text className="text-[10.5px] font-medium text-slate-500">
                    {formatDate(todayIso)}
                  </Text>
                </View>
              </View>
              <View className="flex-row items-center gap-1.5">
                <View className="rounded-full bg-[#EFF4FF] px-2.5 py-0.5">
                  <Text className="text-[11px] font-extrabold text-[#002776]">
                    {classSummary && classSummary.total > 0 ? `${classSummary.percentage}%` : 'Pending'}
                  </Text>
                </View>
                <ChevronRight size={16} color="#002776" />
              </View>
            </View>

            <View className="mt-3 flex-row gap-2">
              <View className="flex-1 items-center rounded-xl border border-emerald-200 bg-emerald-50/70 py-2.5">
                <Text className="text-lg font-extrabold text-emerald-700">
                  {classSummary?.present ?? 0}
                </Text>
                <Text className="text-[10px] font-bold uppercase text-emerald-800">Present</Text>
              </View>
              <View className="flex-1 items-center rounded-xl border border-red-200 bg-red-50/70 py-2.5">
                <Text className="text-lg font-extrabold text-red-600">
                  {classSummary?.absent ?? 0}
                </Text>
                <Text className="text-[10px] font-bold uppercase text-red-700">Absent</Text>
              </View>
              <View className="flex-1 items-center rounded-xl border border-sky-200 bg-sky-50/70 py-2.5">
                <Text className="text-lg font-extrabold text-sky-700">
                  {classSummary?.total ?? 0}
                </Text>
                <Text className="text-[10px] font-bold uppercase text-sky-800">Marked</Text>
              </View>
            </View>

            <View className="mt-3 flex-row flex-wrap items-center justify-between gap-2">
              <View className="flex-1 flex-row flex-wrap items-center gap-1.5">
                {assignedItems.slice(0, 3).map((item) => (
                  <View
                    key={`${item.class_id}-${item.section_id ?? 'none'}`}
                    className="flex-row items-center rounded-full border border-indigo-100 bg-[#F4F9FF] px-2.5 py-0.5"
                  >
                    <GraduationCap size={10} color="#002776" />
                    <Text className="ml-1 text-[10px] font-bold text-[#002776]">
                      {item.label} ({item.student_count})
                    </Text>
                  </View>
                ))}
                {assignedItems.length > 3 ? (
                  <Text className="text-[10px] font-semibold text-slate-500">
                    +{assignedItems.length - 3} more
                  </Text>
                ) : assignedItems.length === 0 && (data?.assigned_class_labels ?? []).length > 0 ? (
                  data!.assigned_class_labels!.slice(0, 3).map((lbl) => (
                    <Badge key={lbl} label={lbl} tone="brand" />
                  ))
                ) : null}
              </View>
              <Text className="text-[10.5px] font-bold text-[#002776]">
                {classSummary && classSummary.total > 0 ? 'View Board' : 'Take Attendance'}
              </Text>
            </View>
          </TouchableOpacity>

          <SectionHeader title="Daily Workflow" />
          <View className="flex-row flex-wrap justify-between">
            <ModuleTile label="Leave" subtitle="Apply & track" icon={<CalendarOff size={18} color="#D97706" />} color="#D97706" onPress={() => nav('/(shared)/my-leaves')} />
            <ModuleTile label="My Students" subtitle="Assigned roster" icon={<Users size={18} color="#0284C7" />} color="#0284C7" onPress={() => nav('/(shared)/students')} />
            <ModuleTile label="Mark Attendance" subtitle="7-day board" icon={<ClipboardCheck size={18} color="#1D4ED8" />} color="#1D4ED8" onPress={() => nav('/(shared)/attendance')} />
            <ModuleTile label="Homework" subtitle="Create & review" icon={<BookOpen size={18} color="#7C3AED" />} color="#7C3AED" onPress={() => nav('/(shared)/homework')} />
            <ModuleTile label="Timetable" subtitle="My schedule" icon={<CalendarClock size={18} color="#0D9488" />} color="#0D9488" onPress={() => nav('/(shared)/timetable')} />
            <ModuleTile label="Marks Entry" subtitle="Assigned subjects" icon={<FileSpreadsheet size={18} color="#DC2626" />} color="#DC2626" onPress={() => nav('/(shared)/exams')} />
          </View>

          <Card className="mt-2">
            <SectionHeader title="Recent Notices" right={<Megaphone size={16} color="#0284C7" />} />
            {(data?.recent_notices ?? []).length === 0 ? (
              <Text className="py-2 text-xs text-slate-400">No recent notices.</Text>
            ) : (
              data!.recent_notices.map((n) => (
                <View key={n.id} className="border-b border-slate-100 py-2 last:border-b-0">
                  <Text className="text-sm font-semibold text-slate-800">{n.title}</Text>
                  <Text className="text-[11px] text-slate-500">{formatDate(n.published_at)}</Text>
                </View>
              ))
            )}
          </Card>
        </>
      )}
    </Screen>
  );
}
