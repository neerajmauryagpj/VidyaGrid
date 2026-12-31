import React, { useRef, useState } from 'react';
import {
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';

export interface ScrollableTabItem<K extends string> {
  key: K;
  label: string;
}

interface ScrollableTabBarProps<K extends string> {
  tabs: Array<ScrollableTabItem<K>>;
  activeKey: K;
  onSelect: (key: K) => void;
  className?: string;
}

/**
 * Horizontal segmented tab bar that automatically shows left/right chevron arrows
 * whenever tabs overflow beyond the visible viewport width.
 */
export function ScrollableTabBar<K extends string>({
  tabs,
  activeKey,
  onSelect,
  className = 'mb-3',
}: ScrollableTabBarProps<K>) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [scrollX, setScrollX] = useState(0);

  const canScrollLeft = scrollX > 4;
  const canScrollRight = containerWidth > 0 && contentWidth - containerWidth - scrollX > 4;

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setScrollX(e.nativeEvent.contentOffset.x);
  };

  const scrollBy = (direction: 'left' | 'right') => {
    const step = Math.max(containerWidth * 0.65, 140);
    const maxOffset = Math.max(0, contentWidth - containerWidth);
    const nextX =
      direction === 'right'
        ? Math.min(maxOffset, scrollX + step)
        : Math.max(0, scrollX - step);
    scrollRef.current?.scrollTo({ x: nextX, animated: true });
  };

  return (
    <View className={`flex-row items-center rounded-xl bg-slate-200 p-1 ${className}`}>
      {canScrollLeft ? (
        <TouchableOpacity
          onPress={() => scrollBy('left')}
          accessibilityLabel="Show previous tabs"
          hitSlop={6}
          activeOpacity={0.75}
          className="mr-1 h-7 w-6 items-center justify-center rounded-lg bg-white"
          style={{ elevation: 1 }}
        >
          <ChevronLeft size={14} color="#4338CA" strokeWidth={2.5} />
        </TouchableOpacity>
      ) : null}

      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
        onContentSizeChange={(w) => setContentWidth(w)}
        className="flex-1 flex-grow"
        contentContainerStyle={{ flexGrow: 1, flexDirection: 'row', gap: 2 }}
      >
        {tabs.map((t) => {
          const active = activeKey === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => onSelect(t.key)}
              activeOpacity={0.8}
              className={`min-w-[76px] flex-1 items-center justify-center rounded-lg px-2.5 py-2 ${
                active ? 'bg-white' : 'bg-transparent'
              }`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text
                className={`text-[11px] font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}
                numberOfLines={1}
              >
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {canScrollRight ? (
        <TouchableOpacity
          onPress={() => scrollBy('right')}
          accessibilityLabel="Show more tabs"
          hitSlop={6}
          activeOpacity={0.75}
          className="ml-1 h-7 w-6 items-center justify-center rounded-lg bg-white"
          style={{ elevation: 1 }}
        >
          <ChevronRight size={14} color="#4338CA" strokeWidth={2.5} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
