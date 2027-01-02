import React, { useMemo, useState } from 'react';
import { Linking, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Building2, CheckCircle2, CreditCard, MessageCircle, Phone, Receipt, RotateCcw, Search, Wallet, X } from 'lucide-react-native';
import { feesService, schoolService, studentsService } from '@/services/api';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { useAppToast } from '@/hooks/useAppToast';
import type { ExpenseRecord, FeeInvoice, PaymentRecord } from '@/types/database';
import {
  buildWhatsAppUrl,
  formatInvoiceWhatsAppMessage,
  normalizeWhatsAppPhone,
  parseWhatsAppConfig,
} from '@/utils/whatsapp';
import {
  createIdempotencyKey,
  formatCurrency,
  formatDate,
  getErrorMessage,
  titleCaseStatus,
  todayIsoDate,
} from '@/utils/format';
import {
  AppSwitch,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  Screen,
  statusTone,
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { DatePickerField } from '@/components/DateTimePickerField';
import { PersonAvatar, PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { SelectDropdown, type DropdownOption } from '@/components/SelectDropdown';

type FeesTab = 'invoices' | 'dues' | 'payments' | 'expenses' | 'categories';
type PayMethod = 'upi' | 'cash' | 'bank_transfer' | 'cheque';
const PAY_METHODS: PayMethod[] = ['upi', 'cash', 'bank_transfer', 'cheque'];
const PAGE_SIZE = 15;

export default function FeesScreen() {
  const { profile, hasPermission } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();
  const schoolId = profile?.school_id ?? '';
  const canCreateInvoice = hasPermission(PERMISSIONS.FEES_CREATE_INVOICE);
  const canCollect = hasPermission(PERMISSIONS.FEES_COLLECT);
  const canSendReminders = canCreateInvoice || canCollect;
  const canRefund = hasPermission(PERMISSIONS.FEES_REFUND);
  const canReports = hasPermission(PERMISSIONS.FEES_VIEW_REPORTS);

  const [tab, setTab] = useState<FeesTab>('invoices');

  // Search, Filters & Pagination
  const [invSearch, setInvSearch] = useState('');
  const [invFilter, setInvFilter] = useState('all');
  const [invLimit, setInvLimit] = useState(PAGE_SIZE);

  const [duesSearch, setDuesSearch] = useState('');
  const [duesOverdueOnly, setDuesOverdueOnly] = useState(false);
  const [duesLimit, setDuesLimit] = useState(PAGE_SIZE);

  const [paySearch, setPaySearch] = useState('');
  const [payMethodFilter, setPayMethodFilter] = useState<'all' | PayMethod>('all');
  const [payLimit, setPayLimit] = useState(PAGE_SIZE);

  const [expSearch, setExpSearch] = useState('');
  const [expLimit, setExpLimit] = useState(PAGE_SIZE);

  // Invoice Generator Drawer
  const [invDrawerOpen, setInvDrawerOpen] = useState(false);
  const [invError, setInvError] = useState<string | null>(null);
  const [invNotifyResult, setInvNotifyResult] = useState<{
    invoice_number: string;
    total_amount: number;
    due_date: string;
    notifiedProfiles: number;
    whatsappPhone: string | null;
    whatsappMessage: string;
    whatsappUrl: string | null;
    whatsappSent: boolean;
    whatsappError: string | null;
    mode: 'click_to_chat' | 'cloud_api';
  } | null>(null);
  const [invForm, setInvForm] = useState({
    student_id: '',
    category_id: '',
    description: 'Tuition Fee',
    amount: '',
    discount_amount: '0',
    late_fee_amount: '0',
    due_date: todayIsoDate(),
    notes: '',
  });

  // Student / Parent Pay Fee (Online / Offline instructions) Drawer
  const [payInfoInvoice, setPayInfoInvoice] = useState<FeeInvoice | null>(null);
  const [payInfoMode, setPayInfoMode] = useState<'online' | 'offline'>('online');

  // Collect Fee Drawer (partial or full)
  const [collectInvoice, setCollectInvoice] = useState<FeeInvoice | null>(null);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [collectForm, setCollectForm] = useState({
    amount: '',
    payment_method: 'upi' as PayMethod,
    transaction_reference: '',
    notes: '',
  });

  // Receipt Viewer Drawer
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null);

  // Refund Drawer
  const [refundPayment, setRefundPayment] = useState<PaymentRecord | null>(null);
  const [refundError, setRefundError] = useState<string | null>(null);
  const [refundForm, setRefundForm] = useState({ amount: '', reason: '', ref: '' });

  // Expense Drawer
  const [expDrawerOpen, setExpDrawerOpen] = useState(false);
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [expError, setExpError] = useState<string | null>(null);
  const [expForm, setExpForm] = useState({
    category_id: '',
    title: '',
    amount: '',
    expense_date: todayIsoDate(),
    payment_method: 'bank_transfer' as PayMethod,
    vendor_name: '',
    notes: '',
  });
  // Fee Category Drawer
  const [catSearch, setCatSearch] = useState('');
  const [catLimit, setCatLimit] = useState(PAGE_SIZE);
  const [catDrawerOpen, setCatDrawerOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catError, setCatError] = useState<string | null>(null);
  const [catForm, setCatForm] = useState({
    name: '',
    description: '',
    is_recurring: true,
    is_active: true,
  });
  const [deleteCatTarget, setDeleteCatTarget] = useState<{ id: string; name: string } | null>(null);

  const [deleteExpTarget, setDeleteExpTarget] = useState<ExpenseRecord | null>(null);

  // Queries
  const sessionsQ = useQuery({ queryKey: ['sessions'], queryFn: () => schoolService.getSessions(), staleTime: 0 });
  const studentsQ = useQuery({
    queryKey: ['students-picker'],
    queryFn: () => studentsService.listPaged({ status: 'active', page: 0, pageSize: 100 }),
    enabled: invDrawerOpen,
    staleTime: 0,
  });
  const feeCatsQ = useQuery({
    queryKey: ['fee-categories'],
    queryFn: () => feesService.getFeeCategories(),
    enabled: invDrawerOpen || tab === 'categories',
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const invoicesQ = useQuery({
    queryKey: ['invoices'],
    queryFn: () => feesService.getInvoices(),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const duesQ = useQuery({
    queryKey: ['fee-dues'],
    queryFn: () => feesService.getDues(),
    enabled: tab === 'dues',
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const paymentsQ = useQuery({
    queryKey: ['payments'],
    queryFn: () => feesService.getPayments(),
    enabled: tab === 'payments',
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const receiptQ = useQuery({
    queryKey: ['payment-receipt', receiptPaymentId],
    queryFn: () => feesService.getReceipt(receiptPaymentId!),
    enabled: Boolean(receiptPaymentId),
    staleTime: 0,
  });
  const expensesQ = useQuery({
    queryKey: ['expenses'],
    queryFn: () => feesService.getExpenses(),
    enabled: tab === 'expenses' && canReports,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const expCatsQ = useQuery({
    queryKey: ['expense-categories'],
    queryFn: () => feesService.getExpenseCategories(),
    enabled: expDrawerOpen,
    staleTime: 0,
  });

  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active) ?? sessionsQ.data?.[0];

  const studentOptions = useMemo<PersonOption[]>(
    () =>
      (studentsQ.data?.items ?? []).map((st) => ({
        id: st.id,
        name: `${st.first_name} ${st.last_name}`.trim(),
        subtitle: st.admission_number,
        searchText: st.phone ?? '',
      })),
    [studentsQ.data]
  );

  const feeCategoryOptions = useMemo<DropdownOption[]>(
    () =>
      (feeCatsQ.data ?? [])
        .filter((c) => c.is_active)
        .map((c) => ({
          id: c.id,
          label: c.name,
          subtitle: c.description ?? null,
          badge: c.is_recurring ? 'Recurring' : 'One-Time',
        })),
    [feeCatsQ.data]
  );

  const filteredFeeCats = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return (feeCatsQ.data ?? []).filter((c) => {
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || (c.description ?? '').toLowerCase().includes(q);
    });
  }, [feeCatsQ.data, catSearch]);

  const expCategoryOptions = useMemo<DropdownOption[]>(
    () => (expCatsQ.data ?? []).map((c) => ({ id: c.id, label: c.name })),
    [expCatsQ.data]
  );

  const invoicePreviewTotal = useMemo(() => {
    const amt = Number(invForm.amount) || 0;
    const disc = Number(invForm.discount_amount) || 0;
    const late = Number(invForm.late_fee_amount) || 0;
    return Math.max(amt - disc + late, 0);
  }, [invForm.amount, invForm.discount_amount, invForm.late_fee_amount]);

  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return (invoicesQ.data ?? []).filter((inv) => {
      if (invFilter !== 'all' && inv.status !== invFilter) return false;
      if (!q) return true;
      const name = inv.students ? `${inv.students.first_name} ${inv.students.last_name}`.toLowerCase() : '';
      return (
        inv.invoice_number.toLowerCase().includes(q) ||
        name.includes(q) ||
        (inv.students?.admission_number ?? '').toLowerCase().includes(q)
      );
    });
  }, [invoicesQ.data, invSearch, invFilter]);

  const filteredDues = useMemo(() => {
    const q = duesSearch.trim().toLowerCase();
    return (duesQ.data ?? []).filter((d) => {
      if (duesOverdueOnly && !d.has_overdue) return false;
      if (!q) return true;
      return d.student_name.toLowerCase().includes(q) || d.admission_number.toLowerCase().includes(q);
    });
  }, [duesQ.data, duesSearch, duesOverdueOnly]);

  const filteredPayments = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return (paymentsQ.data ?? []).filter((p) => {
      if (payMethodFilter !== 'all' && p.payment_method !== payMethodFilter) return false;
      if (!q) return true;
      const name = p.students ? `${p.students.first_name} ${p.students.last_name}`.toLowerCase() : '';
      return (
        p.receipt_number.toLowerCase().includes(q) ||
        name.includes(q) ||
        (p.transaction_reference ?? '').toLowerCase().includes(q)
      );
    });
  }, [paymentsQ.data, paySearch, payMethodFilter]);

  const filteredExpenses = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return (expensesQ.data ?? []).filter((ex) => {
      if (!q) return true;
      return (
        ex.title.toLowerCase().includes(q) ||
        (ex.vendor_name ?? '').toLowerCase().includes(q) ||
        (ex.expense_categories?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [expensesQ.data, expSearch]);

  const refreshFinance = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['invoices'] }),
      qc.invalidateQueries({ queryKey: ['fee-dues'] }),
      qc.invalidateQueries({ queryKey: ['payments'] }),
      qc.invalidateQueries({ queryKey: ['expenses'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };

  const schoolQ = useQuery({
    queryKey: ['school'],
    queryFn: () => schoolService.getSchool(),
  });

  const waSettingsQ = useQuery({
    queryKey: ['school-settings', schoolId],
    enabled: Boolean(schoolId) && canSendReminders,
    queryFn: () => schoolService.getSchoolSettings(schoolId),
  });

  const waConfig = useMemo(() => {
    const raw = (waSettingsQ.data ?? []).find((s) => s.setting_key === 'school.whatsapp')?.setting_value;
    return parseWhatsAppConfig(raw);
  }, [waSettingsQ.data]);

  const openWhatsApp = async (url: string) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        appToast.error('WhatsApp is not available on this device.');
        return;
      }
      await Linking.openURL(url);
    } catch (e) {
      appToast.error(getErrorMessage(e));
    }
  };

  const sendInvoiceReminderWhatsApp = async (inv: FeeInvoice) => {
    const rawPhone = inv.students?.phone ?? inv.students?.emergency_contact_phone ?? null;
    const due = Math.max(Number(inv.total_amount) - Number(inv.paid_amount), 0);
    const sName = inv.students
      ? `${inv.students.first_name} ${inv.students.last_name}`.trim()
      : 'Student';
    let waPhone = normalizeWhatsAppPhone(rawPhone, waConfig.country_code);
    if (!waPhone) {
      // Fallback: check linked guardian phone on demand
      try {
        const res = await feesService.sendInvoiceNotifications({
          student_id: inv.student_id,
          invoice_id: inv.id,
          invoice_number: inv.invoice_number,
          amount: due,
          due_date: inv.due_date,
          description: inv.notes || 'School Fee',
        });
        if (res.whatsappUrl) {
          await openWhatsApp(res.whatsappUrl);
          return;
        }
      } catch {
        // fall through to message below
      }
      appToast.error('No phone number found for this student or guardian.');
      return;
    }
    const msg = formatInvoiceWhatsAppMessage(waConfig.invoice_template, {
      school_name: schoolQ.data?.name ?? 'School',
      student_name: sName,
      invoice_number: inv.invoice_number,
      amount: formatCurrency(due),
      due_date: formatDate(inv.due_date),
      category: inv.notes || 'School Fee',
      description: inv.notes || 'School Fee',
    });
    await openWhatsApp(buildWhatsAppUrl(waPhone, msg));
  };

  // Mutations
  const createInvoiceMut = useMutation({
    mutationFn: async () => {
      if (!activeSession?.id) throw new Error('No active academic session.');
      if (!invForm.student_id) throw new Error('Select a student.');
      const amount = Number(invForm.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid positive fee amount.');
      const discount = Number(invForm.discount_amount || '0');
      const lateFee = Number(invForm.late_fee_amount || '0');
      if (!invForm.due_date) throw new Error('Select a due date.');
      const description = invForm.description.trim() || 'School Fee';
      const categoryLabel =
        (feeCatsQ.data ?? []).find((c) => c.id === invForm.category_id)?.name ?? description;
      const student_id = invForm.student_id;
      const due_date = invForm.due_date;
      const res = await feesService.generateInvoice({
        student_id,
        session_id: activeSession.id,
        due_date,
        items: [
          {
            category_id: invForm.category_id || null,
            description,
            amount,
          },
        ],
        discount_amount: discount,
        late_fee_amount: lateFee,
        notes: invForm.notes.trim() || null,
      });

      // Automatically dispatch student/guardian notification (in-app + push + optional WhatsApp Cloud API)
      let notify: Awaited<ReturnType<typeof feesService.sendInvoiceNotifications>> = {
        notifiedProfiles: 0,
        whatsappPhone: null,
        whatsappMessage: '',
        whatsappUrl: null,
        whatsappSent: false,
        whatsappError: null,
        mode: waConfig.mode,
      };
      try {
        notify = await feesService.sendInvoiceNotifications({
          student_id,
          invoice_id: res.invoice_id,
          invoice_number: res.invoice_number,
          amount: res.total_amount,
          due_date,
          description,
          category: categoryLabel,
        });
      } catch (notifyErr) {
        notify.whatsappError = getErrorMessage(notifyErr);
      }
      return { res, due_date, notify };
    },
    onSuccess: async ({ res, due_date, notify }) => {
      setInvDrawerOpen(false);
      await refreshFinance();
      setInvNotifyResult({
        invoice_number: res.invoice_number,
        total_amount: res.total_amount,
        due_date,
        ...notify,
      });
      appToast.success(
        `Invoice ${res.invoice_number} created${
          notify.notifiedProfiles > 0 ? ` · ${notify.notifiedProfiles} notified` : ''
        }.`,
        'Invoice Created'
      );
    },
    onError: (e) => setInvError(getErrorMessage(e)),
  });

  const collectMut = useMutation({
    mutationFn: async () => {
      if (!collectInvoice) throw new Error('No invoice selected.');
      const due = Math.max(Number(collectInvoice.total_amount) - Number(collectInvoice.paid_amount), 0);
      const amount = Number(collectForm.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid payment amount.');
      if (amount > due) throw new Error(`Amount cannot exceed due balance (${formatCurrency(due)}).`);
      return feesService.collectFee({
        student_id: collectInvoice.student_id,
        amount,
        payment_method: collectForm.payment_method,
        allocations: [{ invoice_id: collectInvoice.id, amount }],
        transaction_reference: collectForm.transaction_reference.trim() || undefined,
        idempotency_key: createIdempotencyKey('pay'),
        notes: collectForm.notes.trim() || 'Fee payment recorded via VidyaGrid',
      });
    },
    onSuccess: async (res) => {
      setCollectInvoice(null);
      await refreshFinance();
      appToast.success(`Receipt issued: ${res?.receipt_number ?? 'Saved'}`, 'Payment Collected');
    },
    onError: (e) => setCollectError(getErrorMessage(e)),
  });

  const refundMut = useMutation({
    mutationFn: async () => {
      if (!refundPayment) throw new Error('No payment selected.');
      const amt = Number(refundForm.amount);
      if (!Number.isFinite(amt) || amt <= 0) throw new Error('Enter a valid refund amount.');
      if (amt > Number(refundPayment.amount)) {
        throw new Error(`Refund cannot exceed payment amount (${formatCurrency(refundPayment.amount)}).`);
      }
      if (!refundForm.reason.trim()) throw new Error('Enter a refund reason for audit trail.');
      return feesService.refundPayment(
        refundPayment.id,
        amt,
        refundForm.reason.trim(),
        refundForm.ref.trim() || undefined
      );
    },
    onSuccess: async () => {
      setRefundPayment(null);
      await refreshFinance();
      appToast.success('Refund recorded in immutable payment ledger.', 'Refund Issued');
    },
    onError: (e) => setRefundError(getErrorMessage(e)),
  });

  const saveExpenseMut = useMutation({
    mutationFn: async () => {
      if (!expForm.category_id) throw new Error('Select an expense category.');
      if (!expForm.title.trim()) throw new Error('Enter expense title.');
      const amount = Number(expForm.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid positive amount.');
      const payload = {
        category_id: expForm.category_id,
        title: expForm.title.trim(),
        amount,
        expense_date: expForm.expense_date,
        payment_method: expForm.payment_method,
        vendor_name: expForm.vendor_name.trim() || null,
        notes: expForm.notes.trim() || null,
      };
      if (editingExpId) return feesService.updateExpense(editingExpId, payload);
      if (!schoolId) throw new Error('School context missing.');
      return feesService.createExpense({ school_id: schoolId, ...payload });
    },
    onSuccess: async () => {
      const wasEdit = Boolean(editingExpId);
      setExpDrawerOpen(false);
      setEditingExpId(null);
      await refreshFinance();
      appToast.success(wasEdit ? 'Expense updated.' : 'Expense logged.', 'Saved');
    },
    onError: (e) => setExpError(getErrorMessage(e)),
  });

  const saveCatMut = useMutation({
    mutationFn: async () => {
      if (!catForm.name.trim()) throw new Error('Category name is required.');
      if (editingCatId) {
        return feesService.updateFeeCategory(editingCatId, {
          name: catForm.name.trim(),
          description: catForm.description.trim() || null,
          is_recurring: catForm.is_recurring,
          is_active: catForm.is_active,
        });
      }
      if (!schoolId) throw new Error('School context missing.');
      return feesService.createFeeCategory({
        school_id: schoolId,
        name: catForm.name.trim(),
        description: catForm.description.trim() || null,
        is_recurring: catForm.is_recurring,
      });
    },
    onSuccess: async () => {
      const wasEdit = Boolean(editingCatId);
      setCatDrawerOpen(false);
      setEditingCatId(null);
      await qc.invalidateQueries({ queryKey: ['fee-categories'] });
      await qc.refetchQueries({ queryKey: ['fee-categories'] });
      appToast.success(wasEdit ? 'Fee category updated.' : 'Fee category created.');
    },
    onError: (e) => setCatError(getErrorMessage(e)),
  });

  const deleteCatMut = useMutation({
    mutationFn: (id: string) => feesService.deleteFeeCategory(id),
    onSuccess: async () => {
      setDeleteCatTarget(null);
      await qc.invalidateQueries({ queryKey: ['fee-categories'] });
      await qc.refetchQueries({ queryKey: ['fee-categories'] });
      appToast.success('Fee category deleted.');
    },
    onError: (e) => {
      setDeleteCatTarget(null);
      appToast.error(getErrorMessage(e));
    },
  });

  const deleteExpMut = useMutation({
    mutationFn: (id: string) => feesService.deleteExpense(id),
    onSuccess: async () => {
      setDeleteExpTarget(null);
      await refreshFinance();
      appToast.success('Expense deleted.');
    },
    onError: (e) => {
      setDeleteExpTarget(null);
      appToast.error(getErrorMessage(e));
    },
  });

  const openNewInvoice = () => {
    setInvError(null);
    setInvForm({
      student_id: '',
      category_id: feeCatsQ.data?.[0]?.id ?? '',
      description: 'Tuition Fee',
      amount: '',
      discount_amount: '0',
      late_fee_amount: '0',
      due_date: todayIsoDate(),
      notes: '',
    });
    setInvDrawerOpen(true);
  };

  const openCollect = (inv: FeeInvoice) => {
    const due = Math.max(Number(inv.total_amount) - Number(inv.paid_amount), 0);
    setCollectError(null);
    setCollectForm({
      amount: String(due),
      payment_method: 'upi',
      transaction_reference: '',
      notes: '',
    });
    setCollectInvoice(inv);
  };

  const openNewExpense = () => {
    setEditingExpId(null);
    setExpError(null);
    setExpForm({
      category_id: expCatsQ.data?.[0]?.id ?? '',
      title: '',
      amount: '',
      expense_date: todayIsoDate(),
      payment_method: 'bank_transfer',
      vendor_name: '',
      notes: '',
    });
    setExpDrawerOpen(true);
  };

  const openEditExpense = (ex: ExpenseRecord) => {
    setEditingExpId(ex.id);
    setExpError(null);
    setExpForm({
      category_id: ex.category_id,
      title: ex.title,
      amount: String(ex.amount),
      expense_date: ex.expense_date,
      payment_method: (ex.payment_method as PayMethod) || 'bank_transfer',
      vendor_name: ex.vendor_name ?? '',
      notes: '',
    });
    setExpDrawerOpen(true);
  };

  const tabs: Array<{ key: FeesTab; label: string }> = canReports
    ? [
        { key: 'invoices', label: 'Invoices' },
        { key: 'dues', label: 'Dues' },
        { key: 'payments', label: 'Payments' },
        { key: 'expenses', label: 'Expenses' },
        { key: 'categories', label: 'Categories' },
      ]
    : [
        { key: 'invoices', label: 'Invoices' },
        { key: 'dues', label: 'Dues' },
        { key: 'payments', label: 'Payments' },
        ...(canCreateInvoice ? [{ key: 'categories' as const, label: 'Categories' }] : []),
      ];

  const renderSearch = (value: string, onChange: (v: string) => void, placeholder: string) => (
    <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
      <Search size={15} color="#64748B" />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#94A3B8"
        className="ml-2 min-h-[40px] flex-1 text-xs text-slate-900"
      />
      {value ? (
        <TouchableOpacity onPress={() => onChange('')} hitSlop={8}>
          <X size={15} color="#64748B" />
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {/* Segmented Tabs */}
      <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => setTab(t.key)}
              className={`flex-1 items-center rounded-lg py-2.5 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-[11px] font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* INVOICES TAB */}
      {tab === 'invoices' ? (
        <>
          <ModuleTopBar
            title="Fee Invoices"
            subtitle={`${filteredInvoices.length} invoice${filteredInvoices.length === 1 ? '' : 's'}`}
            actionLabel="New Invoice"
            onAction={openNewInvoice}
            hideAction={!canCreateInvoice}
          />
          {renderSearch(invSearch, (v) => { setInvSearch(v); setInvLimit(PAGE_SIZE); }, 'Search invoice #, student, admission #...')}
          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {['all', 'unpaid', 'partially_paid', 'paid', 'overdue'].map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => { setInvFilter(st); setInvLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${
                  invFilter === st ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-[11px] font-semibold ${invFilter === st ? 'text-white' : 'text-slate-700'}`}>
                  {st === 'all' ? 'All' : titleCaseStatus(st)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {invoicesQ.isLoading ? (
            <LoadingState />
          ) : invoicesQ.error ? (
            <ErrorState message={getErrorMessage(invoicesQ.error)} onRetry={() => void invoicesQ.refetch()} />
          ) : filteredInvoices.length === 0 ? (
            <EmptyState
              title="No fee invoices"
              description={
                canCreateInvoice
                  ? 'Tap New Invoice above to bill a student.'
                  : 'Your billed school fees will appear here.'
              }
            />
          ) : (
            <>
              {filteredInvoices.slice(0, invLimit).map((inv) => {
                const due = Math.max(Number(inv.total_amount) - Number(inv.paid_amount), 0);
                const sName = inv.students ? `${inv.students.first_name} ${inv.students.last_name}` : inv.invoice_number;
                return (
                  <Card key={inv.id} className="mb-3">
                    <View className="flex-row items-center justify-between">
                      <View className="flex-1 flex-row items-center pr-2">
                        <PersonAvatar name={sName} size={36} />
                        <View className="ml-2.5 flex-1">
                          <Text className="text-sm font-bold text-slate-900" numberOfLines={1}>{sName}</Text>
                          <Text className="text-[11px] text-slate-500">
                            {inv.invoice_number} · Due {formatDate(inv.due_date)}
                          </Text>
                        </View>
                      </View>
                      <Badge label={titleCaseStatus(inv.status)} tone={statusTone(inv.status)} />
                    </View>
                    <View className="mt-3 flex-row justify-between rounded-xl bg-slate-50 p-2.5">
                      <Text className="text-xs text-slate-600">Total: <Text className="font-bold text-slate-900">{formatCurrency(inv.total_amount)}</Text></Text>
                      <Text className="text-xs text-emerald-700">Paid: <Text className="font-bold">{formatCurrency(inv.paid_amount)}</Text></Text>
                      <Text className={`text-xs font-bold ${due > 0 ? 'text-red-600' : 'text-slate-500'}`}>Due: {formatCurrency(due)}</Text>
                    </View>
                    {due > 0 && inv.status !== 'cancelled' ? (
                      <View className="mt-3 flex-row gap-2">
                        {canCollect ? (
                          <Button
                            label={`Collect (${formatCurrency(due)})`}
                            onPress={() => openCollect(inv)}
                            icon={<Banknote size={15} color="#FFFFFF" />}
                            className="min-h-[40px] flex-1"
                          />
                        ) : (
                          <Button
                            label={`Pay Fee (${formatCurrency(due)})`}
                            onPress={() => {
                              setPayInfoMode('online');
                              setPayInfoInvoice(inv);
                            }}
                            icon={<Wallet size={15} color="#FFFFFF" />}
                            className="min-h-[40px] flex-1"
                          />
                        )}
                        {canSendReminders && waConfig.enabled ? (
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => void sendInvoiceReminderWhatsApp(inv)}
                            className="min-h-[40px] flex-row items-center justify-center rounded-xl border border-emerald-600 bg-emerald-50 px-3"
                          >
                            <MessageCircle size={15} color="#16A34A" />
                            <Text className="ml-1.5 text-xs font-bold text-emerald-700">
                              WhatsApp
                            </Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ) : null}
                  </Card>
                );
              })}
              <LoadMoreBar
                shown={Math.min(invLimit, filteredInvoices.length)}
                total={filteredInvoices.length}
                hasMore={invLimit < filteredInvoices.length}
                onLoadMore={() => setInvLimit((n) => n + PAGE_SIZE)}
                label="invoices"
              />
            </>
          )}
        </>
      ) : null}

      {/* DUES TAB */}
      {tab === 'dues' ? (
        <>
          {renderSearch(duesSearch, (v) => { setDuesSearch(v); setDuesLimit(PAGE_SIZE); }, 'Search student name or admission #...')}
          <View className="mb-3 flex-row gap-2">
            <TouchableOpacity
              onPress={() => setDuesOverdueOnly(false)}
              className={`rounded-full border px-3 py-1.5 ${!duesOverdueOnly ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
            >
              <Text className={`text-[11px] font-semibold ${!duesOverdueOnly ? 'text-white' : 'text-slate-700'}`}>All Dues</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setDuesOverdueOnly(true)}
              className={`rounded-full border px-3 py-1.5 ${duesOverdueOnly ? 'border-red-600 bg-red-600' : 'border-slate-300 bg-white'}`}
            >
              <Text className={`text-[11px] font-semibold ${duesOverdueOnly ? 'text-white' : 'text-slate-700'}`}>Overdue Only</Text>
            </TouchableOpacity>
          </View>

          {duesQ.isLoading ? (
            <LoadingState />
          ) : duesQ.error ? (
            <ErrorState message={getErrorMessage(duesQ.error)} onRetry={() => void duesQ.refetch()} />
          ) : filteredDues.length === 0 ? (
            <EmptyState title="No outstanding dues" description="All billed student invoices are settled." />
          ) : (
            <>
              {filteredDues.slice(0, duesLimit).map((d) => (
                <Card key={d.student_id} className="mb-2.5 flex-row items-center justify-between">
                  <View className="flex-1 flex-row items-center pr-2">
                    <PersonAvatar name={d.student_name} size={36} />
                    <View className="ml-2.5 flex-1">
                      <Text className="text-sm font-bold text-slate-900">{d.student_name}</Text>
                      <Text className="text-[11px] text-slate-500">
                        {d.admission_number} · {d.open_invoices} open · Earliest {formatDate(d.earliest_due_date)}
                      </Text>
                    </View>
                  </View>
                  <View className="items-end">
                    <Text className="text-sm font-extrabold text-red-600">{formatCurrency(d.total_due)}</Text>
                    {d.has_overdue ? <Badge label="Overdue" tone="danger" /> : null}
                  </View>
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(duesLimit, filteredDues.length)}
                total={filteredDues.length}
                hasMore={duesLimit < filteredDues.length}
                onLoadMore={() => setDuesLimit((n) => n + PAGE_SIZE)}
                label="students with dues"
              />
            </>
          )}
        </>
      ) : null}

      {/* PAYMENTS TAB */}
      {tab === 'payments' ? (
        <>
          {renderSearch(paySearch, (v) => { setPaySearch(v); setPayLimit(PAGE_SIZE); }, 'Search receipt #, student, ref #...')}
          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {(['all', ...PAY_METHODS] as const).map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => { setPayMethodFilter(m); setPayLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${
                  payMethodFilter === m ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-[11px] font-semibold ${payMethodFilter === m ? 'text-white' : 'text-slate-700'}`}>
                  {m === 'all' ? 'All Methods' : titleCaseStatus(m)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {paymentsQ.isLoading ? (
            <LoadingState />
          ) : paymentsQ.error ? (
            <ErrorState message={getErrorMessage(paymentsQ.error)} onRetry={() => void paymentsQ.refetch()} />
          ) : filteredPayments.length === 0 ? (
            <EmptyState title="No payment receipts" />
          ) : (
            <>
              {filteredPayments.slice(0, payLimit).map((p) => {
                const sName = p.students ? `${p.students.first_name} ${p.students.last_name}` : 'Student';
                return (
                  <Card key={p.id} className="mb-3">
                    <View className="flex-row items-center justify-between">
                      <View className="flex-1 flex-row items-center pr-2">
                        <PersonAvatar name={sName} size={36} />
                        <View className="ml-2.5 flex-1">
                          <Text className="text-sm font-bold text-slate-900">{p.receipt_number}</Text>
                          <Text className="text-[11px] text-slate-500">
                            {sName} · {titleCaseStatus(p.payment_method)} · {formatDate(p.paid_at)}
                          </Text>
                        </View>
                      </View>
                      <View className="items-end">
                        <Text className="text-sm font-extrabold text-emerald-700">{formatCurrency(p.amount)}</Text>
                        <Badge label={titleCaseStatus(p.status)} tone={statusTone(p.status)} />
                      </View>
                    </View>
                    <View className="mt-2.5 flex-row justify-end gap-2 border-t border-slate-100 pt-2">
                      <Button
                        label="Receipt"
                        variant="secondary"
                        onPress={() => setReceiptPaymentId(p.id)}
                        icon={<Receipt size={13} color="#334155" />}
                        className="min-h-[36px] px-3 py-1"
                      />
                      {canRefund && p.status !== 'refunded' ? (
                        <Button
                          label="Refund"
                          variant="danger"
                          onPress={() => {
                            setRefundError(null);
                            setRefundForm({ amount: String(p.amount), reason: '', ref: '' });
                            setRefundPayment(p);
                          }}
                          icon={<RotateCcw size={13} color="#FFFFFF" />}
                          className="min-h-[36px] px-3 py-1"
                        />
                      ) : null}
                    </View>
                  </Card>
                );
              })}
              <LoadMoreBar
                shown={Math.min(payLimit, filteredPayments.length)}
                total={filteredPayments.length}
                hasMore={payLimit < filteredPayments.length}
                onLoadMore={() => setPayLimit((n) => n + PAGE_SIZE)}
                label="payments"
              />
            </>
          )}
        </>
      ) : null}

      {/* EXPENSES TAB */}
      {tab === 'expenses' && canReports ? (
        <>
          <ModuleTopBar
            title="School Expenses"
            subtitle={`${filteredExpenses.length} expense${filteredExpenses.length === 1 ? '' : 's'}`}
            actionLabel="Add Expense"
            onAction={openNewExpense}
          />
          {renderSearch(expSearch, (v) => { setExpSearch(v); setExpLimit(PAGE_SIZE); }, 'Search title, vendor, category...')}

          {expensesQ.isLoading ? (
            <LoadingState />
          ) : expensesQ.error ? (
            <ErrorState message={getErrorMessage(expensesQ.error)} onRetry={() => void expensesQ.refetch()} />
          ) : filteredExpenses.length === 0 ? (
            <EmptyState title="No expenses logged" description="Add school expenses using the top button." />
          ) : (
            <>
              {filteredExpenses.slice(0, expLimit).map((ex) => (
                <Card key={ex.id} className="mb-3">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-sm font-bold text-slate-900">{ex.title}</Text>
                      <Text className="text-[11px] text-slate-500">
                        {ex.expense_categories?.name ?? 'Expense'} · {formatDate(ex.expense_date)}
                        {ex.vendor_name ? ` · ${ex.vendor_name}` : ''}
                      </Text>
                    </View>
                    <Text className="text-sm font-extrabold text-red-600">{formatCurrency(ex.amount)}</Text>
                  </View>
                  <View className="mt-2.5 flex-row justify-end border-t border-slate-100 pt-2">
                    <RowActions
                      onEdit={() => openEditExpense(ex)}
                      onDelete={() => setDeleteExpTarget(ex)}
                    />
                  </View>
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(expLimit, filteredExpenses.length)}
                total={filteredExpenses.length}
                hasMore={expLimit < filteredExpenses.length}
                onLoadMore={() => setExpLimit((n) => n + PAGE_SIZE)}
                label="expenses"
              />
            </>
          )}
        </>
      ) : null}

      {/* CATEGORIES TAB */}
      {tab === 'categories' ? (
        <>
          <ModuleTopBar
            title="Fee Categories"
            subtitle={`${filteredFeeCats.length} categor${filteredFeeCats.length === 1 ? 'y' : 'ies'}`}
            actionLabel="Add Category"
            onAction={() => {
              setEditingCatId(null);
              setCatError(null);
              setCatForm({ name: '', description: '', is_recurring: true, is_active: true });
              setCatDrawerOpen(true);
            }}
            hideAction={!canCreateInvoice}
          />
          {renderSearch(catSearch, (v) => { setCatSearch(v); setCatLimit(PAGE_SIZE); }, 'Search fee category name...')}

          {feeCatsQ.isLoading ? (
            <LoadingState />
          ) : feeCatsQ.error ? (
            <ErrorState message={getErrorMessage(feeCatsQ.error)} onRetry={() => void feeCatsQ.refetch()} />
          ) : filteredFeeCats.length === 0 ? (
            <EmptyState title="No fee categories" description="Add categories like Tuition Fee, Transport Fee, or Exam Fee." />
          ) : (
            <>
              {filteredFeeCats.slice(0, catLimit).map((cat) => (
                <Card key={cat.id} className="mb-3">
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-sm font-bold text-slate-900">{cat.name}</Text>
                      {cat.description ? (
                        <Text className="mt-0.5 text-[11px] text-slate-500">{cat.description}</Text>
                      ) : null}
                      <View className="mt-1.5 flex-row gap-1.5">
                        <Badge label={cat.is_recurring ? 'Recurring' : 'One-Time'} tone="info" />
                        <Badge label={cat.is_active ? 'Active' : 'Inactive'} tone={cat.is_active ? 'success' : 'neutral'} />
                      </View>
                    </View>
                  </View>
                  {canCreateInvoice ? (
                    <View className="mt-2.5 flex-row justify-end border-t border-slate-100 pt-2">
                      <RowActions
                        onEdit={() => {
                          setEditingCatId(cat.id);
                          setCatError(null);
                          setCatForm({
                            name: cat.name,
                            description: cat.description ?? '',
                            is_recurring: cat.is_recurring,
                            is_active: cat.is_active,
                          });
                          setCatDrawerOpen(true);
                        }}
                        onDelete={() => setDeleteCatTarget({ id: cat.id, name: cat.name })}
                      />
                    </View>
                  ) : null}
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(catLimit, filteredFeeCats.length)}
                total={filteredFeeCats.length}
                hasMore={catLimit < filteredFeeCats.length}
                onLoadMore={() => setCatLimit((n) => n + PAGE_SIZE)}
                label="categories"
              />
            </>
          )}
        </>
      ) : null}

      {/* CREATE / EDIT FEE CATEGORY DRAWER */}
      <BottomDrawer
        visible={catDrawerOpen}
        title={editingCatId ? 'Edit Fee Category' : 'Add Fee Category'}
        error={catError}
        onClose={() => { setCatDrawerOpen(false); setEditingCatId(null); }}
        footer={
          <Button
            label={editingCatId ? 'Update Category' : 'Create Category'}
            loading={saveCatMut.isPending}
            onPress={() => saveCatMut.mutate()}
          />
        }
      >
        <FormField
          label="Category Name *"
          value={catForm.name}
          onChangeText={(v) => setCatForm((f) => ({ ...f, name: v }))}
          placeholder="e.g. Tuition Fee, Exam Fee, Lab Fee"
        />
        <FormField
          label="Description (Optional)"
          value={catForm.description}
          onChangeText={(v) => setCatForm((f) => ({ ...f, description: v }))}
          placeholder="Brief description"
        />
        <View className="mb-3 flex-row items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <View>
            <Text className="text-xs font-semibold text-slate-800">Recurring Fee</Text>
            <Text className="text-[11px] text-slate-500">Billed periodically across the session</Text>
          </View>
          <AppSwitch
            value={catForm.is_recurring}
            accessibilityLabel="Recurring Fee"
            onValueChange={(v) => setCatForm((f) => ({ ...f, is_recurring: v }))}
          />
        </View>
        {editingCatId ? (
          <View className="mb-2 flex-row items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <View>
              <Text className="text-xs font-semibold text-slate-800">Active Category</Text>
              <Text className="text-[11px] text-slate-500">Inactive categories are hidden when invoicing</Text>
            </View>
            <AppSwitch
              activeColor="#059669"
              value={catForm.is_active}
              accessibilityLabel="Active Category"
              onValueChange={(v) => setCatForm((f) => ({ ...f, is_active: v }))}
            />
          </View>
        ) : null}
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(deleteCatTarget)}
        title="Delete Fee Category?"
        message={`Delete "${deleteCatTarget?.name ?? 'this category'}"? Categories used in existing invoices cannot be removed.`}
        confirmLabel="Delete"
        destructive
        loading={deleteCatMut.isPending}
        onCancel={() => setDeleteCatTarget(null)}
        onConfirm={() => deleteCatTarget && deleteCatMut.mutate(deleteCatTarget.id)}
      />

      {/* CREATE INVOICE DRAWER */}
      <BottomDrawer
        visible={invDrawerOpen}
        title="Generate Fee Invoice"
        subtitle={activeSession ? `Session ${activeSession.name} · Invoice # auto-generated` : 'Invoice # auto-generated'}
        error={invError}
        onClose={() => setInvDrawerOpen(false)}
        footer={
          <Button
            label="Generate Invoice"
            loading={createInvoiceMut.isPending}
            onPress={() => createInvoiceMut.mutate()}
          />
        }
      >
        <PersonSelectField
          label="Student *"
          modalTitle="Select Student"
          value={invForm.student_id}
          onChange={(id) => setInvForm((f) => ({ ...f, student_id: id }))}
          options={studentOptions}
          placeholder="Select student"
          searchPlaceholder="Search student name or admission #..."
        />
        <SelectDropdown
          label="Fee Category"
          modalTitle="Select Fee Category"
          value={invForm.category_id}
          onChange={(id) => {
            const cat = feeCatsQ.data?.find((c) => c.id === id);
            setInvForm((f) => ({ ...f, category_id: id, description: cat ? cat.name : f.description }));
          }}
          options={feeCategoryOptions}
          placeholder="Select fee category"
          icon={<Wallet size={15} color="#002776" />}
        />
        <FormField
          label="Description *"
          value={invForm.description}
          onChangeText={(v) => setInvForm((f) => ({ ...f, description: v }))}
          placeholder="e.g. Tuition Fee Q1"
        />
        <FormField
          label="Amount (INR) *"
          value={invForm.amount}
          onChangeText={(v) => setInvForm((f) => ({ ...f, amount: v }))}
          placeholder="e.g. 5000"
          keyboardType="numeric"
        />
        <View className="flex-row gap-2.5">
          <View className="flex-1">
            <FormField
              label="Discount"
              value={invForm.discount_amount}
              onChangeText={(v) => setInvForm((f) => ({ ...f, discount_amount: v }))}
              keyboardType="numeric"
            />
          </View>
          <View className="flex-1">
            <FormField
              label="Late Fee"
              value={invForm.late_fee_amount}
              onChangeText={(v) => setInvForm((f) => ({ ...f, late_fee_amount: v }))}
              keyboardType="numeric"
            />
          </View>
        </View>
        <DatePickerField
          label="Due Date *"
          value={invForm.due_date}
          onChange={(v) => setInvForm((f) => ({ ...f, due_date: v }))}
        />
        <View className="mb-3 flex-row items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 p-3">
          <Text className="text-xs font-bold text-indigo-800">Net Invoice Total</Text>
          <Text className="text-base font-extrabold text-indigo-700">{formatCurrency(invoicePreviewTotal)}</Text>
        </View>
        <FormField
          label="Notes"
          value={invForm.notes}
          onChangeText={(v) => setInvForm((f) => ({ ...f, notes: v }))}
          placeholder="Optional notes"
        />
      </BottomDrawer>

      {/* COLLECT PAYMENT DRAWER */}
      <BottomDrawer
        visible={Boolean(collectInvoice)}
        title="Collect Fee Payment"
        subtitle={
          collectInvoice
            ? `${collectInvoice.invoice_number} · Due ${formatCurrency(
                Math.max(Number(collectInvoice.total_amount) - Number(collectInvoice.paid_amount), 0)
              )}`
            : undefined
        }
        error={collectError}
        onClose={() => setCollectInvoice(null)}
        footer={
          <Button
            label="Record Payment & Issue Receipt"
            loading={collectMut.isPending}
            onPress={() => collectMut.mutate()}
          />
        }
      >
        <FormField
          label="Amount to Collect (INR) *"
          value={collectForm.amount}
          onChangeText={(v) => setCollectForm((f) => ({ ...f, amount: v }))}
          keyboardType="numeric"
        />
        <Text className="mb-1 text-xs font-semibold text-slate-600">Payment Method *</Text>
        <View className="mb-3 flex-row flex-wrap gap-1.5">
          {PAY_METHODS.map((m) => (
            <TouchableOpacity
              key={m}
              onPress={() => setCollectForm((f) => ({ ...f, payment_method: m }))}
              className={`rounded-lg border px-3 py-1.5 ${
                collectForm.payment_method === m ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'
              }`}
            >
              <Text className={`text-xs font-semibold ${collectForm.payment_method === m ? 'text-indigo-700' : 'text-slate-600'}`}>
                {titleCaseStatus(m)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <FormField
          label="Transaction Reference"
          value={collectForm.transaction_reference}
          onChangeText={(v) => setCollectForm((f) => ({ ...f, transaction_reference: v }))}
          placeholder="UTR / Cheque # / Ref (optional)"
        />
        <FormField
          label="Notes"
          value={collectForm.notes}
          onChangeText={(v) => setCollectForm((f) => ({ ...f, notes: v }))}
          placeholder="Optional remarks"
        />
      </BottomDrawer>

      {/* RECEIPT VIEWER DRAWER */}
      <BottomDrawer
        visible={Boolean(receiptPaymentId)}
        title="Payment Receipt"
        subtitle={receiptQ.data?.receipt_number ?? 'Immutable receipt record'}
        onClose={() => setReceiptPaymentId(null)}
      >
        {receiptQ.isLoading ? (
          <LoadingState />
        ) : receiptQ.error ? (
          <ErrorState message={getErrorMessage(receiptQ.error)} onRetry={() => void receiptQ.refetch()} />
        ) : receiptQ.data ? (
          <View className="gap-2.5">
            <View className="items-center rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <Text className="text-xs font-semibold text-emerald-700">Amount Received</Text>
              <Text className="mt-1 text-2xl font-extrabold text-emerald-800">
                {formatCurrency(receiptQ.data.amount)}
              </Text>
              <View className="mt-1.5">
                <Badge label={titleCaseStatus(receiptQ.data.status)} tone={statusTone(receiptQ.data.status)} />
              </View>
            </View>
            <View className="gap-1.5 rounded-xl bg-slate-50 p-3">
              <Text className="text-xs text-slate-600">Receipt #: <Text className="font-bold text-slate-900">{receiptQ.data.receipt_number ?? '—'}</Text></Text>
              <Text className="text-xs text-slate-600">Student: <Text className="font-bold text-slate-900">{receiptQ.data.student_name ?? '—'}</Text></Text>
              <Text className="text-xs text-slate-600">Admission #: <Text className="font-bold text-slate-900">{receiptQ.data.admission_number ?? '—'}</Text></Text>
              <Text className="text-xs text-slate-600">Method: <Text className="font-bold text-slate-900">{titleCaseStatus(receiptQ.data.payment_method)}</Text></Text>
              <Text className="text-xs text-slate-600">Paid On: <Text className="font-bold text-slate-900">{formatDate(receiptQ.data.paid_at)}</Text></Text>
              {receiptQ.data.transaction_reference ? (
                <Text className="text-xs text-slate-600">Ref #: <Text className="font-bold text-slate-900">{receiptQ.data.transaction_reference}</Text></Text>
              ) : null}
            </View>
          </View>
        ) : null}
      </BottomDrawer>

      {/* REFUND DRAWER */}
      <BottomDrawer
        visible={Boolean(refundPayment)}
        title="Record Refund"
        subtitle={refundPayment ? `${refundPayment.receipt_number} · Original ${formatCurrency(refundPayment.amount)}` : undefined}
        error={refundError}
        onClose={() => setRefundPayment(null)}
        footer={
          <Button
            label="Issue Refund"
            variant="danger"
            loading={refundMut.isPending}
            onPress={() => refundMut.mutate()}
          />
        }
      >
        <FormField
          label="Refund Amount (INR) *"
          value={refundForm.amount}
          onChangeText={(v) => setRefundForm((f) => ({ ...f, amount: v }))}
          keyboardType="numeric"
        />
        <FormField
          label="Reason *"
          value={refundForm.reason}
          onChangeText={(v) => setRefundForm((f) => ({ ...f, reason: v }))}
          placeholder="Required audit reason"
          multiline
        />
        <FormField
          label="Refund Reference"
          value={refundForm.ref}
          onChangeText={(v) => setRefundForm((f) => ({ ...f, ref: v }))}
          placeholder="Bank / UPI ref (optional)"
        />
      </BottomDrawer>

      {/* EXPENSE DRAWER */}
      <BottomDrawer
        visible={expDrawerOpen}
        title={editingExpId ? 'Edit Expense' : 'Add Expense'}
        error={expError}
        onClose={() => { setExpDrawerOpen(false); setEditingExpId(null); }}
        footer={
          <Button
            label={editingExpId ? 'Update Expense' : 'Save Expense'}
            loading={saveExpenseMut.isPending}
            onPress={() => saveExpenseMut.mutate()}
          />
        }
      >
        <SelectDropdown
          label="Category *"
          modalTitle="Select Expense Category"
          value={expForm.category_id}
          onChange={(id) => setExpForm((f) => ({ ...f, category_id: id }))}
          options={expCategoryOptions}
          placeholder="Select category"
          icon={<Wallet size={15} color="#002776" />}
        />
        <FormField
          label="Title *"
          value={expForm.title}
          onChangeText={(v) => setExpForm((f) => ({ ...f, title: v }))}
          placeholder="e.g. Electricity Bill"
        />
        <FormField
          label="Amount (INR) *"
          value={expForm.amount}
          onChangeText={(v) => setExpForm((f) => ({ ...f, amount: v }))}
          keyboardType="numeric"
        />
        <DatePickerField
          label="Expense Date *"
          value={expForm.expense_date}
          onChange={(v) => setExpForm((f) => ({ ...f, expense_date: v }))}
        />
        <Text className="mb-1 text-xs font-semibold text-slate-600">Payment Method</Text>
        <View className="mb-3 flex-row flex-wrap gap-1.5">
          {PAY_METHODS.map((m) => (
            <TouchableOpacity
              key={m}
              onPress={() => setExpForm((f) => ({ ...f, payment_method: m }))}
              className={`rounded-lg border px-3 py-1.5 ${
                expForm.payment_method === m ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'
              }`}
            >
              <Text className={`text-xs font-semibold ${expForm.payment_method === m ? 'text-indigo-700' : 'text-slate-600'}`}>
                {titleCaseStatus(m)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <FormField
          label="Vendor Name"
          value={expForm.vendor_name}
          onChangeText={(v) => setExpForm((f) => ({ ...f, vendor_name: v }))}
          placeholder="Optional"
        />
      </BottomDrawer>

      {/* Student / Parent Pay Fee Drawer (Online / Offline) */}
      <BottomDrawer
        visible={Boolean(payInfoInvoice)}
        title="Pay School Fee"
        subtitle={payInfoInvoice?.invoice_number}
        onClose={() => setPayInfoInvoice(null)}
        footer={
          <View className="flex-row gap-2">
            <Button
              label="Close"
              variant="secondary"
              size="sm"
              className={schoolQ.data?.phone ? '' : 'flex-1'}
              onPress={() => setPayInfoInvoice(null)}
            />
            {schoolQ.data?.phone ? (
              <View className="flex-1">
                <Button
                  label="Call School Office"
                  size="sm"
                  icon={<Phone size={14} color="#FFFFFF" />}
                  onPress={() => void Linking.openURL(`tel:${schoolQ.data!.phone}`)}
                />
              </View>
            ) : null}
          </View>
        }
      >
        {payInfoInvoice ? (() => {
          const due = Math.max(Number(payInfoInvoice.total_amount) - Number(payInfoInvoice.paid_amount), 0);
          return (
            <>
              <View className="mb-3 rounded-xl border border-indigo-100 bg-[#F4F9FF] p-3">
                <View className="flex-row items-center justify-between">
                  <Text className="text-xs font-semibold text-slate-600">Amount Due</Text>
                  <Text className="text-lg font-extrabold text-[#002776]">
                    {formatCurrency(due)}
                  </Text>
                </View>
                <Text className="mt-1 text-[11px] text-slate-500">
                  Invoice: {payInfoInvoice.invoice_number} · Due {formatDate(payInfoInvoice.due_date)}
                </Text>
              </View>

              <View className="mb-3 flex-row gap-2">
                <TouchableOpacity
                  onPress={() => setPayInfoMode('online')}
                  className={`flex-1 flex-row items-center justify-center rounded-xl border py-2.5 ${
                    payInfoMode === 'online'
                      ? 'border-[#002776] bg-[#002776]'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  <CreditCard size={14} color={payInfoMode === 'online' ? '#FFFFFF' : '#475569'} />
                  <Text
                    className={`ml-1.5 text-xs font-bold ${
                      payInfoMode === 'online' ? 'text-white' : 'text-slate-700'
                    }`}
                  >
                    Online Pay
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setPayInfoMode('offline')}
                  className={`flex-1 flex-row items-center justify-center rounded-xl border py-2.5 ${
                    payInfoMode === 'offline'
                      ? 'border-[#002776] bg-[#002776]'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  <Building2 size={14} color={payInfoMode === 'offline' ? '#FFFFFF' : '#475569'} />
                  <Text
                    className={`ml-1.5 text-xs font-bold ${
                      payInfoMode === 'offline' ? 'text-white' : 'text-slate-700'
                    }`}
                  >
                    Offline Pay
                  </Text>
                </TouchableOpacity>
              </View>

              {payInfoMode === 'online' ? (
                <View className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <Text className="text-xs font-extrabold text-slate-900">
                    Online Payment (UPI / Bank Transfer)
                  </Text>
                  <Text className="mt-1.5 text-xs leading-5 text-slate-600">
                    1. Ask the school accounts office for the official UPI ID or online payment link.{'\n'}
                    2. Mention Invoice <Text className="font-bold text-slate-900">{payInfoInvoice.invoice_number}</Text> in the payment remark.{'\n'}
                    3. Once verified by the school server, your official receipt will appear automatically under <Text className="font-bold text-slate-900">Payments</Text>.
                  </Text>
                  {schoolQ.data?.email ? (
                    <Text className="mt-2 text-[11px] font-semibold text-[#002776]">
                      Support: {schoolQ.data.email}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <View className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <Text className="text-xs font-extrabold text-slate-900">
                    Offline Payment (School Office Counter)
                  </Text>
                  <Text className="mt-1.5 text-xs leading-5 text-slate-600">
                    1. Visit the accounts counter at{' '}
                    <Text className="font-bold text-slate-900">
                      {schoolQ.data?.name ?? 'your school office'}
                    </Text>
                    .{'\n'}
                    2. Quote Invoice <Text className="font-bold text-slate-900">{payInfoInvoice.invoice_number}</Text> ({formatCurrency(due)}).{'\n'}
                    3. Pay by Cash, Cheque, or Card — your digital receipt will be available here right after entry.
                  </Text>
                  {schoolQ.data?.address ? (
                    <Text className="mt-2 text-[11px] text-slate-600">
                      Address: {schoolQ.data.address}
                      {schoolQ.data.city ? `, ${schoolQ.data.city}` : ''}
                    </Text>
                  ) : null}
                </View>
              )}
            </>
          );
        })() : null}
      </BottomDrawer>

      {/* Invoice Created & WhatsApp Share Confirmation Drawer */}
      <BottomDrawer
        visible={Boolean(invNotifyResult)}
        title="Invoice Created"
        subtitle={invNotifyResult?.invoice_number}
        onClose={() => setInvNotifyResult(null)}
        footer={
          invNotifyResult ? (
            <View className="flex-row gap-2">
              <Button
                label="Close"
                variant="secondary"
                size="sm"
                onPress={() => setInvNotifyResult(null)}
              />
              {invNotifyResult.whatsappUrl ? (
                <View className="flex-1">
                  <Button
                    label={invNotifyResult.whatsappSent ? 'Resend on WhatsApp' : 'Send on WhatsApp'}
                    size="sm"
                    icon={<MessageCircle size={15} color="#FFFFFF" />}
                    onPress={() => void openWhatsApp(invNotifyResult.whatsappUrl!)}
                    className="bg-emerald-600"
                  />
                </View>
              ) : null}
            </View>
          ) : null
        }
      >
        {invNotifyResult ? (
          <>
            <View className="mb-3 flex-row items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <CheckCircle2 size={20} color="#059669" />
              <View className="flex-1">
                <Text className="text-sm font-extrabold text-emerald-900">
                  {formatCurrency(invNotifyResult.total_amount)}
                </Text>
                <Text className="text-[11px] font-medium text-emerald-800">
                  Due {formatDate(invNotifyResult.due_date)} · {invNotifyResult.invoice_number}
                </Text>
              </View>
            </View>

            <View className="mb-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <Text className="text-xs font-semibold text-slate-700">
                App & Push Notification:{' '}
                <Text className="font-bold text-slate-900">
                  {invNotifyResult.notifiedProfiles > 0
                    ? `Sent to ${invNotifyResult.notifiedProfiles} account(s)`
                    : 'No linked student/parent login yet'}
                </Text>
              </Text>
              <Text className="text-xs font-semibold text-slate-700">
                WhatsApp:{' '}
                <Text
                  className={`font-bold ${
                    invNotifyResult.whatsappSent
                      ? 'text-emerald-700'
                      : invNotifyResult.whatsappUrl
                      ? 'text-indigo-700'
                      : 'text-amber-700'
                  }`}
                >
                  {invNotifyResult.whatsappSent
                    ? `Auto-sent to +${invNotifyResult.whatsappPhone}`
                    : invNotifyResult.whatsappUrl
                    ? `Ready for +${invNotifyResult.whatsappPhone} (tap Send below)`
                    : 'No phone number on student/guardian'}
                </Text>
              </Text>
              {invNotifyResult.whatsappError ? (
                <Text className="text-[10.5px] text-amber-700">
                  {invNotifyResult.whatsappError}
                </Text>
              ) : null}
            </View>

            {invNotifyResult.whatsappMessage ? (
              <View className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                <Text className="text-[10px] font-bold uppercase text-emerald-700">
                  WhatsApp Message Preview
                </Text>
                <Text className="mt-1 text-xs text-slate-700">
                  {invNotifyResult.whatsappMessage}
                </Text>
              </View>
            ) : null}
          </>
        ) : null}
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(deleteExpTarget)}
        title="Delete Expense?"
        message={`Delete "${deleteExpTarget?.title ?? 'this expense'}"?`}
        confirmLabel="Delete"
        destructive
        loading={deleteExpMut.isPending}
        onCancel={() => setDeleteExpTarget(null)}
        onConfirm={() => deleteExpTarget && deleteExpMut.mutate(deleteExpTarget.id)}
      />
    </Screen>
  );
}
