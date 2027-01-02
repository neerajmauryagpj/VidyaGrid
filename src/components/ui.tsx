import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type TextInputProps,
  type ViewProps,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSegments } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Inbox, RefreshCw, WifiOff } from 'lucide-react-native';
import {
  Alert as HeroAlert,
  Button as HeroButton,
  Card as HeroCard,
  Chip as HeroChip,
  Description,
  Dialog,
  FieldError,
  Input,
  Label,
  PressableFeedback,
  Spinner,
  TextField,
  type ChipColor,
} from 'heroui-native';
import { THEME_COLORS } from '@/constants';
import { getErrorMessage, isNetworkError, NETWORK_ERROR_MESSAGE } from '@/utils/format';
import type { TrendPoint } from '@/types/database';

// -----------------------------------------------------------------------------
// Screen Wrapper
// -----------------------------------------------------------------------------
export function Screen({
  children,
  scroll = true,
  className = '',
  edges = ['top', 'bottom', 'left', 'right'],
  headerGradient = false,
  gradientColor = THEME_COLORS.primary,
  stickyHeader,
  onRefresh,
  enableRefresh = true,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  className?: string;
  edges?: Array<'top' | 'bottom' | 'left' | 'right'>;
  headerGradient?: boolean;
  gradientColor?: string;
  stickyHeader?: React.ReactNode;
  onRefresh?: () => Promise<unknown> | void;
  enableRefresh?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const segments = useSegments() as string[];
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const { height: winHeight } = useWindowDimensions();
  const isAuthPath = !segments[0] || segments[0] === '(auth)';

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (onRefresh) {
        await onRefresh();
      } else {
        await queryClient.refetchQueries({ type: 'active' });
      }
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh, queryClient]);
  const effectiveEdges = edges.filter((e) => {
    if (headerGradient && e === 'top') return false;
    if (!isAuthPath && e === 'bottom') return false;
    return true;
  });
  const topPad = headerGradient
    ? Platform.OS === 'web'
      ? 16
      : Math.max(insets.top, 12) + 8
    : 16;
  const gradientHeight = Math.max(Math.round(winHeight * 0.5), 340);

  return (
    <SafeAreaView
      edges={effectiveEdges}
      style={{ flex: 1, minHeight: 0 }}
      className={`flex-1 bg-background ${className}`}
    >
      {headerGradient ? (
        <>
          <StatusBar style="light" />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: gradientHeight,
            }}
          >
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="vgDashboardHeaderGrad" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor={gradientColor} stopOpacity="1" />
                  <Stop offset="42%" stopColor={gradientColor} stopOpacity="0.5" />
                  <Stop offset="76%" stopColor={gradientColor} stopOpacity="0.14" />
                  <Stop offset="100%" stopColor={gradientColor} stopOpacity="0" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#vgDashboardHeaderGrad)" />
            </Svg>
          </View>
        </>
      ) : null}

      {stickyHeader ? (
        <View
          style={{
            paddingHorizontal: 16,
            paddingTop: topPad,
            zIndex: 10,
          }}
        >
          {stickyHeader}
        </View>
      ) : null}

      {scroll ? (
        <ScrollView
          style={{ flex: 1, minHeight: 0 }}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: stickyHeader ? 4 : topPad,
            paddingBottom: isAuthPath ? 40 : 96,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={
            enableRefresh && !isAuthPath ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void handleRefresh()}
                colors={[THEME_COLORS.primary]}
                tintColor={THEME_COLORS.primary}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      ) : (
        <View
          style={{
            flex: 1,
            paddingHorizontal: 16,
            paddingTop: stickyHeader ? 4 : topPad,
            paddingBottom: 16,
          }}
        >
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

// -----------------------------------------------------------------------------
// Card (backed by HeroUI Native Card)
// -----------------------------------------------------------------------------
const CARD_ELEVATION = {
  shadowColor: '#002776',
  shadowOpacity: 0.05,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
} as const;

export function Card({
  children,
  className = '',
  style,
  ...props
}: ViewProps & { children: React.ReactNode; className?: string }) {
  return (
    <HeroCard
      className={`rounded-2xl border border-slate-200/75 bg-surface p-3.5 ${className}`}
      style={[CARD_ELEVATION, style]}
      {...props}
    >
      {children}
    </HeroCard>
  );
}

// -----------------------------------------------------------------------------
// Button (backed by HeroUI Native Button + Spinner)
// -----------------------------------------------------------------------------
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  className = '',
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  className?: string;
}) {
  const heroVariant =
    variant === 'danger'
      ? 'danger'
      : variant === 'secondary' || variant === 'ghost'
        ? 'secondary'
        : 'primary';
  const variantClass =
    variant === 'secondary'
      ? 'border border-slate-300 bg-white'
      : variant === 'ghost'
        ? 'border border-transparent bg-transparent'
        : '';
  const textClass =
    variant === 'secondary'
      ? 'text-slate-800'
      : variant === 'ghost'
        ? 'text-indigo-700'
        : '';
  const isDisabled = disabled || loading;
  const isSmall = size === 'sm';

  return (
    <HeroButton
      onPress={onPress}
      isDisabled={isDisabled}
      variant={heroVariant}
      size={isSmall ? 'sm' : 'md'}
      feedbackVariant="scale"
      accessibilityLabel={label}
      style={isSmall ? { minHeight: 36, height: 36, paddingVertical: 0 } : undefined}
      className={`${isSmall ? 'rounded-xl px-3' : 'min-h-[46px] rounded-xl px-4'} ${variantClass} ${className}`}
    >
      {loading ? (
        <Spinner
          size="sm"
          color={variant === 'secondary' || variant === 'ghost' ? THEME_COLORS.primary : '#FFFFFF'}
        />
      ) : (
        <>
          {icon ? <View className="mr-1.5">{icon}</View> : null}
          <HeroButton.Label className={`${isSmall ? 'text-xs' : 'text-sm'} font-semibold ${textClass}`}>{label}</HeroButton.Label>
        </>
      )}
    </HeroButton>
  );
}

// -----------------------------------------------------------------------------
// Form Field (backed by HeroUI Native TextField + Label + Input + FieldError)
// -----------------------------------------------------------------------------
export function FormField({
  label,
  error,
  hint,
  style,
  ...props
}: TextInputProps & {
  label: string;
  error?: string;
  hint?: string;
}) {
  return (
    <TextField isInvalid={Boolean(error)} isDisabled={props.editable === false} className="mb-3">
      <Label className="mb-1">
        <Label.Text className="text-xs font-semibold text-slate-600">{label}</Label.Text>
      </Label>
      <Input
        isInvalid={Boolean(error)}
        variant="primary"
        placeholderTextColor="#94A3B8"
        accessibilityLabel={label}
        className={`rounded-xl bg-white px-3 text-xs text-slate-900 ${error ? 'border-red-500' : 'border-slate-300'
          }`}
        style={[
          {
            minHeight: props.multiline ? 76 : 40,
            paddingVertical: 7,
            paddingHorizontal: 12,
            borderRadius: 12,
            borderWidth: 1,
            borderStyle: 'solid',
            borderColor: error ? '#EF4444' : '#CBD5E1',
            backgroundColor: props.editable === false ? '#F1F5F9' : '#FFFFFF',
            fontSize: 12,
            color: '#0F172A',
            shadowOpacity: 0,
            elevation: 0,
          },
          style,
        ]}
        {...props}
      />
      {error ? (
        <FieldError className="mt-1 text-[11px]">{error}</FieldError>
      ) : hint ? (
        <Description className="mt-1 text-[11px] text-slate-500">{hint}</Description>
      ) : null}
    </TextField>
  );
}

// -----------------------------------------------------------------------------
// Status Badge (backed by HeroUI Native Chip)
// -----------------------------------------------------------------------------
export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const colorMap: Record<BadgeTone, ChipColor> = {
    neutral: 'default',
    success: 'success',
    warning: 'warning',
    danger: 'danger',
    info: 'accent',
    brand: 'accent',
  };
  return (
    <HeroChip variant="soft" size="sm" color={colorMap[tone]} className="self-start">
      <HeroChip.Label className="text-[11px] font-semibold">{label}</HeroChip.Label>
    </HeroChip>
  );
}

export function statusTone(status: string | null | undefined): BadgeTone {
  switch ((status ?? '').toLowerCase()) {
    case 'present':
    case 'paid':
    case 'approved':
    case 'completed':
    case 'enrolled':
    case 'published':
    case 'active':
    case 'synced':
    case 'pass':
    case 'returned':
      return 'success';
    case 'late':
    case 'half_day':
    case 'partially_paid':
    case 'pending':
    case 'under_review':
    case 'draft':
    case 'contacted':
    case 'review':
      return 'warning';
    case 'absent':
    case 'overdue':
    case 'rejected':
    case 'failed':
    case 'refunded':
    case 'withdrawn':
    case 'fail':
    case 'conflict':
    case 'urgent':
      return 'danger';
    case 'leave':
    case 'promoted':
    case 'scheduled':
    case 'issued':
    case 'high':
      return 'info';
    default:
      return 'neutral';
  }
}

// -----------------------------------------------------------------------------
// Section Header
// -----------------------------------------------------------------------------
export function SectionHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <View className="mb-2.5 mt-2.5 flex-row items-center justify-between">
      <View className="flex-1 flex-row items-center pr-2">
        <View
          style={{
            width: 3.5,
            height: 16,
            borderRadius: 2,
            backgroundColor: THEME_COLORS.primary,
            marginRight: 8,
          }}
        />
        <View className="min-w-0 flex-1">
          <Text className="text-[14px] font-extrabold tracking-tight text-slate-900" numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text className="text-[11px] font-medium text-slate-500" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {right}
    </View>
  );
}

// -----------------------------------------------------------------------------
// KPI Stat Card (backed by HeroUI Native Card + PressableFeedback)
// -----------------------------------------------------------------------------
export function StatCard({
  label,
  value,
  hint,
  icon,
  accentColor = THEME_COLORS.primary,
  onPress,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  accentColor?: string;
  onPress?: () => void;
}) {
  const inner = (
    <HeroCard
      className="rounded-2xl border border-slate-200/75 bg-surface p-3.5"
      style={[CARD_ELEVATION, { minHeight: 96, justifyContent: 'space-between' }]}
    >
      <View className="flex-row items-start justify-between gap-2">
        <Text
          className="flex-1 text-[11px] font-semibold leading-[14px] text-slate-500"
          numberOfLines={2}
        >
          {label}
        </Text>
        {icon ? (
          <View
            className="h-8 w-8 items-center justify-center rounded-xl"
            style={{
              backgroundColor: `${accentColor}14`,
              borderWidth: 1,
              borderColor: `${accentColor}22`,
            }}
          >
            {icon}
          </View>
        ) : null}
      </View>
      <View className="mt-2">
        <Text className="text-[22px] font-extrabold tracking-tight text-slate-900" numberOfLines={1}>
          {value}
        </Text>
        {hint ? (
          <Text
            className="mt-0.5 text-[10.5px] font-semibold"
            style={{ color: onPress ? accentColor : '#64748B' }}
            numberOfLines={1}
          >
            {hint}
          </Text>
        ) : null}
      </View>
    </HeroCard>
  );

  if (onPress) {
    return (
      <PressableFeedback onPress={onPress} className="mb-2.5 w-[48.5%] rounded-2xl">
        {inner}
      </PressableFeedback>
    );
  }
  return <View className="mb-2.5 w-[48.5%]">{inner}</View>;
}

// -----------------------------------------------------------------------------
// Mini Bar Chart (zero heavy native chart deps, crisp mobile layout)
// -----------------------------------------------------------------------------
export function MiniBarChart({
  data,
  color = THEME_COLORS.primary,
  formatValue,
}: {
  data: TrendPoint[];
  color?: string;
  formatValue?: (v: number) => string;
}) {
  if (!data.length) {
    return <Text className="py-4 text-center text-xs text-slate-400">No trend data yet</Text>;
  }
  const max = Math.max(...data.map((d) => Number(d.value) || 0), 1);
  return (
    <View className="mt-2 flex-row items-end justify-between gap-2 pt-2" style={{ height: 120 }}>
      {data.map((point, idx) => {
        const val = Number(point.value) || 0;
        const pct = Math.max((val / max) * 100, val > 0 ? 8 : 3);
        return (
          <View key={`${point.label}-${idx}`} className="flex-1 items-center">
            <Text className="mb-1 text-[10px] font-medium text-slate-500" numberOfLines={1}>
              {formatValue ? formatValue(val) : Math.round(val)}
            </Text>
            <View className="h-[72px] w-full justify-end overflow-hidden rounded-t-lg bg-slate-100">
              <View
                className="w-full rounded-t-lg"
                style={{ height: `${pct}%`, backgroundColor: color }}
              />
            </View>
            <Text className="mt-1.5 text-[10px] font-semibold text-slate-600" numberOfLines={1}>
              {point.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

// -----------------------------------------------------------------------------
// Loading / Empty / Error States (backed by HeroUI Native Spinner, Card, Alert)
// -----------------------------------------------------------------------------
export function LoadingState({ message = 'Loading...' }: { message?: string }) {
  return (
    <View className="items-center justify-center py-12">
      <Spinner size="lg" color={THEME_COLORS.primary} />
      <Text className="mt-3 text-sm text-slate-500">{message}</Text>
    </View>
  );
}

export function EmptyState({
  title = 'No records found',
  description = 'Items will appear here once added.',
  actionLabel,
  onAction,
}: {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <HeroCard variant="secondary" className="items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10">
      <Inbox size={32} color="#94A3B8" />
      <Text className="mt-3 text-base font-semibold text-slate-800">{title}</Text>
      <Text className="mt-1 text-center text-xs text-slate-500">{description}</Text>
      {actionLabel && onAction ? (
        <View className="mt-4">
          <Button label={actionLabel} onPress={onAction} variant="secondary" />
        </View>
      ) : null}
    </HeroCard>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const offline = isNetworkError(message);
  const displayMessage = offline ? NETWORK_ERROR_MESSAGE : getErrorMessage(message);

  return (
    <View className="gap-3">
      <HeroAlert
        status={offline ? 'warning' : 'danger'}
        className={`rounded-2xl border ${offline ? 'border-amber-200 bg-amber-50' : 'border-red-200 bg-red-50'}`}
      >
        {offline ? (
          <View className="mt-0.5 mr-2">
            <WifiOff size={18} color="#B45309" />
          </View>
        ) : (
          <HeroAlert.Indicator />
        )}
        <HeroAlert.Content>
          <HeroAlert.Title className={`text-sm font-semibold ${offline ? 'text-amber-900' : 'text-red-800'}`}>
            {offline ? 'No Internet Connection' : 'Unable to load data'}
          </HeroAlert.Title>
          <HeroAlert.Description className={`text-xs ${offline ? 'text-amber-800' : 'text-red-700'}`}>
            {displayMessage}
          </HeroAlert.Description>
        </HeroAlert.Content>
      </HeroAlert>
      {onRetry ? (
        <View className="items-center">
          <Button
            label="Retry"
            size="sm"
            onPress={onRetry}
            variant="secondary"
            icon={<RefreshCw size={14} color={THEME_COLORS.text} />}
          />
        </View>
      ) : null}
    </View>
  );
}

// -----------------------------------------------------------------------------
// Confirm Dialog (backed by HeroUI Native Dialog)
// -----------------------------------------------------------------------------
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      isOpen={visible}
      onOpenChange={(open) => {
        if (!open && !loading) onCancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay />
        <Dialog.Content className="mx-5 rounded-3xl bg-white p-5">
          <Dialog.Title className="text-lg font-bold text-slate-900">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-slate-600">
            {message}
          </Dialog.Description>
          <View className="mt-5 flex-row justify-end gap-3">
            <Button label={cancelLabel} onPress={onCancel} variant="secondary" disabled={loading} />
            <Button
              label={confirmLabel}
              onPress={onConfirm}
              variant={destructive ? 'danger' : 'primary'}
              loading={loading}
            />
          </View>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}

// -----------------------------------------------------------------------------
// Quick Action Grid Tile (backed by HeroUI Native Card + TouchableOpacity)
// -----------------------------------------------------------------------------
export function ModuleTile({
  label,
  subtitle,
  icon,
  onPress,
  color = THEME_COLORS.primary,
}: {
  label: string;
  subtitle?: string;
  icon: React.ReactNode;
  onPress: () => void;
  color?: string;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.78} className="mb-2.5 w-[48.5%]">
      <HeroCard
        className="flex-row items-center rounded-2xl border border-slate-200/75 bg-surface px-3 py-3"
        style={[CARD_ELEVATION, { minHeight: 62 }]}
      >
        <View
          className="h-9 w-9 items-center justify-center rounded-xl"
          style={{
            backgroundColor: `${color}14`,
            borderWidth: 1,
            borderColor: `${color}22`,
          }}
        >
          {icon}
        </View>
        <View className="ml-2.5 min-w-0 flex-1">
          <Text className="text-[12.5px] font-bold tracking-tight text-slate-900" numberOfLines={1}>
            {label}
          </Text>
          {subtitle ? (
            <Text className="mt-0.5 text-[10.5px] font-medium text-slate-500" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </HeroCard>
    </TouchableOpacity>
  );
}

// -----------------------------------------------------------------------------
// AppSwitch (Modern animated pill toggle replacing inconsistent native Switch)
// -----------------------------------------------------------------------------
export function AppSwitch({
  value,
  onValueChange,
  disabled = false,
  activeColor = THEME_COLORS.primary,
  size = 'md',
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  activeColor?: string;
  size?: 'sm' | 'md';
  accessibilityLabel?: string;
}) {
  const anim = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: value ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [value, anim]);

  const dims =
    size === 'sm'
      ? { width: 40, height: 24, thumb: 18, pad: 3 }
      : { width: 48, height: 28, thumb: 22, pad: 3 };
  const maxTranslate = dims.width - dims.thumb - dims.pad * 2;

  const trackBg = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ['#E2E8F0', activeColor],
  });
  const trackBorder = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ['#CBD5E1', activeColor],
  });
  const thumbX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, maxTranslate],
  });

  return (
    <Pressable
      onPress={() => {
        if (!disabled) onValueChange(!value);
      }}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <Animated.View
        style={{
          width: dims.width,
          height: dims.height,
          borderRadius: dims.height / 2,
          padding: dims.pad,
          backgroundColor: trackBg,
          borderWidth: 1,
          borderColor: trackBorder,
          justifyContent: 'center',
        }}
      >
        <Animated.View
          style={{
            width: dims.thumb,
            height: dims.thumb,
            borderRadius: dims.thumb / 2,
            backgroundColor: '#FFFFFF',
            transform: [{ translateX: thumbX }],
            shadowColor: '#0F172A',
            shadowOpacity: 0.18,
            shadowRadius: 3,
            shadowOffset: { width: 0, height: 1.5 },
            elevation: 2,
          }}
        />
      </Animated.View>
    </Pressable>
  );
}
