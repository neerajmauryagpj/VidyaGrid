import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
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
          <View className="mb-1 flex-row flex-wrap justify-between">
            {[
              {
                key: 'students',
                label: 'Total Students',
                value: String(data.total_students),
                hint: `${data.total_classes} classes · ${data.total_sections} sections`,
                bg: '#EFF4FF',
                border: '#B6CDFD',
                circle: 'rgba(0, 39, 118, 0.10)',
                accent: '#002776',
                icon: <GraduationCap size={21} color="#002776" strokeWidth={2.2} />,
                onPress: () => nav('/(shared)/students'),
              },
              {
                key: 'staff',
                label: 'Active Staff',
                value: String(data.active_staff),
                hint: 'Faculty & admin',
                bg: '#F0FDFA',
                border: '#99F6E4',
                circle: 'rgba(13, 148, 136, 0.12)',
                accent: '#0D9488',
                icon: <UserCheck size={21} color="#0D9488" strokeWidth={2.2} />,
                onPress: () => nav('/(shared)/staff'),
              },
              {
                key: 'attendance',
                label: 'Today Attendance',
                value: `${data.today_attendance_pct}%`,
                hint: 'School-wide rate',
                bg: '#F0F9FF',
                border: '#BAE6FD',
                circle: 'rgba(2, 132, 199, 0.12)',
                accent: '#0284C7',
                icon: <ClipboardCheck size={21} color="#0284C7" strokeWidth={2.2} />,
                onPress: () => nav('/(shared)/attendance'),
              },
              {
                key: 'collection',
                label: 'Monthly Collection',
                value: formatCurrency(data.monthly_fee_collection),
                hint: `Due: ${formatCurrency(data.outstanding_fees)}`,
                bg: '#ECFDF5',
                border: '#A7F3D0',
                circle: 'rgba(5, 150, 105, 0.12)',
                accent: '#059669',
                icon: <Wallet size={21} color="#059669" strokeWidth={2.2} />,
                onPress: () => nav('/(shared)/fees'),
              },
              {
                key: 'admissions',
                label: 'New Admissions',
                value: String(data.new_admissions),
                hint: 'This month',
                bg: '#FFFBEB',
                border: '#FDE68A',
                circle: 'rgba(180, 83, 9, 0.12)',
                accent: '#B45309',
                icon: <UserPlus size={21} color="#B45309" strokeWidth={2.2} />,
                onPress: () => nav('/(shared)/admissions'),
              },
              {
                key: 'homework',
                label: 'Active Homework',
                value: String(data.pending_homework),
                hint: 'Open assignments',
                bg: '#F5F3FF',
                border: '#DDD6FE',
                circle: 'rgba(124, 58, 237, 0.12)',
                accent: '#7C3AED',
                icon: <BookOpen size={21} color="#7C3AED" strokeWidth={2.2} />,
                onPress: () => nav('/(shared)/homework'),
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
              color="#002776"
              formatValue={(v) => `${Math.round(v)}%`}
            />
          </Card>

          <Card className="mb-4">
            <SectionHeader title="Class-wise Strength" subtitle="Active enrollments" />
            <MiniBarChart data={data.class_strength} color="#0D9488" />
          </Card>

          <SectionHeader title="School Modules" subtitle="Role-authorized school operations" />
          <View className="flex-row flex-wrap justify-between">
            <ModuleTile label="School Setup" subtitle="Sessions & classes" icon={<School size={18} color="#002776" />} onPress={() => nav('/(shared)/academics')} />
            <ModuleTile label="School Settings" subtitle="Info & config" icon={<Settings size={18} color="#0A3D9E" />} color="#0A3D9E" onPress={() => nav('/(shared)/school-settings')} />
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
            <ModuleTile label="Users & Roles" subtitle="RBAC & overrides" icon={<Shield size={18} color="#002776" />} color="#002776" onPress={() => nav('/(shared)/users')} />
            <ModuleTile label="Audit Logs" subtitle="Security trail" icon={<Shield size={18} color="#001F5E" />} color="#001F5E" onPress={() => nav('/(shared)/audit-logs')} />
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
