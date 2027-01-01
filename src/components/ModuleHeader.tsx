import React from 'react';
import { Platform, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Bus,
  CalendarCheck,
  Clock,
  FileCheck2,
  FileSearch,
  GraduationCap,
  Library,
  Megaphone,
  Package,
  Settings,
  ShieldCheck,
  UserCircle,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react-native';

export interface ModuleHeaderMeta {
  title: string;
  subtitle: string;
  icon: 'graduation' | 'building' | 'admissions' | 'staff' | 'attendance' | 'timetable' | 'fees' | 'exams' | 'homework' | 'library' | 'transport' | 'notices' | 'notifications' | 'reports' | 'inventory' | 'certificates' | 'profile' | 'users' | 'audit';
  hideSettings?: boolean;
}

export const SHARED_HEADER_META: Record<string, ModuleHeaderMeta> = {
  academics: {
    title: 'School & Academic Setup',
    subtitle: 'Sessions, classes, sections & subjects',
    icon: 'building',
    hideSettings: true,
  },
  'school-settings': {
    title: 'School Settings',
    subtitle: 'School information & configuration',
    icon: 'building',
    hideSettings: true,
  },
  admissions: {
    title: 'Admissions & Enquiries',
    subtitle: 'Track leads, applications & enrollments',
    icon: 'admissions',
  },
  students: {
    title: 'Students & Guardians',
    subtitle: 'Manage your students and guardians',
    icon: 'graduation',
  },
  staff: {
    title: 'Staff, Attendance & Payroll',
    subtitle: 'Employees, attendance, leaves & assignments',
    icon: 'staff',
  },
  attendance: {
    title: 'Attendance & Sync',
    subtitle: 'Mark attendance & manage offline drafts',
    icon: 'attendance',
  },
  'my-attendance': {
    title: 'My Attendance',
    subtitle: 'Monthly attendance calendar',
    icon: 'attendance',
    hideSettings: true,
  },
  'my-leaves': {
    title: 'My Leaves',
    subtitle: 'Apply for leave & track status',
    icon: 'attendance',
    hideSettings: true,
  },
  timetable: {
    title: 'Timetable',
    subtitle: 'Class schedules & period timings',
    icon: 'timetable',
  },
  fees: {
    title: 'Fees & Finance',
    subtitle: 'Invoices, collections, receipts & expenses',
    icon: 'fees',
  },
  exams: {
    title: 'Examinations & Results',
    subtitle: 'Schedules, marks entry & report cards',
    icon: 'exams',
  },
  homework: {
    title: 'Homework & Materials',
    subtitle: 'Assignments, submissions & study files',
    icon: 'homework',
  },
  library: {
    title: 'Library Management',
    subtitle: 'Books catalog, issues & returns',
    icon: 'library',
  },
  transport: {
    title: 'Transport Routes',
    subtitle: 'Vehicles, drivers & route schedules',
    icon: 'transport',
  },
  notices: {
    title: 'Notices & Announcements',
    subtitle: 'Publish targeted school updates',
    icon: 'notices',
  },
  notifications: {
    title: 'Notifications',
    subtitle: 'Your latest alerts and updates',
    icon: 'notifications',
  },
  reports: {
    title: 'Reports & Exports',
    subtitle: 'Operational & financial analytics',
    icon: 'reports',
  },
  inventory: {
    title: 'Inventory & Stock',
    subtitle: 'Manage assets & stock movements',
    icon: 'inventory',
  },
  certificates: {
    title: 'Certificates',
    subtitle: 'Templates & issued student certificates',
    icon: 'certificates',
  },
  profile: {
    title: 'My Profile',
    subtitle: 'Account details, security & preferences',
    icon: 'profile',
    hideSettings: true,
  },
  users: {
    title: 'Users & Permissions',
    subtitle: 'Accounts, roles & access control',
    icon: 'users',
  },
  'audit-logs': {
    title: 'Audit Logs',
    subtitle: 'Immutable trail of sensitive actions',
    icon: 'audit',
  },
};

function WatermarkIcon({ kind }: { kind: ModuleHeaderMeta['icon'] }) {
  const props = { size: 96, color: '#FFFFFF', strokeWidth: 1.5 };
  switch (kind) {
    case 'graduation':
      return <GraduationCap {...props} />;
    case 'building':
      return <Building2 {...props} />;
    case 'admissions':
      return <UserPlus {...props} />;
    case 'staff':
      return <Users {...props} />;
    case 'attendance':
      return <CalendarCheck {...props} />;
    case 'timetable':
      return <Clock {...props} />;
    case 'fees':
      return <Wallet {...props} />;
    case 'exams':
      return <Award {...props} />;
    case 'homework':
      return <BookOpen {...props} />;
    case 'library':
      return <Library {...props} />;
    case 'transport':
      return <Bus {...props} />;
    case 'notices':
      return <Megaphone {...props} />;
    case 'notifications':
      return <Bell {...props} />;
    case 'reports':
      return <BarChart3 {...props} />;
    case 'inventory':
      return <Package {...props} />;
    case 'certificates':
      return <FileCheck2 {...props} />;
    case 'profile':
      return <UserCircle {...props} />;
    case 'users':
      return <ShieldCheck {...props} />;
    case 'audit':
      return <FileSearch {...props} />;
  }
}

export function ModuleHeader({
  title,
  subtitle,
  icon = 'graduation',
  onBack,
  onSettings,
  hideSettings = false,
}: {
  title: string;
  subtitle?: string;
  icon?: ModuleHeaderMeta['icon'];
  onBack: () => void;
  onSettings?: () => void;
  hideSettings?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === 'web' ? 14 : Math.max(insets.top, 12) + 8;

  return (
    <View
      style={{
        backgroundColor: '#002776',
        paddingTop: topPad,
        paddingBottom: 18,
        paddingLeft: Math.max(insets.left, 16),
        paddingRight: Math.max(insets.right, 16),
        borderBottomLeftRadius: 24,
        borderBottomRightRadius: 24,
        overflow: 'hidden',
      }}
    >
      <StatusBar style="light" />

      {/* Subtle decorative watermark icon on right side */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: 48,
          bottom: -18,
          opacity: 0.12,
        }}
      >
        <WatermarkIcon kind={icon} />
      </View>

      {/* Main Header Row */}
      <View className="flex-row items-center justify-between">
        <View className="flex-1 flex-row items-center pr-3">
          <TouchableOpacity
            onPress={onBack}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: 'rgba(255, 255, 255, 0.18)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ArrowLeft size={20} color="#FFFFFF" strokeWidth={2.2} />
          </TouchableOpacity>

          <View className="ml-3.5 flex-1">
            <Text
              className="text-[19px] font-extrabold text-white"
              numberOfLines={1}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                style={{ color: 'rgba(255, 255, 255, 0.85)' }}
                className="mt-0.5 text-xs font-medium"
                numberOfLines={1}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        {!hideSettings ? (
          <TouchableOpacity
            onPress={onSettings ?? (() => router.push('/(shared)/academics' as never))}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Academic settings"
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: 'rgba(255, 255, 255, 0.18)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Settings size={19} color="#FFFFFF" strokeWidth={2.2} />
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}
