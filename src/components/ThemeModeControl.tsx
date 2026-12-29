import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  Text,
  TextInput,
  View,
  findNodeHandle,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Mask, Rect, Stop } from 'react-native-svg';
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
  THEME_ACCENT_ROTATE_INTERVAL_MS,
  font,
  getAccentPreset,
  hexToHsl,
  hslToHex,
  normalizeHexColor,
  radius,
  spacing,
  type ThemeAccentId,
  type ThemeAccentSource,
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

const ACCENT_SOURCE_OPTIONS: readonly { value: ThemeAccentSource; label: string }[] = [
  { value: 'preset', label: '精选' },
  { value: 'auto24h', label: '24h轮换' },
  { value: 'custom', label: '自定义' },
  { value: 'wallpaper', label: '桌面色' },
];

const CUSTOM_QUICK_SWATCHES: readonly { hex: string; label: string }[] = [
  { hex: '#6366F1', label: '靛青' },
  { hex: '#0EA5E9', label: '冰蓝' },
  { hex: '#10B981', label: '薄荷' },
  { hex: '#F97316', label: '落日' },
  { hex: '#EC4899', label: '莓粉' },
  { hex: '#8B5CF6', label: '紫罗兰' },
];

let nextMaskSeq = 1;

/**
 * 与原生 `ThemeRevealOverlay.kt` 100% 像素级同源的太阳↔月亮矢量图标：
 *  - `isSun = true`（深色模式显示太阳）：中心圆盘 r=4.7 + 8 道圆端光芒（r 7.4→9.7），0° 正立；
 *  - `isSun = false`（浅色模式显示新月）：中心圆盘 r=6.8 + 右上斜切遮罩圆 (15.5, 8.7, r=5.7)，端正直立。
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
 * 点击任意选项触发双向圆形羽化主题切换（切深色向外扩散，切浅色向中心收回）。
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
 * 界面风格三态切换胶囊（原版简约 · 液态玻璃 · 轻盈灵动）：
 * 保留原版纯色哑光 UI，支持切换 Apple iOS 26 原生液态玻璃与轻盈灵动风格。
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

/** 连续丝滑色相 / 饱和度 / 明度拖拽滑块（纯 SVG 渐变轨道，零第三方依赖） */
export function ColorChannelSlider({
  label,
  valueText,
  ratio,
  stops,
  thumbColor,
  onChangeRatio,
}: {
  label: string;
  valueText: string;
  ratio: number;
  stops: { offset: string; color: string }[];
  thumbColor: string;
  onChangeRatio: (nextRatio: number) => void;
}) {
  const { colors, isDark } = useTheme();
  const gradId = useRef(`hutb-cgrad-${nextMaskSeq++}`).current;
  const [trackW, setTrackW] = useState(0);
  const trackWRef = useRef(0);
  const trackXRef = useRef(0);
  const onChangeRef = useRef(onChangeRatio);
  onChangeRef.current = onChangeRatio;
  const lastStepRef = useRef(Math.round(ratio * 20));

  const emitX = (localX: number) => {
    const w = trackWRef.current;
    if (w <= 1) return;
    const r = Math.max(0, Math.min(1, localX / w));
    const bucket = Math.round(r * 20);
    if (bucket !== lastStepRef.current) {
      lastStepRef.current = bucket;
      hapticTick();
    }
    onChangeRef.current(r);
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
          emitX(lx);
        },
        onPanResponderMove: (e) => {
          const px = e.nativeEvent.pageX;
          if (Number.isFinite(px) && trackWRef.current > 1) {
            emitX(px - trackXRef.current);
          } else {
            emitX(e.nativeEvent.locationX);
          }
        },
      }),
    [],
  );

  const safeRatio = Math.max(0, Math.min(1, ratio));
  const thumbSize = 22;
  const thumbLeft = trackW > thumbSize ? (trackW - thumbSize) * safeRatio : 0;

  return (
    <View style={customStyles.sliderBlock}>
      <View style={customStyles.sliderHead}>
        <Text style={[customStyles.sliderLabel, { color: colors.inkSoft }]}>{label}</Text>
        <Text style={[customStyles.sliderVal, { color: colors.muted }]}>{valueText}</Text>
      </View>
      <View
        collapsable={false}
        onLayout={(e: LayoutChangeEvent) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0) {
            trackWRef.current = w;
            setTrackW(w);
          }
        }}
        style={customStyles.trackTouch}
        {...panResponder.panHandlers}
      >
        <View style={customStyles.trackBar} pointerEvents="none">
          {trackW > 0 && (
            <Svg width={trackW} height={10}>
              <Defs>
                <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  {stops.map((st, idx) => (
                    <Stop key={idx} offset={st.offset} stopColor={st.color} />
                  ))}
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width={trackW} height={10} rx={5} fill={`url(#${gradId})`} />
            </Svg>
          )}
        </View>
        {trackW > 0 && (
          <View
            pointerEvents="none"
            style={[
              customStyles.thumb,
              {
                left: thumbLeft,
                backgroundColor: thumbColor,
                borderColor: isDark ? '#F8FAFC' : '#FFFFFF',
              },
            ]}
          />
        )}
      </View>
    </View>
  );
}

function formatNextRotateHint(lastAt: number): string {
  if (!lastAt || lastAt <= 0) return '每 24 小时在 8 套精选色中自动轮换';
  const remainingMs = Math.max(0, THEME_ACCENT_ROTATE_INTERVAL_MS - (Date.now() - lastAt));
  const hours = Math.floor(remainingMs / (60 * 60 * 1000));
  const mins = Math.max(1, Math.ceil((remainingMs % (60 * 60 * 1000)) / (60 * 1000)));
  if (hours >= 1) return `约 ${hours} 小时 ${mins} 分钟后自动换色`;
  return `约 ${mins} 分钟后自动换色`;
}

/**
 * 主题配色全功能控制台：
 *  - 精选：8 套精选色盘（点按触发 400ms 圆形扩散换色）；
 *  - 24h轮换：在已有 8 套 UI 配色中每 24 小时自动随机轮换（支持随时「立即换一色」）；
 *  - 自定义：丝滑色相/饱和度/明度调色器 + `#RRGGBB` 色号直输 + 6 套快捷灵感色；
 *  - 桌面色：免权限跟随 Android 桌面壁纸动态取色（Material You / WallpaperColors）。
 */
export function ThemeAccentControl({
  compact = false,
  onChanged,
}: {
  compact?: boolean;
  onChanged?: (label: string) => void;
}) {
  const {
    themeAccent,
    themeAccentSource,
    themeAccentCustomHex,
    themeAccentRandomId,
    themeAccentRandomAt,
    wallpaperAccentHex,
    wallpaperAccentKind,
    supportsWallpaperColor,
    setThemeAccent,
    setThemeAccentSource,
    setThemeAccentCustomHex,
    rerollRandomAccent,
    refreshWallpaperAccent,
    isDark,
    isTransitioning,
    colors,
  } = useTheme();

  const [hexDraft, setHexDraft] = useState(themeAccentCustomHex);
  const [hexErr, setHexErr] = useState('');
  const [wallRefreshing, setWallRefreshing] = useState(false);

  useEffect(() => {
    setHexDraft(themeAccentCustomHex);
    setHexErr('');
  }, [themeAccentCustomHex]);

  const dotSize = compact ? 24 : 30;
  const ringSize = dotSize + (compact ? 6 : 8);

  const customHsl = useMemo(() => hexToHsl(themeAccentCustomHex), [themeAccentCustomHex]);
  const hueStops = useMemo(
    () => [
      { offset: '0%', color: '#EF4444' },
      { offset: '17%', color: '#F59E0B' },
      { offset: '33%', color: '#10B981' },
      { offset: '50%', color: '#06B6D4' },
      { offset: '67%', color: '#3B82F6' },
      { offset: '83%', color: '#8B5CF6' },
      { offset: '100%', color: '#EF4444' },
    ],
    [],
  );
  const satStops = useMemo(
    () => [
      { offset: '0%', color: hslToHex(customHsl.h, 15, Math.max(36, Math.min(58, customHsl.l))) },
      { offset: '100%', color: hslToHex(customHsl.h, 95, Math.max(36, Math.min(58, customHsl.l))) },
    ],
    [customHsl.h, customHsl.l],
  );
  const lightStops = useMemo(
    () => [
      { offset: '0%', color: hslToHex(customHsl.h, Math.max(30, customHsl.s), 26) },
      { offset: '50%', color: hslToHex(customHsl.h, Math.max(30, customHsl.s), 46) },
      { offset: '100%', color: hslToHex(customHsl.h, Math.max(30, customHsl.s), 66) },
    ],
    [customHsl.h, customHsl.s],
  );

  // 紧凑模式仅展示 8 颗经典色点
  if (compact) {
    return (
      <View style={[accentStyles.row, accentStyles.rowCompact]}>
        {TELEGRAM_ACCENT_PRESETS.map((preset) => {
          const active = themeAccentSource === 'preset' && preset.id === themeAccent;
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
              style={accentStyles.itemCompact}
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
                  {active && <Icon name="check" size={12} color="#FFFFFF" strokeWidth={2.6} />}
                </View>
              </View>
            </SpringPressable>
          );
        })}
      </View>
    );
  }

  const activeRandomPreset = getAccentPreset(themeAccentRandomId);
  const randomSwatch = isDark ? activeRandomPreset.swatchDark : activeRandomPreset.swatchLight;

  const applyHexDraft = (e?: GestureResponderEvent) => {
    const norm = normalizeHexColor(hexDraft);
    if (!norm) {
      setHexErr('请输入 6 位色号，如 #298ACF');
      return;
    }
    setHexErr('');
    hapticTap();
    const x = e?.nativeEvent?.pageX;
    const y = e?.nativeEvent?.pageY;
    setThemeAccentCustomHex(norm, typeof x === 'number' && typeof y === 'number' ? { x, y } : undefined);
    onChanged?.(`自定义 ${norm}`);
  };

  return (
    <View style={accentStyles.container}>
      <SlidingSegment<ThemeAccentSource>
        options={ACCENT_SOURCE_OPTIONS}
        value={themeAccentSource}
        compact
        disabled={isTransitioning}
        onChange={(next, origin) => {
          if (next === themeAccentSource) return;
          setThemeAccentSource(next, origin);
          const labels: Record<ThemeAccentSource, string> = {
            preset: getAccentPreset(themeAccent).label,
            auto24h: '24 小时随机轮换',
            custom: `自定义 ${themeAccentCustomHex}`,
            wallpaper: wallpaperAccentHex ? `跟随桌面 ${wallpaperAccentHex}` : '跟随桌面取色',
          };
          onChanged?.(labels[next]);
        }}
      />

      {/* 模式 1：精选 8 套色盘 */}
      {themeAccentSource === 'preset' && (
        <View style={accentStyles.row}>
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
                style={accentStyles.item}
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
                    {active && <Icon name="check" size={14} color="#FFFFFF" strokeWidth={2.6} />}
                  </View>
                </View>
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
              </SpringPressable>
            );
          })}
        </View>
      )}

      {/* 模式 2：已有 8 套 UI 配色 24 小时随机轮换 */}
      {themeAccentSource === 'auto24h' && (
        <View style={[customStyles.modePanel, { backgroundColor: colors.surfaceAlt }]}>
          <View style={customStyles.statusRow}>
            <View style={[customStyles.bigSwatch, { backgroundColor: randomSwatch }]}>
              <Icon name="clock" size={16} color="#FFFFFF" strokeWidth={2.2} />
            </View>
            <View style={customStyles.statusBody}>
              <Text style={[customStyles.statusTitle, { color: colors.ink }]}>
                当前随机：{activeRandomPreset.label}
              </Text>
              <Text style={[customStyles.statusSub, { color: colors.muted }]}>
                {formatNextRotateHint(themeAccentRandomAt)}
              </Text>
            </View>
            <SpringPressable
              disabled={isTransitioning}
              scaleTo={0.92}
              onPress={(e) => {
                hapticTap();
                const x = e?.nativeEvent?.pageX;
                const y = e?.nativeEvent?.pageY;
                const picked = rerollRandomAccent(
                  typeof x === 'number' && typeof y === 'number' ? { x, y } : undefined,
                );
                onChanged?.(`随机切换：${getAccentPreset(picked).label}`);
              }}
              style={[customStyles.actionPill, { backgroundColor: colors.primary }]}
            >
              <Icon name="refresh" size={13} color={colors.onPrimary} strokeWidth={2.2} />
              <Text style={[customStyles.actionPillText, { color: colors.onPrimary }]}>换一色</Text>
            </SpringPressable>
          </View>
          <View style={customStyles.poolRow}>
            {TELEGRAM_ACCENT_PRESETS.map((p) => {
              const cur = p.id === themeAccentRandomId;
              const sw = isDark ? p.swatchDark : p.swatchLight;
              return (
                <View
                  key={p.id}
                  style={[
                    customStyles.poolDot,
                    {
                      backgroundColor: sw,
                      opacity: cur ? 1 : 0.45,
                      transform: [{ scale: cur ? 1.18 : 1 }],
                    },
                  ]}
                >
                  {cur && <Icon name="check" size={10} color="#FFFFFF" strokeWidth={3} />}
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* 模式 3：UI 颜色自定义（色相/饱和度/明度 + 色号直输 + 快捷灵感色） */}
      {themeAccentSource === 'custom' && (
        <View style={[customStyles.modePanel, { backgroundColor: colors.surfaceAlt }]}>
          <View style={customStyles.statusRow}>
            <View style={[customStyles.bigSwatch, { backgroundColor: colors.primary }]}>
              <Icon name="palette" size={16} color={colors.onPrimary} strokeWidth={2.1} />
            </View>
            <View style={customStyles.statusBody}>
              <Text style={[customStyles.statusTitle, { color: colors.ink }]}>
                自定义主色 · {themeAccentCustomHex}
              </Text>
              <Text style={[customStyles.statusSub, { color: colors.muted }]}>
                浅/深色对比度与文字清晰度自动协调适配
              </Text>
            </View>
          </View>

          <ColorChannelSlider
            label="色相"
            valueText={`${customHsl.h}°`}
            ratio={customHsl.h / 360}
            stops={hueStops}
            thumbColor={hslToHex(customHsl.h, 88, 50)}
            onChangeRatio={(r) => {
              const nextH = Math.round(r * 359);
              const nextS = Math.max(24, Math.min(94, customHsl.s || 72));
              const nextL = Math.max(30, Math.min(60, customHsl.l || 48));
              setThemeAccentCustomHex(hslToHex(nextH, nextS, nextL));
            }}
          />

          <ColorChannelSlider
            label="饱和度"
            valueText={`${customHsl.s}%`}
            ratio={Math.max(0, Math.min(1, (customHsl.s - 15) / 80))}
            stops={satStops}
            thumbColor={hslToHex(customHsl.h, customHsl.s, Math.max(34, Math.min(58, customHsl.l)))}
            onChangeRatio={(r) => {
              const nextS = Math.round(15 + r * 80);
              const nextL = Math.max(30, Math.min(60, customHsl.l || 48));
              setThemeAccentCustomHex(hslToHex(customHsl.h, nextS, nextL));
            }}
          />

          <ColorChannelSlider
            label="明度"
            valueText={`${customHsl.l}%`}
            ratio={Math.max(0, Math.min(1, (customHsl.l - 26) / 40))}
            stops={lightStops}
            thumbColor={themeAccentCustomHex}
            onChangeRatio={(r) => {
              const nextL = Math.round(26 + r * 40);
              setThemeAccentCustomHex(hslToHex(customHsl.h, Math.max(15, customHsl.s), nextL));
            }}
          />

          <View style={customStyles.hexRow}>
            <TextInput
              value={hexDraft}
              onChangeText={(t) => {
                setHexDraft(t.toUpperCase());
                if (hexErr) setHexErr('');
              }}
              placeholder="#298ACF"
              placeholderTextColor={colors.faint}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={7}
              onSubmitEditing={() => applyHexDraft()}
              style={[
                customStyles.hexInput,
                {
                  color: colors.ink,
                  backgroundColor: colors.surface,
                  borderColor: hexErr ? colors.danger : colors.line,
                },
              ]}
            />
            <SpringPressable
              disabled={isTransitioning}
              scaleTo={0.94}
              onPress={(e) => applyHexDraft(e)}
              style={[customStyles.actionPill, { backgroundColor: colors.primary }]}
            >
              <Icon name="check" size={13} color={colors.onPrimary} strokeWidth={2.4} />
              <Text style={[customStyles.actionPillText, { color: colors.onPrimary }]}>应用色号</Text>
            </SpringPressable>
          </View>
          {!!hexErr && <Text style={[customStyles.errText, { color: colors.danger }]}>{hexErr}</Text>}

          <View style={customStyles.quickRow}>
            {CUSTOM_QUICK_SWATCHES.map((sw) => {
              const picked = sw.hex === themeAccentCustomHex;
              return (
                <SpringPressable
                  key={sw.hex}
                  disabled={isTransitioning}
                  scaleTo={0.88}
                  onPress={(e) => {
                    hapticTap();
                    const x = e?.nativeEvent?.pageX;
                    const y = e?.nativeEvent?.pageY;
                    setThemeAccentCustomHex(
                      sw.hex,
                      typeof x === 'number' && typeof y === 'number' ? { x, y } : undefined,
                    );
                    onChanged?.(`自定义 · ${sw.label}`);
                  }}
                  style={[
                    customStyles.quickChip,
                    {
                      backgroundColor: colors.surface,
                      borderColor: picked ? sw.hex : colors.line,
                    },
                  ]}
                >
                  <View style={[customStyles.quickDot, { backgroundColor: sw.hex }]} />
                  <Text style={[customStyles.quickLabel, { color: colors.inkSoft }]}>{sw.label}</Text>
                </SpringPressable>
              );
            })}
          </View>
        </View>
      )}

      {/* 模式 4：跟随桌面壁纸取色（Android 12+ Material You / Android 8.1+ WallpaperColors） */}
      {themeAccentSource === 'wallpaper' && (
        <View style={[customStyles.modePanel, { backgroundColor: colors.surfaceAlt }]}>
          <View style={customStyles.statusRow}>
            <View
              style={[
                customStyles.bigSwatch,
                { backgroundColor: wallpaperAccentHex || colors.primary },
              ]}
            >
              <Icon name="image" size={16} color={colors.onPrimary} strokeWidth={2.1} />
            </View>
            <View style={customStyles.statusBody}>
              <Text style={[customStyles.statusTitle, { color: colors.ink }]}>
                {wallpaperAccentHex
                  ? `桌面壁纸主色 · ${wallpaperAccentHex}`
                  : supportsWallpaperColor
                    ? '未读取到壁纸主色（已回退默认）'
                    : '当前系统暂不支持桌面取色'}
              </Text>
              <Text style={[customStyles.statusSub, { color: colors.muted }]}>
                {wallpaperAccentKind === 'monet'
                  ? '已同步系统 Material You 动态主题色 · 换壁纸回应用自动更新'
                  : wallpaperAccentKind === 'wallpaper'
                    ? '已通过系统壁纸色彩接口取色 · 换壁纸回应用自动更新'
                    : '需 Android 8.1 及以上系统（推荐 Android 12+ 动态取色）'}
              </Text>
            </View>
            <SpringPressable
              disabled={wallRefreshing || isTransitioning}
              scaleTo={0.92}
              onPress={(e) => {
                hapticTap();
                setWallRefreshing(true);
                const x = e?.nativeEvent?.pageX;
                const y = e?.nativeEvent?.pageY;
                void refreshWallpaperAccent(
                  typeof x === 'number' && typeof y === 'number' ? { x, y } : undefined,
                )
                  .then((hex) => {
                    onChanged?.(hex ? `已同步桌面色 ${hex}` : '未读取到新壁纸主色');
                  })
                  .finally(() => setWallRefreshing(false));
              }}
              style={[customStyles.actionPill, { backgroundColor: colors.primary }]}
            >
              <Icon name="refresh" size={13} color={colors.onPrimary} strokeWidth={2.2} />
              <Text style={[customStyles.actionPillText, { color: colors.onPrimary }]}>
                {wallRefreshing ? '取色中' : '重新取色'}
              </Text>
            </SpringPressable>
          </View>
        </View>
      )}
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
  container: {
    gap: spacing.sm + 2,
  },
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

const customStyles = StyleSheet.create({
  modePanel: {
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm + 2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  bigSwatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  statusTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  statusSub: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  actionPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  poolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingTop: 2,
  },
  poolDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderBlock: {
    gap: 2,
  },
  sliderHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sliderLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  sliderVal: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  trackTouch: {
    height: 28,
    justifyContent: 'center',
  },
  trackBar: {
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
  },
  thumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2.5,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1.5 },
    elevation: 3,
  },
  hexRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 2,
  },
  hexInput: {
    flex: 1,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  errText: {
    fontSize: 11.5,
    marginTop: -4,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  quickDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
  },
  quickLabel: {
    fontSize: 11.5,
    fontWeight: '600',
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
