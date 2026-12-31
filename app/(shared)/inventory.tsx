import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpDown, Package, Search, X } from 'lucide-react-native';
import { reportsService } from '@/services/api';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { useAppToast } from '@/hooks/useAppToast';
import type { InventoryItem } from '@/types/database';
import { formatCurrency, formatDate, getErrorMessage, titleCaseStatus } from '@/utils/format';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  Screen,
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { SelectDropdown, type DropdownOption } from '@/components/SelectDropdown';

const PAGE_SIZE = 15;
type TxType = 'stock_in' | 'stock_out' | 'adjustment';

export default function InventoryScreen() {
  const { profile, hasPermission } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();
  const schoolId = profile?.school_id ?? '';
  const canManage = hasPermission(PERMISSIONS.INVENTORY_MANAGE);

  const [tab, setTab] = useState<'items' | 'transactions'>('items');
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);

  // Item Drawer
  const [itemOpen, setItemOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [itemErr, setItemErr] = useState<string | null>(null);
  const [itemForm, setItemForm] = useState({
    category_id: '',
    new_category: '',
    name: '',
    sku: '',
    unit: 'pcs',
    quantity_on_hand: '0',
    reorder_level: '5',
    unit_cost: '0',
  });

  // Stock Transaction Drawer
  const [txItem, setTxItem] = useState<InventoryItem | null>(null);
  const [txErr, setTxErr] = useState<string | null>(null);
  const [txForm, setTxForm] = useState({ type: 'stock_in' as TxType, quantity: '', notes: '' });

  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);

  const itemsQ = useQuery({ queryKey: ['inventory'], queryFn: () => reportsService.getInventory(), staleTime: 0, refetchOnMount: 'always' });
  const catsQ = useQuery({ queryKey: ['inventory-categories'], queryFn: () => reportsService.getInventoryCategories(), enabled: itemOpen, staleTime: 0 });
  const txQ = useQuery({ queryKey: ['stock-transactions'], queryFn: () => reportsService.getStockTransactions(), enabled: tab === 'transactions', staleTime: 0, refetchOnMount: 'always' });

  const categoryOptions = useMemo<DropdownOption[]>(
    () => (catsQ.data ?? []).map((c) => ({ id: c.id, label: c.name })),
    [catsQ.data]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (itemsQ.data ?? []).filter((it) => {
      if (lowStockOnly && Number(it.quantity_on_hand) > Number(it.reorder_level)) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        (it.sku ?? '').toLowerCase().includes(q) ||
        (it.inventory_categories?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [itemsQ.data, search, lowStockOnly]);

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (txQ.data ?? []).filter((tx) => {
      if (!q) return true;
      return (tx.inventory_items?.name ?? '').toLowerCase().includes(q) || (tx.notes ?? '').toLowerCase().includes(q);
    });
  }, [txQ.data, search]);

  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['inventory'] }),
      qc.invalidateQueries({ queryKey: ['inventory-categories'] }),
      qc.invalidateQueries({ queryKey: ['stock-transactions'] }),
    ]);
  };

  const saveItemMut = useMutation({
    mutationFn: async () => {
      if (!itemForm.name.trim()) throw new Error('Item name is required.');
      let categoryId = itemForm.category_id;
      if (!categoryId && itemForm.new_category.trim()) {
        if (!schoolId) throw new Error('School context missing.');
        const cat = await reportsService.createInventoryCategory(schoolId, itemForm.new_category);
        categoryId = cat.id;
      }
      if (!categoryId) throw new Error('Select a category or enter a new category name.');
      const payload = {
        category_id: categoryId,
        name: itemForm.name.trim(),
        sku: itemForm.sku.trim() || null,
        unit: itemForm.unit.trim() || 'pcs',
        reorder_level: Number(itemForm.reorder_level || '5'),
        unit_cost: Number(itemForm.unit_cost || '0'),
      };
      if (editingId) return reportsService.updateInventoryItem(editingId, payload);
      if (!schoolId) throw new Error('School context missing.');
      return reportsService.createInventoryItem({
        school_id: schoolId,
        ...payload,
        quantity_on_hand: Number(itemForm.quantity_on_hand || '0'),
      });
    },
    onSuccess: async () => {
      setItemOpen(false);
      setEditingId(null);
      await refresh();
      appToast.success(editingId ? 'Item updated.' : 'Inventory item added.');
    },
    onError: (e) => setItemErr(getErrorMessage(e)),
  });

  const txMut = useMutation({
    mutationFn: async () => {
      if (!schoolId || !txItem) throw new Error('No item selected.');
      const qty = Number(txForm.quantity);
      if (!Number.isFinite(qty) || qty <= 0) throw new Error('Enter a valid positive quantity.');
      return reportsService.recordStockTransaction({
        school_id: schoolId,
        item_id: txItem.id,
        current_qty: Number(txItem.quantity_on_hand),
        transaction_type: txForm.type,
        quantity: qty,
        notes: txForm.notes.trim() || null,
      });
    },
    onSuccess: async () => {
      setTxItem(null);
      await refresh();
      appToast.success('Stock updated and transaction logged.');
    },
    onError: (e) => setTxErr(getErrorMessage(e)),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => reportsService.deleteInventoryItem(id),
    onSuccess: async () => {
      setDeleteTarget(null);
      await refresh();
      appToast.success('Item deleted.');
    },
    onError: (e) => {
      setDeleteTarget(null);
      appToast.error(getErrorMessage(e));
    },
  });

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
        {([
          { key: 'items', label: 'Items' },
          { key: 'transactions', label: 'Transactions' },
        ] as const).map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => { setTab(t.key); setSearch(''); setLimit(PAGE_SIZE); }}
              className={`flex-1 items-center rounded-lg py-2.5 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-xs font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
        <Search size={15} color="#64748B" />
        <TextInput
          value={search}
          onChangeText={(v) => { setSearch(v); setLimit(PAGE_SIZE); }}
          placeholder={tab === 'items' ? 'Search item name, SKU, category...' : 'Search item or notes...'}
          placeholderTextColor="#94A3B8"
          className="ml-2 min-h-[40px] flex-1 text-xs text-slate-900"
        />
        {search ? <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}><X size={15} color="#64748B" /></TouchableOpacity> : null}
      </View>

      {tab === 'items' ? (
        <>
          <ModuleTopBar
            title="Inventory Items"
            subtitle={`${filteredItems.length} item${filteredItems.length === 1 ? '' : 's'}`}
            actionLabel="Add Item"
            onAction={() => {
              setEditingId(null);
              setItemErr(null);
              setItemForm({ category_id: catsQ.data?.[0]?.id ?? '', new_category: '', name: '', sku: '', unit: 'pcs', quantity_on_hand: '0', reorder_level: '5', unit_cost: '0' });
              setItemOpen(true);
            }}
            hideAction={!canManage}
          />
          <View className="mb-3 flex-row gap-2">
            <TouchableOpacity onPress={() => setLowStockOnly(false)} className={`rounded-full border px-3 py-1.5 ${!lowStockOnly ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}>
              <Text className={`text-[11px] font-semibold ${!lowStockOnly ? 'text-white' : 'text-slate-700'}`}>All Items</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setLowStockOnly(true)} className={`rounded-full border px-3 py-1.5 ${lowStockOnly ? 'border-red-600 bg-red-600' : 'border-slate-300 bg-white'}`}>
              <Text className={`text-[11px] font-semibold ${lowStockOnly ? 'text-white' : 'text-slate-700'}`}>Low Stock</Text>
            </TouchableOpacity>
          </View>

          {itemsQ.isLoading ? <LoadingState /> : itemsQ.error ? <ErrorState message={getErrorMessage(itemsQ.error)} onRetry={() => void itemsQ.refetch()} /> : filteredItems.length === 0 ? <EmptyState title="No inventory items" /> : (
            <>
              {filteredItems.slice(0, limit).map((item) => {
                const low = Number(item.quantity_on_hand) <= Number(item.reorder_level);
                return (
                  <Card key={item.id} className="mb-3">
                    <View className="flex-row items-center justify-between">
                      <View className="flex-1 flex-row items-center pr-2">
                        <Package size={18} color={low ? '#DC2626' : '#002776'} />
                        <View className="ml-2.5 flex-1">
                          <Text className="text-sm font-bold text-slate-900">{item.name}</Text>
                          <Text className="text-[11px] text-slate-500">
                            {item.inventory_categories?.name ?? 'General'} · Unit {formatCurrency(item.unit_cost)}
                          </Text>
                        </View>
                      </View>
                      <Badge label={`${item.quantity_on_hand} ${item.unit}`} tone={low ? 'danger' : 'success'} />
                    </View>
                    {canManage ? (
                      <View className="mt-2.5 flex-row items-center justify-between border-t border-slate-100 pt-2">
                        <Button
                          label="Stock Move"
                          variant="secondary"
                          icon={<ArrowUpDown size={12} color="#334155" />}
                          onPress={() => { setTxErr(null); setTxForm({ type: 'stock_in', quantity: '', notes: '' }); setTxItem(item); }}
                          className="min-h-[34px] px-3 py-1"
                        />
                        <RowActions
                          onEdit={() => {
                            setEditingId(item.id);
                            setItemErr(null);
                            setItemForm({
                              category_id: item.category_id,
                              new_category: '',
                              name: item.name,
                              sku: item.sku ?? '',
                              unit: item.unit,
                              quantity_on_hand: String(item.quantity_on_hand),
                              reorder_level: String(item.reorder_level),
                              unit_cost: String(item.unit_cost),
                            });
                            setItemOpen(true);
                          }}
                          onDelete={() => setDeleteTarget(item)}
                        />
                      </View>
                    ) : null}
                  </Card>
                );
              })}
              <LoadMoreBar shown={Math.min(limit, filteredItems.length)} total={filteredItems.length} hasMore={limit < filteredItems.length} onLoadMore={() => setLimit((n) => n + PAGE_SIZE)} label="items" />
            </>
          )}
        </>
      ) : (
        txQ.isLoading ? <LoadingState /> : txQ.error ? <ErrorState message={getErrorMessage(txQ.error)} onRetry={() => void txQ.refetch()} /> : filteredTx.length === 0 ? <EmptyState title="No stock transactions" /> : (
          <>
            {filteredTx.slice(0, limit).map((tx) => (
              <Card key={tx.id} className="mb-2.5 flex-row items-center justify-between">
                <View className="flex-1 pr-2">
                  <Text className="text-sm font-bold text-slate-900">{tx.inventory_items?.name ?? 'Item'}</Text>
                  <Text className="text-[11px] text-slate-500">{formatDate(tx.created_at)}{tx.notes ? ` · ${tx.notes}` : ''}</Text>
                </View>
                <Badge
                  label={`${tx.transaction_type === 'stock_out' ? '-' : '+'}${tx.quantity} ${tx.inventory_items?.unit ?? ''}`}
                  tone={tx.transaction_type === 'stock_out' ? 'danger' : 'success'}
                />
              </Card>
            ))}
            <LoadMoreBar shown={Math.min(limit, filteredTx.length)} total={filteredTx.length} hasMore={limit < filteredTx.length} onLoadMore={() => setLimit((n) => n + PAGE_SIZE)} label="transactions" />
          </>
        )
      )}

      <BottomDrawer visible={itemOpen} title={editingId ? 'Edit Item' : 'Add Inventory Item'} error={itemErr} onClose={() => setItemOpen(false)} footer={<Button label={editingId ? 'Update Item' : 'Save Item'} loading={saveItemMut.isPending} onPress={() => saveItemMut.mutate()} />}>
        <FormField label="Item Name *" value={itemForm.name} onChangeText={(v) => setItemForm((f) => ({ ...f, name: v }))} />
        <SelectDropdown label="Category" value={itemForm.category_id} onChange={(id) => setItemForm((f) => ({ ...f, category_id: id }))} options={categoryOptions} allowClear clearLabel="Or create new below" icon={<Package size={15} color="#002776" />} />
        {!itemForm.category_id ? (
          <FormField label="New Category Name" value={itemForm.new_category} onChangeText={(v) => setItemForm((f) => ({ ...f, new_category: v }))} placeholder="e.g. Lab Equipment" />
        ) : null}
        <View className="flex-row gap-2.5">
          <View className="flex-1"><FormField label="Unit *" value={itemForm.unit} onChangeText={(v) => setItemForm((f) => ({ ...f, unit: v }))} placeholder="pcs / box" /></View>
          <View className="flex-1"><FormField label="Unit Cost" value={itemForm.unit_cost} onChangeText={(v) => setItemForm((f) => ({ ...f, unit_cost: v }))} keyboardType="numeric" /></View>
        </View>
        <View className="flex-row gap-2.5">
          {!editingId ? (
            <View className="flex-1"><FormField label="Initial Qty" value={itemForm.quantity_on_hand} onChangeText={(v) => setItemForm((f) => ({ ...f, quantity_on_hand: v }))} keyboardType="numeric" /></View>
          ) : null}
          <View className="flex-1"><FormField label="Reorder Level" value={itemForm.reorder_level} onChangeText={(v) => setItemForm((f) => ({ ...f, reorder_level: v }))} keyboardType="numeric" /></View>
        </View>
        <FormField label="SKU (Optional)" value={itemForm.sku} onChangeText={(v) => setItemForm((f) => ({ ...f, sku: v }))} />
      </BottomDrawer>

      <BottomDrawer visible={Boolean(txItem)} title="Record Stock Movement" subtitle={txItem ? `${txItem.name} · On hand: ${txItem.quantity_on_hand} ${txItem.unit}` : undefined} error={txErr} onClose={() => setTxItem(null)} footer={<Button label="Save Movement" loading={txMut.isPending} onPress={() => txMut.mutate()} />}>
        <Text className="mb-1 text-xs font-semibold text-slate-600">Type *</Text>
        <View className="mb-3 flex-row gap-1.5">
          {(['stock_in', 'stock_out', 'adjustment'] as const).map((t) => (
            <TouchableOpacity key={t} onPress={() => setTxForm((f) => ({ ...f, type: t }))} className={`flex-1 items-center rounded-lg border py-2 ${txForm.type === t ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'}`}>
              <Text className={`text-[11px] font-bold ${txForm.type === t ? 'text-indigo-700' : 'text-slate-600'}`}>{titleCaseStatus(t)}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <FormField label="Quantity *" value={txForm.quantity} onChangeText={(v) => setTxForm((f) => ({ ...f, quantity: v }))} keyboardType="numeric" />
        <FormField label="Notes (Optional)" value={txForm.notes} onChangeText={(v) => setTxForm((f) => ({ ...f, notes: v }))} />
      </BottomDrawer>

      <ConfirmDialog visible={Boolean(deleteTarget)} title="Delete Item?" message={`Delete "${deleteTarget?.name ?? ''}"?`} confirmLabel="Delete" destructive loading={deleteMut.isPending} onCancel={() => setDeleteTarget(null)} onConfirm={() => deleteTarget && deleteMut.mutate(deleteTarget.id)} />
    </Screen>
  );
}
