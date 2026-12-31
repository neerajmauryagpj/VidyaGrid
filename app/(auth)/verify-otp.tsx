import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft } from 'lucide-react-native';
import { otpVerifySchema } from '@/schemas';
import { authService } from '@/services/api';
import { useAuth } from '@/providers/AuthProvider';
import { getErrorMessage } from '@/utils/format';
import { Button, Card, FormField, Screen } from '@/components/ui';
import { useAppToast } from '@/hooks/useAppToast';

type OtpForm = z.infer<typeof otpVerifySchema>;

export default function VerifyOtpScreen() {
  const appToast = useAppToast();
  const params = useLocalSearchParams<{ email?: string }>();
  const { refreshAccess } = useAuth();
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [sent, setSent] = useState(Boolean(params.email));

  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<OtpForm>({
    resolver: zodResolver(otpVerifySchema),
    defaultValues: { email: params.email ?? '', token: '' },
  });

  const sendCode = async () => {
    const email = getValues('email').trim();
    if (!email) {
      appToast.warning('Enter your registered email address first.', 'Email Required');
      return;
    }
    setSending(true);
    try {
      await authService.sendEmailOtp(email);
      setSent(true);
      appToast.success('Check your inbox for the 6-digit verification code.', 'Code Sent');
    } catch (err) {
      appToast.error(getErrorMessage(err), 'Failed to Send OTP');
    } finally {
      setSending(false);
    }
  };

  const onVerify = async (values: OtpForm) => {
    setVerifying(true);
    try {
      await authService.verifyEmailOtp(values.email, values.token);
      await refreshAccess();
      router.replace('/' as never);
    } catch (err) {
      appToast.error(getErrorMessage(err), 'Verification Failed');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Screen headerGradient gradientColor="#002776" className="bg-[#F4F9FF]">
      <TouchableOpacity
        onPress={() => router.back()}
        activeOpacity={0.8}
        accessibilityLabel="Back to Sign In"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          marginBottom: 20,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 999,
          backgroundColor: 'rgba(255, 255, 255, 0.2)',
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.3)',
        }}
      >
        <ArrowLeft size={16} color="#FFFFFF" />
        <Text className="ml-1.5 text-xs font-bold text-white">Back to Sign In</Text>
      </TouchableOpacity>
      <View className="mb-4 px-1">
        <Text className="text-2xl font-extrabold text-white">Email OTP Login</Text>
        <Text style={{ color: 'rgba(255, 255, 255, 0.85)' }} className="mt-1 text-xs">
          {sent
            ? 'Enter the 6-digit code sent to your email address.'
            : 'We will email a one-time 6-digit sign-in code to your account.'}
        </Text>
      </View>
      <Card className="rounded-3xl border border-slate-200/90 bg-white p-5">

        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormField
              label="Registered Email"
              placeholder="name@vidyagrid.school"
              keyboardType="email-address"
              autoCapitalize="none"
              onBlur={onBlur}
              onChangeText={onChange}
              value={value}
              error={errors.email?.message}
            />
          )}
        />

        {sent ? (
          <>
            <Controller
              control={control}
              name="token"
              render={({ field: { onChange, onBlur, value } }) => (
                <FormField
                  label="6-Digit OTP Code"
                  placeholder="123456"
                  keyboardType="number-pad"
                  maxLength={6}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  value={value}
                  error={errors.token?.message}
                />
              )}
            />
            <Button
              label="Verify & Sign In"
              onPress={handleSubmit(onVerify)}
              loading={verifying}
              className="mb-3"
            />
          </>
        ) : null}

        <Button
          label={sent ? 'Resend OTP Code' : 'Send OTP Code'}
          variant={sent ? 'secondary' : 'primary'}
          onPress={sendCode}
          loading={sending}
        />
      </Card>
    </Screen>
  );
}
