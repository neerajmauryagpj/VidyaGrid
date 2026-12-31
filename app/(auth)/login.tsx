import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Mail, ShieldCheck } from 'lucide-react-native';
import { z } from 'zod';
import { loginSchema } from '@/schemas';
import { authService } from '@/services/api';
import { useAuth } from '@/providers/AuthProvider';
import { getErrorMessage } from '@/utils/format';
import { Button, Card, FormField, Screen } from '@/components/ui';
import { useAppToast } from '@/hooks/useAppToast';

const APP_LOGO = require('../../assets/images/app_icon.png');

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginScreen() {
  const appToast = useAppToast();
  const params = useLocalSearchParams<{ reason?: string }>();
  const { refreshAccess } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(
    params.reason === 'no_role'
      ? 'Your account is authenticated but has no role assigned yet. Contact your School Admin.'
      : null
  );

  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginForm) => {
    setAuthError(null);
    setSubmitting(true);
    try {
      await authService.signInWithPassword(values.email, values.password);
      await refreshAccess();
      router.replace('/' as never);
    } catch (err) {
      setAuthError(getErrorMessage(err, 'Invalid email or password.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpNavigate = async () => {
    const email = getValues('email').trim();
    if (!email) {
      router.push('/(auth)/verify-otp' as never);
      return;
    }
    try {
      setSubmitting(true);
      await authService.sendEmailOtp(email);
      router.push({ pathname: '/(auth)/verify-otp', params: { email } } as never);
    } catch (err) {
      appToast.error(getErrorMessage(err), 'OTP Error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen headerGradient gradientColor="#002776" className="bg-[#F4F9FF]">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'center', paddingTop: 28, paddingBottom: 16 }}
      >
        {/* Brand Header on Logo Navy Gradient */}
        <View className="mb-7 items-center">
          <View
            style={{
              width: 86,
              height: 86,
              borderRadius: 24,
              backgroundColor: '#FFFFFF',
              padding: 4,
              borderWidth: 2,
              borderColor: 'rgba(251, 166, 11, 0.45)',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
              shadowColor: '#00174F',
              shadowOpacity: 0.22,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 6 },
              elevation: 8,
            }}
          >
            <Image
              source={APP_LOGO}
              resizeMode="contain"
              style={{ width: '100%', height: '100%', borderRadius: 20 }}
              accessibilityLabel="VidyaGrid school logo"
            />
          </View>
          <Text className="text-3xl font-extrabold tracking-tight text-white">
            Vidya<Text style={{ color: '#FBA60B' }}>Grid</Text>
          </Text>
          <Text
            style={{ color: 'rgba(255, 255, 255, 0.92)' }}
            className="mt-1 text-xs font-medium tracking-wider"
          >
            Smart School Management Portal
          </Text>
        </View>

        {/* Sign-in Card */}
        <Card className="rounded-3xl border border-slate-200/90 bg-white p-5">
          <Text className="mb-1 text-lg font-extrabold text-slate-900">
            Sign in to your account
          </Text>
          <Text className="mb-4 text-xs text-slate-500">
            Use your school-issued email and password or request a one-time code.
          </Text>

          {authError ? (
            <View className="mb-3.5 rounded-xl border border-red-200 bg-red-50 p-3">
              <Text className="text-xs font-semibold text-red-700">{authError}</Text>
            </View>
          ) : null}

          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <FormField
                label="Email Address"
                placeholder="name@vidyagrid.school"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                onBlur={onBlur}
                onChangeText={onChange}
                value={value}
                error={errors.email?.message}
              />
            )}
          />

          <View className="relative">
            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <FormField
                  label="Password"
                  placeholder="Enter your password"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  onBlur={onBlur}
                  onChangeText={onChange}
                  value={value}
                  error={errors.password?.message}
                  style={{ paddingRight: 42 }}
                />
              )}
            />
            <TouchableOpacity
              onPress={() => setShowPassword((v) => !v)}
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              hitSlop={8}
              style={{
                position: 'absolute',
                right: 12,
                top: 29,
                height: 28,
                width: 28,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {showPassword ? (
                <EyeOff size={16} color="#64748B" />
              ) : (
                <Eye size={16} color="#64748B" />
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={() => router.push('/(auth)/forgot-password' as never)}
            className="mb-4 self-end"
          >
            <Text style={{ color: '#002776' }} className="text-xs font-semibold">
              Forgot password?
            </Text>
          </TouchableOpacity>

          <Button
            label="Sign In"
            onPress={handleSubmit(onSubmit)}
            loading={submitting}
            className="mb-3 bg-[#002776]"
          />

          <Button
            label="Sign in with Email OTP"
            variant="secondary"
            onPress={handleOtpNavigate}
            disabled={submitting}
            icon={<Mail size={15} color="#334155" />}
          />
        </Card>

        <View className="mt-6 flex-row items-center justify-center">
          <ShieldCheck size={14} color="#002776" />
          <Text className="ml-1.5 text-[11px] font-medium text-slate-600">
            Secure School Portal
          </Text>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
