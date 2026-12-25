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

interface NativeBackdropSourceProps extends ViewProps {
  sourceId?: BackdropSourceId;
}

interface NativeLiquidGlassProps extends ViewProps {
  variant?: LiquidGlassVariant;
  backdrop?: BackdropSourceId;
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
 * Glasmio 克制级液态玻璃容器：
 * 仅用于真正悬浮的导航坞、圆形按钮、抽屉、弹窗与特色展示卡，边缘为 0.75dp 超细方向高光。
 */
export function LiquidGlass({
  variant = 'card',
  backdrop = 'ambient',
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
  const { colors, isDark, glassEnabled } = useTheme();
  const activeGlass = enabled ?? glassEnabled;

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

    const bgMap: Record<LiquidGlassVariant, string> = isDark
      ? {
          dock: 'rgba(28, 28, 30, 0.86)',
          clear: 'rgba(28, 28, 32, 0.62)',
          lens: 'rgba(255, 255, 255, 0.14)',
          button: 'rgba(30, 30, 34, 0.88)',
          drawer: 'rgba(22, 22, 25, 0.94)',
          modal: 'rgba(28, 28, 32, 0.96)',
          card: 'rgba(28, 28, 30, 0.90)',
        }
      : {
          dock: 'rgba(248, 248, 250, 0.88)',
          clear: 'rgba(255, 255, 255, 0.66)',
          lens: 'rgba(0, 0, 0, 0.07)',
          button: 'rgba(255, 255, 255, 0.92)',
          drawer: 'rgba(250, 250, 252, 0.95)',
          modal: 'rgba(255, 255, 255, 0.97)',
          card: 'rgba(255, 255, 255, 0.94)',
        };

    return {
      ...radii,
      backgroundColor: tintColor ?? bgMap[variant],
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(0, 0, 0, 0.07)',
    };
  }, [cornerRadii, cornerRadius, isDark, tintColor, variant]);

  if (NativeLiquidGlassView) {
    return (
      <NativeLiquidGlassView
        {...rest}
        variant={variant}
        backdrop={backdrop}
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
 * 纯净背景画布（对齐 Glasmio 主页图二：深色纯 OLED 黑 `#000000` / 浅色纯净浅灰 `#F2F2F6`，零杂乱背景线条）。
 */
export const AmbientBackdrop = React.memo(function AmbientBackdrop({
  asSource = true,
}: {
  asSource?: boolean;
}) {
  const { colors } = useTheme();
  const solid = <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]} />;

  if (asSource) {
    return (
      <BackdropSource sourceId="ambient" pointerEvents="none" style={StyleSheet.absoluteFill}>
        {solid}
      </BackdropSource>
    );
  }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {solid}
    </View>
  );
});

/**
 * Glasmio 主页同款「局部丝绸底纹 + 内部液态玻璃浮层」点睛展示卡（仅用于单张主横幅，不污染整页纯色背景）。
 */
export function SilkShowcaseBanner({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { isDark } = useTheme();
  return (
    <View style={[bannerStyles.outer, style]}>
      <BackdropSource sourceId="heroArt" pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 320 140">
          <Defs>
            <LinearGradient id="heroBase" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={isDark ? '#1A1C2E' : '#DCE4F5'} />
              <Stop offset="50%" stopColor={isDark ? '#2B2F4A' : '#ECE7DF'} />
              <Stop offset="100%" stopColor={isDark ? '#121524' : '#D2DCEB'} />
            </LinearGradient>
            <RadialGradient id="heroSheen" cx="82%" cy="18%" r="65%">
              <Stop offset="0%" stopColor={isDark ? '#6874B8' : '#FFFFFF'} stopOpacity={isDark ? 0.45 : 0.85} />
              <Stop offset="100%" stopColor={isDark ? '#121524' : '#D2DCEB'} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="320" height="140" fill="url(#heroBase)" />
          <Rect x="0" y="0" width="320" height="140" fill="url(#heroSheen)" />
          <Path
            d="M -20 96 C 65 28, 175 135, 340 22 L 340 62 C 180 165, 75 68, -20 132 Z"
            fill={isDark ? 'rgba(130, 145, 210, 0.24)' : 'rgba(255, 255, 255, 0.62)'}
          />
          <Path
            d="M -10 112 C 80 54, 185 136, 336 44"
            stroke={isDark ? 'rgba(210, 220, 255, 0.38)' : 'rgba(255, 255, 255, 0.88)'}
            strokeWidth="2.2"
            fill="none"
          />
          <Path
            d="M -10 42 C 95 10, 215 92, 338 14"
            stroke={isDark ? 'rgba(150, 165, 230, 0.28)' : 'rgba(160, 175, 200, 0.42)'}
            strokeWidth="1.6"
            fill="none"
          />
        </Svg>
      </BackdropSource>

      <LiquidGlass variant="clear" backdrop="heroArt" cornerRadius={22} style={bannerStyles.innerGlass}>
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
