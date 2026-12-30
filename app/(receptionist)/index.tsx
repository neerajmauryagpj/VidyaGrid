import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Bus, Megaphone, UserPlus, Users, Wallet } from 'lucide-react-native';
import { ModuleTile, Screen, SectionHeader } from '@/components/ui';
import { DashboardHeader } from '@/components/DashboardHeader';

export default function ReceptionistDashboardScreen() {
  const nav = (p: string) => router.push(p as never);
  return (
    <Screen headerGradient stickyHeader={<DashboardHeader subtitle="Receptionist · Front Office & Admissions" />}>
      <SectionHeader title="Front Office Modules" subtitle="Enquiries, admissions & directory" />
      <View className="flex-row flex-wrap justify-between">
        <ModuleTile label="Admissions" subtitle="Enquiries & applications" icon={<UserPlus size={18} color="#B45309" />} color="#B45309" onPress={() => nav('/(shared)/admissions')} />
        <ModuleTile label="Students" subtitle="Student directory" icon={<Users size={18} color="#0284C7" />} color="#0284C7" onPress={() => nav('/(shared)/students')} />
        <ModuleTile label="Fee Status" subtitle="Read-only lookup" icon={<Wallet size={18} color="#059669" />} color="#059669" onPress={() => nav('/(shared)/fees')} />
        <ModuleTile label="Transport" subtitle="Routes & stops" icon={<Bus size={18} color="#D97706" />} color="#D97706" onPress={() => nav('/(shared)/transport')} />
        <ModuleTile label="Notices" subtitle="Announcements" icon={<Megaphone size={18} color="#0891B2" />} color="#0891B2" onPress={() => nav('/(shared)/notices')} />
      </View>
    </Screen>
  );
}
