import React, { useEffect, useMemo, useState } from 'react';
import { Keyboard, Platform, Text, TouchableOpacity, View } from 'react-native';
import { router, useSegments } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Award,
  BarChart3,
  BookOpen,
  Briefcase,
  CalendarCheck,
  Clock,
  Home,
  LayoutGrid,
  Library,
  Megaphone,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react-native';
import type { AppRole } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { AdminModulesSidebar } from '@/components/AdminModulesSidebar';

type TabIconKey =
  | 'home'
  | 'students'
  | 'staff'
  | 'attendance'
  | 'fees'
  | 'timetable'
  | 'homework'
  | 'exams'
  | 'reports'
  | 'notices'
  | 'admissions'
  | 'library'
  | 'modules';

export interface FloatingTabItem {
  key: string;
  label: string;
  route: string;
  matchPaths: string[];
  icon: TabIconKey;
}

function getTabsForRole(role: AppRole | null, homeRoute: string): FloatingTabItem[] {
  switch (role) {
    case 'teacher':
      return [
        { key: 'home', label: 'Home', route: homeRoute, matchPaths: ['/', '/teacher'], icon: 'home' },
        { key: 'attendance', label: 'Attendance', route: '/(shared)/attendance', matchPaths: ['/attendance'], icon: 'attendance' },
        { key: 'timetable', label: 'Timetable', route: '/(shared)/timetable', matchPaths: ['/timetable'], icon: 'timetable' },
        { key: 'homework', label: 'Homework', route: '/(shared)/homework', matchPaths: ['/homework'], icon: 'homework' },
      ];
    case 'accountant':
      return [
        { key: 'home', label: 'Home', route: homeRoute, matchPaths: ['/', '/accountant'], icon: 'home' },
        { key: 'fees', label: 'Fees', route: '/(shared)/fees', matchPaths: ['/fees'], icon: 'fees' },
        { key: 'reports', label: 'Reports', route: '/(shared)/reports', matchPaths: ['/reports'], icon: 'reports' },
        { key: 'notices', label: 'Notices', route: '/(shared)/notices', matchPaths: ['/notices'], icon: 'notices' },
      ];
    case 'receptionist':
      return [
        { key: 'home', label: 'Home', route: homeRoute, matchPaths: ['/', '/receptionist'], icon: 'home' },
        { key: 'admissions', label: 'Admissions', route: '/(shared)/admissions', matchPaths: ['/admissions'], icon: 'admissions' },
        { key: 'students', label: 'Students', route: '/(shared)/students', matchPaths: ['/students'], icon: 'students' },
        { key: 'notices', label: 'Notices', route: '/(shared)/notices', matchPaths: ['/notices'], icon: 'notices' },
      ];
    case 'librarian':
      return [
        { key: 'home', label: 'Home', route: homeRoute, matchPaths: ['/', '/librarian'], icon: 'home' },
        { key: 'library', label: 'Library', route: '/(shared)/library', matchPaths: ['/library'], icon: 'library' },
        { key: 'students', label: 'Students', route: '/(shared)/students', matchPaths: ['/students'], icon: 'students' },
        { key: 'notices', label: 'Notices', route: '/(shared)/notices', matchPaths: ['/notices'], icon: 'notices' },
      ];
    case 'parent':
      return [
        { key: 'home', label: 'Home', route: homeRoute, matchPaths: ['/', '/parent'], icon: 'home' },
        { key: 'attendance', label: 'Attendance', route: '/(shared)/attendance', matchPaths: ['/attendance'], icon: 'attendance' },
        { key: 'fees', label: 'Fees', route: '/(shared)/fees', matchPaths: ['/fees'], icon: 'fees' },
        { key: 'notices', label: 'Notices', route: '/(shared)/notices', matchPaths: ['/notices'], icon: 'notices' },
      ];
    case 'student':
      return [
        { key: 'home', label: 'Home', route: homeRoute, matchPaths: ['/', '/student'], icon: 'home' },
        { key: 'timetable', label: 'Timetable', route: '/(shared)/timetable', matchPaths: ['/timetable'], icon: 'timetable' },
        { key: 'homework', label: 'Homework', route: '/(shared)/homework', matchPaths: ['/homework'], icon: 'homework' },
        { key: 'exams', label: 'Exams', route: '/(shared)/exams', matchPaths: ['/exams'], icon: 'exams' },
      ];
    case 'super_admin':
    case 'school_admin':
      return [
        { key: 'home', label: 'Home', route: homeRoute, matchPaths: ['/', '/admin'], icon: 'home' },
        { key: 'staff', label: 'Staff', route: '/(shared)/staff', matchPaths: ['/staff'], icon: 'staff' },
        { key: 'attendance', label: 'Attendance', route: '/(shared)/attendance', matchPaths: ['/attendance'], icon: 'attendance' },
        { key: 'fees', label: 'Fees', route: '/(shared)/fees', matchPaths: ['/fees'], icon: 'fees' },
        { key: 'modules', label: 'Modules', route: '__sidebar__', matchPaths: [], icon: 'modules' },
      ];
    case 'principal':
    default:
      return [
        { key: 'home', label: 'Home', route: homeRoute, matchPaths: ['/', '/admin', '/principal'], icon: 'home' },
        { key: 'staff', label: 'Staff', route: '/(shared)/staff', matchPaths: ['/staff'], icon: 'staff' },
        { key: 'attendance', label: 'Attendance', route: '/(shared)/attendance', matchPaths: ['/attendance'], icon: 'attendance' },
        { key: 'fees', label: 'Fees', route: '/(shared)/fees', matchPaths: ['/fees'], icon: 'fees' },
      ];
  }
}

function TabIcon({ kind, color, strokeWidth }: { kind: TabIconKey; color: string; strokeWidth: number }) {
  const props = { size: 19, color, strokeWidth };
  switch (kind) {
    case 'home':
      return <Home {...props} />;
    case 'students':
      return <Users {...props} />;
    case 'staff':
      return <Briefcase {...props} />;
    case 'attendance':
      return <CalendarCheck {...props} />;
    case 'fees':
      return <Wallet {...props} />;
    case 'timetable':
      return <Clock {...props} />;
    case 'homework':
      return <BookOpen {...props} />;
    case 'exams':
      return <Award {...props} />;
    case 'reports':
      return <BarChart3 {...props} />;
    case 'notices':
      return <Megaphone {...props} />;
    case 'admissions':
      return <UserPlus {...props} />;
    case 'library':
      return <Library {...props} />;
    case 'modules':
      return <LayoutGrid {...props} />;
  }
}

/**
 * Floating pill-shaped bottom tab bar displaying role-authorized routes
 * (plus a Modules right-sidebar trigger for Admin roles).
 */
export function FloatingBottomTabs() {
  const { activeRole, homeRoute, session, isLoading } = useAuth();
  const segments = useSegments() as string[];
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isAdminRole = activeRole === 'super_admin' || activeRole === 'school_admin';

  const rootGroup = segments[0] ?? '';
  const childSegment = segments[1] ?? '';
  const isAuthOrSplashRoute = !rootGroup || rootGroup === '(auth)';

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const tabs = useMemo(() => getTabsForRole(activeRole, homeRoute), [activeRole, homeRoute]);

  if (isLoading || !session || isAuthOrSplashRoute) {
    return null;
  }

  const isTabActive = (tab: FloatingTabItem): boolean => {
    if (tab.key === 'modules') {
      return sidebarOpen;
    }
    if (tab.key === 'home') {
      return !sidebarOpen && rootGroup !== '(shared)' && rootGroup !== '(auth)' && Boolean(rootGroup);
    }
    return (
      !sidebarOpen &&
      rootGroup === '(shared)' &&
      tab.matchPaths.some((p) => p.replace(/^\//, '') === childSegment)
    );
  };

  const handlePress = (tab: FloatingTabItem) => {
    if (tab.key === 'modules') {
      setSidebarOpen(true);
      return;
    }
    if (isTabActive(tab)) return;
    router.navigate(tab.route as never);
  };

  return (
    <>
      {!keyboardOpen ? (
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={{
            width: '100%',
            flexShrink: 0,
            backgroundColor: '#FFFFFF',
            borderTopWidth: 1,
            borderTopColor: '#E2E8F0',
          }}
        >
          <View
            style={{
              width: '100%',
              paddingTop: 8,
              paddingBottom: Platform.OS === 'web' ? 10 : 6,
              paddingHorizontal: 14,
              alignItems: 'center',
            }}
          >
            <View
              style={{
                width: '100%',
                maxWidth: 460,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: '#F1F5F9',
                borderRadius: 999,
                borderWidth: 1,
                borderColor: '#E2E8F0',
                paddingHorizontal: 4,
                paddingVertical: 4,
              }}
            >
              {tabs.map((tab) => {
                const active = isTabActive(tab);
                return (
                  <TouchableOpacity
                    key={tab.key}
                    onPress={() => handlePress(tab)}
                    activeOpacity={0.82}
                    accessibilityRole="tab"
                    accessibilityLabel={tab.label}
                    accessibilityState={{ selected: active }}
                    style={{
                      flex: 1,
                      minHeight: 46,
                      borderRadius: 999,
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingHorizontal: 6,
                      paddingVertical: 6,
                      backgroundColor: active ? '#002776' : 'transparent',
                    }}
                  >
                    <TabIcon
                      kind={tab.icon}
                      color={active ? '#FFFFFF' : '#64748B'}
                      strokeWidth={active ? 2.3 : 1.9}
                    />
                    <Text
                      numberOfLines={1}
                      style={{
                        marginTop: 2,
                        fontSize: tabs.length > 4 ? 9.5 : 10,
                        fontWeight: active ? '700' : '600',
                        color: active ? '#FFFFFF' : '#64748B',
                      }}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </SafeAreaView>
      ) : null}

      {isAdminRole ? (
        <AdminModulesSidebar
          visible={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />
      ) : null}
    </>
  );
}
