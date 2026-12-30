import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabase';
import { authService } from '@/services/api';
import { useAuth } from './AuthProvider';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!profile?.id) return;

    // Register push token on native devices
    if (Platform.OS !== 'web') {
      (async () => {
        try {
          const { status: existing } = await Notifications.getPermissionsAsync();
          let finalStatus = existing;
          if (existing !== 'granted') {
            const req = await Notifications.requestPermissionsAsync();
            finalStatus = req.status;
          }
          if (finalStatus !== 'granted') return;
          const tokenResp = await Notifications.getExpoPushTokenAsync();
          if (tokenResp.data) {
            await authService.registerPushToken(
              profile.id,
              tokenResp.data,
              Platform.OS === 'ios' ? 'ios' : 'android'
            );
          }
        } catch (err) {
          console.warn('[VidyaGrid] Push registration skipped:', err);
        }
      })();
    }

    // Selective Realtime subscriptions (§11)
    const channel = supabase
      .channel(`vg-user-${profile.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['notifications'] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['announcements'] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'homework' },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['homework'] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payments' },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['payments'] });
          void queryClient.invalidateQueries({ queryKey: ['invoices'] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile?.id, queryClient]);

  return <>{children}</>;
}
