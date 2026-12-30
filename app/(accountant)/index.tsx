import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Banknote, BarChart3, Receipt, RotateCcw, Wallet } from 'lucide-react-native';
import { dashboardService } from '@/services/api';
import { formatCurrency, getErrorMessage } from '@/utils/format';
import { Card, ErrorState, LoadingState, MiniBarChart, ModuleTile, Screen, SectionHeader, StatCard } from '@/components/ui';
import { DashboardHeader } from '@/components/DashboardHeader';

export default function AccountantDashboardScreen() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard', 'accountant'],
    queryFn: () => dashboardService.getAccountantDashboard(),
  });
  const nav = (p: string) => router.push(p as never);

  return (
    <Screen headerGradient stickyHeader={<DashboardHeader subtitle="Accountant · Finance & Fees" />}>
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : (
        <>
          <View className="flex-row flex-wrap justify-between">
            <StatCard label="Today Collection" value={formatCurrency(data?.today_collection)} icon={<Banknote size={16} color="#059669" />} accentColor="#059669" />
            <StatCard label="Monthly Collection" value={formatCurrency(data?.monthly_collection)} icon={<Wallet size={16} color="#047857" />} accentColor="#047857" />
            <StatCard label="Outstanding Dues" value={formatCurrency(data?.outstanding_fees)} hint={`${data?.overdue_invoices ?? 0} overdue`} icon={<AlertTriangle size={16} color="#DC2626" />} accentColor="#DC2626" onPress={() => nav('/(shared)/fees')} />
            <StatCard label="Monthly Expenses" value={formatCurrency(data?.monthly_expenses)} hint={`Refunds: ${formatCurrency(data?.monthly_refunds)}`} icon={<RotateCcw size={16} color="#D97706" />} accentColor="#D97706" />
          </View>
          <Card className="mb-4">
            <SectionHeader title="Payment Method Breakdown" subtitle="This month" />
            <MiniBarChart
              data={data?.method_breakdown ?? []}
              color="#059669"
              formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`)}
            />
          </Card>
          <View className="flex-row flex-wrap justify-between">
            <ModuleTile label="Fees & Invoices" subtitle="Collect & allocate" icon={<Receipt size={18} color="#059669" />} color="#059669" onPress={() => nav('/(shared)/fees')} />
            <ModuleTile label="Payroll" subtitle="Staff salaries" icon={<Wallet size={18} color="#4338CA" />} onPress={() => nav('/(shared)/staff')} />
            <ModuleTile label="Reports" subtitle="Export finance CSV" icon={<BarChart3 size={18} color="#334155" />} color="#334155" onPress={() => nav('/(shared)/reports')} />
          </View>
        </>
      )}
    </Screen>
  );
}
