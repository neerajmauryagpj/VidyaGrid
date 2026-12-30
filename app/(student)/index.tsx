import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CalendarClock, ClipboardCheck, FileSpreadsheet, Megaphone } from 'lucide-react-native';
import { dashboardService } from '@/services/api';
import { getErrorMessage } from '@/utils/format';
import { ErrorState, LoadingState, ModuleTile, Screen, SectionHeader, StatCard } from '@/components/ui';
import { DashboardHeader } from '@/components/DashboardHeader';

export default function StudentDashboardScreen() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'student'],
    queryFn: () => dashboardService.getStudentDashboard(),
  });
  const nav = (p: string) => router.push(p as never);

  return (
    <Screen headerGradient stickyHeader={<DashboardHeader subtitle={`Student · ${data?.student?.admission_number ?? 'Portal'}`} />}>
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : (
        <>
          <View className="flex-row flex-wrap justify-between">
            <StatCard label="Attendance" value={`${data?.attendance_pct ?? 0}%`} hint="This month" icon={<ClipboardCheck size={16} color="#0284C7" />} accentColor="#0284C7" />
            <StatCard label="Pending Homework" value={data?.pending_homework ?? 0} icon={<BookOpen size={16} color="#7C3AED" />} accentColor="#7C3AED" onPress={() => nav('/(shared)/homework')} />
            <StatCard label="Upcoming Exams" value={data?.upcoming_exams ?? 0} icon={<FileSpreadsheet size={16} color="#DC2626" />} accentColor="#DC2626" onPress={() => nav('/(shared)/exams')} />
            <StatCard label="Report Cards" value={data?.published_report_cards ?? 0} hint="Published" icon={<FileSpreadsheet size={16} color="#059669" />} accentColor="#059669" onPress={() => nav('/(shared)/exams')} />
          </View>
          <SectionHeader title="My Academics" />
          <View className="flex-row flex-wrap justify-between">
            <ModuleTile label="Timetable" subtitle="Daily classes" icon={<CalendarClock size={18} color="#0D9488" />} color="#0D9488" onPress={() => nav('/(shared)/timetable')} />
            <ModuleTile label="Homework" subtitle="Submit & review" icon={<BookOpen size={18} color="#7C3AED" />} color="#7C3AED" onPress={() => nav('/(shared)/homework')} />
            <ModuleTile label="Results" subtitle="Report cards" icon={<FileSpreadsheet size={18} color="#4338CA" />} onPress={() => nav('/(shared)/exams')} />
            <ModuleTile label="Notices" subtitle="Announcements" icon={<Megaphone size={18} color="#0284C7" />} color="#0284C7" onPress={() => nav('/(shared)/notices')} />
          </View>
        </>
      )}
    </Screen>
  );
}
