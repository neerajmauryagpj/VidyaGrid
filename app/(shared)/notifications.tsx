import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { communicationService } from '@/services/api';
import { formatDate, getErrorMessage } from '@/utils/format';
import { Badge, Card, EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';

export default function NotificationsScreen() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => communicationService.getNotifications() });

  const readMut = useMutation({
    mutationFn: (id: string) => communicationService.markRead(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState message={getErrorMessage(q.error)} onRetry={() => void q.refetch()} /> : (q.data ?? []).length === 0 ? (
        <EmptyState title="All caught up!" description="In-app notifications are persisted here with real-time updates." />
      ) : (
        (q.data ?? []).map((n) => (
          <TouchableOpacity key={n.id} activeOpacity={0.8} onPress={() => !n.is_read && readMut.mutate(n.id)}>
            <Card className={`mb-3 ${n.is_read ? '' : 'border-indigo-300 bg-indigo-50/40'}`}>
              <View className="flex-row items-start justify-between">
                <Text className="flex-1 pr-2 text-sm font-bold text-slate-900">{n.title}</Text>
                {!n.is_read ? <Badge label="New" tone="brand" /> : null}
              </View>
              <Text className="mt-1 text-xs text-slate-600">{n.body}</Text>
              <Text className="mt-2 text-[11px] text-slate-400">{formatDate(n.created_at)}</Text>
            </Card>
          </TouchableOpacity>
        ))
      )}
    </Screen>
  );
}
