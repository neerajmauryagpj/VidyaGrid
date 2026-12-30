import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { FileDown } from 'lucide-react-native';
import { reportsService } from '@/services/api';
import { PERMISSIONS } from '@/constants';
import { getErrorMessage } from '@/utils/format';
import { Button, Card, Screen, SectionHeader } from '@/components/ui';
import { PermissionGate, UnauthorizedNotice } from '@/components/PermissionGate';
import { useAppToast } from '@/hooks/useAppToast';

export default function ReportsScreen() {
  const appToast = useAppToast();
  const [exporting, setExporting] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const runExport = async (type: 'fee_dues' | 'monthly_attendance' | 'students') => {
    setExporting(type);
    try {
      const res = await reportsService.exportReport(type);
      setPreview(res.csv.slice(0, 800) || '(No rows returned)');
      appToast.success(`${res.row_count} row(s) generated via server Edge Function & logged in audit_logs.`, 'Report Exported');
    } catch (e) {
      appToast.error(getErrorMessage(e), 'Export Failed');
    } finally {
      setExporting(null);
    }
  };

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <PermissionGate
        permission={PERMISSIONS.REPORTS_EXPORT}
        fallback={<UnauthorizedNotice message="Report exports require the reports.export permission." />}
      >
        <SectionHeader title="Server-Side Exports" subtitle="Generated securely via Edge Function & audited" />
        <Card className="mb-3">
          <Text className="text-sm font-bold text-slate-900">Outstanding Fee Dues (CSV)</Text>
          <Text className="mb-3 mt-1 text-xs text-slate-500">Aggregated balances across all open student invoices.</Text>
          <Button label="Export Fee Dues" loading={exporting === 'fee_dues'} onPress={() => void runExport('fee_dues')} icon={<FileDown size={16} color="#FFFFFF" />} />
        </Card>
        <Card className="mb-3">
          <Text className="text-sm font-bold text-slate-900">Monthly Attendance Summary (CSV)</Text>
          <Text className="mb-3 mt-1 text-xs text-slate-500">Current month student attendance percentages.</Text>
          <Button label="Export Attendance" loading={exporting === 'monthly_attendance'} onPress={() => void runExport('monthly_attendance')} icon={<FileDown size={16} color="#FFFFFF" />} />
        </Card>
        <Card className="mb-4">
          <Text className="text-sm font-bold text-slate-900">Student Directory (CSV)</Text>
          <Text className="mb-3 mt-1 text-xs text-slate-500">Authorized student identity records.</Text>
          <Button label="Export Students" loading={exporting === 'students'} onPress={() => void runExport('students')} icon={<FileDown size={16} color="#FFFFFF" />} />
        </Card>
        {preview ? (
          <Card>
            <Text className="mb-2 text-xs font-bold text-slate-700">CSV Preview</Text>
            <View className="rounded-xl bg-slate-900 p-3">
              <Text className="font-mono text-[11px] text-emerald-300">{preview}</Text>
            </View>
          </Card>
        ) : null}
      </PermissionGate>
    </Screen>
  );
}
