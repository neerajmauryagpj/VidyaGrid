import React from 'react';
import { Text, View } from 'react-native';

export interface DatePickerFieldProps {
  label: string;
  value: string; // YYYY-MM-DD
  onChange: (isoDate: string) => void;
  placeholder?: string;
  error?: string;
  minimumDate?: Date;
  maximumDate?: Date;
  disabled?: boolean;
}

export interface TimePickerFieldProps {
  label: string;
  value: string; // HH:MM
  onChange: (hhmm: string) => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
}

function toIsoDate(d?: Date): string | undefined {
  if (!d) return undefined;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function DatePickerField({
  label,
  value,
  onChange,
  error,
  minimumDate,
  maximumDate,
  disabled = false,
}: DatePickerFieldProps) {
  return (
    <View className="mb-3">
      <Text className="mb-1 text-xs font-semibold text-slate-600">{label}</Text>
      <input
        type="date"
        value={value ?? ''}
        min={toIsoDate(minimumDate)}
        max={toIsoDate(maximumDate)}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: '100%',
          minHeight: 40,
          paddingLeft: 12,
          paddingRight: 12,
          paddingTop: 7,
          paddingBottom: 7,
          borderRadius: 12,
          borderWidth: 1,
          borderStyle: 'solid',
          borderColor: error ? '#EF4444' : '#CBD5E1',
          backgroundColor: disabled ? '#F1F5F9' : '#FFFFFF',
          color: '#0F172A',
          fontSize: 12,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          boxSizing: 'border-box',
          outline: 'none',
          cursor: disabled ? 'not-allowed' : 'pointer',
        }}
      />
      {error ? <Text className="mt-1 text-[11px] text-red-600">{error}</Text> : null}
    </View>
  );
}

export function TimePickerField({
  label,
  value,
  onChange,
  error,
  disabled = false,
}: TimePickerFieldProps) {
  return (
    <View className="mb-3">
      <Text className="mb-1 text-xs font-semibold text-slate-600">{label}</Text>
      <input
        type="time"
        value={value ?? ''}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: '100%',
          minHeight: 40,
          paddingLeft: 12,
          paddingRight: 12,
          paddingTop: 7,
          paddingBottom: 7,
          borderRadius: 12,
          borderWidth: 1,
          borderStyle: 'solid',
          borderColor: error ? '#EF4444' : '#CBD5E1',
          backgroundColor: disabled ? '#F1F5F9' : '#FFFFFF',
          color: '#0F172A',
          fontSize: 12,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          boxSizing: 'border-box',
          outline: 'none',
          cursor: disabled ? 'not-allowed' : 'pointer',
        }}
      />
      {error ? <Text className="mt-1 text-[11px] text-red-600">{error}</Text> : null}
    </View>
  );
}
