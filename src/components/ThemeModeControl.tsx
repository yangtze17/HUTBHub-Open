import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, findNodeHandle, type GestureResponderEvent } from 'react-native';
import { THEME_MODE_OPTIONS, useTheme, type ThemeRevealOrigin } from '@/providers/ThemeProvider';
import { Icon } from './Icon';
import { LiquidGlass } from './LiquidGlass';
import { SlidingSegment, SpringPressable } from './Motion';
import { hapticTap } from '@/services/haptics';
import type { ThemeMode } from '@/theme';

const SEGMENT_OPTIONS = THEME_MODE_OPTIONS.map((o) => ({
  value: o.mode as ThemeMode,
  label: o.label,
  icon: o.icon,
}));

/**
 * Q 弹滑动胶囊三态主题切换（浅色 · 深色 · 随系统）：
 * 点击任意选项触发 Telegram 双向圆形羽化主题切换（切深色向外扩散，切浅色向中心收回）。
 */
export function ThemeModeControl({ compact = false }: { compact?: boolean }) {
  const { mode, setMode, isTransitioning } = useTheme();
  return (
    <SlidingSegment<ThemeMode>
      options={SEGMENT_OPTIONS}
      value={mode}
      onChange={(next: ThemeMode, origin?: ThemeRevealOrigin) => setMode(next, origin)}
      compact={compact}
      disabled={isTransitioning}
    />
  );
}

/**
 * Glasmio 顶栏悬浮液态玻璃日/夜切换圆球（对齐 Telegram 双向扩散/收回 + 太阳/月亮平滑旋转换形）：
 * 将按钮原生 viewTag（findNodeHandle）直接传给 Android 原生层，由 DecorView 同坐标系实测按钮精准物理圆心，
 * 彻底消除 RN Fabric `measureInWindow` 减去状态栏高度导致的圆心偏上问题。
 */
const THEME_TAP_COOLDOWN_MS = 880;

export function QuickThemeOrb({ size = 44 }: { size?: number }) {
  const { colors, isDark, isTransitioning, toggleLightDark } = useTheme();
  const anchorRef = useRef<View>(null);
  const spin = useRef(new Animated.Value(isDark ? 1 : 0)).current;
  const tapLockUntilRef = useRef(0);

  useEffect(() => {
    Animated.spring(spin, {
      toValue: isDark ? 1 : 0,
      stiffness: 180,
      damping: 18,
      mass: 0.9,
      useNativeDriver: true,
    }).start();
  }, [isDark, spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  const handlePress = (e?: GestureResponderEvent) => {
    const now = Date.now();
    if (isTransitioning || now < tapLockUntilRef.current) {
      return;
    }
    tapLockUntilRef.current = now + THEME_TAP_COOLDOWN_MS;
    hapticTap();
    const tag = findNodeHandle(anchorRef.current);
    const anchorTag = typeof tag === 'number' && tag > 0 ? tag : undefined;
    const touchX = e?.nativeEvent?.pageX;
    const touchY = e?.nativeEvent?.pageY;
    const touchOrigin: ThemeRevealOrigin = {
      x: typeof touchX === 'number' && Number.isFinite(touchX) ? touchX : undefined,
      y: typeof touchY === 'number' && Number.isFinite(touchY) ? touchY : undefined,
      anchorTag,
    };

    // 若已拿到原生 anchorTag，原生层直接用 anchorView.getLocationInWindow 零误差对齐圆心，同时立即响应无额外异步测量延迟
    if (anchorTag) {
      toggleLightDark(touchOrigin);
      return;
    }

    // 非原生兜底：使用 `measure`（返回相对 ReactRoot 的 pageX/pageY，不减状态栏高度）
    if (anchorRef.current && typeof anchorRef.current.measure === 'function') {
      anchorRef.current.measure((_x, _y, w, h, pageX, pageY) => {
        if (Number.isFinite(pageX) && Number.isFinite(pageY) && w > 0 && h > 0) {
          toggleLightDark({ x: pageX + w * 0.5, y: pageY + h * 0.5 });
        } else {
          toggleLightDark(touchOrigin);
        }
      });
      return;
    }
    toggleLightDark(touchOrigin);
  };

  return (
    <View
      ref={anchorRef}
      collapsable={false}
      pointerEvents={isTransitioning ? 'none' : 'auto'}
      style={{ width: size, height: size, borderRadius: size / 2 }}
    >
      <SpringPressable
        onPress={handlePress}
        disabled={isTransitioning}
        scaleTo={0.88}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityState={{ disabled: isTransitioning }}
        accessibilityLabel={isDark ? '切换到日间模式' : '切换到夜间模式'}
        style={[
          orbStyles.shadowWrap,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            shadowOpacity: isDark ? 0.36 : 0.08,
          },
        ]}
      >
        <LiquidGlass
          variant="button"
          backdrop="ambient"
          cornerRadius={size / 2}
          style={[orbStyles.orb, { width: size, height: size, borderRadius: size / 2 }]}
        >
          <Animated.View style={{ transform: [{ rotate }] }}>
            <Icon
              name={isDark ? 'sun' : 'moon'}
              size={20}
              color={colors.ink}
              strokeWidth={1.85}
            />
          </Animated.View>
        </LiquidGlass>
      </SpringPressable>
    </View>
  );
}

const orbStyles = StyleSheet.create({
  shadowWrap: {
    shadowColor: '#000000',
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  orb: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
