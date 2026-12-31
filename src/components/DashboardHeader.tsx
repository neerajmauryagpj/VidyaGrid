import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, ChevronDown, Globe, LogOut, ShieldCheck } from 'lucide-react-native';
import { ROLE_ACCENT_COLORS, ROLE_HOME_ROUTES, ROLE_LABELS, type AppRole } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { getInitials } from '@/utils/format';
import { getAvatarPublicUrl } from '@/utils/avatar';
import { ConfirmDialog } from './ui';

export function DashboardHeader({ subtitle }: { subtitle?: string }) {
  const { profile, roles, activeRole, setActiveRole, signOut, locale, setLocale } = useAuth();
  const queryClient = useQueryClient();
  const [roleModalVisible, setRoleModalVisible] = useState(false);
  const [signOutVisible, setSignOutVisible] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const accent = activeRole ? ROLE_ACCENT_COLORS[activeRole] : '#002776';
  const avatarUrl = !avatarFailed ? getAvatarPublicUrl(profile?.avatar_path) : null;

  useEffect(() => {
    setAvatarFailed(false);
  }, [profile?.avatar_path]);

  const handleSelectRole = (role: AppRole) => {
    setActiveRole(role);
    setRoleModalVisible(false);
    router.replace(ROLE_HOME_ROUTES[role] as never);
  };

  return (
    <View className="mb-5 flex-row items-center justify-between">
      <View className="flex-1 flex-row items-center pr-2">
        <TouchableOpacity
          onPress={() => router.navigate('/(shared)/profile' as never)}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="Open Profile"
          className="mr-3 h-11 w-11 items-center justify-center overflow-hidden rounded-2xl"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.22)',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.35)',
          }}
        >
          {avatarUrl ? (
            <Image
              source={{ uri: avatarUrl }}
              resizeMode="cover"
              style={{ width: '100%', height: '100%' }}
              onError={() => setAvatarFailed(true)}
            />
          ) : (
            <Text className="text-sm font-bold text-white">{getInitials(profile?.full_name)}</Text>
          )}
        </TouchableOpacity>
        <View className="flex-1">
          <TouchableOpacity
            onPress={() => router.navigate('/(shared)/profile' as never)}
            activeOpacity={0.82}
          >
            <Text className="text-base font-extrabold text-white" numberOfLines={1}>
              {profile?.full_name ?? 'VidyaGrid User'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => roles.length > 1 && setRoleModalVisible(true)}
            disabled={roles.length <= 1}
            className="mt-0.5 flex-row items-center"
          >
            <Text className="text-xs font-semibold" style={{ color: 'rgba(255, 255, 255, 0.88)' }}>
              {subtitle ?? (activeRole ? ROLE_LABELS[activeRole] : 'Member')}
            </Text>
            {roles.length > 1 ? (
              <ChevronDown size={14} color="rgba(255, 255, 255, 0.9)" style={{ marginLeft: 3 }} />
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

      <View className="flex-row items-center gap-2">
        <TouchableOpacity
          onPress={() => setLocale(locale === 'en' ? 'hi' : 'en')}
          accessibilityLabel="Switch Language"
          className="h-10 flex-row items-center rounded-xl px-2.5"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.18)',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.28)',
          }}
        >
          <Globe size={15} color="#FFFFFF" />
          <Text className="ml-1 text-xs font-bold text-white">{locale.toUpperCase()}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => router.push('/(shared)/notifications' as never)}
          accessibilityLabel="Notifications"
          className="h-10 w-10 items-center justify-center rounded-xl"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.18)',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.28)',
          }}
        >
          <Bell size={18} color="#FFFFFF" />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setSignOutVisible(true)}
          accessibilityLabel="Sign Out"
          className="h-10 w-10 items-center justify-center rounded-xl"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.18)',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.28)',
          }}
        >
          <LogOut size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <Modal
        visible={roleModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRoleModalVisible(false)}
      >
        <Pressable
          className="flex-1 items-center justify-center bg-slate-900/50 p-6"
          onPress={() => setRoleModalVisible(false)}
        >
          <Pressable className="w-full max-w-sm rounded-2xl bg-white p-5" onPress={() => {}}>
            <Text className="text-base font-bold text-slate-900">Switch Active Role</Text>
            <Text className="mt-1 text-xs text-slate-500">
              Your account is assigned multiple authorized roles.
            </Text>
            <View className="mt-4 gap-2">
              {roles.map((r) => {
                const selected = r === activeRole;
                return (
                  <TouchableOpacity
                    key={r}
                    onPress={() => handleSelectRole(r)}
                    className={`flex-row items-center justify-between rounded-xl border p-3.5 ${
                      selected ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <View className="flex-row items-center">
                      <ShieldCheck size={18} color={ROLE_ACCENT_COLORS[r]} />
                      <Text className="ml-2.5 text-sm font-semibold text-slate-900">
                        {ROLE_LABELS[r]}
                      </Text>
                    </View>
                    {selected ? (
                      <Text className="text-xs font-bold text-indigo-700">Active</Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmDialog
        visible={signOutVisible}
        title="Sign out of VidyaGrid?"
        message="You will need to sign in again to access school records."
        confirmLabel="Sign Out"
        destructive
        onConfirm={async () => {
          setSignOutVisible(false);
          queryClient.clear();
          await signOut();
          router.replace('/(auth)/login' as never);
        }}
        onCancel={() => setSignOutVisible(false)}
      />
    </View>
  );
}
