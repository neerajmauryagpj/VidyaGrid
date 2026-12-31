import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';

/**
 * Reusable bordered section card for structured multi-section ERP forms
 * (Student Info, Academic, Parent, Address).
 */
export function FormSection({
  step,
  title,
  subtitle,
  icon,
  children,
  defaultExpanded = true,
}: {
  step?: number;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <View className="mb-3 overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <TouchableOpacity
        activeOpacity={0.82}
        onPress={() => setExpanded((v) => !v)}
        className="flex-row items-center justify-between bg-slate-50 px-3.5 py-2.5"
      >
        <View className="flex-1 flex-row items-center pr-2">
          <View className="h-8 w-8 items-center justify-center rounded-xl bg-indigo-50">
            {icon}
          </View>
          <View className="ml-2.5 flex-1">
            <Text className="text-xs font-extrabold text-slate-900" numberOfLines={1}>
              {step ? `${step}. ${title}` : title}
            </Text>
            {subtitle ? (
              <Text className="text-[10px] text-slate-500" numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
        {expanded ? (
          <ChevronUp size={16} color="#64748B" />
        ) : (
          <ChevronDown size={16} color="#64748B" />
        )}
      </TouchableOpacity>

      {expanded ? (
        <View className="border-t border-slate-100 px-3.5 pb-1 pt-3">
          {children}
        </View>
      ) : null}
    </View>
  );
}
