import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { router, useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BarChart3,
  BookMarked,
  BookOpen,
  Bus,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  History,
  Home,
  Megaphone,
  Package,
  School,
  Search,
  Settings,
  Shield,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react-native';
import { useAuth } from '@/providers/AuthProvider';

interface SidebarModule {
  key: string;
  label: string;
  subtitle: string;
  route: string;
  color: string;
  icon: (color: string) => React.ReactNode;
}

interface SidebarGroup {
  title: string;
  items: SidebarModule[];
}

function buildAdminGroups(homeRoute: string): SidebarGroup[] {
  return [
    {
      title: 'Overview & Setup',
      items: [
        {
          key: 'dashboard',
          label: 'Dashboard',
          subtitle: 'School KPIs & charts',
          route: homeRoute,
          color: '#002776',
          icon: (c) => <Home size={18} color={c} />,
        },
        {
          key: 'academics',
          label: 'School Setup',
          subtitle: 'Sessions & classes',
          route: '/(shared)/academics',
          color: '#002776',
          icon: (c) => <School size={18} color={c} />,
        },
        {
          key: 'school-settings',
          label: 'School Settings',
          subtitle: 'Info, timings & config',
          route: '/(shared)/school-settings',
          color: '#0A3D9E',
          icon: (c) => <Settings size={18} color={c} />,
        },
      ],
    },
    {
      title: 'People & Attendance',
      items: [
        {
          key: 'admissions',
          label: 'Admissions',
          subtitle: 'Enquiries & forms',
          route: '/(shared)/admissions',
          color: '#B45309',
          icon: (c) => <UserPlus size={18} color={c} />,
        },
        {
          key: 'students',
          label: 'Students',
          subtitle: 'Profiles & guardians',
          route: '/(shared)/students',
          color: '#0284C7',
          icon: (c) => <Users size={18} color={c} />,
        },
        {
          key: 'staff',
          label: 'Staff & HR',
          subtitle: 'Attendance, leave & payroll',
          route: '/(shared)/staff',
          color: '#0D9488',
          icon: (c) => <UserCheck size={18} color={c} />,
        },
        {
          key: 'attendance',
          label: 'Attendance',
          subtitle: '7-day board & sync',
          route: '/(shared)/attendance',
          color: '#1D4ED8',
          icon: (c) => <ClipboardCheck size={18} color={c} />,
        },
        {
          key: 'timetable',
          label: 'Timetable',
          subtitle: 'Periods & conflicts',
          route: '/(shared)/timetable',
          color: '#6D28D9',
          icon: (c) => <CalendarClock size={18} color={c} />,
        },
      ],
    },
    {
      title: 'Academics & Finance',
      items: [
        {
          key: 'fees',
          label: 'Fees & Finance',
          subtitle: 'Invoices & receipts',
          route: '/(shared)/fees',
          color: '#059669',
          icon: (c) => <Wallet size={18} color={c} />,
        },
        {
          key: 'exams',
          label: 'Examinations',
          subtitle: 'Marks & report cards',
          route: '/(shared)/exams',
          color: '#DC2626',
          icon: (c) => <FileSpreadsheet size={18} color={c} />,
        },
        {
          key: 'homework',
          label: 'Homework',
          subtitle: 'Tasks & submissions',
          route: '/(shared)/homework',
          color: '#7C3AED',
          icon: (c) => <BookOpen size={18} color={c} />,
        },
        {
          key: 'library',
          label: 'Library',
          subtitle: 'Books & fines',
          route: '/(shared)/library',
          color: '#9F1239',
          icon: (c) => <BookMarked size={18} color={c} />,
        },
        {
          key: 'transport',
          label: 'Transport',
          subtitle: 'Routes & vehicles',
          route: '/(shared)/transport',
          color: '#D97706',
          icon: (c) => <Bus size={18} color={c} />,
        },
      ],
    },
    {
      title: 'Communication & Admin',
      items: [
        {
          key: 'notices',
          label: 'Notices',
          subtitle: 'Announcements',
          route: '/(shared)/notices',
          color: '#0891B2',
          icon: (c) => <Megaphone size={18} color={c} />,
        },
        {
          key: 'reports',
          label: 'Reports',
          subtitle: 'Exports & analytics',
          route: '/(shared)/reports',
          color: '#334155',
          icon: (c) => <BarChart3 size={18} color={c} />,
        },
        {
          key: 'inventory',
          label: 'Inventory',
          subtitle: 'Stock ledger',
          route: '/(shared)/inventory',
          color: '#475569',
          icon: (c) => <Package size={18} color={c} />,
        },
        {
          key: 'certificates',
          label: 'Certificates',
          subtitle: 'Templates & issued',
          route: '/(shared)/certificates',
          color: '#0F766E',
          icon: (c) => <FileCheck2 size={18} color={c} />,
        },
        {
          key: 'users',
          label: 'Users & Roles',
          subtitle: 'RBAC & permissions',
          route: '/(shared)/users',
          color: '#002776',
          icon: (c) => <Shield size={18} color={c} />,
        },
        {
          key: 'audit-logs',
          label: 'Audit Logs',
          subtitle: 'Module change history',
          route: '/(shared)/audit-logs',
          color: '#001F5E',
          icon: (c) => <History size={18} color={c} />,
        },
      ],
    },
  ];
}

export function AdminModulesSidebar({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { homeRoute, profile, activeRole } = useAuth();
  const segments = useSegments() as string[];
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(Math.round(width * 0.84), 340);

  const [search, setSearch] = useState('');
  const slideAnim = useRef(new Animated.Value(drawerWidth)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setSearch('');
      slideAnim.setValue(drawerWidth);
      fadeAnim.setValue(0);
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, drawerWidth, slideAnim, fadeAnim]);

  const handleClose = (after?: () => void) => {
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: drawerWidth,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onClose();
      after?.();
    });
  };

  const rootGroup = segments[0] ?? '';
  const childSegment = segments[1] ?? '';

  const groups = useMemo(() => buildAdminGroups(homeRoute), [homeRoute]);
  const totalModules = useMemo(
    () => groups.reduce((acc, g) => acc + g.items.length, 0),
    [groups]
  );

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (i) =>
            i.label.toLowerCase().includes(q) ||
            i.subtitle.toLowerCase().includes(q) ||
            g.title.toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, search]);

  const isItemActive = (item: SidebarModule): boolean => {
    if (item.key === 'dashboard') {
      return rootGroup !== '(shared)' && rootGroup !== '(auth)' && Boolean(rootGroup);
    }
    return rootGroup === '(shared)' && childSegment === item.key;
  };

  const topPad = Platform.OS === 'web' ? 16 : Math.max(insets.top, 12) + 8;
  const bottomPad = Platform.OS === 'web' ? 16 : Math.max(insets.bottom, 12) + 8;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => handleClose()}
    >
      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end' }}>
        {/* Backdrop */}
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            opacity: fadeAnim,
          }}
        >
          <Pressable style={{ flex: 1 }} onPress={() => handleClose()} />
        </Animated.View>

        {/* Right Sidebar Panel */}
        <Animated.View
          style={{
            width: drawerWidth,
            height: '100%',
            backgroundColor: '#F4F9FF',
            transform: [{ translateX: slideAnim }],
            shadowColor: '#002776',
            shadowOpacity: 0.22,
            shadowRadius: 20,
            shadowOffset: { width: -6, height: 0 },
            elevation: 16,
          }}
        >
          {/* Branded Navy Header */}
          <View
            style={{
              backgroundColor: '#002776',
              paddingTop: topPad,
              paddingBottom: 14,
              paddingHorizontal: 16,
            }}
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-2">
                <View className="flex-row items-center">
                  <Text className="text-lg font-extrabold text-white">Vidya</Text>
                  <Text className="text-lg font-extrabold text-[#FBA60B]">Grid</Text>
                  <View className="ml-2 rounded-full bg-white/15 px-2 py-0.5">
                    <Text className="text-[10px] font-bold text-white">
                      {totalModules} Modules
                    </Text>
                  </View>
                </View>
                <Text className="mt-0.5 text-[11px] font-medium text-indigo-100" numberOfLines={1}>
                  {profile?.full_name ?? 'Admin'} ·{' '}
                  {activeRole === 'super_admin' ? 'Super Admin' : 'School Admin'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => handleClose()}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close modules menu"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: 'rgba(255,255,255,0.16)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            {/* Quick Search */}
            <View className="mt-3 flex-row items-center rounded-xl bg-white px-3">
              <Search size={15} color="#64748B" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search any school module..."
                placeholderTextColor="#94A3B8"
                className="ml-2 min-h-[38px] flex-1 text-xs text-slate-900"
              />
              {search ? (
                <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                  <X size={14} color="#64748B" />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {/* Scrollable Module List */}
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingHorizontal: 12,
              paddingTop: 12,
              paddingBottom: bottomPad,
            }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {filteredGroups.length === 0 ? (
              <View className="items-center py-10">
                <Text className="text-sm font-bold text-slate-700">No module found</Text>
                <Text className="mt-1 text-xs text-slate-500">
                  Try another search keyword.
                </Text>
              </View>
            ) : (
              filteredGroups.map((group) => (
                <View key={group.title} className="mb-3.5">
                  <Text className="mb-1.5 px-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    {group.title}
                  </Text>
                  <View className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    {group.items.map((item, idx) => {
                      const active = isItemActive(item);
                      return (
                        <TouchableOpacity
                          key={item.key}
                          activeOpacity={0.75}
                          onPress={() => {
                            if (active) {
                              handleClose();
                            } else {
                              handleClose(() => router.navigate(item.route as never));
                            }
                          }}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingVertical: 10,
                            paddingHorizontal: 11,
                            backgroundColor: active ? '#EFF4FF' : '#FFFFFF',
                            borderLeftWidth: active ? 3 : 0,
                            borderLeftColor: '#002776',
                            borderBottomWidth: idx < group.items.length - 1 ? 1 : 0,
                            borderBottomColor: '#F1F5F9',
                          }}
                        >
                          <View
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 10,
                              backgroundColor: `${item.color}14`,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            {item.icon(item.color)}
                          </View>
                          <View className="ml-2.5 flex-1 pr-1">
                            <Text
                              className={`text-[13px] font-bold ${
                                active ? 'text-[#002776]' : 'text-slate-900'
                              }`}
                              numberOfLines={1}
                            >
                              {item.label}
                            </Text>
                            <Text className="text-[10.5px] text-slate-500" numberOfLines={1}>
                              {item.subtitle}
                            </Text>
                          </View>
                          <ChevronRight size={15} color={active ? '#002776' : '#94A3B8'} />
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}
