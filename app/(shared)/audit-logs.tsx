import React from 'react';
import { Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { reportsService } from '@/services/api';
import { formatDate, getErrorMessage, titleCaseStatus } from '@/utils/format';
import { Badge, Card, EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';

export default function AuditLogsScreen() {
  const q = useQuery({ queryKey: ['audit-logs'], queryFn: () => reportsService.getAuditLogs() });
  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={getErrorMessage(q.error)} onRetry={() => void q.refetch()} /> : (q.data ?? []).length === 0 ? (
        <EmptyState title="No audit logs yet" description="Sensitive financial, academic, and security events are logged immutably." />
      ) : (
        (q.data ?? []).map((log) => (
          <Card key={log.id} className="mb-2.5">
            <View className="flex-row items-start justify-between">
              <Text className="flex-1 pr-2 text-sm font-bold text-slate-900">{titleCaseStatus(log.action.replace('.', ' '))}</Text>
              <Badge label={log.entity} tone="brand" />
            </View>
            <Text className="mt-1 text-xs text-slate-500">
              By {log.profiles?.full_name ?? 'System'} · {formatDate(log.created_at)}
            </Text>
          </Card>
        ))
      )}
    </Screen>
  );
}
