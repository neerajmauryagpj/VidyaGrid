import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft } from 'lucide-react-native';
import { forgotPasswordSchema } from '@/schemas';
import { authService } from '@/services/api';
import { getErrorMessage } from '@/utils/format';
import { Button, Card, FormField, Screen } from '@/components/ui';
import { useAppToast } from '@/hooks/useAppToast';

type ResetForm = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordScreen() {
  const appToast = useAppToast();
  const [submitting, setSubmitting] = useState(false);
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetForm>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values: ResetForm) => {
    setSubmitting(true);
    try {
      await authService.resetPassword(values.email);
      appToast.success('If this account exists, a password reset link has been emailed.', 'Reset Link Sent');
      router.back();
    } catch (err) {
      appToast.error(getErrorMessage(err), 'Unable to Send Reset Link');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen headerGradient>
      <TouchableOpacity
        onPress={() => router.back()}
        activeOpacity={0.8}
        accessibilityLabel="Back"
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
        <Text className="ml-1.5 text-xs font-bold text-white">Back</Text>
      </TouchableOpacity>
      <View className="mb-4 px-1">
        <Text className="text-2xl font-extrabold text-white">Reset Password</Text>
        <Text style={{ color: 'rgba(255, 255, 255, 0.85)' }} className="mt-1 text-xs">
          Enter your school email address to receive a password recovery link.
        </Text>
      </View>
      <Card className="rounded-3xl border border-slate-200/90 bg-white p-5">
        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormField
              label="Email Address"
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
        <Button label="Send Recovery Link" onPress={handleSubmit(onSubmit)} loading={submitting} />
      </Card>
    </Screen>
  );
}
