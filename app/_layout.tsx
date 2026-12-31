import React, { useEffect } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { HeroUINativeProvider } from 'heroui-native';
import { Uniwind } from 'uniwind';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryProvider } from '@/providers/QueryProvider';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { NotificationProvider } from '@/providers/NotificationProvider';
import { FloatingBottomTabs } from '@/components/FloatingBottomTabs';
import { AppSplashScreen } from '@/components/AppSplashScreen';
import '../global.css';

SplashScreen.preventAutoHideAsync().catch(() => {
  // Safe fallback on web or if called when splash is unavailable.
});

function AppShell() {
  const { isLoading, isAccessLoading } = useAuth();

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: '#F4F9FF' }}>
      <View style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: 'fade',
            animationDuration: 180,
            freezeOnBlur: false,
            contentStyle: { backgroundColor: '#F4F9FF' },
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(admin)" />
          <Stack.Screen name="(principal)" />
          <Stack.Screen name="(accountant)" />
          <Stack.Screen name="(teacher)" />
          <Stack.Screen name="(receptionist)" />
          <Stack.Screen name="(parent)" />
          <Stack.Screen name="(student)" />
          <Stack.Screen name="(librarian)" />
          <Stack.Screen name="(shared)" />
        </Stack>
      </View>
      <FloatingBottomTabs />
      <AppSplashScreen isReady={!isLoading && !isAccessLoading} />
    </View>
  );
}

export default function RootLayout() {
  useEffect(() => {
    try {
      Uniwind.setTheme('light');
    } catch {
      // Safe fallback when static rendering on server
    }
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <HeroUINativeProvider
        config={{
          toast: {
            maxVisibleToasts: 3,
            maxToasts: 3,
            defaultProps: {
              placement: 'top',
              isSwipeable: true,
            },
          },
        }}
      >
        <SafeAreaProvider>
          <QueryProvider>
            <AuthProvider>
              <NotificationProvider>
                <StatusBar style="dark" />
                <AppShell />
              </NotificationProvider>
            </AuthProvider>
          </QueryProvider>
        </SafeAreaProvider>
      </HeroUINativeProvider>
    </GestureHandlerRootView>
  );
}
