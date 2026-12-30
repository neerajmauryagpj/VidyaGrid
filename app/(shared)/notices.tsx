import React, { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Search, Send, X } from 'lucide-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { communicationService, usersService } from '@/services/api';
import { announcementSchema } from '@/schemas';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import type { AnnouncementItem } from '@/types/database';
import { formatDate, getErrorMessage, titleCaseStatus } from '@/utils/format';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, FormField, LoadingState, Screen, statusTone } from '@/components/ui';
import { BottomDrawer, LoadMoreBar, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { useAppToast } from '@/hooks/useAppToast';

type NoticeForm = z.infer<typeof announcementSchema>;
const PRIORITIES: NoticeForm['priority'][] = ['low', 'normal', 'high', 'urgent'];
const SCOPES: NoticeForm['target_scope'][] = ['all', 'role', 'class', 'section'];

export default function NoticesScreen() {
  const { profile, hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.NOTICES_MANAGE);
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | NoticeForm['priority']>('all');
  const [visibleCount, setVisibleCount] = useState(15);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const appToast = useAppToast();
  const setToast = (t: { kind: 'success' | 'error'; text: string } | null) => {
    if (!t) return;
    if (t.kind === 'success') appToast.success(t.text);
    else appToast.error(t.text);
  };
  const [deleteTarget, setDeleteTarget] = useState<AnnouncementItem | null>(null);
  const [pushTarget, setPushTarget] = useState<AnnouncementItem | null>(null);

  const q = useQuery({ queryKey: ['announcements'], queryFn: () => communicationService.getAnnouncements(), staleTime: 0 });
  const pushMut = useMutation({
    mutationFn: async (notice: AnnouncementItem) => {
      const users = await usersService.listUsers();
      const recipientIds = users.filter((u) => u.is_active).map((u) => u.id);
      if (recipientIds.length === 0) throw new Error('No active recipients found.');
      return communicationService.dispatchPush({
        recipient_profile_ids: recipientIds,
        title: notice.title,
        message: notice.body,
        category: 'announcement',
      });
    },
    onSuccess: (res) => {
      setPushTarget(null);
      appToast.success(`Delivered to ${res.persisted} user(s) (${res.push_sent} push sent).`, 'Push Dispatched');
    },
    onError: (e) => {
      setPushTarget(null);
      appToast.error(getErrorMessage(e), 'Push Dispatch Failed');
    },
  });

  const { control, handleSubmit, reset, watch, setValue, formState: { errors } } = useForm<NoticeForm>({
    resolver: zodResolver(announcementSchema),
    defaultValues: { title: '', body: '', priority: 'normal', target_scope: 'all' },
  });

  const priority = watch('priority');
  const scope = watch('target_scope');

  const openCreate = () => {
    setDrawerError(null);
    setEditingId(null);
    reset({ title: '', body: '', priority: 'normal', target_scope: 'all' });
    setDrawerOpen(true);
  };

  const openEdit = (n: AnnouncementItem) => {
    setDrawerError(null);
    setEditingId(n.id);
    reset({
      title: n.title,
      body: n.body,
      priority: n.priority,
      target_scope: (n.target_scope === 'individual' ? 'all' : n.target_scope) as NoticeForm['target_scope'],
    });
    setDrawerOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: (v: NoticeForm) => {
      if (editingId) {
        return communicationService.updateAnnouncement(editingId, v);
      }
      if (!profile?.school_id) throw new Error('School context is still loading. Please try again.');
      return communicationService.createAnnouncement({ ...v, school_id: profile.school_id });
    },
    onSuccess: async () => {
      setDrawerOpen(false);
      await qc.invalidateQueries({ queryKey: ['announcements'] });
      await qc.refetchQueries({ queryKey: ['announcements'], type: 'active' });
      setToast({ kind: 'success', text: editingId ? 'Announcement updated.' : 'Announcement published.' });
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setDrawerError(msg);
      appToast.error(msg);
    },
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) throw new Error('Nothing selected.');
      await communicationService.deleteAnnouncement(deleteTarget.id);
      return deleteTarget;
    },
    onSuccess: async (item) => {
      setDeleteTarget(null);
      await qc.invalidateQueries({ queryKey: ['announcements'] });
      await qc.refetchQueries({ queryKey: ['announcements'], type: 'active' });
      setToast({ kind: 'success', text: `Deleted "${item.title}".` });
    },
    onError: (e) => {
      setDeleteTarget(null);
      setToast({ kind: 'error', text: getErrorMessage(e) });
    },
  });

  const filteredNotices = (q.data ?? []).filter((n) => {
    if (priorityFilter !== 'all' && n.priority !== priorityFilter) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return n.title.toLowerCase().includes(term) || n.body.toLowerCase().includes(term);
  });

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <ModuleTopBar
        title="Notices"
        subtitle={`${filteredNotices.length} announcement(s)`}
        actionLabel="Publish Notice"
        onAction={openCreate}
        hideAction={!canManage}
      />

      <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3.5">
        <Search size={17} color="#94A3B8" />
        <TextInput
          placeholder="Search notices..."
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={(v) => { setSearch(v); setVisibleCount(15); }}
          className="ml-2 min-h-[44px] flex-1 text-sm text-slate-900"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')}>
            <X size={16} color="#94A3B8" />
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4" contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
        {(['all', ...PRIORITIES] as const).map((p) => {
          const active = priorityFilter === p;
          return (
            <TouchableOpacity
              key={p}
              onPress={() => { setPriorityFilter(p); setVisibleCount(15); }}
              className={`rounded-full border px-3 py-1.5 ${active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
            >
              <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                {p === 'all' ? 'All Priorities' : titleCaseStatus(p)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={getErrorMessage(q.error)} onRetry={() => void q.refetch()} />
      ) : filteredNotices.length === 0 ? (
        <EmptyState title="No notices published" actionLabel={canManage ? 'Publish Notice' : undefined} onAction={openCreate} />
      ) : (
        <>
        {filteredNotices.slice(0, visibleCount).map((n) => (
          <Card key={n.id} className="mb-3">
            <View className="flex-row items-start justify-between">
              <Text className="flex-1 pr-2 text-sm font-bold text-slate-900">{n.title}</Text>
              <Badge label={titleCaseStatus(n.priority)} tone={statusTone(n.priority)} />
            </View>
            <Text className="mt-2 text-xs text-slate-600">{n.body}</Text>
            <View className="mt-3 flex-row items-center justify-between border-t border-slate-100 pt-2.5">
              <Text className="text-[11px] text-slate-400">
                Audience: {titleCaseStatus(n.target_scope)} · {formatDate(n.published_at ?? n.created_at)}
              </Text>
              {canManage ? (
                <View className="flex-row items-center gap-1.5">
                  <Button
                    label="Push"
                    variant="secondary"
                    icon={<Send size={12} color="#4338CA" />}
                    onPress={() => setPushTarget(n)}
                    className="min-h-[32px] px-2.5 py-0.5"
                  />
                  <RowActions compact onEdit={() => openEdit(n)} onDelete={() => setDeleteTarget(n)} />
                </View>
              ) : null}
            </View>
          </Card>
        ))}
        <LoadMoreBar shown={Math.min(visibleCount, filteredNotices.length)} total={filteredNotices.length} hasMore={visibleCount < filteredNotices.length} onLoadMore={() => setVisibleCount((c) => c + 15)} label="notices" />
        </>
      )}

      <BottomDrawer
        visible={drawerOpen}
        title={editingId ? 'Edit Announcement' : 'Publish Announcement'}
        subtitle="Broadcast updates to authorized school audiences."
        error={drawerError}
        onClose={() => setDrawerOpen(false)}
        footer={
          <Button
            label={editingId ? 'Save Changes' : 'Publish Announcement'}
            onPress={handleSubmit((v) => saveMut.mutate(v))}
            loading={saveMut.isPending}
          />
        }
      >
        <Controller control={control} name="title" render={({ field }) => <FormField label="Notice Title" value={field.value} onChangeText={field.onChange} error={errors.title?.message} />} />
        <Controller control={control} name="body" render={({ field }) => <FormField label="Message" multiline numberOfLines={4} value={field.value} onChangeText={field.onChange} error={errors.body?.message} />} />

        <Text className="mb-1 text-xs font-semibold text-slate-600">Priority</Text>
        <View className="mb-4 flex-row flex-wrap gap-2">
          {PRIORITIES.map((p) => (
            <TouchableOpacity
              key={p}
              onPress={() => setValue('priority', p)}
              className={`rounded-lg border px-3 py-1.5 ${priority === p ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
            >
              <Text className={`text-xs font-semibold ${priority === p ? 'text-white' : 'text-slate-700'}`}>{titleCaseStatus(p)}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text className="mb-1 text-xs font-semibold text-slate-600">Target Audience</Text>
        <View className="mb-2 flex-row flex-wrap gap-2">
          {SCOPES.map((s) => (
            <TouchableOpacity
              key={s}
              onPress={() => setValue('target_scope', s)}
              className={`rounded-lg border px-3 py-1.5 ${scope === s ? 'border-teal-700 bg-teal-700' : 'border-slate-300 bg-white'}`}
            >
              <Text className={`text-xs font-semibold ${scope === s ? 'text-white' : 'text-slate-700'}`}>{titleCaseStatus(s)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(pushTarget)}
        title="Dispatch Push Notification?"
        message={`Send "${pushTarget?.title ?? 'this notice'}" via in-app & Expo Push to all active school accounts?`}
        confirmLabel="Send Push"
        loading={pushMut.isPending}
        onConfirm={() => pushTarget && pushMut.mutate(pushTarget)}
        onCancel={() => setPushTarget(null)}
      />

      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.title ?? 'notice'}"?`}
        message="This permanently removes the announcement for all users."
        confirmLabel="Delete"
        destructive
        loading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutate()}
        onCancel={() => setDeleteTarget(null)}
      />
    </Screen>
  );
}
