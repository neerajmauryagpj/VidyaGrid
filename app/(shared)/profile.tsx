import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Building2,
  ChevronRight,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  Pencil,
  Phone,
  Shield,
  ShieldCheck,
} from 'lucide-react-native';
import { supabase } from '@/services/supabase';
import { schoolService } from '@/services/api';
import { PERMISSIONS, ROLE_ACCENT_COLORS, ROLE_LABELS } from '@/constants';
import type { SupportedLocale } from '@/utils/i18n';
import { useAuth } from '@/providers/AuthProvider';
import { useAppToast } from '@/hooks/useAppToast';
import { formatDate, getErrorMessage } from '@/utils/format';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  FormField,
  Screen,
} from '@/components/ui';
import { BottomDrawer } from '@/components/BottomDrawer';
import { PersonAvatar } from '@/components/PersonSelectField';

export default function ProfileScreen() {
  const {
    profile,
    roles,
    activeRole,
    locale,
    setLocale,
    refreshAccess,
    hasPermission,
    signOut,
  } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();

  // Edit profile drawer
  const [editOpen, setEditOpen] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editLocale, setEditLocale] = useState<SupportedLocale>('en');

  // Change password drawer
  const [pwOpen, setPwOpen] = useState(false);
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  // Sign out dialog
  const [signOutOpen, setSignOutOpen] = useState(false);

  const schoolQ = useQuery({
    queryKey: ['school-profile'],
    queryFn: () => schoolService.getSchool(),
    staleTime: 60_000,
  });

  const openEdit = () => {
    setEditErr(null);
    setEditName(profile?.full_name ?? '');
    setEditPhone(profile?.phone ?? '');
    setEditLocale(locale);
    setEditOpen(true);
  };

  const openPassword = () => {
    setPwErr(null);
    setNewPassword('');
    setConfirmPassword('');
    setShowPw(false);
    setPwOpen(true);
  };

  const saveProfileMut = useMutation({
    mutationFn: async () => {
      if (!profile?.id) throw new Error('Profile not loaded.');
      if (editName.trim().length < 2) throw new Error('Full name must be at least 2 characters.');
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: editName.trim(),
          phone: editPhone.trim() || null,
          preferred_locale: editLocale,
        })
        .eq('id', profile.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      setLocale(editLocale);
      await refreshAccess();
      setEditOpen(false);
      appToast.success('Profile updated successfully.');
    },
    onError: (e) => setEditErr(getErrorMessage(e)),
  });

  const changePasswordMut = useMutation({
    mutationFn: async () => {
      if (newPassword.length < 8) {
        throw new Error('Password must be at least 8 characters.');
      }
      if (newPassword !== confirmPassword) {
        throw new Error('Passwords do not match.');
      }
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
    },
    onSuccess: () => {
      setPwOpen(false);
      setNewPassword('');
      setConfirmPassword('');
      appToast.success('Password changed successfully.');
    },
    onError: (e) => setPwErr(getErrorMessage(e)),
  });

  const handleToggleLocale = async () => {
    const next: SupportedLocale = locale === 'en' ? 'hi' : 'en';
    setLocale(next);
    if (profile?.id) {
      await supabase
        .from('profiles')
        .update({ preferred_locale: next })
        .eq('id', profile.id);
    }
    appToast.info(next === 'hi' ? 'Language switched to Hindi (HI).' : 'Language switched to English (EN).');
  };

  const roleAccent = activeRole ? ROLE_ACCENT_COLORS[activeRole] : '#4338CA';
  const school = schoolQ.data;
  const schoolLocation = school ? [school.city, school.state].filter(Boolean).join(', ') : '';

  const canManageUsers = hasPermission(PERMISSIONS.USERS_MANAGE);
  const canManageSettings = hasPermission(PERMISSIONS.SETTINGS_MANAGE);
  const canViewAudit =
    hasPermission(PERMISSIONS.USERS_MANAGE) ||
    activeRole === 'super_admin' ||
    activeRole === 'school_admin' ||
    activeRole === 'principal';

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {/* Hero Identity Card */}
      <Card className="mb-3 items-center px-5 py-6">
        <PersonAvatar name={profile?.full_name ?? 'User'} size={72} />
        <Text className="mt-3 text-lg font-extrabold text-slate-900" numberOfLines={1}>
          {profile?.full_name ?? 'VidyaGrid User'}
        </Text>
        <Text className="mt-0.5 text-xs text-slate-500" numberOfLines={1}>
          {profile?.email ?? '—'}
        </Text>
        <View className="mt-2.5 flex-row flex-wrap items-center justify-center gap-2">
          <View
            style={{ backgroundColor: `${roleAccent}18`, borderColor: `${roleAccent}44` }}
            className="flex-row items-center rounded-full border px-3 py-1"
          >
            <ShieldCheck size={12} color={roleAccent} />
            <Text style={{ color: roleAccent }} className="ml-1 text-[11px] font-bold">
              {activeRole ? ROLE_LABELS[activeRole] : 'Member'}
            </Text>
          </View>
          <Badge
            label={profile?.is_active !== false ? 'Active' : 'Disabled'}
            tone={profile?.is_active !== false ? 'success' : 'danger'}
          />
        </View>
        <View className="mt-4 w-full">
          <Button
            label="Edit Profile"
            variant="secondary"
            icon={<Pencil size={15} color="#334155" />}
            onPress={openEdit}
          />
        </View>
      </Card>

      {/* Account Information */}
      <Card className="mb-3">
        <Text className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
          Account Details
        </Text>

        {[
          {
            icon: <Mail size={15} color="#4338CA" />,
            label: 'Email Address',
            value: profile?.email ?? '—',
          },
          {
            icon: <Phone size={15} color="#0D9488" />,
            label: 'Phone Number',
            value: profile?.phone || 'Not added',
          },
          {
            icon: <Shield size={15} color="#7C3AED" />,
            label: 'Assigned Role',
            value: roles.length > 0 ? roles.map((r) => ROLE_LABELS[r]).join(', ') : 'Member',
          },
          {
            icon: <Building2 size={15} color="#D97706" />,
            label: 'School',
            value: school
              ? schoolLocation
                ? `${school.name} · ${schoolLocation}`
                : school.name
              : '—',
          },
        ].map((row, idx, arr) => (
          <View
            key={row.label}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingVertical: 11,
              borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
              borderBottomColor: '#F1F5F9',
            }}
          >
            <View className="h-8 w-8 items-center justify-center rounded-lg bg-slate-100">
              {row.icon}
            </View>
            <View style={{ flex: 1, minWidth: 0, marginLeft: 12 }}>
              <Text className="text-[10px] font-semibold uppercase text-slate-400">
                {row.label}
              </Text>
              <Text className="mt-0.5 text-xs font-bold text-slate-800" numberOfLines={1}>
                {row.value}
              </Text>
            </View>
          </View>
        ))}

        {profile?.created_at ? (
          <Text className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-400">
            Account created on {formatDate(profile.created_at)}
          </Text>
        ) : null}
      </Card>

      {/* Security & Preferences */}
      <Card className="mb-3">
        <Text className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
          Security & Preferences
        </Text>

        <TouchableOpacity
          onPress={openPassword}
          className="flex-row items-center justify-between border-b border-slate-100 py-3"
        >
          <View className="flex-row items-center">
            <View className="h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
              <KeyRound size={15} color="#4338CA" />
            </View>
            <View className="ml-3">
              <Text className="text-xs font-bold text-slate-900">Change Password</Text>
              <Text className="text-[10px] text-slate-500">Update your login password</Text>
            </View>
          </View>
          <ChevronRight size={16} color="#94A3B8" />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => void handleToggleLocale()}
          className="flex-row items-center justify-between border-b border-slate-100 py-3"
        >
          <View className="flex-row items-center">
            <View className="h-8 w-8 items-center justify-center rounded-lg bg-emerald-50">
              <Globe size={15} color="#059669" />
            </View>
            <View className="ml-3">
              <Text className="text-xs font-bold text-slate-900">Language</Text>
              <Text className="text-[10px] text-slate-500">
                {locale === 'hi' ? 'Hindi (हिन्दी)' : 'English (EN)'}
              </Text>
            </View>
          </View>
          <Badge label={locale.toUpperCase()} tone="brand" />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => router.navigate('/(shared)/notifications' as never)}
          className="flex-row items-center justify-between py-3"
        >
          <View className="flex-row items-center">
            <View className="h-8 w-8 items-center justify-center rounded-lg bg-amber-50">
              <Bell size={15} color="#B45309" />
            </View>
            <View className="ml-3">
              <Text className="text-xs font-bold text-slate-900">Notifications</Text>
              <Text className="text-[10px] text-slate-500">View alerts & updates</Text>
            </View>
          </View>
          <ChevronRight size={16} color="#94A3B8" />
        </TouchableOpacity>
      </Card>

      {/* Admin Shortcuts (permission-gated) */}
      {canManageUsers || canManageSettings || canViewAudit ? (
        <Card className="mb-3">
          <Text className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Administration
          </Text>
          {canManageSettings ? (
            <>
              <TouchableOpacity
                onPress={() => router.navigate('/(shared)/academics' as never)}
                className="flex-row items-center justify-between border-b border-slate-100 py-3"
              >
                <Text className="text-xs font-bold text-slate-800">School & Academic Setup</Text>
                <ChevronRight size={16} color="#94A3B8" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.navigate('/(shared)/school-settings' as never)}
                className="flex-row items-center justify-between border-b border-slate-100 py-3"
              >
                <Text className="text-xs font-bold text-slate-800">School Info & Configuration</Text>
                <ChevronRight size={16} color="#94A3B8" />
              </TouchableOpacity>
            </>
          ) : null}
          {canManageUsers ? (
            <TouchableOpacity
              onPress={() => router.navigate('/(shared)/users' as never)}
              className="flex-row items-center justify-between border-b border-slate-100 py-3"
            >
              <Text className="text-xs font-bold text-slate-800">Users & Permissions</Text>
              <ChevronRight size={16} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
          {canViewAudit ? (
            <TouchableOpacity
              onPress={() => router.navigate('/(shared)/audit-logs' as never)}
              className="flex-row items-center justify-between py-3"
            >
              <Text className="text-xs font-bold text-slate-800">Audit Logs</Text>
              <ChevronRight size={16} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </Card>
      ) : null}

      {/* Sign Out Button */}
      <View className="mb-2 mt-1">
        <Button
          label="Sign Out"
          variant="danger"
          icon={<LogOut size={16} color="#FFFFFF" />}
          onPress={() => setSignOutOpen(true)}
        />
      </View>

      {/* Edit Profile Drawer */}
      <BottomDrawer
        visible={editOpen}
        title="Edit Profile"
        subtitle="Update your name, phone number, and language"
        error={editErr}
        onClose={() => setEditOpen(false)}
        footer={
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button label="Cancel" variant="secondary" onPress={() => setEditOpen(false)} />
            </View>
            <View className="flex-1">
              <Button
                label="Save Changes"
                loading={saveProfileMut.isPending}
                onPress={() => saveProfileMut.mutate()}
              />
            </View>
          </View>
        }
      >
        <FormField
          label="Full Name *"
          value={editName}
          onChangeText={setEditName}
          placeholder="Your full name"
        />
        <FormField
          label="Phone Number"
          value={editPhone}
          onChangeText={setEditPhone}
          keyboardType="phone-pad"
          placeholder="+91 9876543210"
        />
        <Text className="mb-1 text-xs font-semibold text-slate-600">Preferred Language</Text>
        <View className="mb-2 flex-row gap-2">
          {([
            { key: 'en', label: 'English (EN)' },
            { key: 'hi', label: 'Hindi (HI)' },
          ] as const).map((item) => {
            const active = editLocale === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                onPress={() => setEditLocale(item.key)}
                className={`flex-1 items-center rounded-xl border py-2.5 ${
                  active ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'
                }`}
              >
                <Text
                  className={`text-xs font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text className="mt-1 text-[10px] text-slate-400">
          To change your login email address, contact your School Admin.
        </Text>
      </BottomDrawer>

      {/* Change Password Drawer */}
      <BottomDrawer
        visible={pwOpen}
        title="Change Password"
        subtitle="Minimum 8 characters required"
        error={pwErr}
        onClose={() => setPwOpen(false)}
        footer={
          <Button
            label="Update Password"
            loading={changePasswordMut.isPending}
            onPress={() => changePasswordMut.mutate()}
          />
        }
      >
        <View>
          <FormField
            label="New Password *"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry={!showPw}
            autoCapitalize="none"
            placeholder="Min 8 characters"
          />
          <FormField
            label="Confirm New Password *"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry={!showPw}
            autoCapitalize="none"
            placeholder="Re-enter password"
          />
          <TouchableOpacity
            onPress={() => setShowPw((v) => !v)}
            className="mb-2 flex-row items-center self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5"
          >
            {showPw ? <EyeOff size={13} color="#475569" /> : <Eye size={13} color="#475569" />}
            <Text className="ml-1.5 text-[11px] font-semibold text-slate-700">
              {showPw ? 'Hide passwords' : 'Show passwords'}
            </Text>
          </TouchableOpacity>
        </View>
      </BottomDrawer>

      {/* Sign Out Confirm */}
      <ConfirmDialog
        visible={signOutOpen}
        title="Sign out of VidyaGrid?"
        message="You will need to sign in again to access school records."
        confirmLabel="Sign Out"
        destructive
        onCancel={() => setSignOutOpen(false)}
        onConfirm={async () => {
          setSignOutOpen(false);
          qc.clear();
          await signOut();
          router.replace('/(auth)/login' as never);
        }}
      />
    </Screen>
  );
}
