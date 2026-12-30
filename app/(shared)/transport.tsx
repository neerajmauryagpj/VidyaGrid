import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bus, Search, UserCheck, X } from 'lucide-react-native';
import { schoolService, studentsService, transportService } from '@/services/api';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { useAppToast } from '@/hooks/useAppToast';
import type { TransportRoute } from '@/types/database';
import { formatCurrency, getErrorMessage } from '@/utils/format';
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
import { PersonAvatar, PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { SelectDropdown, type DropdownOption } from '@/components/SelectDropdown';

type TransportTab = 'routes' | 'vehicles' | 'drivers' | 'students';
const PAGE_SIZE = 15;

export default function TransportScreen() {
  const { profile, hasPermission } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();
  const schoolId = profile?.school_id ?? '';
  const canManage = hasPermission(PERMISSIONS.TRANSPORT_MANAGE);

  const [tab, setTab] = useState<TransportTab>('routes');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  // Drawers
  const [routeOpen, setRouteOpen] = useState(false);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [routeErr, setRouteErr] = useState<string | null>(null);
  const [routeForm, setRouteForm] = useState({ name: '', vehicle_id: '', driver_id: '', monthly_fee: '0' });

  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [vehicleErr, setVehicleErr] = useState<string | null>(null);
  const [vehicleForm, setVehicleForm] = useState({ vehicle_number: '', vehicle_type: 'bus', capacity: '40' });

  const [driverOpen, setDriverOpen] = useState(false);
  const [driverErr, setDriverErr] = useState<string | null>(null);
  const [driverForm, setDriverForm] = useState({ full_name: '', phone: '', license_number: '' });

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignErr, setAssignErr] = useState<string | null>(null);
  const [assignForm, setAssignForm] = useState({ student_id: '', route_id: '' });

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'route'; id: string; label: string }
    | { kind: 'vehicle'; id: string; label: string }
    | { kind: 'driver'; id: string; label: string }
    | { kind: 'assignment'; id: string; label: string }
    | null
  >(null);

  const sessionsQ = useQuery({ queryKey: ['sessions'], queryFn: () => schoolService.getSessions(), staleTime: 0 });
  const routesQ = useQuery({ queryKey: ['transport-routes'], queryFn: () => transportService.getRoutes(), staleTime: 0, refetchOnMount: 'always' });
  const vehiclesQ = useQuery({ queryKey: ['transport-vehicles'], queryFn: () => transportService.getVehicles(), enabled: tab === 'vehicles' || routeOpen, staleTime: 0 });
  const driversQ = useQuery({ queryKey: ['transport-drivers'], queryFn: () => transportService.getDrivers(), enabled: tab === 'drivers' || routeOpen, staleTime: 0 });
  const assignsQ = useQuery({ queryKey: ['transport-assignments'], queryFn: () => transportService.getStudentAssignments(), enabled: tab === 'students', staleTime: 0 });
  const studentsQ = useQuery({
    queryKey: ['students-picker-transport'],
    queryFn: () => studentsService.listPaged({ status: 'active', page: 0, pageSize: 100 }),
    enabled: assignOpen,
    staleTime: 0,
  });

  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active) ?? sessionsQ.data?.[0];

  const vehicleOptions = useMemo<DropdownOption[]>(
    () => (vehiclesQ.data ?? []).map((v) => ({ id: v.id, label: v.vehicle_number, badge: `${v.capacity} seats` })),
    [vehiclesQ.data]
  );
  const driverOptions = useMemo<DropdownOption[]>(
    () => (driversQ.data ?? []).map((d) => ({ id: d.id, label: d.full_name, subtitle: d.phone })),
    [driversQ.data]
  );
  const routeOptions = useMemo<DropdownOption[]>(
    () => (routesQ.data ?? []).map((r) => ({ id: r.id, label: r.name, badge: `${formatCurrency(r.monthly_fee)}/mo` })),
    [routesQ.data]
  );
  const studentOptions = useMemo<PersonOption[]>(
    () =>
      (studentsQ.data?.items ?? []).map((s) => ({
        id: s.id,
        name: `${s.first_name} ${s.last_name}`.trim(),
        subtitle: s.admission_number,
      })),
    [studentsQ.data]
  );

  const refreshAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['transport-routes'] }),
      qc.invalidateQueries({ queryKey: ['transport-vehicles'] }),
      qc.invalidateQueries({ queryKey: ['transport-drivers'] }),
      qc.invalidateQueries({ queryKey: ['transport-assignments'] }),
    ]);
  };

  const saveRouteMut = useMutation({
    mutationFn: async () => {
      if (!routeForm.name.trim()) throw new Error('Route name is required.');
      const fee = Number(routeForm.monthly_fee || '0');
      if (!Number.isFinite(fee) || fee < 0) throw new Error('Enter a valid monthly fee.');
      const payload = {
        name: routeForm.name.trim(),
        vehicle_id: routeForm.vehicle_id || null,
        driver_id: routeForm.driver_id || null,
        monthly_fee: fee,
      };
      if (editingRouteId) return transportService.updateRoute(editingRouteId, payload);
      if (!schoolId) throw new Error('School context missing.');
      return transportService.createRoute({ school_id: schoolId, ...payload });
    },
    onSuccess: async () => {
      setRouteOpen(false);
      setEditingRouteId(null);
      await refreshAll();
      appToast.success('Route saved.');
    },
    onError: (e) => setRouteErr(getErrorMessage(e)),
  });

  const saveVehicleMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School context missing.');
      if (!vehicleForm.vehicle_number.trim()) throw new Error('Vehicle number required.');
      const cap = Number(vehicleForm.capacity);
      if (!Number.isInteger(cap) || cap <= 0) throw new Error('Enter valid seating capacity.');
      return transportService.createVehicle({
        school_id: schoolId,
        vehicle_number: vehicleForm.vehicle_number.trim().toUpperCase(),
        vehicle_type: vehicleForm.vehicle_type,
        capacity: cap,
      });
    },
    onSuccess: async () => {
      setVehicleOpen(false);
      await refreshAll();
      appToast.success('Vehicle added.');
    },
    onError: (e) => setVehicleErr(getErrorMessage(e)),
  });

  const saveDriverMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School context missing.');
      if (!driverForm.full_name.trim() || !driverForm.phone.trim() || !driverForm.license_number.trim()) {
        throw new Error('Full name, phone, and license number are required.');
      }
      return transportService.createDriver({
        school_id: schoolId,
        full_name: driverForm.full_name.trim(),
        phone: driverForm.phone.trim(),
        license_number: driverForm.license_number.trim().toUpperCase(),
      });
    },
    onSuccess: async () => {
      setDriverOpen(false);
      await refreshAll();
      appToast.success('Driver added.');
    },
    onError: (e) => setDriverErr(getErrorMessage(e)),
  });

  const assignMut = useMutation({
    mutationFn: async () => {
      if (!schoolId || !activeSession?.id) throw new Error('Active session missing.');
      if (!assignForm.student_id || !assignForm.route_id) throw new Error('Select both student and route.');
      return transportService.assignStudent({
        school_id: schoolId,
        session_id: activeSession.id,
        student_id: assignForm.student_id,
        route_id: assignForm.route_id,
      });
    },
    onSuccess: async () => {
      setAssignOpen(false);
      await refreshAll();
      appToast.success('Student assigned to transport route.');
    },
    onError: (e) => setAssignErr(getErrorMessage(e)),
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) return;
      if (deleteTarget.kind === 'route') await transportService.deleteRoute(deleteTarget.id);
      else if (deleteTarget.kind === 'vehicle') await transportService.deleteVehicle(deleteTarget.id);
      else if (deleteTarget.kind === 'driver') await transportService.deleteDriver(deleteTarget.id);
      else await transportService.removeStudentAssignment(deleteTarget.id);
    },
    onSuccess: async () => {
      setDeleteTarget(null);
      await refreshAll();
      appToast.success('Removed.');
    },
    onError: (e) => {
      setDeleteTarget(null);
      appToast.error(getErrorMessage(e));
    },
  });

  const qLower = search.trim().toLowerCase();
  const filteredRoutes = (routesQ.data ?? []).filter((r) => !qLower || r.name.toLowerCase().includes(qLower));
  const filteredVehicles = (vehiclesQ.data ?? []).filter((v) => !qLower || v.vehicle_number.toLowerCase().includes(qLower));
  const filteredDrivers = (driversQ.data ?? []).filter((d) => !qLower || d.full_name.toLowerCase().includes(qLower) || d.phone.includes(qLower));
  const filteredAssigns = (assignsQ.data ?? []).filter((a) => {
    if (!qLower) return true;
    const s = a.students ? `${a.students.first_name} ${a.students.last_name}`.toLowerCase() : '';
    return s.includes(qLower) || (a.transport_routes?.name ?? '').toLowerCase().includes(qLower);
  });

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
        {([
          { key: 'routes', label: 'Routes' },
          { key: 'vehicles', label: 'Vehicles' },
          { key: 'drivers', label: 'Drivers' },
          { key: 'students', label: 'Students' },
        ] as const).map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => { setTab(t.key); setSearch(''); setLimit(PAGE_SIZE); }}
              className={`flex-1 items-center rounded-lg py-2.5 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-[11px] font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
        <Search size={15} color="#64748B" />
        <TextInput
          value={search}
          onChangeText={(v) => { setSearch(v); setLimit(PAGE_SIZE); }}
          placeholder={`Search ${tab}...`}
          placeholderTextColor="#94A3B8"
          className="ml-2 min-h-[40px] flex-1 text-xs text-slate-900"
        />
        {search ? <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}><X size={15} color="#64748B" /></TouchableOpacity> : null}
      </View>

      {tab === 'routes' ? (
        <>
          <ModuleTopBar
            title="Transport Routes"
            subtitle={`${filteredRoutes.length} route${filteredRoutes.length === 1 ? '' : 's'}`}
            actionLabel="Add Route"
            onAction={() => { setEditingRouteId(null); setRouteErr(null); setRouteForm({ name: '', vehicle_id: '', driver_id: '', monthly_fee: '0' }); setRouteOpen(true); }}
            hideAction={!canManage}
          />
          {routesQ.isLoading ? <LoadingState /> : routesQ.error ? <ErrorState message={getErrorMessage(routesQ.error)} onRetry={() => void routesQ.refetch()} /> : filteredRoutes.length === 0 ? <EmptyState title="No transport routes" /> : (
            <>
              {filteredRoutes.slice(0, limit).map((r: TransportRoute) => (
                <Card key={r.id} className="mb-3">
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-sm font-bold text-slate-900">{r.name}</Text>
                      <Text className="text-[11px] text-slate-500">
                        Vehicle: {r.vehicles?.vehicle_number ?? 'Unassigned'} · Driver: {r.drivers?.full_name ?? '—'}
                      </Text>
                    </View>
                    <Badge label={`${formatCurrency(r.monthly_fee)}/mo`} tone="info" />
                  </View>
                  {canManage ? (
                    <View className="mt-2.5 flex-row justify-end border-t border-slate-100 pt-2">
                      <RowActions
                        onEdit={() => {
                          setEditingRouteId(r.id);
                          setRouteErr(null);
                          setRouteForm({ name: r.name, vehicle_id: '', driver_id: '', monthly_fee: String(r.monthly_fee) });
                          setRouteOpen(true);
                        }}
                        onDelete={() => setDeleteTarget({ kind: 'route', id: r.id, label: r.name })}
                      />
                    </View>
                  ) : null}
                </Card>
              ))}
              <LoadMoreBar shown={Math.min(limit, filteredRoutes.length)} total={filteredRoutes.length} hasMore={limit < filteredRoutes.length} onLoadMore={() => setLimit((n) => n + PAGE_SIZE)} label="routes" />
            </>
          )}
        </>
      ) : null}

      {tab === 'vehicles' ? (
        <>
          <ModuleTopBar
            title="Vehicles"
            subtitle={`${filteredVehicles.length} registered`}
            actionLabel="Add Vehicle"
            onAction={() => { setVehicleErr(null); setVehicleForm({ vehicle_number: '', vehicle_type: 'bus', capacity: '40' }); setVehicleOpen(true); }}
            hideAction={!canManage}
          />
          {vehiclesQ.isLoading ? <LoadingState /> : vehiclesQ.error ? <ErrorState message={getErrorMessage(vehiclesQ.error)} onRetry={() => void vehiclesQ.refetch()} /> : filteredVehicles.length === 0 ? <EmptyState title="No vehicles added" /> : (
            <>
              {filteredVehicles.slice(0, limit).map((v) => (
                <Card key={v.id} className="mb-2.5 flex-row items-center justify-between">
                  <View className="flex-1 flex-row items-center pr-2">
                    <Bus size={18} color="#4338CA" />
                    <View className="ml-2.5">
                      <Text className="text-sm font-bold text-slate-900">{v.vehicle_number}</Text>
                      <Text className="text-[11px] text-slate-500 capitalize">{v.vehicle_type} · {v.capacity} seats</Text>
                    </View>
                  </View>
                  {canManage ? <RowActions compact onDelete={() => setDeleteTarget({ kind: 'vehicle', id: v.id, label: v.vehicle_number })} /> : null}
                </Card>
              ))}
              <LoadMoreBar shown={Math.min(limit, filteredVehicles.length)} total={filteredVehicles.length} hasMore={limit < filteredVehicles.length} onLoadMore={() => setLimit((n) => n + PAGE_SIZE)} label="vehicles" />
            </>
          )}
        </>
      ) : null}

      {tab === 'drivers' ? (
        <>
          <ModuleTopBar
            title="Drivers"
            subtitle={`${filteredDrivers.length} registered`}
            actionLabel="Add Driver"
            onAction={() => { setDriverErr(null); setDriverForm({ full_name: '', phone: '', license_number: '' }); setDriverOpen(true); }}
            hideAction={!canManage}
          />
          {driversQ.isLoading ? <LoadingState /> : driversQ.error ? <ErrorState message={getErrorMessage(driversQ.error)} onRetry={() => void driversQ.refetch()} /> : filteredDrivers.length === 0 ? <EmptyState title="No drivers added" /> : (
            <>
              {filteredDrivers.slice(0, limit).map((d) => (
                <Card key={d.id} className="mb-2.5 flex-row items-center justify-between">
                  <View className="flex-1 flex-row items-center pr-2">
                    <PersonAvatar name={d.full_name} size={36} />
                    <View className="ml-2.5">
                      <Text className="text-sm font-bold text-slate-900">{d.full_name}</Text>
                      <Text className="text-[11px] text-slate-500">{d.phone} · License {d.license_number}</Text>
                    </View>
                  </View>
                  {canManage ? <RowActions compact onDelete={() => setDeleteTarget({ kind: 'driver', id: d.id, label: d.full_name })} /> : null}
                </Card>
              ))}
              <LoadMoreBar shown={Math.min(limit, filteredDrivers.length)} total={filteredDrivers.length} hasMore={limit < filteredDrivers.length} onLoadMore={() => setLimit((n) => n + PAGE_SIZE)} label="drivers" />
            </>
          )}
        </>
      ) : null}

      {tab === 'students' ? (
        <>
          <ModuleTopBar
            title="Student Transport"
            subtitle={`${filteredAssigns.length} assigned`}
            actionLabel="Assign Student"
            onAction={() => { setAssignErr(null); setAssignForm({ student_id: '', route_id: routesQ.data?.[0]?.id ?? '' }); setAssignOpen(true); }}
            hideAction={!canManage}
          />
          {assignsQ.isLoading ? <LoadingState /> : assignsQ.error ? <ErrorState message={getErrorMessage(assignsQ.error)} onRetry={() => void assignsQ.refetch()} /> : filteredAssigns.length === 0 ? <EmptyState title="No students assigned to routes" /> : (
            <>
              {filteredAssigns.slice(0, limit).map((a) => {
                const sName = a.students ? `${a.students.first_name} ${a.students.last_name}` : 'Student';
                return (
                  <Card key={a.id} className="mb-2.5 flex-row items-center justify-between">
                    <View className="flex-1 flex-row items-center pr-2">
                      <PersonAvatar name={sName} size={36} />
                      <View className="ml-2.5">
                        <Text className="text-sm font-bold text-slate-900">{sName}</Text>
                        <Text className="text-[11px] text-slate-500">
                          {a.transport_routes?.name ?? 'Route'} · {formatCurrency(a.transport_routes?.monthly_fee ?? 0)}/mo
                        </Text>
                      </View>
                    </View>
                    {canManage ? <RowActions compact onDelete={() => setDeleteTarget({ kind: 'assignment', id: a.id, label: sName })} /> : null}
                  </Card>
                );
              })}
              <LoadMoreBar shown={Math.min(limit, filteredAssigns.length)} total={filteredAssigns.length} hasMore={limit < filteredAssigns.length} onLoadMore={() => setLimit((n) => n + PAGE_SIZE)} label="assignments" />
            </>
          )}
        </>
      ) : null}

      <BottomDrawer visible={routeOpen} title={editingRouteId ? 'Edit Route' : 'Add Route'} error={routeErr} onClose={() => setRouteOpen(false)} footer={<Button label="Save Route" loading={saveRouteMut.isPending} onPress={() => saveRouteMut.mutate()} />}>
        <FormField label="Route Name *" value={routeForm.name} onChangeText={(v) => setRouteForm((f) => ({ ...f, name: v }))} placeholder="e.g. North City Express" />
        <FormField label="Monthly Fee (INR) *" value={routeForm.monthly_fee} onChangeText={(v) => setRouteForm((f) => ({ ...f, monthly_fee: v }))} keyboardType="numeric" />
        <SelectDropdown label="Vehicle (Optional)" value={routeForm.vehicle_id} onChange={(id) => setRouteForm((f) => ({ ...f, vehicle_id: id }))} options={vehicleOptions} allowClear clearLabel="Unassigned" icon={<Bus size={15} color="#4338CA" />} />
        <SelectDropdown label="Driver (Optional)" value={routeForm.driver_id} onChange={(id) => setRouteForm((f) => ({ ...f, driver_id: id }))} options={driverOptions} allowClear clearLabel="Unassigned" icon={<UserCheck size={15} color="#4338CA" />} />
      </BottomDrawer>

      <BottomDrawer visible={vehicleOpen} title="Add Vehicle" error={vehicleErr} onClose={() => setVehicleOpen(false)} footer={<Button label="Save Vehicle" loading={saveVehicleMut.isPending} onPress={() => saveVehicleMut.mutate()} />}>
        <FormField label="Vehicle Number *" value={vehicleForm.vehicle_number} onChangeText={(v) => setVehicleForm((f) => ({ ...f, vehicle_number: v }))} placeholder="e.g. UP32-AB-1234" />
        <FormField label="Type" value={vehicleForm.vehicle_type} onChangeText={(v) => setVehicleForm((f) => ({ ...f, vehicle_type: v }))} placeholder="bus / van" />
        <FormField label="Capacity (Seats) *" value={vehicleForm.capacity} onChangeText={(v) => setVehicleForm((f) => ({ ...f, capacity: v }))} keyboardType="number-pad" />
      </BottomDrawer>

      <BottomDrawer visible={driverOpen} title="Add Driver" error={driverErr} onClose={() => setDriverOpen(false)} footer={<Button label="Save Driver" loading={saveDriverMut.isPending} onPress={() => saveDriverMut.mutate()} />}>
        <FormField label="Full Name *" value={driverForm.full_name} onChangeText={(v) => setDriverForm((f) => ({ ...f, full_name: v }))} />
        <FormField label="Phone *" value={driverForm.phone} onChangeText={(v) => setDriverForm((f) => ({ ...f, phone: v }))} keyboardType="phone-pad" />
        <FormField label="License Number *" value={driverForm.license_number} onChangeText={(v) => setDriverForm((f) => ({ ...f, license_number: v }))} />
      </BottomDrawer>

      <BottomDrawer visible={assignOpen} title="Assign Student to Route" error={assignErr} onClose={() => setAssignOpen(false)} footer={<Button label="Assign Route" loading={assignMut.isPending} onPress={() => assignMut.mutate()} />}>
        <PersonSelectField label="Student *" value={assignForm.student_id} onChange={(id) => setAssignForm((f) => ({ ...f, student_id: id }))} options={studentOptions} placeholder="Select student" />
        <SelectDropdown label="Route *" value={assignForm.route_id} onChange={(id) => setAssignForm((f) => ({ ...f, route_id: id }))} options={routeOptions} icon={<Bus size={15} color="#4338CA" />} />
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title="Confirm Removal"
        message={`Remove "${deleteTarget?.label ?? ''}"?`}
        confirmLabel="Remove"
        destructive
        loading={deleteMut.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteMut.mutate()}
      />
    </Screen>
  );
}
