import React, { useState } from 'react';
import { Modal, Platform, Pressable, Text, TouchableOpacity, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Calendar, Clock } from 'lucide-react-native';
import { formatDate, formatTime } from '@/utils/format';

function parseIsoDate(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value?.trim() ?? '');
  if (!m) return new Date();
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseTimeString(value: string): Date {
  const now = new Date();
  const m = /^(\d{1,2}):(\d{2})/.exec(value?.trim() ?? '');
  if (!m) return now;
  now.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return now;
}

function toTimeString(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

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

export function DatePickerField({
  label,
  value,
  onChange,
  placeholder = 'Select date',
  error,
  minimumDate,
  maximumDate,
  disabled = false,
}: DatePickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(() => parseIsoDate(value));

  const openPicker = () => {
    if (disabled) return;
    setDraft(parseIsoDate(value));
    setOpen(true);
  };

  const handleChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setOpen(false);
      if (event.type === 'set' && selected) {
        onChange(toIsoDate(selected));
      }
      return;
    }
    if (selected) setDraft(selected);
  };

  return (
    <View className="mb-3">
      <Text className="mb-1 text-xs font-semibold text-slate-600">{label}</Text>
      <TouchableOpacity
        onPress={openPicker}
        disabled={disabled}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={label}
        className={`min-h-[40px] flex-row items-center justify-between rounded-xl border bg-white px-3 py-1.5 ${
          error ? 'border-red-500' : 'border-slate-300'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        <Text className={`text-xs ${value ? 'text-slate-900' : 'text-slate-400'}`}>
          {value ? formatDate(value) : placeholder}
        </Text>
        <Calendar size={15} color="#002776" />
      </TouchableOpacity>
      {error ? <Text className="mt-1 text-[11px] text-red-600">{error}</Text> : null}

      {open && Platform.OS === 'android' ? (
        <DateTimePicker
          value={draft}
          mode="date"
          display="default"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onChange={handleChange}
        />
      ) : null}

      {open && Platform.OS === 'ios' ? (
        <Modal visible transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <Pressable
            className="flex-1 justify-end bg-slate-900/40"
            onPress={() => setOpen(false)}
          >
            <Pressable className="rounded-t-3xl bg-white p-4" onPress={() => {}}>
              <View className="mb-2 flex-row items-center justify-between border-b border-slate-100 pb-3">
                <TouchableOpacity onPress={() => setOpen(false)}>
                  <Text className="text-sm font-semibold text-slate-500">Cancel</Text>
                </TouchableOpacity>
                <Text className="text-sm font-bold text-slate-900">{label}</Text>
                <TouchableOpacity
                  onPress={() => {
                    onChange(toIsoDate(draft));
                    setOpen(false);
                  }}
                >
                  <Text className="text-sm font-bold text-indigo-700">Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={draft}
                mode="date"
                display="spinner"
                minimumDate={minimumDate}
                maximumDate={maximumDate}
                onChange={handleChange}
              />
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

export interface TimePickerFieldProps {
  label: string;
  value: string; // HH:MM (24-hour)
  onChange: (hhmm: string) => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
}

export function TimePickerField({
  label,
  value,
  onChange,
  placeholder = 'Select time',
  error,
  disabled = false,
}: TimePickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(() => parseTimeString(value));

  const openPicker = () => {
    if (disabled) return;
    setDraft(parseTimeString(value));
    setOpen(true);
  };

  const handleChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setOpen(false);
      if (event.type === 'set' && selected) {
        onChange(toTimeString(selected));
      }
      return;
    }
    if (selected) setDraft(selected);
  };

  return (
    <View className="mb-3">
      <Text className="mb-1 text-xs font-semibold text-slate-600">{label}</Text>
      <TouchableOpacity
        onPress={openPicker}
        disabled={disabled}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={label}
        className={`min-h-[40px] flex-row items-center justify-between rounded-xl border bg-white px-3 py-1.5 ${
          error ? 'border-red-500' : 'border-slate-300'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        <Text className={`text-xs ${value ? 'text-slate-900' : 'text-slate-400'}`}>
          {value ? formatTime(value) : placeholder}
        </Text>
        <Clock size={15} color="#0D9488" />
      </TouchableOpacity>
      {error ? <Text className="mt-1 text-[11px] text-red-600">{error}</Text> : null}

      {open && Platform.OS === 'android' ? (
        <DateTimePicker
          value={draft}
          mode="time"
          display="default"
          onChange={handleChange}
        />
      ) : null}

      {open && Platform.OS === 'ios' ? (
        <Modal visible transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <Pressable
            className="flex-1 justify-end bg-slate-900/40"
            onPress={() => setOpen(false)}
          >
            <Pressable className="rounded-t-3xl bg-white p-4" onPress={() => {}}>
              <View className="mb-2 flex-row items-center justify-between border-b border-slate-100 pb-3">
                <TouchableOpacity onPress={() => setOpen(false)}>
                  <Text className="text-sm font-semibold text-slate-500">Cancel</Text>
                </TouchableOpacity>
                <Text className="text-sm font-bold text-slate-900">{label}</Text>
                <TouchableOpacity
                  onPress={() => {
                    onChange(toTimeString(draft));
                    setOpen(false);
                  }}
                >
                  <Text className="text-sm font-bold text-indigo-700">Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={draft}
                mode="time"
                display="spinner"
                onChange={handleChange}
              />
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}
