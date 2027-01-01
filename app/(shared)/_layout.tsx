import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useAuth } from '@/providers/AuthProvider';
import { THEME_COLORS } from '@/constants';
import { ModuleHeader, SHARED_HEADER_META } from '@/components/ModuleHeader';

export default function SharedModulesLayout() {
  const { session, isLoading, homeRoute } = useAuth();

  useEffect(() => {
    if (!isLoading && !session) {
      router.replace('/(auth)/login' as never);
    }
  }, [isLoading, session]);

  return (
    <View style={{ flex: 1, backgroundColor: '#F4F9FF' }}>
      <Stack
        screenOptions={{
          headerShown: true,
          contentStyle: { backgroundColor: '#F4F9FF' },
          header: ({ route, options }) => {
            const meta = SHARED_HEADER_META[route.name];
            return (
              <ModuleHeader
                title={meta?.title ?? options.title ?? route.name}
                subtitle={meta?.subtitle}
                icon={meta?.icon ?? 'graduation'}
                hideSettings={meta?.hideSettings}
                onBack={() => {
                  if (router.canGoBack()) {
                    router.back();
                  } else {
                    router.navigate(homeRoute as never);
                  }
                }}
              />
            );
          },
        }}
      >
        <Stack.Screen name="academics" />
        <Stack.Screen name="school-settings" />
        <Stack.Screen name="admissions" />
        <Stack.Screen name="students" />
        <Stack.Screen name="staff" />
        <Stack.Screen name="attendance" />
        <Stack.Screen name="my-attendance" />
        <Stack.Screen name="my-leaves" />
        <Stack.Screen name="timetable" />
        <Stack.Screen name="fees" />
        <Stack.Screen name="exams" />
        <Stack.Screen name="homework" />
        <Stack.Screen name="library" />
        <Stack.Screen name="transport" />
        <Stack.Screen name="notices" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="reports" />
        <Stack.Screen name="inventory" />
        <Stack.Screen name="certificates" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="users" />
        <Stack.Screen name="audit-logs" />
      </Stack>
      {isLoading ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC' }]}>
          <ActivityIndicator size="large" color={THEME_COLORS.primary} />
          <Text className="mt-3 text-xs text-slate-500">Loading VidyaGrid workspace...</Text>
        </View>
      ) : null}
    </View>
  );
}
