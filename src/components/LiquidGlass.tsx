import React, { useMemo } from 'react';
import {
  Platform,
  StyleSheet,
  UIManager,
  View,
  requireNativeComponent,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '@/providers/ThemeProvider';

export type LiquidGlassVariant = 'dock' | 'clear' | 'lens' | 'button' | 'drawer' | 'modal' | 'card';
export type BackdropSourceId = 'ambient' | 'tabContent' | 'main' | 'heroArt';
export type LiquidGlassEngineStyle = 'classic' | 'backdrop' | 'telegram';

interface NativeBackdropSourceProps extends ViewProps {
  sourceId?: BackdropSourceId;
}

interface NativeLiquidGlassProps extends ViewProps {
  variant?: LiquidGlassVariant;
  backdrop?: BackdropSourceId;
  engineStyle?: LiquidGlassEngineStyle;
  interactive?: boolean;
  isDark?: boolean;
  glassEnabled?: boolean;
  cornerRadius?: number;
  topLeftRadius?: number;
  topRightRadius?: number;
  bottomRightRadius?: number;
  bottomLeftRadius?: number;
  blurRadius?: number;
  refractionHeight?: number;
  refractionAmount?: number;
  chromatic?: number;
  tintColor?: string;
  tintOpacity?: number;
  translucency?: number;
  frost?: number;
  fallbackCanvasBg?: string;
}

const HAS_NATIVE_BACKDROP =
  Platform.OS === 'android' &&
  typeof UIManager?.getViewManagerConfig === 'function' &&
  UIManager.getViewManagerConfig('HUTBBackdropSource') != null;

const HAS_NATIVE_GLASS =
  Platform.OS === 'android' &&
  typeof UIManager?.getViewManagerConfig === 'function' &&
  UIManager.getViewManagerConfig('HUTBLiquidGlass') != null;

const NativeBackdropSourceView = HAS_NATIVE_BACKDROP
  ? requireNativeComponent<NativeBackdropSourceProps>('HUTBBackdropSource')
  : null;

const NativeLiquidGlassView = HAS_NATIVE_GLASS
  ? requireNativeComponent<NativeLiquidGlassProps>('HUTBLiquidGlass')
  : null;

export function isNativeLiquidGlassAvailable(): boolean {
  return HAS_NATIVE_GLASS && HAS_NATIVE_BACKDROP;
}

/**
 * 同级分离背景采集源（严格无环 DAG，供同级 `LiquidGlass` 安全采样）。
 */
export function BackdropSource({
  sourceId = 'ambient',
  style,
  children,
  ...rest
}: ViewProps & { sourceId?: BackdropSourceId }) {
  const { glassEnabled } = useTheme();
  if (NativeBackdropSourceView && glassEnabled) {
    return (
      <NativeBackdropSourceView {...rest} sourceId={sourceId} style={style}>
        {children}
      </NativeBackdropSourceView>
    );
  }
  return (
    <View {...rest} style={style}>
      {children}
    </View>
  );
}

export interface LiquidGlassProps extends Omit<ViewProps, 'style'> {
  variant?: LiquidGlassVariant;
  /** 同级背景源 ID（悬浮底栏用 "tabContent"，悬浮抽屉用 "main"，特色展示卡用 "heroArt"） */
  backdrop?: BackdropSourceId;
  /** 覆盖引擎风格（默认跟随 ThemeProvider.uiStyle：原版 classic / 仿 iOS 26 backdrop） */
  engineStyle?: LiquidGlassEngineStyle;
  /** 是否开启 Kyant0/backdrop 风格指尖交互光晕（仅在液态玻璃模式下生效，绝不拦截点击事件） */
  interactive?: boolean;
  cornerRadius?: number;
  cornerRadii?: readonly [number, number, number, number];
  blurRadius?: number;
  refractionHeight?: number;
  refractionAmount?: number;
  chromatic?: number;
  tintColor?: string;
  tintOpacity?: number;
  enabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * 双引擎原生液态玻璃容器：
 *  - `classic`（原版简约）：Glasmio 克制超细微光，仅用于悬浮导航坞、圆钮、抽屉、弹窗与特色展示卡；
 *  - `backdrop`（仿 iOS 26 液态玻璃，参考 Kyant0/backdrop）：凸透镜纵深折射 + 7 波段光谱棱镜色散 +
 *    1.5x vibrancy + 45° 双轴高光 + 内壁厚度影 + 指尖径向光晕。
 */
export function LiquidGlass({
  variant = 'card',
  backdrop = 'ambient',
  engineStyle,
  interactive = false,
  cornerRadius,
  cornerRadii,
  blurRadius,
  refractionHeight,
  refractionAmount,
  chromatic,
  tintColor,
  tintOpacity,
  enabled,
  style,
  children,
  ...rest
}: LiquidGlassProps) {
  const { colors, isDark, uiStyle, glassEnabled, glassTranslucency, glassFrost } = useTheme();
  const activeGlass = enabled ?? glassEnabled;
  const resolvedEngine: LiquidGlassEngineStyle =
    engineStyle ??
    (uiStyle === 'liquidGlass' ? 'backdrop' : uiStyle === 'telegram' ? 'telegram' : 'classic');
  const activeInteractive = interactive && (resolvedEngine === 'backdrop' || resolvedEngine === 'telegram');

  const baseStyle = useMemo<ViewStyle>(() => {
    const radii: ViewStyle = cornerRadii
      ? {
          borderTopLeftRadius: cornerRadii[0],
          borderTopRightRadius: cornerRadii[1],
          borderBottomRightRadius: cornerRadii[2],
          borderBottomLeftRadius: cornerRadii[3],
        }
      : cornerRadius !== undefined && cornerRadius >= 0
        ? { borderRadius: cornerRadius }
        : { borderRadius: 999 };

    if (NativeLiquidGlassView) {
      return {
        ...radii,
        backgroundColor: 'transparent',
      };
    }

    const t = Math.max(0, Math.min(1, glassTranslucency / 100));
    const opacityFactor = t <= 0.5 ? 1.65 - (t / 0.5) * 0.65 : 1.0 - ((t - 0.5) / 0.5) * 0.8;
    const rgba = (r: number, g: number, b: number, a: number) =>
      `rgba(${r}, ${g}, ${b}, ${Math.max(0.08, Math.min(0.97, a * opacityFactor)).toFixed(3)})`;

    const useBackdropFallback = resolvedEngine === 'backdrop';
    const useTelegramFallback = resolvedEngine === 'telegram';
    const bgMap: Record<LiquidGlassVariant, string> = useTelegramFallback
      ? isDark
        ? {
            dock: rgba(32, 46, 62, 0.78),
            clear: rgba(29, 39, 51, 0.64),
            lens: rgba(100, 181, 239, 0.22),
            button: rgba(35, 49, 65, 0.80),
            drawer: rgba(29, 39, 51, 0.88),
            modal: rgba(33, 45, 59, 0.92),
            card: rgba(29, 39, 51, 0.80),
          }
        : {
            dock: rgba(255, 255, 255, 0.82),
            clear: rgba(255, 255, 255, 0.68),
            lens: rgba(34, 154, 240, 0.16),
            button: rgba(255, 255, 255, 0.86),
            drawer: rgba(252, 254, 255, 0.90),
            modal: rgba(255, 255, 255, 0.94),
            card: rgba(255, 255, 255, 0.84),
          }
      : useBackdropFallback
        ? isDark
          ? {
              dock: rgba(20, 24, 38, 0.62),
              clear: rgba(18, 22, 34, 0.48),
              lens: rgba(255, 255, 255, 0.18),
              button: rgba(24, 28, 44, 0.58),
              drawer: rgba(16, 20, 32, 0.78),
              modal: rgba(18, 22, 36, 0.84),
              card: rgba(22, 26, 40, 0.60),
            }
          : {
              dock: rgba(252, 253, 255, 0.66),
              clear: rgba(255, 255, 255, 0.54),
              lens: rgba(255, 255, 255, 0.48),
              button: rgba(255, 255, 255, 0.68),
              drawer: rgba(250, 252, 255, 0.84),
              modal: rgba(252, 253, 255, 0.88),
              card: rgba(255, 255, 255, 0.64),
            }
        : isDark
          ? {
              dock: rgba(28, 28, 30, 0.86),
              clear: rgba(28, 28, 32, 0.62),
              lens: rgba(255, 255, 255, 0.14),
              button: rgba(30, 30, 34, 0.88),
              drawer: rgba(22, 22, 25, 0.94),
              modal: rgba(28, 28, 32, 0.96),
              card: rgba(28, 28, 30, 0.90),
            }
          : {
              dock: rgba(248, 248, 250, 0.88),
              clear: rgba(255, 255, 255, 0.66),
              lens: rgba(0, 0, 0, 0.07),
              button: rgba(255, 255, 255, 0.92),
              drawer: rgba(250, 250, 252, 0.95),
              modal: rgba(255, 255, 255, 0.97),
              card: rgba(255, 255, 255, 0.94),
            };

    return {
      ...radii,
      backgroundColor: tintColor ?? bgMap[variant],
      borderWidth: useBackdropFallback ? 1 : StyleSheet.hairlineWidth,
      borderColor: useTelegramFallback
        ? isDark
          ? 'rgba(121, 196, 252, 0.18)'
          : 'rgba(41, 138, 207, 0.15)'
        : useBackdropFallback
          ? isDark
            ? 'rgba(255, 255, 255, 0.24)'
            : 'rgba(255, 255, 255, 0.82)'
          : isDark
            ? 'rgba(255, 255, 255, 0.10)'
            : 'rgba(0, 0, 0, 0.07)',
    };
  }, [cornerRadii, cornerRadius, glassTranslucency, isDark, resolvedEngine, tintColor, variant]);

  if (NativeLiquidGlassView) {
    return (
      <NativeLiquidGlassView
        {...rest}
        variant={variant}
        backdrop={backdrop}
        engineStyle={resolvedEngine}
        interactive={activeInteractive}
        isDark={isDark}
        glassEnabled={activeGlass}
        cornerRadius={cornerRadius ?? -1}
        topLeftRadius={cornerRadii ? cornerRadii[0] : -1}
        topRightRadius={cornerRadii ? cornerRadii[1] : -1}
        bottomRightRadius={cornerRadii ? cornerRadii[2] : -1}
        bottomLeftRadius={cornerRadii ? cornerRadii[3] : -1}
        blurRadius={blurRadius ?? -1}
        refractionHeight={refractionHeight ?? -1}
        refractionAmount={refractionAmount ?? -1}
        chromatic={chromatic ?? -1}
        tintColor={tintColor}
        tintOpacity={tintOpacity ?? -1}
        translucency={glassTranslucency}
        frost={glassFrost}
        fallbackCanvasBg={colors.bg}
        style={[baseStyle, style]}
      >
        {children}
      </NativeLiquidGlassView>
    );
  }

  return (
    <View {...rest} style={[baseStyle, style]}>
      {children}
    </View>
  );
}

/**
 * 纯正 Apple iOS 26 原生纯净背景画布（去掉一切花哨紫蓝流光壁纸）：
 * 浅色 `#F2F2F7` / 深色 `#000000` 纯净画布让内容极度清爽，
 * 由悬浮导航坞、顶栏圆钮、抽屉与弹窗直接对下方真实滚动内容执行高透无色水晶折射。
 */
export const AmbientBackdrop = React.memo(function AmbientBackdrop({
  asSource = true,
}: {
  asSource?: boolean;
}) {
  const { colors } = useTheme();
  const content = <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]} />;

  if (asSource) {
    return (
      <BackdropSource sourceId="ambient" pointerEvents="none" style={StyleSheet.absoluteFill}>
        {content}
      </BackdropSource>
    );
  }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {content}
    </View>
  );
});

/**
 * 局部丝绸底纹 + 内部液态玻璃浮层点睛展示卡。
 */
export function SilkShowcaseBanner({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { isDark, isTelegram } = useTheme();
  return (
    <View style={[bannerStyles.outer, isTelegram && { borderRadius: 18 }, style]}>
      <BackdropSource sourceId="heroArt" pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 320 140">
          <Defs>
            <LinearGradient id="heroBase" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop
                offset="0%"
                stopColor={isTelegram ? (isDark ? '#1D2C3D' : '#E3F1FC') : isDark ? '#1A1C22' : '#E6EAF0'}
              />
              <Stop
                offset="50%"
                stopColor={isTelegram ? (isDark ? '#23364B' : '#F1F8FE') : isDark ? '#262932' : '#F1F3F6'}
              />
              <Stop
                offset="100%"
                stopColor={isTelegram ? (isDark ? '#16222E' : '#D5E9FA') : isDark ? '#14161B' : '#DCE2EA'}
              />
            </LinearGradient>
            <RadialGradient id="heroSheen" cx="82%" cy="18%" r="65%">
              <Stop
                offset="0%"
                stopColor={isTelegram ? (isDark ? '#64B5EF' : '#FFFFFF') : isDark ? '#586075' : '#FFFFFF'}
                stopOpacity={isDark ? (isTelegram ? 0.28 : 0.42) : 0.90}
              />
              <Stop offset="100%" stopColor={isDark ? '#121524' : '#D2DCEB'} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="320" height="140" fill="url(#heroBase)" />
          <Rect x="0" y="0" width="320" height="140" fill="url(#heroSheen)" />
          <Path
            d="M -20 96 C 65 28, 175 135, 340 22 L 340 62 C 180 165, 75 68, -20 132 Z"
            fill={isDark ? 'rgba(130, 145, 210, 0.28)' : 'rgba(255, 255, 255, 0.65)'}
          />
          <Path
            d="M -10 112 C 80 54, 185 136, 336 44"
            stroke={isDark ? 'rgba(210, 220, 255, 0.44)' : 'rgba(255, 255, 255, 0.90)'}
            strokeWidth="2.2"
            fill="none"
          />
          <Path
            d="M -10 42 C 95 10, 215 92, 338 14"
            stroke={isDark ? 'rgba(150, 165, 230, 0.34)' : 'rgba(160, 175, 200, 0.45)'}
            strokeWidth="1.6"
            fill="none"
          />
        </Svg>
      </BackdropSource>

      <LiquidGlass variant="clear" backdrop="heroArt" interactive cornerRadius={22} style={bannerStyles.innerGlass}>
        {children}
      </LiquidGlass>
    </View>
  );
}

const bannerStyles = StyleSheet.create({
  outer: {
    borderRadius: 28,
    overflow: 'hidden',
    padding: 14,
  },
  innerGlass: {
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
});
