import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CalendarClock, ChevronRight, ClipboardCheck, FileSpreadsheet, GraduationCap, Megaphone, Users } from 'lucide-react-native';
import { dashboardService } from '@/services/api';
import { formatDate, getErrorMessage } from '@/utils/format';
import { Badge, Card, ErrorState, LoadingState, ModuleTile, Screen, SectionHeader, StatCard } from '@/components/ui';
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
            <StatCard label="Assigned Classes" value={data?.assigned_classes ?? 0} hint="Classes & sections" icon={<Users size={16} color="#1D4ED8" />} accentColor="#1D4ED8" />
            <StatCard label="Periods Today" value={data?.today_periods ?? 0} icon={<CalendarClock size={16} color="#0D9488" />} accentColor="#0D9488" onPress={() => nav('/(shared)/timetable')} />
            <StatCard label="Pending Reviews" value={data?.pending_homework_reviews ?? 0} icon={<BookOpen size={16} color="#7C3AED" />} accentColor="#7C3AED" onPress={() => nav('/(shared)/homework')} />
            <StatCard label="Upcoming Exams" value={data?.upcoming_exams ?? 0} icon={<FileSpreadsheet size={16} color="#DC2626" />} accentColor="#DC2626" onPress={() => nav('/(shared)/exams')} />
          </View>
          {(data?.assigned_class_items ?? []).length > 0 ? (
            <Card className="mb-3">
              <SectionHeader title="My Assigned Classes" subtitle="Tap a class to view its students" />
              <View className="gap-2">
                {data!.assigned_class_items!.map((item) => (
                  <TouchableOpacity
                    key={`${item.class_id}-${item.section_id ?? 'none'}`}
                    activeOpacity={0.8}
                    onPress={() =>
                      router.push({
                        pathname: '/(shared)/students',
                        params: {
                          classId: item.class_id,
                          sectionId: item.section_id ?? 'none',
                        },
                      } as never)
                    }
                    className="flex-row items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5"
                  >
                    <View className="flex-1 flex-row items-center pr-2">
                      <View className="h-9 w-9 items-center justify-center rounded-xl bg-indigo-100">
                        <GraduationCap size={17} color="#4338CA" />
                      </View>
                      <View className="ml-2.5 flex-1">
                        <Text className="text-sm font-bold text-slate-900" numberOfLines={1}>
                          {item.label}
                        </Text>
                        <Text className="text-[11px] font-medium text-indigo-700">
                          {item.student_count} student{item.student_count === 1 ? '' : 's'}
                        </Text>
                      </View>
                    </View>
                    <ChevronRight size={17} color="#4338CA" />
                  </TouchableOpacity>
                ))}
              </View>
            </Card>
          ) : (data?.assigned_class_labels ?? []).length > 0 ? (
            <Card className="mb-3">
              <SectionHeader title="My Assigned Classes" subtitle="Class-level & section-level assignments" />
              <View className="flex-row flex-wrap gap-1.5">
                {data!.assigned_class_labels!.map((lbl) => (
                  <Badge key={lbl} label={lbl} tone="brand" />
                ))}
              </View>
            </Card>
          ) : null}
          <SectionHeader title="Daily Workflow" />
          <View className="flex-row flex-wrap justify-between">
            <ModuleTile label="My Students" subtitle="Assigned roster" icon={<Users size={18} color="#0284C7" />} color="#0284C7" onPress={() => nav('/(shared)/students')} />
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
