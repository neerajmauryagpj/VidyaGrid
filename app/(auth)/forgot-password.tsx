import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Eye, EyeOff, KeyRound, MailCheck, ShieldCheck } from 'lucide-react-native';
import { forgotPasswordSchema, otpVerifySchema, resetPasswordSchema } from '@/schemas';
import { authService } from '@/services/api';
import { useAuth } from '@/providers/AuthProvider';
import { getErrorMessage } from '@/utils/format';
import { Button, Card, FormField, Screen } from '@/components/ui';
import { useAppToast } from '@/hooks/useAppToast';

type Step = 'email' | 'otp' | 'password';
type EmailForm = z.infer<typeof forgotPasswordSchema>;
type OtpForm = z.infer<typeof otpVerifySchema>;
type PasswordForm = z.infer<typeof resetPasswordSchema>;

const RESEND_COOLDOWN_SEC = 30;

const STEP_META: Record<Step, { index: number; title: string; subtitle: (email: string) => string }> = {
  email: {
    index: 1,
    title: 'Reset Password',
    subtitle: () => 'Enter your registered email to receive a 6-digit verification code.',
  },
  otp: {
    index: 2,
    title: 'Verify OTP Code',
    subtitle: (email) => `Enter the 6-digit recovery code sent to ${email}.`,
  },
  password: {
    index: 3,
    title: 'Create New Password',
    subtitle: () => 'Your identity is verified. Choose a strong new password for your account.',
  },
};

export default function ForgotPasswordScreen() {
  const appToast = useAppToast();
  const { signOut } = useAuth();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const emailForm = useForm<EmailForm>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const otpForm = useForm<OtpForm>({
    resolver: zodResolver(otpVerifySchema),
    defaultValues: { email: '', token: '' },
  });

  const passwordForm = useForm<PasswordForm>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const sendOtp = async (targetEmail: string, isResend = false) => {
    setSending(true);
    try {
      await authService.resetPassword(targetEmail);
      setEmail(targetEmail);
      otpForm.setValue('email', targetEmail);
      otpForm.setValue('token', '');
      setCooldown(RESEND_COOLDOWN_SEC);
      setStep('otp');
      appToast.success(
        isResend
          ? 'A new 6-digit recovery code has been sent to your email.'
          : 'Check your email inbox for the 6-digit recovery code.',
        isResend ? 'Code Resent' : 'OTP Sent'
      );
    } catch (err) {
      appToast.error(getErrorMessage(err), 'Unable to Send OTP');
    } finally {
      setSending(false);
    }
  };

  const onSubmitEmail = async (values: EmailForm) => {
    await sendOtp(values.email.trim().toLowerCase());
  };

  const onVerifyOtp = async (values: OtpForm) => {
    setVerifying(true);
    try {
      await authService.verifyRecoveryOtp(values.email.trim().toLowerCase(), values.token.trim());
      setStep('password');
      appToast.success('Code verified. You can now set a new password.', 'OTP Verified');
    } catch (err) {
      appToast.error(getErrorMessage(err), 'Invalid or Expired OTP');
    } finally {
      setVerifying(false);
    }
  };

  const onUpdatePassword = async (values: PasswordForm) => {
    setUpdating(true);
    try {
      await authService.updatePassword(values.password);
      await signOut().catch(() => {});
      appToast.success('Your password has been reset. Please sign in with your new password.', 'Password Updated');
      router.replace('/(auth)/login' as never);
    } catch (err) {
      appToast.error(getErrorMessage(err), 'Unable to Update Password');
    } finally {
      setUpdating(false);
    }
  };

  const handleBack = () => {
    if (step === 'otp') {
      setStep('email');
      return;
    }
    if (step === 'password') {
      setStep('otp');
      return;
    }
    router.back();
  };

  const meta = STEP_META[step];

  return (
    <Screen headerGradient gradientColor="#002776" className="bg-[#F4F9FF]">
      <TouchableOpacity
        onPress={handleBack}
        activeOpacity={0.8}
        accessibilityLabel="Back"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          marginBottom: 16,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: 999,
          backgroundColor: 'rgba(255, 255, 255, 0.2)',
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.3)',
        }}
      >
        <ArrowLeft size={15} color="#FFFFFF" />
        <Text className="ml-1.5 text-xs font-bold text-white">Back</Text>
      </TouchableOpacity>

      <View className="mb-4 px-1">
        <View className="mb-2 flex-row items-center gap-1.5">
          {[1, 2, 3].map((n) => (
            <View
              key={n}
              style={{
                height: 4,
                width: n === meta.index ? 28 : 14,
                borderRadius: 99,
                backgroundColor: n <= meta.index ? '#FFFFFF' : 'rgba(255, 255, 255, 0.35)',
              }}
            />
          ))}
          <Text style={{ color: 'rgba(255, 255, 255, 0.85)' }} className="ml-1 text-[11px] font-semibold">
            Step {meta.index} of 3
          </Text>
        </View>
        <Text className="text-2xl font-extrabold text-white">{meta.title}</Text>
        <Text style={{ color: 'rgba(255, 255, 255, 0.88)' }} className="mt-1 text-xs leading-4">
          {meta.subtitle(email)}
        </Text>
      </View>

      <Card className="rounded-3xl border border-slate-200/90 bg-white p-5">
        {step === 'email' ? (
          <>
            <View className="mb-4 flex-row items-center gap-2.5 rounded-xl bg-indigo-50 px-3 py-2.5">
              <MailCheck size={18} color="#002776" />
              <Text className="flex-1 text-xs text-indigo-800">
                We will send a 6-digit OTP code to verify your identity before resetting your password.
              </Text>
            </View>
            <Controller
              control={emailForm.control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <FormField
                  label="Email Address"
                  placeholder="name@vidyagrid.school"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  onBlur={onBlur}
                  onChangeText={onChange}
                  value={value}
                  error={emailForm.formState.errors.email?.message}
                />
              )}
            />
            <Button
              label="Send OTP Code"
              size="sm"
              onPress={emailForm.handleSubmit(onSubmitEmail)}
              loading={sending}
            />
          </>
        ) : null}

        {step === 'otp' ? (
          <>
            <View className="mb-4 flex-row items-center gap-2.5 rounded-xl bg-indigo-50 px-3 py-2.5">
              <ShieldCheck size={18} color="#002776" />
              <Text className="flex-1 text-xs text-indigo-800">
                Check your spam/junk folder if you do not see the email within a minute.
              </Text>
            </View>
            <Controller
              control={otpForm.control}
              name="token"
              render={({ field: { onChange, onBlur, value } }) => (
                <FormField
                  label="6-Digit OTP Code"
                  placeholder="123456"
                  keyboardType="number-pad"
                  maxLength={6}
                  onBlur={onBlur}
                  onChangeText={(text) => onChange(text.replace(/[^0-9]/g, ''))}
                  value={value}
                  error={otpForm.formState.errors.token?.message}
                />
              )}
            />
            <Button
              label="Verify OTP"
              size="sm"
              onPress={otpForm.handleSubmit(onVerifyOtp)}
              loading={verifying}
              className="mb-2.5"
            />
            <Button
              label={cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP Code'}
              variant="secondary"
              size="sm"
              disabled={cooldown > 0}
              loading={sending}
              onPress={() => void sendOtp(email, true)}
            />
            <TouchableOpacity
              onPress={() => setStep('email')}
              className="mt-3 items-center py-1"
              activeOpacity={0.7}
            >
              <Text className="text-xs font-semibold text-indigo-700">Use a different email</Text>
            </TouchableOpacity>
          </>
        ) : null}

        {step === 'password' ? (
          <>
            <View className="mb-4 flex-row items-center gap-2.5 rounded-xl bg-emerald-50 px-3 py-2.5">
              <KeyRound size={18} color="#059669" />
              <Text className="flex-1 text-xs text-emerald-800">
                Email verified for <Text className="font-bold">{email}</Text>. Set your new password below.
              </Text>
            </View>
            <Controller
              control={passwordForm.control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <View className="relative">
                  <FormField
                    label="New Password"
                    placeholder="At least 6 characters"
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    onBlur={onBlur}
                    onChangeText={onChange}
                    value={value}
                    error={passwordForm.formState.errors.password?.message}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={8}
                    style={{ position: 'absolute', right: 12, top: 31 }}
                  >
                    {showPassword ? <EyeOff size={17} color="#64748B" /> : <Eye size={17} color="#64748B" />}
                  </TouchableOpacity>
                </View>
              )}
            />
            <Controller
              control={passwordForm.control}
              name="confirmPassword"
              render={({ field: { onChange, onBlur, value } }) => (
                <View className="relative">
                  <FormField
                    label="Confirm New Password"
                    placeholder="Re-enter your new password"
                    secureTextEntry={!showConfirm}
                    autoCapitalize="none"
                    onBlur={onBlur}
                    onChangeText={onChange}
                    value={value}
                    error={passwordForm.formState.errors.confirmPassword?.message}
                  />
                  <TouchableOpacity
                    onPress={() => setShowConfirm((v) => !v)}
                    hitSlop={8}
                    style={{ position: 'absolute', right: 12, top: 31 }}
                  >
                    {showConfirm ? <EyeOff size={17} color="#64748B" /> : <Eye size={17} color="#64748B" />}
                  </TouchableOpacity>
                </View>
              )}
            />
            <Button
              label="Update Password"
              size="sm"
              onPress={passwordForm.handleSubmit(onUpdatePassword)}
              loading={updating}
            />
          </>
        ) : null}
      </Card>
    </Screen>
  );
}
