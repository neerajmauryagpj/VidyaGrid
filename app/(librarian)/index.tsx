import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { BookMarked, Megaphone } from 'lucide-react-native';
import { ModuleTile, Screen, SectionHeader } from '@/components/ui';
import { DashboardHeader } from '@/components/DashboardHeader';

export default function LibrarianDashboardScreen() {
  const nav = (p: string) => router.push(p as never);
  return (
    <Screen headerGradient stickyHeader={<DashboardHeader subtitle="Librarian · Catalog & Circulation" />}>
      <SectionHeader title="Library Workspace" />
      <View className="flex-row flex-wrap justify-between">
        <ModuleTile label="Books & Issues" subtitle="Catalog & returns" icon={<BookMarked size={18} color="#9F1239" />} color="#9F1239" onPress={() => nav('/(shared)/library')} />
        <ModuleTile label="Notices" subtitle="Announcements" icon={<Megaphone size={18} color="#0284C7" />} color="#0284C7" onPress={() => nav('/(shared)/notices')} />
      </View>
    </Screen>
  );
}
