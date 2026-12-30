import React from 'react';
import { Text, View } from 'react-native';
import { ShieldAlert } from 'lucide-react-native';
import { useAuth } from '@/providers/AuthProvider';
import type { PermissionCode } from '@/constants';

export function PermissionGate({
  permission,
  children,
  fallback = null,
}: {
  permission: PermissionCode | string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const { hasPermission } = useAuth();
  if (!hasPermission(permission)) return <>{fallback}</>;
  return <>{children}</>;
}

export function UnauthorizedNotice({ message }: { message?: string }) {
  return (
    <View className="m-4 items-center rounded-2xl border border-amber-200 bg-amber-50 p-6">
      <ShieldAlert size={30} color="#B45309" />
      <Text className="mt-2 text-base font-bold text-amber-900">Access Restricted</Text>
      <Text className="mt-1 text-center text-xs text-amber-800">
        {message ?? 'Your current role does not have permission to view this section.'}
      </Text>
    </View>
  );
}
