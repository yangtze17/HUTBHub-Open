import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  View,
  findNodeHandle,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Circle, Defs, G, Line, Mask, Rect } from 'react-native-svg';
import {
  THEME_MODE_OPTIONS,
  UI_STYLE_OPTIONS,
  useTheme,
  type ThemeRevealOrigin,
} from '@/providers/ThemeProvider';
import { Icon } from './Icon';
import { LiquidGlass } from './LiquidGlass';
import { SlidingSegment, SpringPressable } from './Motion';
import { hapticTap, hapticTick } from '@/services/haptics';
import {
  TELEGRAM_ACCENT_PRESETS,
  font,
  radius,
  spacing,
  type ThemeAccentId,
  type ThemeColors,
  type ThemeMode,
  type UiStyle,
} from '@/theme';

const SEGMENT_OPTIONS = THEME_MODE_OPTIONS.map((o) => ({
  value: o.mode as ThemeMode,
  label: o.label,
  icon: o.icon,
}));

const UI_STYLE_SEGMENT_OPTIONS = UI_STYLE_OPTIONS.map((o) => ({
  value: o.style as UiStyle,
  label: o.label,
  icon: o.icon,
}));

let nextMaskSeq = 1;

/**
 * 与原生 `ThemeRevealOverlay.kt` 100% 像素级同源的太阳↔月亮矢量图标：
 *  - `isSun = true`（深色模式显示太阳）：中心圆盘 r=4.7 + 8 道圆端光芒（r 7.4→9.7），0° 正立；
 *  - `isSun = false`（浅色模式显示新月）：中心圆盘 r=6.8 + 右上斜切遮罩圆 (15.3, 8.9, r=5.8)，-42° 倾斜。
 * 切换深浅色时，Android 原生顶层浮层用完全相同的 24×24 几何参数以 120fps 同频形变，
 * 无论亮→暗扩散还是暗→亮向圆心收回，按钮起止零跳变、图标绝不卡住。
 */
export const MorphingThemeIcon = React.memo(function MorphingThemeIcon({
  isSun,
  color,
  size = 20,
}: {
  isSun: boolean;
  color: string;
  size?: number;
}) {
  const maskId = useRef(`hutb-moon-mask-${nextMaskSeq++}`).current;
  const rays = useMemo(() => {
    const out: { x1: number; y1: number; x2: number; y2: number }[] = [];
    for (let k = 0; k < 8; k += 1) {
      const rad = (k * Math.PI) / 4;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      out.push({
        x1: 12 + c * 7.4,
        y1: 12 + s * 7.4,
        x2: 12 + c * 9.7,
        y2: 12 + s * 9.7,
      });
    }
    return out;
  }, []);

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Defs>
        <Mask id={maskId}>
          <Rect x="0" y="0" width="24" height="24" fill="#FFFFFF" />
          {!isSun && <Circle cx="15.5" cy="8.7" r="5.7" fill="#000000" />}
        </Mask>
      </Defs>
      <G>
        {isSun &&
          rays.map((ray, i) => (
            <Line
              key={i}
              x1={ray.x1}
              y1={ray.y1}
              x2={ray.x2}
              y2={ray.y2}
              stroke={color}
              strokeWidth={1.85}
              strokeLinecap="round"
            />
          ))}
        <Circle cx="12" cy="12" r={isSun ? 4.7 : 6.8} fill={color} mask={`url(#${maskId})`} />
      </G>
    </Svg>
  );
});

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
 * 界面风格三态切换胶囊（原版简约 · 液态玻璃 · Telegram）：
 * 保留原版纯色哑光 UI，支持切换 Apple iOS 26 原生液态玻璃与 Telegram Android 官方风格。
 */
export function UiStyleControl({
  compact = false,
  onChanged,
}: {
  compact?: boolean;
  onChanged?: (next: UiStyle) => void;
}) {
  const { uiStyle, setUiStyle, isTransitioning } = useTheme();
  return (
    <SlidingSegment<UiStyle>
      options={UI_STYLE_SEGMENT_OPTIONS}
      value={uiStyle}
      disabled={isTransitioning}
      onChange={(next: UiStyle, origin?: ThemeRevealOrigin) => {
        if (next === uiStyle) return;
        setUiStyle(next, origin);
        onChanged?.(next);
      }}
      compact={compact}
    />
  );
}

/**
 * Telegram Android 官方风格 8 色主题色板切换器（提取自 `Theme.java` `setAccentColorOptions`）：
 * 点击任意圆点色块立即从指尖触发 400ms 圆形扩散换色动效，全局强调色与 Telegram 深色底调同步切换。
 */
export function ThemeAccentControl({
  compact = false,
  onChanged,
}: {
  compact?: boolean;
  onChanged?: (label: string) => void;
}) {
  const { themeAccent, setThemeAccent, isDark, isTransitioning, colors } = useTheme();
  const dotSize = compact ? 24 : 30;
  const ringSize = dotSize + (compact ? 6 : 8);

  return (
    <View style={[accentStyles.row, compact && accentStyles.rowCompact]}>
      {TELEGRAM_ACCENT_PRESETS.map((preset) => {
        const active = preset.id === themeAccent;
        const swatch = isDark ? preset.swatchDark : preset.swatchLight;
        return (
          <SpringPressable
            key={preset.id}
            disabled={isTransitioning}
            scaleTo={0.86}
            hitSlop={4}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`主题色 ${preset.label}`}
            onPress={(e) => {
              if (active || isTransitioning) return;
              hapticTap();
              const x = e?.nativeEvent?.pageX;
              const y = e?.nativeEvent?.pageY;
              setThemeAccent(
                preset.id as ThemeAccentId,
                typeof x === 'number' && typeof y === 'number' ? { x, y } : undefined,
              );
              onChanged?.(preset.label);
            }}
            style={compact ? accentStyles.itemCompact : accentStyles.item}
          >
            <View
              style={[
                accentStyles.ring,
                {
                  width: ringSize,
                  height: ringSize,
                  borderRadius: ringSize / 2,
                  borderColor: active ? swatch : 'transparent',
                },
              ]}
            >
              <View
                style={[
                  accentStyles.dot,
                  {
                    width: dotSize,
                    height: dotSize,
                    borderRadius: dotSize / 2,
                    backgroundColor: swatch,
                  },
                ]}
              >
                {active && <Icon name="check" size={compact ? 12 : 14} color="#FFFFFF" strokeWidth={2.6} />}
              </View>
            </View>
            {!compact && (
              <Text
                numberOfLines={1}
                style={[
                  accentStyles.label,
                  {
                    color: active ? colors.primary : colors.muted,
                    fontWeight: active ? '700' : '500',
                  },
                ]}
              >
                {preset.label}
              </Text>
            )}
          </SpringPressable>
        );
      })}
    </View>
  );
}

/**
 * 悬浮液态玻璃日/夜切换圆球（对齐 Telegram 450ms 双向扩散/收回 + 太阳↔月亮平滑形变）：
 * 切换完毕立即解锁（零额外 300ms 僵死锁定），连续点按响应丝滑。
 */
const THEME_TAP_COOLDOWN_MS = 470;

export function QuickThemeOrb({ size = 44 }: { size?: number }) {
  const { colors, isDark, isTransitioning, toggleLightDark } = useTheme();
  const anchorRef = useRef<View>(null);
  const tapLockUntilRef = useRef(0);
  const popScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (isTransitioning) return;
    popScale.setValue(1);
  }, [isDark, isTransitioning, popScale]);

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

    if (anchorTag) {
      toggleLightDark(touchOrigin);
      return;
    }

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
          interactive
          cornerRadius={size / 2}
          style={[orbStyles.orb, { width: size, height: size, borderRadius: size / 2 }]}
        >
          <Animated.View style={{ transform: [{ scale: popScale }] }}>
            <MorphingThemeIcon isSun={isDark} color={colors.ink} size={20} />
          </Animated.View>
        </LiquidGlass>
      </SpringPressable>
    </View>
  );
}

/**
 * 纯原生手势拖拽滑块（不依赖额外三方库，拦截横向手势防误触侧边栏关闭）：
 * 支持直接点按轨道、连续丝滑拖动，以及每 10% 刻度轻触感反馈。
 */
function GlassPercentSlider({
  label,
  hintLeft,
  hintRight,
  value,
  onChange,
  compact = false,
}: {
  label: string;
  hintLeft: string;
  hintRight: string;
  value: number;
  onChange: (next: number) => void;
  compact?: boolean;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeTuningStyles(colors, isDark, compact), [colors, isDark, compact]);
  const [trackW, setTrackW] = useState(0);
  const trackWRef = useRef(0);
  const trackXRef = useRef(0);
  const trackRef = useRef<View>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lastBucketRef = useRef(Math.round(value / 10));

  const emitFromLocalX = (localX: number) => {
    const w = trackWRef.current;
    if (w <= 1) return;
    const pct = Math.max(0, Math.min(100, Math.round((localX / w) * 100)));
    const bucket = Math.round(pct / 10);
    if (bucket !== lastBucketRef.current) {
      lastBucketRef.current = bucket;
      hapticTick();
    }
    onChangeRef.current(pct);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (e) => {
          const lx = e.nativeEvent.locationX;
          const px = e.nativeEvent.pageX;
          if (Number.isFinite(px) && Number.isFinite(lx)) {
            trackXRef.current = px - lx;
          }
          emitFromLocalX(lx);
        },
        onPanResponderMove: (e) => {
          const px = e.nativeEvent.pageX;
          if (Number.isFinite(px) && trackWRef.current > 1) {
            emitFromLocalX(px - trackXRef.current);
          } else {
            emitFromLocalX(e.nativeEvent.locationX);
          }
        },
      }),
    [],
  );

  const onTrackLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      trackWRef.current = w;
      setTrackW(w);
    }
  };

  const safeVal = Math.max(0, Math.min(100, Math.round(value)));
  const thumbSize = compact ? 18 : 22;
  const thumbOffset = trackW > thumbSize ? ((trackW - thumbSize) * safeVal) / 100 : 0;

  return (
    <View style={styles.sliderItem}>
      <View style={styles.sliderHeader}>
        <Text style={styles.sliderLabel}>{label}</Text>
        <View style={styles.sliderRight}>
          <SpringPressable
            onPress={() => {
              hapticTick();
              onChange(Math.max(0, safeVal - 10));
            }}
            scaleTo={0.86}
            hitSlop={6}
            accessibilityLabel={`降低${label}`}
            style={styles.stepBtn}
          >
            <Text style={styles.stepBtnText}>−</Text>
          </SpringPressable>
          <View style={styles.valuePill}>
            <Text style={styles.valueText}>{safeVal}%</Text>
          </View>
          <SpringPressable
            onPress={() => {
              hapticTick();
              onChange(Math.min(100, safeVal + 10));
            }}
            scaleTo={0.86}
            hitSlop={6}
            accessibilityLabel={`提高${label}`}
            style={styles.stepBtn}
          >
            <Text style={styles.stepBtnText}>+</Text>
          </SpringPressable>
        </View>
      </View>

      <View
        ref={trackRef}
        collapsable={false}
        onLayout={onTrackLayout}
        style={styles.trackTouch}
        {...panResponder.panHandlers}
      >
        <View style={styles.trackBg} pointerEvents="none">
          <View style={[styles.trackFill, { width: `${safeVal}%` }]} />
        </View>
        {trackW > 0 && (
          <View
            pointerEvents="none"
            style={[
              styles.thumb,
              {
                width: thumbSize,
                height: thumbSize,
                borderRadius: thumbSize / 2,
                left: thumbOffset,
              },
            ]}
          />
        )}
      </View>

      {!compact && (
        <View style={styles.hintRow}>
          <Text style={styles.hintText}>{hintLeft}</Text>
          <Text style={styles.hintText}>{hintRight}</Text>
        </View>
      )}
    </View>
  );
}

/**
 * 液态玻璃通透度 + 磨砂度实时调节面板（全局底栏、顶栏圆钮、弹窗与侧边栏同步生效）。
 */
export function GlassTuningControl({ compact = false }: { compact?: boolean }) {
  const {
    colors,
    isDark,
    glassEnabled,
    glassTranslucency,
    glassFrost,
    setGlassTranslucency,
    setGlassFrost,
    resetGlassTuning,
  } = useTheme();
  const styles = useMemo(() => makeTuningStyles(colors, isDark, compact), [colors, isDark, compact]);
  const isCustom = glassTranslucency !== 50 || glassFrost !== 50;

  if (!glassEnabled) return null;

  return (
    <View style={styles.wrap}>
      <GlassPercentSlider
        label="通透度"
        hintLeft="偏实色"
        hintRight="极透水晶"
        value={glassTranslucency}
        onChange={setGlassTranslucency}
        compact={compact}
      />
      <GlassPercentSlider
        label="磨砂度"
        hintLeft="清澈无雾"
        hintRight="浓郁柔焦"
        value={glassFrost}
        onChange={setGlassFrost}
        compact={compact}
      />
      {isCustom && (
        <View style={styles.resetRow}>
          <SpringPressable
            onPress={() => {
              hapticTap();
              resetGlassTuning();
            }}
            scaleTo={0.94}
            style={styles.resetPill}
          >
            <Icon name="refresh" size={12} color={colors.primary} strokeWidth={2.1} />
            <Text style={styles.resetText}>恢复默认 (50%)</Text>
          </SpringPressable>
        </View>
      )}
    </View>
  );
}

const accentStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    columnGap: 4,
    paddingTop: 2,
  },
  rowCompact: {
    flexWrap: 'nowrap',
    justifyContent: 'space-between',
    rowGap: 0,
    columnGap: 2,
    paddingTop: 0,
  },
  item: {
    alignItems: 'center',
    width: '23%',
    gap: 4,
  },
  itemCompact: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
  },
});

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

const makeTuningStyles = (colors: ThemeColors, isDark: boolean, compact: boolean) =>
  StyleSheet.create({
    wrap: {
      gap: compact ? spacing.xs + 2 : spacing.sm + 4,
    },
    sliderItem: {
      gap: compact ? 3 : 5,
    },
    sliderHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sliderLabel: {
      fontSize: compact ? 12.5 : font.label,
      fontWeight: '600',
      color: compact ? colors.drawerInk : colors.inkSoft,
    },
    sliderRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    stepBtn: {
      width: compact ? 22 : 26,
      height: compact ? 22 : 26,
      borderRadius: radius.pill,
      backgroundColor: compact ? colors.drawerSurface : colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepBtnText: {
      fontSize: compact ? 14 : 15,
      fontWeight: '700',
      color: compact ? colors.drawerInk : colors.inkSoft,
      lineHeight: compact ? 17 : 19,
    },
    valuePill: {
      minWidth: compact ? 42 : 46,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
    },
    valueText: {
      fontSize: compact ? 11 : 12,
      fontWeight: '700',
      color: colors.primary,
      fontVariant: ['tabular-nums'],
    },
    trackTouch: {
      height: compact ? 26 : 32,
      justifyContent: 'center',
    },
    trackBg: {
      height: compact ? 5 : 6,
      borderRadius: radius.pill,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.10)',
      overflow: 'hidden',
    },
    trackFill: {
      height: '100%',
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    thumb: {
      position: 'absolute',
      backgroundColor: '#FFFFFF',
      borderWidth: 1.5,
      borderColor: colors.primary,
      shadowColor: '#000000',
      shadowOpacity: isDark ? 0.36 : 0.18,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 2 },
      elevation: 3,
    },
    hintRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: -2,
    },
    hintText: {
      fontSize: 11,
      color: colors.faint,
    },
    resetRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginTop: compact ? 1 : 2,
    },
    resetPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    resetText: {
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.primary,
    },
  });
