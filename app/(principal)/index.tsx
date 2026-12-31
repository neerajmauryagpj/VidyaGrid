import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CalendarClock, ClipboardCheck, FileSpreadsheet, Megaphone, UserCheck } from 'lucide-react-native';
import { dashboardService } from '@/services/api';
import { getErrorMessage } from '@/utils/format';
import { ErrorState, LoadingState, ModuleTile, Screen, SectionHeader, StatCard } from '@/components/ui';
import { DashboardHeader } from '@/components/DashboardHeader';

export default function PrincipalDashboardScreen() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'principal'],
    queryFn: () => dashboardService.getPrincipalDashboard(),
  });
  const nav = (p: string) => router.push(p as never);

  return (
    <Screen headerGradient stickyHeader={<DashboardHeader subtitle="Principal · Academic Overview" />}>
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : (
        <>
          <View className="flex-row flex-wrap justify-between">
            <StatCard label="Attendance Today" value={`${data?.today_attendance_pct ?? 0}%`} icon={<ClipboardCheck size={16} color="#0F766E" />} accentColor="#0F766E" />
            <StatCard label="Pending Leaves" value={data?.pending_leaves ?? 0} icon={<UserCheck size={16} color="#D97706" />} accentColor="#D97706" onPress={() => nav('/(shared)/staff')} />
            <StatCard label="Correction Queue" value={data?.pending_corrections ?? 0} icon={<ClipboardCheck size={16} color="#DC2626" />} accentColor="#DC2626" onPress={() => nav('/(shared)/attendance')} />
            <StatCard label="Active Exams" value={data?.active_exams ?? 0} hint={`${data?.published_results ?? 0} published`} icon={<FileSpreadsheet size={16} color="#002776" />} accentColor="#002776" onPress={() => nav('/(shared)/exams')} />
          </View>
          <SectionHeader title="Academic Controls" />
          <View className="flex-row flex-wrap justify-between">
            <ModuleTile label="Attendance" subtitle="School summary" icon={<ClipboardCheck size={18} color="#0F766E" />} color="#0F766E" onPress={() => nav('/(shared)/attendance')} />
            <ModuleTile label="Timetable" subtitle="Schedules & clashes" icon={<CalendarClock size={18} color="#002776" />} onPress={() => nav('/(shared)/timetable')} />
            <ModuleTile label="Examinations" subtitle="Review & publish" icon={<FileSpreadsheet size={18} color="#DC2626" />} color="#DC2626" onPress={() => nav('/(shared)/exams')} />
            <ModuleTile label="Homework" subtitle={`${data?.homework_active ?? 0} active`} icon={<BookOpen size={18} color="#7C3AED" />} color="#7C3AED" onPress={() => nav('/(shared)/homework')} />
            <ModuleTile label="Staff & Leaves" subtitle="Approvals" icon={<UserCheck size={18} color="#0D9488" />} color="#0D9488" onPress={() => nav('/(shared)/staff')} />
            <ModuleTile label="Notices" subtitle="Publish updates" icon={<Megaphone size={18} color="#0284C7" />} color="#0284C7" onPress={() => nav('/(shared)/notices')} />
          </View>
        </>
      )}
    </Screen>
  );
}
