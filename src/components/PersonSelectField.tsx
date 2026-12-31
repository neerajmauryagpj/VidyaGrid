import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, ChevronDown, Search, UserRound, X } from 'lucide-react-native';
import {
  Avatar,
  Chip,
  CloseButton,
  FieldError,
  Label,
  Separator,
  type AvatarColor,
} from 'heroui-native';
import { getInitials } from '@/utils/format';

export interface PersonOption {
  id: string;
  name: string;
  subtitle?: string | null;
  badge?: string | null;
  avatarUrl?: string | null;
  searchText?: string;
}

const AVATAR_COLORS: AvatarColor[] = ['accent', 'success', 'warning', 'danger', 'default'];

function colorForName(seed: string): AvatarColor {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/**
 * Reusable HeroUI Native Avatar with deterministic color & initials fallback.
 */
export function PersonAvatar({
  name,
  avatarUrl,
  size = 36,
  selected = false,
}: {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  selected?: boolean;
}) {
  const color = useMemo(() => colorForName(name || 'VG'), [name]);
  const heroSize = size <= 36 ? 'sm' : size <= 44 ? 'md' : 'lg';
  const fontSize = Math.max(Math.round(size * 0.36), 11);

  return (
    <Avatar
      alt={name || 'Person'}
      variant="soft"
      color={color}
      size={heroSize}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? '#002776' : '#E2E8F0',
      }}
    >
      {avatarUrl ? <Avatar.Image source={{ uri: avatarUrl }} /> : null}
      <Avatar.Fallback textProps={{ style: { fontSize, fontWeight: '700' } }}>
        {getInitials(name)}
      </Avatar.Fallback>
    </Avatar>
  );
}

export interface PersonSelectFieldProps {
  label: string;
  value: string;
  onChange: (id: string) => void;
  options: PersonOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  error?: string;
  disabled?: boolean;
  allowClear?: boolean;
  clearLabel?: string;
  modalTitle?: string;
  pageSize?: number;
}

/**
 * Reusable searchable picker for students, teachers, users, and staff.
 * Built with HeroUI Native Avatar, Label, Chip, CloseButton, Separator, and FieldError.
 */
export function PersonSelectField({
  label,
  value,
  onChange,
  options,
  placeholder = 'Select person',
  searchPlaceholder = 'Search by name, code, or email...',
  emptyText = 'No matching people found',
  error,
  disabled = false,
  allowClear = false,
  clearLabel = 'None (unassigned)',
  modalTitle,
  pageSize = 25,
}: PersonSelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(pageSize);

  const selected = useMemo(
    () => options.find((o) => o.id === value) ?? null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = `${o.name} ${o.subtitle ?? ''} ${o.badge ?? ''} ${o.searchText ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, search]);

  const openPicker = () => {
    if (disabled) return;
    setSearch('');
    setLimit(pageSize);
    setOpen(true);
  };

  const handleSelect = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  return (
    <View className="mb-3">
      <Label className="mb-1">
        <Label.Text className="text-xs font-semibold text-slate-600">{label}</Label.Text>
      </Label>
      <TouchableOpacity
        onPress={openPicker}
        disabled={disabled}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={label}
        className={`min-h-[44px] flex-row items-center justify-between rounded-xl border bg-white px-3 py-1.5 ${
          error ? 'border-red-500' : selected ? 'border-indigo-200' : 'border-slate-300'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        <View className="flex-1 flex-row items-center pr-2">
          {selected ? (
            <>
              <PersonAvatar name={selected.name} avatarUrl={selected.avatarUrl} size={30} selected />
              <View className="ml-2 flex-1">
                <Text className="text-xs font-semibold text-slate-900" numberOfLines={1}>
                  {selected.name}
                </Text>
                {selected.subtitle ? (
                  <Text className="text-[10px] text-slate-500" numberOfLines={1}>
                    {selected.subtitle}
                  </Text>
                ) : null}
              </View>
            </>
          ) : (
            <>
              <View className="h-7 w-7 items-center justify-center rounded-full border border-dashed border-slate-300 bg-slate-50">
                <UserRound size={14} color="#94A3B8" />
              </View>
              <Text className="ml-2 text-xs text-slate-400" numberOfLines={1}>{placeholder}</Text>
            </>
          )}
        </View>
        <ChevronDown size={15} color="#64748B" />
      </TouchableOpacity>
      {error ? <FieldError className="mt-1 text-xs">{error}</FieldError> : null}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}
        >
          <Pressable
            onPress={() => setOpen(false)}
            style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(15, 23, 42, 0.5)' }]}
          />
          <View
            className="w-full max-w-xl rounded-t-3xl bg-white"
            style={{ maxHeight: '82%', width: '100%', overflow: 'hidden' }}
          >
              <View className="items-center pb-1 pt-2.5">
                <View className="h-1.5 w-11 rounded-full bg-slate-300" />
              </View>

              <View className="flex-row items-center justify-between px-5 pb-3 pt-1">
                <View className="flex-1 pr-3">
                  <Text className="text-base font-extrabold text-slate-900" numberOfLines={1}>
                    {modalTitle ?? label.replace(/\s*\*$/, '')}
                  </Text>
                  <Text className="text-xs text-slate-500">
                    {filtered.length} {filtered.length === 1 ? 'person' : 'people'} available
                  </Text>
                </View>
                <CloseButton feedbackVariant="scale" onPress={() => setOpen(false)} accessibilityLabel="Close picker" />
              </View>

              <Separator />

              <View className="px-5 pt-3">
                <View className="flex-row items-center rounded-xl border border-slate-300 bg-slate-50 px-3">
                  <Search size={16} color="#64748B" />
                  <TextInput
                    value={search}
                    onChangeText={(v) => {
                      setSearch(v);
                      setLimit(pageSize);
                    }}
                    placeholder={searchPlaceholder}
                    placeholderTextColor="#94A3B8"
                    className="ml-2 min-h-[42px] flex-1 text-sm text-slate-900"
                  />
                  {search ? (
                    <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                      <X size={15} color="#64748B" />
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>

              <ScrollView
                style={{ flexShrink: 1 }}
                nestedScrollEnabled
                bounces={Platform.OS === 'ios'}
                showsVerticalScrollIndicator
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 12 }}
              >
                {allowClear ? (
                  <TouchableOpacity
                    onPress={() => handleSelect('')}
                    activeOpacity={0.75}
                    className={`mb-2 flex-row items-center justify-between rounded-xl border px-3 py-2.5 ${
                      !value ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <View className="flex-row items-center">
                      <View className="h-10 w-10 items-center justify-center rounded-full border border-dashed border-slate-300 bg-slate-50">
                        <UserRound size={17} color="#64748B" />
                      </View>
                      <Text className="ml-3 text-sm font-medium text-slate-700">{clearLabel}</Text>
                    </View>
                    {!value ? (
                      <View className="h-6 w-6 items-center justify-center rounded-full bg-indigo-700">
                        <Check size={14} color="#FFFFFF" />
                      </View>
                    ) : null}
                  </TouchableOpacity>
                ) : null}

                {filtered.length === 0 ? (
                  <View className="items-center py-10">
                    <Text className="text-sm font-semibold text-slate-500">{emptyText}</Text>
                  </View>
                ) : (
                  <>
                    {filtered.slice(0, limit).map((opt) => {
                      const isSelected = opt.id === value;
                      return (
                        <TouchableOpacity
                          key={opt.id}
                          onPress={() => handleSelect(opt.id)}
                          activeOpacity={0.75}
                          className={`mb-2 flex-row items-center justify-between rounded-xl border px-3 py-2.5 ${
                            isSelected ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200 bg-white'
                          }`}
                        >
                          <View className="flex-1 flex-row items-center pr-2">
                            <PersonAvatar
                              name={opt.name}
                              avatarUrl={opt.avatarUrl}
                              size={40}
                              selected={isSelected}
                            />
                            <View className="ml-3 flex-1">
                              <Text
                                className={`text-sm font-bold ${
                                  isSelected ? 'text-indigo-900' : 'text-slate-900'
                                }`}
                                numberOfLines={1}
                              >
                                {opt.name}
                              </Text>
                              {opt.subtitle ? (
                                <Text className="mt-0.5 text-xs text-slate-500" numberOfLines={1}>
                                  {opt.subtitle}
                                </Text>
                              ) : null}
                            </View>
                          </View>

                          <View className="flex-row items-center gap-2">
                            {opt.badge ? (
                              <Chip variant="soft" size="sm" color="default">
                                <Chip.Label className="text-[10px] font-semibold">
                                  {opt.badge}
                                </Chip.Label>
                              </Chip>
                            ) : null}
                            {isSelected ? (
                              <View className="h-6 w-6 items-center justify-center rounded-full bg-indigo-700">
                                <Check size={14} color="#FFFFFF" />
                              </View>
                            ) : null}
                          </View>
                        </TouchableOpacity>
                      );
                    })}

                    {limit < filtered.length ? (
                      <TouchableOpacity
                        onPress={() => setLimit((n) => n + pageSize)}
                        className="mt-1 items-center rounded-xl border border-indigo-200 bg-indigo-50 py-2.5"
                      >
                        <Text className="text-xs font-bold text-indigo-700">
                          Load More ({filtered.length - limit} remaining)
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </>
                )}
              </ScrollView>
              <SafeAreaView edges={['bottom']} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
