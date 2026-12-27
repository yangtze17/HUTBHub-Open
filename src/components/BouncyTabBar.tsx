import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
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
import { SpringPressable } from './Motion';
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

/**
 * 悬浮液态玻璃导航坞 + 独立快捷圆球：
 *  - 左侧悬浮胶囊采样同级 `tabContent`（实时滚动内容在玻璃下折射柔焦），内含丝滑果冻选中气泡 / 实时折射透镜；
 *  - 右侧独立悬浮玻璃圆球一键直达「取快递」，长按呼出侧边栏。
 */
export function BouncyTabBar({ state, navigation }: TabBarLikeProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { open: openDrawer } = useDrawer();
  const { colors, isDark, isLiquidGlass, isTelegram } = useTheme();
  const [dockWidth, setDockWidth] = useState(0);
  const useLensBubble = isLiquidGlass || isTelegram;

  const currentRouteName = state.routes[state.index]?.name ?? 'index';
  const activeTabIdx = VISIBLE_TABS.findIndex((t) => t.name === currentRouteName);
  const safeIdx = activeTabIdx >= 0 ? activeTabIdx : 0;
  const showBubble = activeTabIdx >= 0;

  const slideAnim = useRef(new Animated.Value(safeIdx)).current;
  const stretchX = useRef(new Animated.Value(1)).current;
  const stretchY = useRef(new Animated.Value(1)).current;
  const didMount = useRef(false);

  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      slideAnim.setValue(safeIdx);
      return;
    }
    Animated.parallel([
      Animated.spring(slideAnim, {
        toValue: safeIdx,
        stiffness: 310,
        damping: 22,
        mass: 0.72,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.parallel([
          Animated.timing(stretchX, { toValue: 1.13, duration: 75, useNativeDriver: true }),
          Animated.timing(stretchY, { toValue: 0.93, duration: 75, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.spring(stretchX, { toValue: 1, stiffness: 360, damping: 16, mass: 0.68, useNativeDriver: true }),
          Animated.spring(stretchY, { toValue: 1, stiffness: 360, damping: 16, mass: 0.68, useNativeDriver: true }),
        ]),
      ]),
    ]).start();
  }, [safeIdx, slideAnim, stretchX, stretchY]);

  const onDockLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - dockWidth) > 1) setDockWidth(w);
  };

  const pad = 5;
  const innerW = Math.max(0, dockWidth - pad * 2);
  const tabW = innerW / VISIBLE_TABS.length;

  const translateX = slideAnim.interpolate({
    inputRange: [0, 1, 2, 3],
    outputRange: [0, tabW, tabW * 2, tabW * 3],
    extrapolate: 'clamp',
  });

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) + 8 }]}
    >
      <View style={styles.row} pointerEvents="box-none">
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
                    transform: [{ translateX }, { scaleX: stretchX }, { scaleY: stretchY }],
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
  const pressScale = useRef(new Animated.Value(1)).current;
  const iconPop = useRef(new Animated.Value(1)).current;
  const iconHop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!focused) return;
    Animated.parallel([
      Animated.sequence([
        Animated.timing(iconPop, { toValue: 1.16, duration: 90, useNativeDriver: true }),
        Animated.spring(iconPop, {
          toValue: 1,
          stiffness: 340,
          damping: 12,
          mass: 0.75,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(iconHop, { toValue: -3, duration: 90, useNativeDriver: true }),
        Animated.spring(iconHop, {
          toValue: 0,
          stiffness: 320,
          damping: 13,
          mass: 0.8,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [focused, iconPop, iconHop]);

  const onPressIn = () => {
    Animated.spring(pressScale, {
      toValue: 0.88,
      stiffness: 480,
      damping: 22,
      mass: 0.65,
      useNativeDriver: true,
    }).start();
  };

  const onPressOut = () => {
    Animated.spring(pressScale, {
      toValue: 1,
      stiffness: 300,
      damping: 13,
      mass: 0.75,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={title}
      style={styles.tabBtn}
    >
      <Animated.View style={[styles.tabInner, { transform: [{ scale: pressScale }] }]}>
        <Animated.View style={{ transform: [{ scale: iconPop }, { translateY: iconHop }] }}>
          <Icon
            name={icon}
            size={22}
            color={focused ? activeColor : inactiveColor}
            strokeWidth={focused ? 2.15 : 1.85}
          />
        </Animated.View>
        <Text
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
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    borderRadius: radius.pill,
    position: 'relative',
  },
  orbShadow: {
    width: 64,
    height: 64,
    borderRadius: 32,
    shadowColor: '#000000',
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  orb: {
    width: 64,
    height: 64,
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
    fontSize: 11.5,
    lineHeight: 14,
    includeFontPadding: false,
  },
});
