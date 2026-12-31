import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Pencil, Plus, Trash2 } from 'lucide-react-native';
import {
  Alert as HeroAlert,
  Button as HeroButton,
  Card as HeroCard,
  CloseButton,
  Separator,
  Spinner,
} from 'heroui-native';
import { getErrorMessage } from '@/utils/format';

/**
 * Consistent top header bar for every ERP module (backed by HeroUI Card + Button):
 * title + subtitle/count on the left, primary Create button on the top-right.
 */
export function ModuleTopBar({
  title,
  subtitle,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  hideAction = false,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  hideAction?: boolean;
}) {
  return (
    <HeroCard className="mb-3 flex-row flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-surface p-3">
      <View className="min-w-[130px] flex-1 pr-1.5">
        <Text className="text-[15px] font-extrabold text-slate-900" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-[11px] text-slate-500" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      <View className="flex-row items-center gap-1.5">
        {secondaryActionLabel && onSecondaryAction ? (
          <HeroButton
            onPress={onSecondaryAction}
            variant="secondary"
            feedbackVariant="scale"
            size="sm"
            className="rounded-lg border border-slate-300 bg-white px-2.5"
            style={{ height: 32, minHeight: 32, paddingVertical: 0 }}
          >
            <Plus size={13} color="#334155" />
            <HeroButton.Label className="ml-1 text-[11px] font-bold text-slate-700">
              {secondaryActionLabel}
            </HeroButton.Label>
          </HeroButton>
        ) : null}

        {!hideAction && actionLabel && onAction ? (
          <HeroButton
            onPress={onAction}
            variant="primary"
            feedbackVariant="scale"
            size="sm"
            accessibilityLabel={actionLabel}
            className="rounded-lg px-2.5"
            style={{ height: 32, minHeight: 32, paddingVertical: 0 }}
          >
            <Plus size={14} color="#FFFFFF" />
            <HeroButton.Label className="ml-1 text-[11px] font-bold text-white">
              {actionLabel}
            </HeroButton.Label>
          </HeroButton>
        ) : null}
      </View>
    </HeroCard>
  );
}

/**
 * Reusable slide-up Bottom Drawer sheet for create, edit, and detail workflows.
 * Styled with HeroUI Native CloseButton, Alert, and Separator.
 */
export function BottomDrawer({
  visible,
  title,
  subtitle,
  onClose,
  children,
  footer,
  error,
  maxHeightPct = '88%',
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  error?: string | null;
  maxHeightPct?: `${number}%`;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}
      >
        {/* Backdrop sibling (never wraps ScrollView, so pan gestures never freeze) */}
        <Pressable
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(15, 23, 42, 0.5)' }]}
        />

        {/* Sheet container as plain View (zero responder hijacking) */}
        <View
          className="w-full max-w-xl rounded-t-3xl bg-white"
          style={{
            maxHeight: maxHeightPct,
            width: '100%',
            overflow: 'hidden',
          }}
        >
          {/* Drag Handle */}
          <View className="items-center pb-1 pt-2.5">
            <View className="h-1.5 w-11 rounded-full bg-slate-300" />
          </View>

          {/* Drawer Header */}
          <View className="flex-row items-center justify-between px-5 pb-3 pt-1">
            <View className="flex-1 pr-3">
              <Text className="text-lg font-extrabold text-slate-900" numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text className="mt-0.5 text-xs text-slate-500" numberOfLines={2}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <CloseButton feedbackVariant="scale" onPress={onClose} accessibilityLabel="Close drawer" />
          </View>

          <Separator />

          {/* Optional Error Banner (HeroUI Alert) */}
          {error ? (
            <View className="mx-5 mt-3">
              <HeroAlert status="danger" className="rounded-xl border border-red-200 bg-red-50">
                <HeroAlert.Indicator />
                <HeroAlert.Content>
                  <HeroAlert.Description className="text-xs font-semibold text-red-700">
                    {getErrorMessage(error)}
                  </HeroAlert.Description>
                </HeroAlert.Content>
              </HeroAlert>
            </View>
          ) : null}

          {/* Scrollable Body */}
          <ScrollView
            style={{ flexShrink: 1 }}
            nestedScrollEnabled
            bounces={Platform.OS === 'ios'}
            showsVerticalScrollIndicator
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 14,
              paddingBottom: footer ? 16 : 28,
            }}
          >
            {children}
          </ScrollView>

          {/* Optional Sticky Footer */}
          {footer ? (
            <SafeAreaView edges={['bottom']} className="bg-white" style={{ flexShrink: 0 }}>
              <Separator />
              <View className="px-5 pb-3.5 pt-2.5">{footer}</View>
            </SafeAreaView>
          ) : (
            <SafeAreaView edges={['bottom']} style={{ flexShrink: 0 }} />
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Consistent Edit + Delete action buttons (backed by HeroUI Native Button).
 */
export function RowActions({
  onEdit,
  onDelete,
  editLabel = 'Edit',
  deleteDisabled = false,
  compact = false,
}: {
  onEdit?: () => void;
  onDelete?: () => void;
  editLabel?: string;
  deleteDisabled?: boolean;
  compact?: boolean;
}) {
  if (!onEdit && !onDelete) return null;
  return (
    <View className={compact ? 'flex-row items-center gap-1' : 'flex-row items-center gap-1.5'}>
      {onEdit ? (
        <HeroButton
          onPress={onEdit}
          variant="secondary"
          feedbackVariant="scale"
          size="sm"
          isIconOnly={compact}
          accessibilityLabel={editLabel}
          className={compact ? 'rounded-md border border-indigo-200 bg-indigo-50' : 'rounded-lg border border-indigo-200 bg-indigo-50 px-2'}
          style={
            compact
              ? { width: 28, height: 28, minWidth: 28, minHeight: 28, paddingHorizontal: 0, paddingVertical: 0 }
              : { height: 30, minHeight: 30, paddingVertical: 0 }
          }
        >
          <Pencil size={compact ? 12 : 12} color="#4338CA" />
          {!compact ? (
            <HeroButton.Label className="ml-1 text-[11px] font-bold text-indigo-700">
              {editLabel}
            </HeroButton.Label>
          ) : null}
        </HeroButton>
      ) : null}

      {onDelete && !deleteDisabled ? (
        <HeroButton
          onPress={onDelete}
          variant="danger-soft"
          feedbackVariant="scale"
          size="sm"
          isIconOnly={compact}
          accessibilityLabel="Delete"
          className={compact ? 'rounded-md border border-red-200' : 'rounded-lg border border-red-200 px-2'}
          style={
            compact
              ? { width: 28, height: 28, minWidth: 28, minHeight: 28, paddingHorizontal: 0, paddingVertical: 0 }
              : { height: 30, minHeight: 30, paddingVertical: 0 }
          }
        >
          <Trash2 size={compact ? 12 : 12} color="#DC2626" />
          {!compact ? (
            <HeroButton.Label className="ml-1 text-[11px] font-bold text-red-700">
              Delete
            </HeroButton.Label>
          ) : null}
        </HeroButton>
      ) : null}
    </View>
  );
}

/**
 * Reusable pagination footer (backed by HeroUI Native Button + Spinner).
 */
export function LoadMoreBar({
  shown,
  total,
  hasMore,
  loading = false,
  onLoadMore,
  label = 'records',
}: {
  shown: number;
  total?: number;
  hasMore: boolean;
  loading?: boolean;
  onLoadMore: () => void;
  label?: string;
}) {
  if (shown === 0) return null;
  return (
    <View className="mt-2 items-center pb-4 pt-1">
      <Text className="mb-2.5 text-xs text-slate-500">
        Showing <Text className="font-bold text-slate-800">{shown}</Text>
        {typeof total === 'number' ? (
          <>
            {' '}of <Text className="font-bold text-slate-800">{total}</Text>
          </>
        ) : null}{' '}
        {label}
      </Text>
      {hasMore ? (
        <HeroButton
          onPress={onLoadMore}
          isDisabled={loading}
          variant="secondary"
          feedbackVariant="scale"
          size="sm"
          className="min-h-[42px] min-w-[180px] rounded-xl border border-indigo-200 bg-indigo-50 px-5"
        >
          {loading ? (
            <Spinner size="sm" color="#4338CA" />
          ) : (
            <HeroButton.Label className="text-xs font-bold text-indigo-700">
              Load More
            </HeroButton.Label>
          )}
        </HeroButton>
      ) : (
        <Text className="text-[11px] font-medium text-slate-400">All {label} loaded</Text>
      )}
    </View>
  );
}
