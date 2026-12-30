import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { GraduationCap } from 'lucide-react-native';
import { useAuth } from '@/providers/AuthProvider';
import { THEME_COLORS } from '@/constants';

export default function IndexScreen() {
  const { session, isLoading, isAccessLoading, homeRoute, roles } = useAuth();

  if (isLoading || isAccessLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-slate-50">
        <View className="mb-4 h-16 w-16 items-center justify-center rounded-3xl bg-indigo-700 shadow-md">
          <GraduationCap size={32} color="#FFFFFF" />
        </View>
        <Text className="text-xl font-bold text-slate-900">VidyaGrid</Text>
        <Text className="mt-1 text-xs text-slate-500">Loading your school workspace...</Text>
        <ActivityIndicator size="small" color={THEME_COLORS.primary} style={{ marginTop: 20 }} />
      </View>
    );
  }

  if (!session) {
    return <Redirect href={'/(auth)/login' as never} />;
  }

  if (!roles.length) {
    return <Redirect href={'/(auth)/login?reason=no_role' as never} />;
  }

  return <Redirect href={homeRoute as never} />;
}
