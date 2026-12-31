import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Bus, CalendarClock, FileSpreadsheet, Megaphone, Wallet } from 'lucide-react-native';
import { dashboardService } from '@/services/api';
import { formatCurrency, getErrorMessage } from '@/utils/format';
import { Badge, Card, EmptyState, ErrorState, LoadingState, ModuleTile, Screen, SectionHeader } from '@/components/ui';
import { DashboardHeader } from '@/components/DashboardHeader';

export default function ParentDashboardScreen() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'parent'],
    queryFn: () => dashboardService.getParentDashboard(),
  });
  const nav = (p: string) => router.push(p as never);

  return (
    <Screen headerGradient stickyHeader={<DashboardHeader subtitle="Parent · Linked Children" />}>
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : (
        <>
          <SectionHeader title="My Children" subtitle={`${data?.unread_notifications ?? 0} unread alerts`} />
          {(data?.children ?? []).length === 0 ? (
            <EmptyState title="No linked children" description="Ask the school administration to link your guardian account." />
          ) : (
            data!.children.map((child) => (
              <Card key={child.id} className="mb-3">
                <View className="flex-row items-center justify-between">
                  <View className="flex-1">
                    <Text className="text-base font-bold text-slate-900">{child.name}</Text>
                    <Text className="text-xs text-slate-500">
                      {child.class_name ?? 'Class —'} {child.section_name ?? ''} · {child.admission_number}
                    </Text>
                  </View>
                  <Badge label={`${child.attendance_pct}% Att.`} tone={child.attendance_pct >= 75 ? 'success' : 'warning'} />
                </View>
                <View className="mt-3 flex-row items-center justify-between rounded-xl bg-slate-50 p-3">
                  <Text className="text-xs text-slate-600">Outstanding Fees</Text>
                  <Text className={`text-sm font-bold ${child.fee_due > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                    {formatCurrency(child.fee_due)}
                  </Text>
                </View>
              </Card>
            ))
          )}

          <SectionHeader title="Quick Access" />
          <View className="flex-row flex-wrap justify-between">
            <ModuleTile label="Fees & Receipts" subtitle="View dues" icon={<Wallet size={18} color="#059669" />} color="#059669" onPress={() => nav('/(shared)/fees')} />
            <ModuleTile label="Homework" subtitle="Assignments" icon={<BookOpen size={18} color="#7C3AED" />} color="#7C3AED" onPress={() => nav('/(shared)/homework')} />
            <ModuleTile label="Report Cards" subtitle="Published results" icon={<FileSpreadsheet size={18} color="#002776" />} onPress={() => nav('/(shared)/exams')} />
            <ModuleTile label="Timetable" subtitle="Class schedule" icon={<CalendarClock size={18} color="#0D9488" />} color="#0D9488" onPress={() => nav('/(shared)/timetable')} />
            <ModuleTile label="Transport" subtitle="Route details" icon={<Bus size={18} color="#D97706" />} color="#D97706" onPress={() => nav('/(shared)/transport')} />
            <ModuleTile label="Notices" subtitle="School updates" icon={<Megaphone size={18} color="#0284C7" />} color="#0284C7" onPress={() => nav('/(shared)/notices')} />
          </View>
        </>
      )}
    </Screen>
  );
}
