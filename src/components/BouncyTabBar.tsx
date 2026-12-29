import React, { useLayoutEffect, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, spacing } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useDrawer } from '@/providers/DrawerProvider';
import { Icon } from './Icon';
import { LiquidGlass } from './LiquidGlass';
import { SpringPressable, usePressFeedback, useReducedMotion } from './Motion';
import { hapticLongPress, hapticTick } from '@/services/haptics';
import { openNativeAgora } from '@/services/nativeBridge';

interface TabBarLikeProps {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  navigation: {
    emit: (event: { type: 'tabPress'; target: string; canPreventDefault: true }) => {
      defaultPrevented?: boolean;
    };
    navigate: (name: string) => void;
  };
}

const VISIBLE_TABS = [
  { name: 'index', title: '今日', icon: 'home' },
  { name: 'schedule', title: '课表', icon: 'calendar' },
  { name: 'ai', title: 'AI', icon: 'spark' },
  { name: 'life', title: '生活', icon: 'globe' },
] as const;

export const FLOATING_TAB_CLEARANCE = 114;
const DOCK_HEIGHT = 64;
const dockBottom = (safeBottom: number) => Math.max(safeBottom, 10) + 8;

/** 需避开整块导航的滚动视口与导航本身共用尺寸，保留一行小间距。 */
export const tabReadingInset = (safeBottom: number) => dockBottom(safeBottom) + DOCK_HEIGHT + spacing.sm;

/**
 * Glasmio / iOS 26 悬浮液态玻璃导航坞 + 独立快捷圆球：
 *  - 左侧悬浮胶囊采样同级 `tabContent`（实时滚动内容在玻璃下折射柔焦），内含丝滑果冻选中气泡；
 *  - 右侧独立悬浮玻璃圆球一键直达「取快递快捷入口」，长按呼出侧边栏（对齐 Glasmio Home Dock 经典双体结构）。
 */
export function BouncyTabBar({ state, navigation }: TabBarLikeProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { open: openDrawer } = useDrawer();
  const { colors, isDark, isLiquidGlass, isTelegram } = useTheme();
  const [dockWidth, setDockWidth] = useState(0);
  const reduced = useReducedMotion();
  const useLensBubble = isLiquidGlass || isTelegram;

  const currentRouteName = state.routes[state.index]?.name ?? 'index';
  const activeTabIdx = VISIBLE_TABS.findIndex((t) => t.name === currentRouteName);
  const safeIdx = activeTabIdx >= 0 ? activeTabIdx : 0;
  const showBubble = activeTabIdx >= 0;

  const [slideAnim] = useState(() => new Animated.Value(safeIdx));

  // Animate the selected tab indicator while honoring reduced-motion preferences.
  useLayoutEffect(() => {
    if (reduced) {
      slideAnim.setValue(safeIdx);
      return;
    }
    const slide = Animated.timing(slideAnim, {
      toValue: safeIdx,
      duration: 245,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      useNativeDriver: true,
    });
    slide.start();
    return () => slide.stop();
  }, [safeIdx, slideAnim, reduced]);

  const onDockLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - dockWidth) > 1) setDockWidth(w);
  };

  const pad = 5;
  const innerW = Math.max(0, dockWidth - pad * 2);
  const tabW = innerW / VISIBLE_TABS.length;

  const translateX = useMemo(() => slideAnim.interpolate({
    inputRange: [0, 1, 2, 3],
    outputRange: [0, tabW, tabW * 2, tabW * 3],
    extrapolate: 'clamp',
  }), [slideAnim, tabW]);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: dockBottom(insets.bottom) }]}
    >
      <View style={styles.row} pointerEvents="box-none">
        {/* 左侧悬浮液态玻璃主导航胶囊 */}
        <View
          style={[
            styles.dockShadow,
            { shadowOpacity: isDark ? 0.50 : 0.14 },
          ]}
        >
          <LiquidGlass
            variant="dock"
            backdrop="tabContent"
            interactive
            cornerRadius={isTelegram ? 28 : 32}
            onLayout={onDockLayout}
            style={styles.dock}
          >
            {showBubble && tabW > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.bubble,
                  {
                    width: tabW,
                    left: pad,
                    top: pad,
                    bottom: pad,
                    borderRadius: isTelegram ? 23 : radius.pill,
                    backgroundColor: useLensBubble
                      ? 'transparent'
                      : isDark
                        ? 'rgba(255, 255, 255, 0.11)'
                        : 'rgba(0, 0, 0, 0.065)',
                    borderColor: 'transparent',
                    transform: [{ translateX }],
                  },
                ]}
              >
                {useLensBubble && (
                  <LiquidGlass
                    variant="lens"
                    backdrop="tabContent"
                    cornerRadius={isTelegram ? 23 : 27}
                    style={styles.lensFill}
                  />
                )}
              </Animated.View>
            )}

            {VISIBLE_TABS.map((tab, idx) => {
              const focused = activeTabIdx === idx;
              const onPress = () => {
                const route = state.routes.find((r) => r.name === tab.name);
                if (!route) return;
                if (tab.name === 'ai') {
                  hapticTick();
                  void openNativeAgora().then((ok) => {
                    if (!ok) navigation.navigate(route.name);
                  });
                  return;
                }
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) {
                  hapticTick();
                  navigation.navigate(route.name);
                }
              };
              return (
                <BouncyTabItem
                  key={tab.name}
                  icon={tab.icon}
                  title={tab.title}
                  focused={focused}
                  activeColor={colors.primary}
                  inactiveColor={isDark ? 'rgba(244, 247, 251, 0.72)' : 'rgba(15, 23, 42, 0.72)'}
                  onPress={onPress}
                />
              );
            })}
          </LiquidGlass>
        </View>

        {/* 右侧独立悬浮玻璃快捷球（一键取快递，长按开侧边栏） */}
        <SpringPressable
          onPress={() => router.push('/express')}
          onLongPress={() => {
            hapticLongPress();
            openDrawer();
          }}
          scaleTo={0.88}
          accessibilityRole="button"
          accessibilityLabel="取快递快捷入口"
          style={[
            styles.orbShadow,
            { shadowOpacity: isDark ? 0.50 : 0.14 },
          ]}
        >
          <LiquidGlass
            variant="dock"
            backdrop="tabContent"
            interactive
            cornerRadius={isTelegram ? 28 : 32}
            style={styles.orb}
          >
            <Icon name="package" size={23} color={isTelegram ? colors.primary : colors.ink} strokeWidth={1.95} />
          </LiquidGlass>
        </SpringPressable>
      </View>
    </View>
  );
}

function BouncyTabItem({
  icon,
  title,
  focused,
  activeColor,
  inactiveColor,
  onPress,
}: {
  icon: string;
  title: string;
  focused: boolean;
  activeColor: string;
  inactiveColor: string;
  onPress: () => void;
}) {
  const feedback = usePressFeedback(0.94);
  const reduced = useReducedMotion();
  const [focus] = useState(() => new Animated.Value(focused ? 1 : 0));

  useLayoutEffect(() => {
    const toValue = focused ? 1 : 0;
    if (reduced) {
      focus.setValue(toValue);
      return;
    }
    const animation = Animated.timing(focus, {
      toValue,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [focus, focused, reduced]);

  const iconScale = useMemo(() => focus.interpolate({
    inputRange: [0, 1], outputRange: [0.98, 1.05],
  }), [focus]);

  return (
    <Pressable
      onPress={onPress}
      onPressIn={feedback.onPressIn}
      onPressOut={feedback.onPressOut}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={title}
      style={styles.tabBtn}
    >
      <Animated.View style={[styles.tabInner, feedback.style]}>
        <Animated.View style={{ transform: [{ scale: iconScale }] }}>
          <Icon
            name={icon}
            size={22}
            color={focused ? activeColor : inactiveColor}
            strokeWidth={focused ? 2.15 : 1.85}
          />
        </Animated.View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={[
            styles.tabLabel,
            {
              color: focused ? activeColor : inactiveColor,
              fontWeight: focused ? '700' : '600',
            },
          ]}
        >
          {title}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  row: {
    width: '100%',
    maxWidth: 424,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dockShadow: {
    flex: 1,
    borderRadius: radius.pill,
    shadowColor: '#000000',
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  dock: {
    width: '100%',
    height: DOCK_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    borderRadius: radius.pill,
    position: 'relative',
  },
  orbShadow: {
    width: DOCK_HEIGHT,
    height: DOCK_HEIGHT,
    borderRadius: 32,
    shadowColor: '#000000',
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  orb: {
    width: DOCK_HEIGHT,
    height: DOCK_HEIGHT,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    position: 'absolute',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  lensFill: {
    flex: 1,
    borderRadius: radius.pill,
  },
  tabBtn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  tabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 12,
    lineHeight: 15,
    includeFontPadding: false,
  },
});
