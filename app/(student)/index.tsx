import React, { useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  BookMarked,
  BookOpen,
  CalendarClock,
  ChevronRight,
  FileSpreadsheet,
  LogOut,
  Megaphone,
  School,
  Wallet,
} from 'lucide-react-native';
import {
  attendanceService,
  dashboardService,
  feesService,
  homeworkService,
  schoolService,
  studentsService,
  timetableService,
} from '@/services/api';
import { useAuth } from '@/providers/AuthProvider';
import { getAvatarPublicUrl } from '@/utils/avatar';
import { calculateAttendancePercentage, getMonthWorkingDays, toIsoWeekday } from '@/utils/attendanceStats';
import { formatCurrency, formatDate, getErrorMessage } from '@/utils/format';
import {
  Card,
  ConfirmDialog,
  ErrorState,
  LoadingState,
  ModuleTile,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { PersonAvatar } from '@/components/PersonSelectField';
import { AttendanceDonutCard } from '@/components/AttendanceDonutCard';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning,';
  if (hour < 17) return 'Good Afternoon,';
  return 'Good Evening,';
}

export default function StudentDashboardScreen() {
  const { profile, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [signOutOpen, setSignOutOpen] = useState(false);

  const schoolQ = useQuery({
    queryKey: ['school'],
    queryFn: () => schoolService.getSchool(),
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'student'],
    queryFn: () => dashboardService.getStudentDashboard(),
  });

  const studentId = data?.student?.id;
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const todayDow = toIsoWeekday(now.getDay());

  const todayTtQ = useQuery({
    queryKey: ['student-dashboard-timetable', profile?.id, todayDow],
    enabled: Boolean(profile?.id),
    queryFn: () =>
      timetableService.getMyTimetable({
        profileId: profile!.id,
        role: 'student',
        dayOfWeek: todayDow,
      }),
  });
  const todayPeriodCount = (todayTtQ.data?.entries ?? []).filter((e) => !e.period?.is_break).length;

  const enrollmentsQ = useQuery({
    queryKey: ['student-dashboard-enrollment', studentId],
    enabled: Boolean(studentId),
    queryFn: () => studentsService.getEnrollments(studentId!),
  });

  const monthlyAttQ = useQuery({
    queryKey: ['student-my-attendance', studentId, currentYear, currentMonth],
    enabled: Boolean(studentId),
    queryFn: () => attendanceService.getStudentMonthlyDates(studentId!, currentYear, currentMonth),
  });

  const homeworkQ = useQuery({
    queryKey: ['homework'],
    enabled: Boolean(studentId),
    queryFn: () => homeworkService.list(),
    staleTime: 0,
  });

  const mySubsQ = useQuery({
    queryKey: ['homework-my-submissions', studentId],
    enabled: Boolean(studentId),
    queryFn: () => homeworkService.getMySubmissions(studentId!),
    staleTime: 0,
  });

  const feeDuesQ = useQuery({
    queryKey: ['fee-dues', studentId],
    enabled: Boolean(studentId),
    queryFn: () => feesService.getDues(studentId!),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const studentDueInfo = useMemo(() => {
    const rows = feeDuesQ.data ?? [];
    if (rows.length === 0) return { totalDue: 0, openInvoices: 0, earliestDue: null as string | null, hasOverdue: false };
    let totalDue = 0;
    let openInvoices = 0;
    let earliestDue: string | null = null;
    let hasOverdue = false;
    for (const r of rows) {
      totalDue += Number(r.total_due ?? 0);
      openInvoices += Number(r.open_invoices ?? 0);
      if (r.has_overdue) hasOverdue = true;
      if (r.earliest_due_date && (!earliestDue || r.earliest_due_date < earliestDue)) {
        earliestDue = r.earliest_due_date;
      }
    }
    return { totalDue, openInvoices, earliestDue, hasOverdue };
  }, [feeDuesQ.data]);

  const pendingHomeworkCount = useMemo(() => {
    if (!homeworkQ.data) return data?.pending_homework ?? 0;
    const submittedIds = new Set((mySubsQ.data ?? []).map((s) => s.homework_id));
    return homeworkQ.data.filter((h) => !submittedIds.has(h.id)).length;
  }, [homeworkQ.data, mySubsQ.data, data?.pending_homework]);

  const holidaysQ = useQuery({
    queryKey: ['holidays'],
    queryFn: () => schoolService.getHolidays(),
  });

  const monthStats = useMemo(
    () =>
      getMonthWorkingDays({
        year: currentYear,
        month: currentMonth,
        holidays: holidaysQ.data ?? [],
      }),
    [currentYear, currentMonth, holidaysQ.data]
  );

  const attCounts = useMemo(() => {
    const counts = { present: 0, absent: 0, late: 0, half_day: 0, leave: 0 };
    for (const r of monthlyAttQ.data ?? []) {
      if (r.status in counts) counts[r.status] += 1;
    }
    return counts;
  }, [monthlyAttQ.data]);

  const attendancePct = useMemo(
    () =>
      calculateAttendancePercentage({
        present: attCounts.present,
        absent: attCounts.absent,
        leave: attCounts.leave,
        late: attCounts.late,
        halfDay: attCounts.half_day,
        workingDays: monthStats.totalWorkingDays,
      }),
    [attCounts, monthStats.totalWorkingDays]
  );

  const activeEnrollment =
    (enrollmentsQ.data ?? []).find((e) => e.status === 'active') ?? enrollmentsQ.data?.[0] ?? null;
  const className = activeEnrollment?.classes?.name ?? null;
  const sectionName = activeEnrollment?.sections?.name ?? null;
  const classLabel = className
    ? sectionName
      ? `${className} - Section ${sectionName}`
      : className
    : 'Class not assigned';
  const rollNumber = activeEnrollment?.roll_number ?? '—';
  const avatarUrl = getAvatarPublicUrl(profile?.avatar_path);
  const displayName = data?.student?.name ?? profile?.full_name ?? 'Student';
  const schoolName = schoolQ.data?.name ?? 'VidyaGrid School';

  const nav = (p: string) => router.push(p as never);

  const stickyHeader = (
    <View className="mb-2">
      {/* Top School Name Bar (stays fixed) */}
      <View className="flex-row items-center justify-between">
        <View className="min-w-0 flex-1 flex-row items-center pr-3">
          <View
            className="mr-2.5 h-8 w-8 items-center justify-center rounded-xl"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.18)',
              borderWidth: 1,
              borderColor: 'rgba(255, 255, 255, 0.28)',
            }}
          >
            <School size={17} color="#FFFFFF" strokeWidth={2.2} />
          </View>
          <Text
            className="flex-1 text-lg font-extrabold tracking-wide text-white"
            numberOfLines={1}
          >
            {schoolName}
          </Text>
        </View>

        <View className="flex-row items-center gap-2">
          <TouchableOpacity
            onPress={() => nav('/(shared)/notifications')}
            accessibilityLabel="Notifications"
            activeOpacity={0.8}
            className="h-9 w-9 items-center justify-center rounded-xl"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.16)',
              borderWidth: 1,
              borderColor: 'rgba(255, 255, 255, 0.25)',
            }}
          >
            <Bell size={18} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setSignOutOpen(true)}
            accessibilityLabel="Sign Out"
            activeOpacity={0.8}
            className="h-9 w-9 items-center justify-center rounded-xl"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.16)',
              borderWidth: 1,
              borderColor: 'rgba(255, 255, 255, 0.25)',
            }}
          >
            <LogOut size={17} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  return (
    <Screen headerGradient gradientColor="#002776" stickyHeader={stickyHeader}>
      {/* Scrollable Greeting */}
      <View className="mb-3">
        <Text className="text-xs font-medium tracking-wide" style={{ color: 'rgba(255, 255, 255, 0.85)' }}>
          {getGreeting()}
        </Text>
        <Text className="mt-0.5 text-[20px] font-extrabold tracking-tight text-white" numberOfLines={1}>
          {displayName}
        </Text>
      </View>

      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : (
        <>
          {/* Top Fee Dues Alert Banner (shown only when fees are due) */}
          {studentDueInfo.totalDue > 0 ? (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => nav('/(shared)/fees')}
              className="mb-3 flex-row items-center justify-between rounded-2xl p-3.5"
              style={{
                backgroundColor: studentDueInfo.hasOverdue ? '#FEF2F2' : '#FFFBEB',
                borderWidth: 1,
                borderColor: studentDueInfo.hasOverdue ? '#FECACA' : '#FDE68A',
                shadowColor: studentDueInfo.hasOverdue ? '#DC2626' : '#D97706',
                shadowOpacity: 0.08,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 2 },
                elevation: 2,
              }}
            >
              <View className="flex-1 flex-row items-center pr-2">
                <View
                  className="h-10 w-10 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: studentDueInfo.hasOverdue ? '#FEE2E2' : '#FEF3C7',
                  }}
                >
                  {studentDueInfo.hasOverdue ? (
                    <AlertTriangle size={19} color="#DC2626" />
                  ) : (
                    <Wallet size={19} color="#D97706" />
                  )}
                </View>
                <View className="ml-3 flex-1">
                  <Text
                    className={`text-xs font-extrabold ${
                      studentDueInfo.hasOverdue ? 'text-red-800' : 'text-amber-900'
                    }`}
                  >
                    {studentDueInfo.hasOverdue ? 'Overdue Fee Alert' : 'Fee Dues Pending'}
                  </Text>
                  <Text
                    className={`mt-0.5 text-[11px] font-medium ${
                      studentDueInfo.hasOverdue ? 'text-red-700' : 'text-amber-800'
                    }`}
                    numberOfLines={1}
                  >
                    {studentDueInfo.openInvoices} invoice
                    {studentDueInfo.openInvoices === 1 ? '' : 's'}
                    {studentDueInfo.earliestDue
                      ? ` · Due ${formatDate(studentDueInfo.earliestDue)}`
                      : ''}
                  </Text>
                </View>
              </View>
              <View className="items-end">
                <Text
                  className={`text-base font-extrabold ${
                    studentDueInfo.hasOverdue ? 'text-red-700' : 'text-amber-900'
                  }`}
                >
                  {formatCurrency(studentDueInfo.totalDue)}
                </Text>
                <View className="flex-row items-center">
                  <Text
                    className={`text-[10px] font-bold ${
                      studentDueInfo.hasOverdue ? 'text-red-600' : 'text-amber-700'
                    }`}
                  >
                    Pay Now
                  </Text>
                  <ChevronRight
                    size={12}
                    color={studentDueInfo.hasOverdue ? '#DC2626' : '#B45309'}
                  />
                </View>
              </View>
            </TouchableOpacity>
          ) : null}

          {/* Student Details Card */}
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => nav('/(shared)/profile')}
            className="mb-3"
          >
            <Card className="flex-row items-center p-3.5">
              <View
                style={{
                  borderRadius: 32,
                  padding: 2,
                  borderWidth: 1.5,
                  borderColor: 'rgba(0, 39, 118, 0.2)',
                }}
              >
                <PersonAvatar name={displayName} avatarUrl={avatarUrl} size={52} />
              </View>
              <View className="ml-3 min-w-0 flex-1">
                <Text className="text-[15px] font-extrabold tracking-tight text-slate-900" numberOfLines={1}>
                  {displayName}
                </Text>
                <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
                  <View className="rounded-md bg-indigo-50 px-2 py-0.5">
                    <Text className="text-[10.5px] font-bold text-indigo-700" numberOfLines={1}>
                      {classLabel}
                    </Text>
                  </View>
                  <View className="rounded-md bg-amber-50 px-2 py-0.5">
                    <Text className="text-[10.5px] font-bold text-amber-800" numberOfLines={1}>
                      Roll #{rollNumber}
                    </Text>
                  </View>
                </View>
              </View>
              <View className="ml-2 h-8 w-8 items-center justify-center rounded-full bg-slate-50">
                <ChevronRight size={17} color="#002776" />
              </View>
            </Card>
          </TouchableOpacity>

          {/* Enhanced This Month Attendance Card */}
          <AttendanceDonutCard
            title="This Month Attendance"
            monthLabel={now.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
            present={attCounts.present}
            absent={attCounts.absent}
            leave={attCounts.leave}
            late={attCounts.late}
            halfDay={attCounts.half_day}
            workingDays={monthStats.totalWorkingDays}
            percentage={attendancePct}
            onPress={() => nav('/(shared)/my-attendance')}
            className="mb-3"
          />

          {/* Enhanced 4 KPI Stat Cards */}
          <View className="flex-row flex-wrap justify-between">
            {[
              {
                key: 'timetable',
                label: 'Timetable',
                value: todayPeriodCount,
                hint: todayDow === 7 ? 'Sunday off' : 'Today’s periods',
                bg: '#F0F9FF',
                border: '#BAE6FD',
                circle: 'rgba(2, 132, 199, 0.12)',
                accent: '#0284C7',
                icon: <CalendarClock size={22} color="#0284C7" strokeWidth={2.2} />,
                onPress: () => nav('/(shared)/timetable'),
              },
              {
                key: 'homework',
                label: 'Pending Homework',
                value: pendingHomeworkCount,
                hint: 'View tasks',
                bg: '#F5F3FF',
                border: '#DDD6FE',
                circle: 'rgba(124, 58, 237, 0.12)',
                accent: '#7C3AED',
                icon: <BookOpen size={22} color="#7C3AED" strokeWidth={2.2} />,
                onPress: () => nav('/(shared)/homework'),
              },
              {
                key: 'exams',
                label: 'Upcoming Exams',
                value: data?.upcoming_exams ?? 0,
                hint: 'Exam schedule',
                bg: '#FEF2F2',
                border: '#FECACA',
                circle: 'rgba(220, 38, 38, 0.12)',
                accent: '#DC2626',
                icon: <FileSpreadsheet size={22} color="#DC2626" strokeWidth={2.2} />,
                onPress: () => nav('/(shared)/exams'),
              },
              {
                key: 'reports',
                label: 'Report Cards',
                value: data?.published_report_cards ?? 0,
                hint: 'Published',
                bg: '#ECFDF5',
                border: '#A7F3D0',
                circle: 'rgba(5, 150, 105, 0.12)',
                accent: '#059669',
                icon: <FileSpreadsheet size={22} color="#059669" strokeWidth={2.2} />,
                onPress: () => nav('/(shared)/exams'),
              },
            ].map((item) => (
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
                <View className="flex-row items-center justify-between">
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 14,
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
                    className="text-[26px] font-extrabold tracking-tight text-slate-900"
                    numberOfLines={1}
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

          {/* Previous 2-Column ModuleTile Cards */}
          <SectionHeader title="My Academics" />
          <View className="flex-row flex-wrap justify-between">
            <ModuleTile
              label="Results"
              subtitle="Report cards"
              icon={<FileSpreadsheet size={18} color="#002776" />}
              onPress={() => nav('/(shared)/exams')}
            />
            <ModuleTile
              label="Fees"
              subtitle="Invoices & receipts"
              icon={<Wallet size={18} color="#D97706" />}
              color="#D97706"
              onPress={() => nav('/(shared)/fees')}
            />
            <ModuleTile
              label="Library"
              subtitle="Books & dues"
              icon={<BookMarked size={18} color="#059669" />}
              color="#059669"
              onPress={() => nav('/(shared)/library')}
            />
            <ModuleTile
              label="Notices"
              subtitle="Announcements"
              icon={<Megaphone size={18} color="#0284C7" />}
              color="#0284C7"
              onPress={() => nav('/(shared)/notices')}
            />
          </View>
        </>
      )}

      <ConfirmDialog
        visible={signOutOpen}
        title="Sign out of VidyaGrid?"
        message="You will need to sign in again to access school records."
        confirmLabel="Sign Out"
        destructive
        onCancel={() => setSignOutOpen(false)}
        onConfirm={async () => {
          setSignOutOpen(false);
          queryClient.clear();
          await signOut();
          router.replace('/(auth)/login' as never);
        }}
      />
    </Screen>
  );
}
