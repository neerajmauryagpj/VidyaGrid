import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CalendarClock, ClipboardCheck, FileSpreadsheet, Megaphone, Users } from 'lucide-react-native';
import { dashboardService } from '@/services/api';
import { formatDate, getErrorMessage } from '@/utils/format';
import { Card, ErrorState, LoadingState, ModuleTile, Screen, SectionHeader, StatCard } from '@/components/ui';
import { DashboardHeader } from '@/components/DashboardHeader';

export default function TeacherDashboardScreen() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'teacher'],
    queryFn: () => dashboardService.getTeacherDashboard(),
  });
  const nav = (p: string) => router.push(p as never);

  return (
    <Screen headerGradient stickyHeader={<DashboardHeader subtitle="Teacher · Assigned Classes" />}>
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : (
        <>
          <View className="flex-row flex-wrap justify-between">
            <StatCard label="Assigned Classes" value={data?.assigned_classes ?? 0} icon={<Users size={16} color="#1D4ED8" />} accentColor="#1D4ED8" />
            <StatCard label="Periods Today" value={data?.today_periods ?? 0} icon={<CalendarClock size={16} color="#0D9488" />} accentColor="#0D9488" onPress={() => nav('/(shared)/timetable')} />
            <StatCard label="Pending Reviews" value={data?.pending_homework_reviews ?? 0} icon={<BookOpen size={16} color="#7C3AED" />} accentColor="#7C3AED" onPress={() => nav('/(shared)/homework')} />
            <StatCard label="Upcoming Exams" value={data?.upcoming_exams ?? 0} icon={<FileSpreadsheet size={16} color="#DC2626" />} accentColor="#DC2626" onPress={() => nav('/(shared)/exams')} />
          </View>
          <SectionHeader title="Daily Workflow" />
          <View className="flex-row flex-wrap justify-between">
            <ModuleTile label="Mark Attendance" subtitle="Offline supported" icon={<ClipboardCheck size={18} color="#1D4ED8" />} color="#1D4ED8" onPress={() => nav('/(shared)/attendance')} />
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
