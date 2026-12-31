import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  BookMarked,
  BookOpen,
  Bus,
  CalendarClock,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  GraduationCap,
  Megaphone,
  Package,
  School,
  Settings,
  Shield,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react-native';
import { dashboardService } from '@/services/api';
import { formatCurrency, formatDate, getErrorMessage, titleCaseStatus } from '@/utils/format';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  MiniBarChart,
  ModuleTile,
  Screen,
  SectionHeader,
  StatCard,
} from '@/components/ui';
import { DashboardHeader } from '@/components/DashboardHeader';

export default function AdminDashboardScreen() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: () => dashboardService.getAdminDashboard(),
  });

  const nav = (path: string) => router.push(path as never);

  return (
    <Screen headerGradient stickyHeader={<DashboardHeader />}>

      {isLoading ? (
        <LoadingState message="Loading school KPIs..." />
      ) : error ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : !data ? (
        <EmptyState title="No dashboard data" />
      ) : (
        <>
          <View className="flex-row flex-wrap justify-between">
            <StatCard
              label="Total Students"
              value={data.total_students}
              hint={`${data.total_classes} classes · ${data.total_sections} sections`}
              icon={<GraduationCap size={16} color="#4338CA" />}
              accentColor="#4338CA"
              onPress={() => nav('/(shared)/students')}
            />
            <StatCard
              label="Active Staff"
              value={data.active_staff}
              hint="Faculty & admin"
              icon={<UserCheck size={16} color="#0D9488" />}
              accentColor="#0D9488"
              onPress={() => nav('/(shared)/staff')}
            />
            <StatCard
              label="Today Attendance"
              value={`${data.today_attendance_pct}%`}
              hint="School-wide rate"
              icon={<ClipboardCheck size={16} color="#0284C7" />}
              accentColor="#0284C7"
              onPress={() => nav('/(shared)/attendance')}
            />
            <StatCard
              label="Monthly Collection"
              value={formatCurrency(data.monthly_fee_collection)}
              hint={`Due: ${formatCurrency(data.outstanding_fees)}`}
              icon={<Wallet size={16} color="#059669" />}
              accentColor="#059669"
              onPress={() => nav('/(shared)/fees')}
            />
            <StatCard
              label="New Admissions"
              value={data.new_admissions}
              hint="This month"
              icon={<UserPlus size={16} color="#B45309" />}
              accentColor="#B45309"
              onPress={() => nav('/(shared)/admissions')}
            />
            <StatCard
              label="Active Homework"
              value={data.pending_homework}
              hint="Open assignments"
              icon={<BookOpen size={16} color="#7C3AED" />}
              accentColor="#7C3AED"
              onPress={() => nav('/(shared)/homework')}
            />
          </View>

          <Card className="mb-3">
            <SectionHeader title="Fee Collection Trend" subtitle="Last 6 months (INR)" />
            <MiniBarChart
              data={data.fee_trend}
              color="#059669"
              formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)}
            />
          </Card>

          <Card className="mb-3">
            <SectionHeader title="Attendance Trend" subtitle="Last 7 days (%)" />
            <MiniBarChart
              data={data.attendance_trend}
              color="#4338CA"
              formatValue={(v) => `${Math.round(v)}%`}
            />
          </Card>

          <Card className="mb-4">
            <SectionHeader title="Class-wise Strength" subtitle="Active enrollments" />
            <MiniBarChart data={data.class_strength} color="#0D9488" />
          </Card>

          <SectionHeader title="School Modules" subtitle="Role-authorized school operations" />
          <View className="flex-row flex-wrap justify-between">
            <ModuleTile label="School Setup" subtitle="Sessions & classes" icon={<School size={18} color="#4338CA" />} onPress={() => nav('/(shared)/academics')} />
            <ModuleTile label="School Settings" subtitle="Info & config" icon={<Settings size={18} color="#4F46E5" />} color="#4F46E5" onPress={() => nav('/(shared)/school-settings')} />
            <ModuleTile label="Admissions" subtitle="Enquiries & forms" icon={<UserPlus size={18} color="#B45309" />} color="#B45309" onPress={() => nav('/(shared)/admissions')} />
            <ModuleTile label="Students" subtitle="Profiles & guardians" icon={<Users size={18} color="#0284C7" />} color="#0284C7" onPress={() => nav('/(shared)/students')} />
            <ModuleTile label="Staff & HR" subtitle="Attendance, leave & payroll" icon={<UserCheck size={18} color="#0D9488" />} color="#0D9488" onPress={() => nav('/(shared)/staff')} />
            <ModuleTile label="Attendance" subtitle="Mark & offline sync" icon={<ClipboardCheck size={18} color="#1D4ED8" />} color="#1D4ED8" onPress={() => nav('/(shared)/attendance')} />
            <ModuleTile label="Timetable" subtitle="Periods & conflicts" icon={<CalendarClock size={18} color="#6D28D9" />} color="#6D28D9" onPress={() => nav('/(shared)/timetable')} />
            <ModuleTile label="Fees & Finance" subtitle="Invoices & receipts" icon={<Wallet size={18} color="#059669" />} color="#059669" onPress={() => nav('/(shared)/fees')} />
            <ModuleTile label="Examinations" subtitle="Marks & report cards" icon={<FileSpreadsheet size={18} color="#DC2626" />} color="#DC2626" onPress={() => nav('/(shared)/exams')} />
            <ModuleTile label="Homework" subtitle="Tasks & materials" icon={<BookOpen size={18} color="#7C3AED" />} color="#7C3AED" onPress={() => nav('/(shared)/homework')} />
            <ModuleTile label="Library" subtitle="Books & fines" icon={<BookMarked size={18} color="#9F1239" />} color="#9F1239" onPress={() => nav('/(shared)/library')} />
            <ModuleTile label="Transport" subtitle="Routes & vehicles" icon={<Bus size={18} color="#D97706" />} color="#D97706" onPress={() => nav('/(shared)/transport')} />
            <ModuleTile label="Notices" subtitle="Announcements" icon={<Megaphone size={18} color="#0891B2" />} color="#0891B2" onPress={() => nav('/(shared)/notices')} />
            <ModuleTile label="Reports" subtitle="Exports & analytics" icon={<BarChart3 size={18} color="#334155" />} color="#334155" onPress={() => nav('/(shared)/reports')} />
            <ModuleTile label="Inventory" subtitle="Stock ledger" icon={<Package size={18} color="#475569" />} color="#475569" onPress={() => nav('/(shared)/inventory')} />
            <ModuleTile label="Certificates" subtitle="Templates & issued" icon={<FileCheck2 size={18} color="#0F766E" />} color="#0F766E" onPress={() => nav('/(shared)/certificates')} />
            <ModuleTile label="Users & Roles" subtitle="RBAC & overrides" icon={<Shield size={18} color="#4338CA" />} color="#4338CA" onPress={() => nav('/(shared)/users')} />
            <ModuleTile label="Audit Logs" subtitle="Security trail" icon={<Shield size={18} color="#3730A3" />} color="#3730A3" onPress={() => nav('/(shared)/audit-logs')} />
          </View>

          <Card className="mb-4 mt-2">
            <SectionHeader title="Recent Activity" subtitle="Latest audited events" />
            {data.recent_activities.length === 0 ? (
              <Text className="py-2 text-xs text-slate-400">No recent audit events recorded.</Text>
            ) : (
              data.recent_activities.map((a, idx) => (
                <View
                  key={a.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 10,
                    borderBottomWidth: idx < data.recent_activities.length - 1 ? 1 : 0,
                    borderBottomColor: '#F1F5F9',
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0, paddingRight: 12 }}>
                    <Text className="text-xs font-semibold text-slate-800" numberOfLines={1}>
                      {titleCaseStatus(a.action.replace(/[._]+/g, ' '))}
                    </Text>
                    <Text className="mt-0.5 text-[11px] text-slate-500" numberOfLines={1}>
                      {titleCaseStatus(a.entity.replace(/[._]+/g, ' '))}
                    </Text>
                  </View>
                  <Text className="text-[11px] text-slate-400" style={{ flexShrink: 0 }} numberOfLines={1}>
                    {formatDate(a.created_at)}
                  </Text>
                </View>
              ))
            )}
          </Card>
        </>
      )}
    </Screen>
  );
}
