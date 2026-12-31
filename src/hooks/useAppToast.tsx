import React, { useCallback, useMemo } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react-native';
import { Toast, useToast } from 'heroui-native';
import { getErrorMessage, isNetworkError, NETWORK_ERROR_MESSAGE } from '@/utils/format';

export type AppToastKind = 'success' | 'error' | 'warning' | 'info';

const TOAST_STYLES: Record<
  AppToastKind,
  {
    bg: string;
    border: string;
    title: string;
    text: string;
    iconColor: string;
    defaultTitle: string;
    defaultDuration: number;
  }
> = {
  success: {
    bg: '#ECFDF5',
    border: '#6EE7B7',
    title: '#065F46',
    text: '#047857',
    iconColor: '#059669',
    defaultTitle: 'Success',
    defaultDuration: 3200,
  },
  error: {
    bg: '#FEF2F2',
    border: '#FCA5A5',
    title: '#991B1B',
    text: '#B91C1C',
    iconColor: '#DC2626',
    defaultTitle: 'Error',
    defaultDuration: 4500,
  },
  warning: {
    bg: '#FFFBEB',
    border: '#FCD34D',
    title: '#92400E',
    text: '#B45309',
    iconColor: '#D97706',
    defaultTitle: 'Notice',
    defaultDuration: 4000,
  },
  info: {
    bg: '#EEF2FF',
    border: '#A5B4FC',
    title: '#312E81',
    text: '#3730A3',
    iconColor: '#4338CA',
    defaultTitle: 'Info',
    defaultDuration: 3200,
  },
};

function ToastIcon({ kind, color }: { kind: AppToastKind; color: string }) {
  const size = 18;
  switch (kind) {
    case 'success':
      return <CheckCircle2 size={size} color={color} />;
    case 'error':
      return <AlertCircle size={size} color={color} />;
    case 'warning':
      return <TriangleAlert size={size} color={color} />;
    case 'info':
    default:
      return <Info size={size} color={color} />;
  }
}

export function useAppToast() {
  const { toast } = useToast();

  const show = useCallback(
    (kind: AppToastKind, message: string, title?: string, duration?: number) => {
      const offline = kind === 'error' && isNetworkError(message);
      const displayMessage = kind === 'error' ? (offline ? NETWORK_ERROR_MESSAGE : getErrorMessage(message)) : message;
      const displayTitle = title ?? (offline ? 'No Internet Connection' : TOAST_STYLES[kind].defaultTitle);
      const cfg = TOAST_STYLES[kind];
      toast.show({
        duration: duration ?? cfg.defaultDuration,
        component: (props) => (
          <Toast
            id={props.id}
            index={props.index}
            total={props.total}
            heights={props.heights}
            maxVisibleToasts={props.maxVisibleToasts}
            show={props.show}
            hide={props.hide}
            placement="top"
            isSwipeable
            background={null}
            style={{
              backgroundColor: cfg.bg,
              borderColor: cfg.border,
              borderWidth: 1,
              borderRadius: 16,
              paddingVertical: 12,
              paddingHorizontal: 14,
              shadowColor: '#0F172A',
              shadowOpacity: 0.08,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 4 },
              elevation: 4,
            }}
          >
            <View className="flex-row items-start">
              <View className="mr-2.5 mt-0.5">
                <ToastIcon kind={kind} color={cfg.iconColor} />
              </View>
              <View className="flex-1 pr-2">
                <Text style={{ color: cfg.title, fontSize: 13, fontWeight: '700' }}>
                  {displayTitle}
                </Text>
                <Text
                  style={{ color: cfg.text, fontSize: 12, marginTop: 2, lineHeight: 16 }}
                  numberOfLines={4}
                >
                  {displayMessage}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => props.hide(props.id)}
                hitSlop={10}
                accessibilityLabel="Dismiss notification"
                style={{ padding: 2 }}
              >
                <X size={16} color={cfg.iconColor} />
              </TouchableOpacity>
            </View>
          </Toast>
        ),
      });
    },
    [toast]
  );

  return useMemo(
    () => ({
      success: (message: string, title?: string) => show('success', message, title),
      error: (message: string, title?: string) => show('error', message, title),
      warning: (message: string, title?: string) => show('warning', message, title),
      info: (message: string, title?: string) => show('info', message, title),
      show,
      hide: toast.hide,
    }),
    [show, toast.hide]
  );
}
