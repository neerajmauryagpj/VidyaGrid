import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useAuth } from '@/providers/AuthProvider';
import { THEME_COLORS } from '@/constants';

/**
 * Keeps <Stack> mounted at all times so Expo Router's LinkingContext
 * is never torn down during auth state transitions or token refreshes.
 */
export function ProtectedStack() {
  const { session, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !session) {
      router.replace('/(auth)/login' as never);
    }
  }, [isLoading, session]);

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F8FAFC' } }} />
      {isLoading ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC' }]}>
          <ActivityIndicator size="large" color={THEME_COLORS.primary} />
          <Text className="mt-3 text-xs text-slate-500">Loading VidyaGrid workspace...</Text>
        </View>
      ) : null}
    </View>
  );
}
