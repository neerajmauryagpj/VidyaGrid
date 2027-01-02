import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CalendarDays, Clock, Globe, Hash, Lock, MapPin, MessageCircle, Phone, Save, SlidersHorizontal } from 'lucide-react-native';
import { schoolService } from '@/services/api';
import { schoolInfoSchema } from '@/schemas';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import type { SchoolSettingItem } from '@/types/database';
import { getErrorMessage } from '@/utils/format';
import {
  DEFAULT_INVOICE_WA_TEMPLATE,
  DEFAULT_WHATSAPP_CONFIG,
  formatInvoiceWhatsAppMessage,
  parseWhatsAppConfig,
  type WhatsAppConfig,
} from '@/utils/whatsapp';
import {
  AppSwitch,
  Badge,
  Button,
  Card,
  ErrorState,
  FormField,
  LoadingState,
  Screen,
} from '@/components/ui';
import { FormSection } from '@/components/FormSection';
import { TimePickerField } from '@/components/DateTimePickerField';
import { useAppToast } from '@/hooks/useAppToast';

type SettingsTab = 'info' | 'config';

const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'America/New_York', 'UTC'];
const CURRENCIES = ['INR', 'USD', 'AED', 'GBP', 'EUR'];
const LOCALES: Array<{ value: 'en' | 'hi'; label: string }> = [
  { value: 'en', label: 'English (EN)' },
  { value: 'hi', label: 'Hindi (HI)' },
];

const WEEK_DAYS: Array<{ id: number; label: string }> = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 7, label: 'Sun' },
];

interface NumberingCfg {
  prefix: string;
  padding: string;
}

function getSetting(items: SchoolSettingItem[] | undefined, key: string): unknown {
  return (items ?? []).find((item) => item.setting_key === key)?.setting_value;
}

function parseNumbering(raw: unknown, defaultPrefix: string, defaultPadding = 5): NumberingCfg {
  if (raw && typeof raw === 'object') {
    const obj = raw as { prefix?: unknown; padding?: unknown };
    return {
      prefix: typeof obj.prefix === 'string' ? obj.prefix : defaultPrefix,
      padding:
        typeof obj.padding === 'number' && Number.isFinite(obj.padding)
          ? String(obj.padding)
          : String(defaultPadding),
    };
  }
  return { prefix: defaultPrefix, padding: String(defaultPadding) };
}

function formatPreview(cfg: NumberingCfg): string {
  const pad = Math.min(Math.max(Number(cfg.padding) || 5, 1), 10);
  return `${cfg.prefix}${'1'.padStart(pad, '0')}`;
}

function toMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function formatDuration(start: string, close: string): string | null {
  const s = toMinutes(start);
  const c = toMinutes(close);
  if (s === null || c === null || c <= s) return null;
  const diff = c - s;
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  return m === 0 ? `${h}h / day` : `${h}h ${m}m / day`;
}

export default function SchoolSettingsScreen() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.SETTINGS_MANAGE);
  const qc = useQueryClient();
  const appToast = useAppToast();

  const [tab, setTab] = useState<SettingsTab>('info');

  // School info form state
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [affiliationNumber, setAffiliationNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [currency, setCurrency] = useState('INR');
  const [defaultLocale, setDefaultLocale] = useState<'en' | 'hi'>('en');

  // Configuration form state
  const [startTime, setStartTime] = useState('08:00');
  const [closeTime, setCloseTime] = useState('14:00');
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [finePerDay, setFinePerDay] = useState('5');
  const [fineCurrency, setFineCurrency] = useState('INR');
  const [admNum, setAdmNum] = useState<NumberingCfg>({ prefix: 'VG-ADM-', padding: '5' });
  const [appNum, setAppNum] = useState<NumberingCfg>({ prefix: 'VG-APP-', padding: '5' });
  const [invNum, setInvNum] = useState<NumberingCfg>({ prefix: 'VG-INV-', padding: '5' });
  const [rcpNum, setRcpNum] = useState<NumberingCfg>({ prefix: 'VG-RCP-', padding: '5' });
  const [waConfig, setWaConfig] = useState<WhatsAppConfig>({ ...DEFAULT_WHATSAPP_CONFIG });

  const schoolQ = useQuery({
    queryKey: ['school'],
    queryFn: () => schoolService.getSchool(),
  });

  const schoolId = schoolQ.data?.id;

  const settingsQ = useQuery({
    queryKey: ['school-settings', schoolId],
    enabled: Boolean(schoolId),
    queryFn: () => schoolService.getSchoolSettings(schoolId!),
  });

  useEffect(() => {
    const s = schoolQ.data;
    if (!s) return;
    setName(s.name ?? '');
    setCode(s.code ?? '');
    setAffiliationNumber(s.affiliation_number ?? '');
    setPhone(s.phone ?? '');
    setEmail(s.email ?? '');
    setWebsite(s.website ?? '');
    setAddress(s.address ?? '');
    setCity(s.city ?? '');
    setStateName(s.state ?? '');
    setPostalCode(s.postal_code ?? '');
    setTimezone(s.timezone || 'Asia/Kolkata');
    setCurrency(s.currency || 'INR');
    setDefaultLocale(s.default_locale === 'hi' ? 'hi' : 'en');
  }, [schoolQ.data]);

  useEffect(() => {
    const items = settingsQ.data;
    if (!items) return;

    const rawTimings = getSetting(items, 'school.timings');
    if (rawTimings && typeof rawTimings === 'object') {
      const obj = rawTimings as { start_time?: unknown; close_time?: unknown };
      if (typeof obj.start_time === 'string' && toMinutes(obj.start_time) !== null) {
        setStartTime(obj.start_time.slice(0, 5));
      }
      if (typeof obj.close_time === 'string' && toMinutes(obj.close_time) !== null) {
        setCloseTime(obj.close_time.slice(0, 5));
      }
    }

    const rawDays = getSetting(items, 'school.working_days');
    if (Array.isArray(rawDays)) {
      const valid = rawDays.map(Number).filter((d) => d >= 1 && d <= 7);
      if (valid.length > 0) setWorkingDays(valid);
    }

    const rawFine = getSetting(items, 'library.fine_per_day');
    if (rawFine && typeof rawFine === 'object') {
      const obj = rawFine as { amount?: unknown; currency?: unknown };
      if (obj.amount !== undefined && Number.isFinite(Number(obj.amount))) {
        setFinePerDay(String(obj.amount));
      }
      if (typeof obj.currency === 'string' && obj.currency.trim()) {
        setFineCurrency(obj.currency);
      }
    }

    setAdmNum(parseNumbering(getSetting(items, 'numbering.admission'), 'VG-ADM-'));
    setAppNum(parseNumbering(getSetting(items, 'numbering.application'), 'VG-APP-'));
    setInvNum(parseNumbering(getSetting(items, 'numbering.invoice'), 'VG-INV-'));
    setRcpNum(parseNumbering(getSetting(items, 'numbering.receipt'), 'VG-RCP-'));
    setWaConfig(parseWhatsAppConfig(getSetting(items, 'school.whatsapp')));
  }, [settingsQ.data]);

  const toggleDay = (dayId: number) => {
    if (!canManage) return;
    setWorkingDays((prev) => {
      if (prev.includes(dayId)) {
        if (prev.length === 1) return prev; // keep at least one working day
        return prev.filter((d) => d !== dayId);
      }
      return [...prev, dayId].sort((a, b) => a - b);
    });
  };

  const saveInfoMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School record not found.');
      const parsed = schoolInfoSchema.safeParse({
        name,
        code,
        affiliation_number: affiliationNumber,
        phone,
        email,
        website,
        address,
        city,
        state: stateName,
        postal_code: postalCode,
        timezone,
        currency,
        default_locale: defaultLocale,
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      return schoolService.updateSchool(schoolId, {
        name: parsed.data.name,
        code: parsed.data.code || null,
        affiliation_number: parsed.data.affiliation_number || null,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
        website: parsed.data.website || null,
        address: parsed.data.address || null,
        city: parsed.data.city || null,
        state: parsed.data.state || null,
        postal_code: parsed.data.postal_code || null,
        timezone: parsed.data.timezone,
        currency: parsed.data.currency,
        default_locale: parsed.data.default_locale,
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['school'] });
      await qc.refetchQueries({ queryKey: ['school'], type: 'active' });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      appToast.success('School information updated successfully.', 'Saved');
    },
    onError: (err) => appToast.error(getErrorMessage(err), 'Failed to Save School Info'),
  });

  const saveConfigMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School record not found.');
      const startMin = toMinutes(startTime);
      const closeMin = toMinutes(closeTime);
      if (startMin === null || closeMin === null) {
        throw new Error('Select valid school start and close times.');
      }
      if (closeMin <= startMin) {
        throw new Error('Close time must be after start time.');
      }
      const amount = Number(finePerDay);
      if (!Number.isFinite(amount) || amount < 0) {
        throw new Error('Library fine per day must be 0 or greater.');
      }
      const normalizeNum = (cfg: NumberingCfg, label: string) => {
        const prefix = cfg.prefix.trim();
        const padding = Number(cfg.padding);
        if (!prefix) throw new Error(`${label} prefix is required.`);
        if (!Number.isInteger(padding) || padding < 1 || padding > 10) {
          throw new Error(`${label} padding must be a number between 1 and 10.`);
        }
        return { prefix, padding };
      };

      const adm = normalizeNum(admNum, 'Admission');
      const app = normalizeNum(appNum, 'Application');
      const inv = normalizeNum(invNum, 'Invoice');
      const rcp = normalizeNum(rcpNum, 'Receipt');

      return schoolService.upsertSchoolSettingsBatch(schoolId, [
        {
          setting_key: 'school.timings',
          setting_value: { start_time: startTime.slice(0, 5), close_time: closeTime.slice(0, 5) },
          description: 'Daily school opening and closing times',
        },
        {
          setting_key: 'school.working_days',
          setting_value: workingDays,
          description: 'Active working days of the week (1=Mon ... 7=Sun)',
        },
        {
          setting_key: 'library.fine_per_day',
          setting_value: { amount, currency: fineCurrency.trim().toUpperCase() || currency },
          description: 'Daily overdue library fine',
        },
        {
          setting_key: 'numbering.admission',
          setting_value: adm,
          description: 'Student admission number format',
        },
        {
          setting_key: 'numbering.application',
          setting_value: app,
          description: 'Admission application number format',
        },
        {
          setting_key: 'numbering.invoice',
          setting_value: inv,
          description: 'Fee invoice number format',
        },
        {
          setting_key: 'numbering.receipt',
          setting_value: rcp,
          description: 'Fee receipt number format',
        },
        {
          setting_key: 'school.whatsapp',
          setting_value: {
            enabled: waConfig.enabled,
            mode: waConfig.mode,
            country_code: waConfig.country_code.replace(/\D/g, '') || '91',
            phone_number_id: waConfig.phone_number_id.trim(),
            template_name: waConfig.template_name.trim(),
            template_lang: waConfig.template_lang.trim() || 'en',
            invoice_template: waConfig.invoice_template.trim() || DEFAULT_INVOICE_WA_TEMPLATE,
          },
          description: 'WhatsApp fee invoice notification settings',
        },
      ]);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['school-settings', schoolId] });
      await qc.refetchQueries({ queryKey: ['school-settings', schoolId], type: 'active' });
      appToast.success('School configuration saved successfully.', 'Saved');
    },
    onError: (err) => appToast.error(getErrorMessage(err), 'Failed to Save Configuration'),
  });

  if (schoolQ.isLoading) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <LoadingState />
      </Screen>
    );
  }

  const firstError = schoolQ.error ?? (tab === 'config' ? settingsQ.error : null);
  if (firstError) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <ErrorState
          message={getErrorMessage(firstError)}
          onRetry={() => {
            void schoolQ.refetch();
            void settingsQ.refetch();
          }}
        />
      </Screen>
    );
  }

  const renderNumberingBlock = (
    label: string,
    cfg: NumberingCfg,
    onChange: (next: NumberingCfg) => void
  ) => (
    <View className="mb-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
      <View className="mb-2 flex-row items-center justify-between">
        <Text className="text-xs font-bold text-slate-800">{label}</Text>
        <Badge label={formatPreview(cfg)} tone="brand" />
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1">
          <FormField
            label="Prefix"
            placeholder="VG-ADM-"
            value={cfg.prefix}
            editable={canManage}
            autoCapitalize="characters"
            onChangeText={(prefix) => onChange({ ...cfg, prefix })}
          />
        </View>
        <View style={{ width: 92 }}>
          <FormField
            label="Digits"
            placeholder="5"
            value={cfg.padding}
            editable={canManage}
            keyboardType="number-pad"
            maxLength={2}
            onChangeText={(padding) => onChange({ ...cfg, padding: padding.replace(/[^0-9]/g, '') })}
          />
        </View>
      </View>
    </View>
  );

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {!canManage ? (
        <Card className="mb-3 flex-row items-center gap-2 border border-amber-200 bg-amber-50 p-3">
          <Lock size={15} color="#B45309" />
          <Text className="flex-1 text-xs font-medium text-amber-800">
            Read-only view. Only administrators with settings permission can modify school information or configuration.
          </Text>
        </Card>
      ) : null}

      <View className="mb-3 flex-row rounded-xl bg-slate-200 p-1">
        <TouchableOpacity
          onPress={() => setTab('info')}
          className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-lg py-1.5 ${tab === 'info' ? 'bg-white' : 'bg-transparent'}`}
          style={tab === 'info' ? { elevation: 1 } : undefined}
        >
          <Building2 size={13} color={tab === 'info' ? '#002776' : '#475569'} />
          <Text className={`text-xs font-bold ${tab === 'info' ? 'text-indigo-700' : 'text-slate-600'}`}>
            School Info
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setTab('config')}
          className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-lg py-1.5 ${tab === 'config' ? 'bg-white' : 'bg-transparent'}`}
          style={tab === 'config' ? { elevation: 1 } : undefined}
        >
          <SlidersHorizontal size={13} color={tab === 'config' ? '#002776' : '#475569'} />
          <Text className={`text-xs font-bold ${tab === 'config' ? 'text-indigo-700' : 'text-slate-600'}`}>
            Configuration
          </Text>
        </TouchableOpacity>
      </View>

      {tab === 'info' ? (
        <View>
          <FormSection
            step={1}
            title="School Identity"
            subtitle="Displayed on headers, receipts & certificates"
            icon={<Building2 size={15} color="#002776" />}
            defaultExpanded
          >
            <FormField
              label="School Name *"
              placeholder="e.g., VidyaGrid Public School"
              value={name}
              editable={canManage}
              onChangeText={setName}
            />
            <View className="flex-row gap-2">
              <View className="flex-1">
                <FormField
                  label="School Code"
                  placeholder="e.g., VGPS-001"
                  value={code}
                  editable={canManage}
                  autoCapitalize="characters"
                  onChangeText={setCode}
                />
              </View>
              <View className="flex-1">
                <FormField
                  label="Affiliation #"
                  placeholder="e.g., CBSE-123456"
                  value={affiliationNumber}
                  editable={canManage}
                  autoCapitalize="characters"
                  onChangeText={setAffiliationNumber}
                />
              </View>
            </View>
          </FormSection>

          <FormSection
            step={2}
            title="Contact Details"
            subtitle="Official phone, email & website"
            icon={<Phone size={15} color="#002776" />}
            defaultExpanded
          >
            <FormField
              label="Phone Number"
              placeholder="+91-20-5550-0100"
              value={phone}
              editable={canManage}
              keyboardType="phone-pad"
              onChangeText={setPhone}
            />
            <FormField
              label="Official Email"
              placeholder="admin@vidyagrid.school"
              value={email}
              editable={canManage}
              keyboardType="email-address"
              autoCapitalize="none"
              onChangeText={setEmail}
            />
            <FormField
              label="Website"
              placeholder="https://www.vidyagrid.school"
              value={website}
              editable={canManage}
              autoCapitalize="none"
              onChangeText={setWebsite}
            />
          </FormSection>

          <FormSection
            step={3}
            title="Campus Address"
            subtitle="Location shown on official documents"
            icon={<MapPin size={15} color="#002776" />}
            defaultExpanded
          >
            <FormField
              label="Street Address"
              placeholder="12 Knowledge Park Road"
              value={address}
              editable={canManage}
              onChangeText={setAddress}
            />
            <View className="flex-row gap-2">
              <View className="flex-1">
                <FormField
                  label="City"
                  placeholder="Pune"
                  value={city}
                  editable={canManage}
                  onChangeText={setCity}
                />
              </View>
              <View className="flex-1">
                <FormField
                  label="State"
                  placeholder="Maharashtra"
                  value={stateName}
                  editable={canManage}
                  onChangeText={setStateName}
                />
              </View>
            </View>
            <FormField
              label="Postal Code"
              placeholder="411001"
              value={postalCode}
              editable={canManage}
              keyboardType="number-pad"
              onChangeText={setPostalCode}
            />
          </FormSection>

          <FormSection
            step={4}
            title="Regional Defaults"
            subtitle="Timezone, currency & default language"
            icon={<Globe size={15} color="#002776" />}
            defaultExpanded={false}
          >
            <Text className="mb-1.5 text-xs font-semibold text-slate-600">Timezone</Text>
            <View className="mb-3 flex-row flex-wrap gap-1.5">
              {TIMEZONES.map((tz) => {
                const active = timezone === tz;
                return (
                  <TouchableOpacity
                    key={tz}
                    disabled={!canManage}
                    onPress={() => setTimezone(tz)}
                    className={`rounded-lg border px-2.5 py-1.5 ${active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
                  >
                    <Text className={`text-[11px] font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                      {tz}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text className="mb-1.5 text-xs font-semibold text-slate-600">Currency</Text>
            <View className="mb-3 flex-row flex-wrap gap-1.5">
              {CURRENCIES.map((cur) => {
                const active = currency === cur;
                return (
                  <TouchableOpacity
                    key={cur}
                    disabled={!canManage}
                    onPress={() => setCurrency(cur)}
                    className={`rounded-lg border px-3 py-1.5 ${active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
                  >
                    <Text className={`text-[11px] font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                      {cur}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text className="mb-1.5 text-xs font-semibold text-slate-600">Default Language</Text>
            <View className="mb-1 flex-row gap-2">
              {LOCALES.map((loc) => {
                const active = defaultLocale === loc.value;
                return (
                  <TouchableOpacity
                    key={loc.value}
                    disabled={!canManage}
                    onPress={() => setDefaultLocale(loc.value)}
                    className={`flex-1 items-center rounded-lg border py-2 ${active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
                  >
                    <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                      {loc.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </FormSection>

          {canManage ? (
            <View className="mt-1 mb-2">
              <Button
                label="Save School Information"
                size="sm"
                icon={<Save size={15} color="#FFFFFF" />}
                onPress={() => saveInfoMut.mutate()}
                loading={saveInfoMut.isPending}
              />
            </View>
          ) : null}
        </View>
      ) : settingsQ.isLoading ? (
        <LoadingState />
      ) : (
        <View>
          <Card className="mb-3 p-3.5">
            <View className="mb-2 flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <Clock size={16} color="#002776" />
                <Text className="text-sm font-bold text-slate-900">School Timings</Text>
              </View>
              {formatDuration(startTime, closeTime) ? (
                <Badge label={formatDuration(startTime, closeTime)!} tone="brand" />
              ) : null}
            </View>
            <Text className="mb-2.5 text-xs text-slate-500">
              Set the daily opening and closing hours for the school.
            </Text>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <TimePickerField
                  label="Start Time"
                  value={startTime}
                  onChange={setStartTime}
                  disabled={!canManage}
                  placeholder="Pick start time"
                />
              </View>
              <View className="flex-1">
                <TimePickerField
                  label="Close Time"
                  value={closeTime}
                  onChange={setCloseTime}
                  disabled={!canManage}
                  placeholder="Pick close time"
                />
              </View>
            </View>
          </Card>

          <Card className="mb-3 p-3.5">
            <View className="mb-2.5 flex-row items-center gap-2">
              <CalendarDays size={16} color="#002776" />
              <Text className="text-sm font-bold text-slate-900">Working Days</Text>
            </View>
            <Text className="mb-2.5 text-xs text-slate-500">
              Select the regular operating days for attendance & schedules.
            </Text>
            <View className="flex-row flex-wrap gap-1.5">
              {WEEK_DAYS.map((d) => {
                const active = workingDays.includes(d.id);
                return (
                  <TouchableOpacity
                    key={d.id}
                    disabled={!canManage}
                    onPress={() => toggleDay(d.id)}
                    className={`flex-1 min-w-[40px] items-center rounded-lg border py-2 ${
                      active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                    }`}
                  >
                    <Text className={`text-[11px] font-bold ${active ? 'text-white' : 'text-slate-700'}`}>
                      {d.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>

          <Card className="mb-3 p-3.5">
            <View className="mb-2 flex-row items-center gap-2">
              <SlidersHorizontal size={16} color="#002776" />
              <Text className="text-sm font-bold text-slate-900">Library Fine Policy</Text>
            </View>
            <View className="flex-row gap-2">
              <View className="flex-1">
                <FormField
                  label="Overdue Fine / Day"
                  placeholder="5"
                  value={finePerDay}
                  editable={canManage}
                  keyboardType="decimal-pad"
                  onChangeText={setFinePerDay}
                />
              </View>
              <View style={{ width: 100 }}>
                <FormField
                  label="Currency"
                  placeholder="INR"
                  value={fineCurrency}
                  editable={canManage}
                  autoCapitalize="characters"
                  maxLength={5}
                  onChangeText={setFineCurrency}
                />
              </View>
            </View>
          </Card>

          <Card className="mb-3 p-3.5">
            <View className="mb-2 flex-row items-center gap-2">
              <Hash size={16} color="#002776" />
              <Text className="text-sm font-bold text-slate-900">Document Numbering Formats</Text>
            </View>
            <Text className="mb-3 text-xs text-slate-500">
              Customize prefixes and zero-padding for generated IDs and receipts.
            </Text>
            {renderNumberingBlock('Student Admission Number', admNum, setAdmNum)}
            {renderNumberingBlock('Admission Application Number', appNum, setAppNum)}
            {renderNumberingBlock('Fee Invoice Number', invNum, setInvNum)}
            {renderNumberingBlock('Fee Receipt Number', rcpNum, setRcpNum)}
          </Card>

          {/* WhatsApp & Fee Invoice Notifications */}
          <Card className="mb-3 p-3.5">
            <View className="mb-2 flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <MessageCircle size={16} color="#16A34A" />
                <Text className="text-sm font-bold text-slate-900">
                  WhatsApp Fee Notifications
                </Text>
              </View>
              <AppSwitch
                activeColor="#16A34A"
                value={waConfig.enabled}
                accessibilityLabel="Enable WhatsApp fee notifications"
                onValueChange={(v) => setWaConfig((c) => ({ ...c, enabled: v }))}
                disabled={!canManage}
              />
            </View>
            <Text className="mb-3 text-xs text-slate-500">
              Send invoice alerts to students & parents via WhatsApp alongside in-app and push notifications.
            </Text>

            <View className="mb-3 flex-row gap-2">
              {([
                { key: 'click_to_chat', label: 'Click-to-Chat (Free)' },
                { key: 'cloud_api', label: 'Meta Cloud API (Auto)' },
              ] as const).map((m) => {
                const active = waConfig.mode === m.key;
                return (
                  <TouchableOpacity
                    key={m.key}
                    disabled={!canManage}
                    onPress={() => setWaConfig((c) => ({ ...c, mode: m.key }))}
                    className={`flex-1 items-center rounded-xl border py-2 ${
                      active
                        ? 'border-emerald-600 bg-emerald-600'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    <Text
                      className={`text-[11px] font-bold ${
                        active ? 'text-white' : 'text-slate-700'
                      }`}
                    >
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View className="flex-row gap-2">
              <View style={{ width: 96 }}>
                <FormField
                  label="Country Code"
                  placeholder="91"
                  value={waConfig.country_code}
                  editable={canManage}
                  keyboardType="number-pad"
                  maxLength={4}
                  onChangeText={(v) =>
                    setWaConfig((c) => ({ ...c, country_code: v.replace(/\D/g, '') }))
                  }
                />
              </View>
              {waConfig.mode === 'cloud_api' ? (
                <View className="flex-1">
                  <FormField
                    label="Meta Phone Number ID"
                    placeholder="e.g. 123456789012345"
                    value={waConfig.phone_number_id}
                    editable={canManage}
                    onChangeText={(v) =>
                      setWaConfig((c) => ({ ...c, phone_number_id: v.trim() }))
                    }
                  />
                </View>
              ) : (
                <View className="mb-3 flex-1 justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                  <Text className="text-[10.5px] font-semibold text-emerald-800">
                    No API key needed — opens WhatsApp (wa.me) with pre-filled invoice message.
                  </Text>
                </View>
              )}
            </View>

            {waConfig.mode === 'cloud_api' ? (
              <>
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <FormField
                      label="Template Name (optional)"
                      placeholder="e.g. fee_invoice_alert"
                      value={waConfig.template_name}
                      editable={canManage}
                      autoCapitalize="none"
                      onChangeText={(v) =>
                        setWaConfig((c) => ({ ...c, template_name: v.trim() }))
                      }
                    />
                  </View>
                  <View style={{ width: 88 }}>
                    <FormField
                      label="Lang"
                      placeholder="en"
                      value={waConfig.template_lang}
                      editable={canManage}
                      autoCapitalize="none"
                      onChangeText={(v) =>
                        setWaConfig((c) => ({ ...c, template_lang: v.trim() }))
                      }
                    />
                  </View>
                </View>
                <View className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                  <Text className="text-[10.5px] font-semibold text-amber-900">
                    Secret setup: Run{' '}
                    <Text className="font-bold">
                      npx supabase secrets set WHATSAPP_ACCESS_TOKEN=your_meta_token
                    </Text>{' '}
                    and deploy <Text className="font-bold">send-notification</Text> to send automatically.
                  </Text>
                </View>
              </>
            ) : null}

            <FormField
              label="Invoice Message Template"
              value={waConfig.invoice_template}
              editable={canManage}
              multiline
              numberOfLines={3}
              onChangeText={(v) => setWaConfig((c) => ({ ...c, invoice_template: v }))}
              placeholder={DEFAULT_INVOICE_WA_TEMPLATE}
            />
            <Text className="mb-2 text-[10px] text-slate-500">
              Placeholders: {'{{school_name}}'}, {'{{student_name}}'}, {'{{invoice_number}}'}, {'{{amount}}'}, {'{{due_date}}'}, {'{{category}}'}, {'{{description}}'}
            </Text>
            <View className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-2.5">
              <Text className="text-[10px] font-bold uppercase text-emerald-700">Preview</Text>
              <Text className="mt-1 text-[11px] text-slate-700">
                {formatInvoiceWhatsAppMessage(waConfig.invoice_template, {
                  school_name: name || 'VidyaGrid School',
                  student_name: 'Aarav Kumar',
                  invoice_number: `${invNum.prefix}00042`,
                  amount: '₹2,500',
                  due_date: '15 Jan 2027',
                  category: 'Tuition Fee',
                  description: 'January Tuition Fee',
                })}
              </Text>
            </View>
          </Card>

          {canManage ? (
            <View className="mt-1 mb-2">
              <Button
                label="Save Configuration"
                size="sm"
                icon={<Save size={15} color="#FFFFFF" />}
                onPress={() => saveConfigMut.mutate()}
                loading={saveConfigMut.isPending}
              />
            </View>
          ) : null}
        </View>
      )}
    </Screen>
  );
}
