import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, radius, spacing } from '@/theme';
import { useTheme, type ThemeRevealOrigin } from '@/providers/ThemeProvider';
import { hapticTick } from '@/services/haptics';
import { Icon } from './Icon';
import { AmbientBackdrop, LiquidGlass } from './LiquidGlass';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Telegram 风格 Q 弹按压容器（纯原生驱动 60/120fps，单视图节点）：
 * 使用 Animated.createAnimatedComponent(Pressable)，保证 flex / width / margin 等
 * 布局属性直接落在外层节点上，绝不在 flexDirection: 'row' 内发生宽度塌陷。
 */
export function SpringPressable({
  children,
  onPress,
  onLongPress,
  disabled,
  style,
  scaleTo = 0.945,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityState,
  hitSlop,
}: {
  children: React.ReactNode;
  onPress?: (event: GestureResponderEvent) => void;
  onLongPress?: (event: GestureResponderEvent) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  accessibilityRole?: 'button' | 'tab' | 'radio' | 'switch' | 'none';
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; disabled?: boolean; checked?: boolean };
  hitSlop?: number;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const pressIn = () => {
    Animated.spring(scale, {
      toValue: scaleTo,
      stiffness: 540,
      damping: 26,
      mass: 0.58,
      useNativeDriver: true,
    }).start();
  };

  const pressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      stiffness: 380,
      damping: 17,
      mass: 0.68,
      useNativeDriver: true,
    }).start();
  };

  return (
    <AnimatedPressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      onPressIn={pressIn}
      onPressOut={pressOut}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/**
 * 同窗口根级浮层传送门（OverlayPortalProvider）：
 *  - 彻底规避 Android React Native 0.85 Fabric `<Modal statusBarTranslucent>` 独立 Dialog 窗口（DialogRootViewGroup）
 *    在小米澎湃 OS 等全面屏系统上产生的状态栏高度触摸热区垂直偏移（~38–44dp），以及独立建窗 50ms 首帧卡顿；
 *  - 所有弹窗直接挂载于主 Activity 同一窗口最顶层，视觉坐标与触摸分发坐标系 100% 像素级重合。
 */
interface PortalEntry {
  id: string;
  node: React.ReactNode;
}

interface OverlayPortalRegistry {
  upsert: (id: string, node: React.ReactNode) => void;
  remove: (id: string) => void;
  subscribe: (fn: () => void) => () => void;
  getEntries: () => readonly PortalEntry[];
}

const OverlayPortalContext = createContext<OverlayPortalRegistry | null>(null);
let nextPortalSeq = 1;

export function useOverlayPortal(): OverlayPortalRegistry | null {
  return useContext(OverlayPortalContext);
}

function OverlayPortalHost({ registry }: { registry: OverlayPortalRegistry }) {
  const [, bump] = useState(0);

  useLayoutEffect(() => {
    return registry.subscribe(() => bump((n) => n + 1));
  }, [registry]);

  const entries = registry.getEntries();
  if (entries.length === 0) return null;

  return (
    <View pointerEvents="box-none" style={styles.portalHost} collapsable={false}>
      {entries.map((entry) => (
        <View key={entry.id} pointerEvents="box-none" style={styles.portalSlot} collapsable={false}>
          {entry.node}
        </View>
      ))}
    </View>
  );
}

export function OverlayPortalProvider({ children }: { children: React.ReactNode }) {
  const entriesRef = useRef<PortalEntry[]>([]);
  const listenersRef = useRef<Set<() => void>>(new Set());

  const registry = useMemo<OverlayPortalRegistry>(() => {
    const emit = () => {
      listenersRef.current.forEach((fn) => fn());
    };
    return {
      upsert: (id: string, node: React.ReactNode) => {
        const list = entriesRef.current;
        const idx = list.findIndex((item) => item.id === id);
        if (idx >= 0) {
          const next = list.slice();
          next[idx] = { id, node };
          entriesRef.current = next;
        } else {
          entriesRef.current = [...list, { id, node }];
        }
        emit();
      },
      remove: (id: string) => {
        const prev = entriesRef.current;
        const next = prev.filter((item) => item.id !== id);
        if (next.length !== prev.length) {
          entriesRef.current = next;
          emit();
        }
      },
      subscribe: (fn: () => void) => {
        listenersRef.current.add(fn);
        return () => {
          listenersRef.current.delete(fn);
        };
      },
      getEntries: () => entriesRef.current,
    };
  }, []);

  return (
    <OverlayPortalContext.Provider value={registry}>
      <View style={styles.portalProviderRoot} collapsable={false}>
        {children}
        <OverlayPortalHost registry={registry} />
      </View>
    </OverlayPortalContext.Provider>
  );
}

/**
 * Telegram 风格流畅居中弹窗容器（同窗口零热区偏移 + 静止态零硬件层缓存版）：
 *  - 优先通过 `OverlayPortalProvider` 渲染在主 Activity 同窗口顶层，消除跨窗口 `<Modal>` 状态栏触摸坐标偏移；
 *  - 仅在约 185ms 进退场动画期间开启 `renderToHardwareTextureAndroid` 与 `transform`，动画落定后立即卸除
 *    硬件离屏纹理与缩放矩阵，确保弹窗内部动态增高（如拼多多二维码切换为九宫格/多选题）、ScrollView 滚动与按钮点击热区 100% 精准对齐。
 */
export function SpringModal({
  visible,
  onClose,
  children,
  cardStyle,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  cardStyle?: StyleProp<ViewStyle>;
}) {
  const { colors, isDark, isTelegram } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: winHeight } = useWindowDimensions();
  const portal = useOverlayPortal();
  const portalIdRef = useRef<string>(`spring-modal-${nextPortalSeq++}`);

  const [mounted, setMounted] = useState(visible);
  const [animating, setAnimating] = useState(false);
  const backdrop = useRef(new Animated.Value(0)).current;
  const cardAlpha = useRef(new Animated.Value(0.5)).current;
  const scale = useRef(new Animated.Value(0.945)).current;
  const translateY = useRef(new Animated.Value(22)).current;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const enterCurve = Easing.bezier(0.23, 1, 0.32, 1);
    const exitCurve = Easing.bezier(0.4, 0, 1, 1);
    if (visible) {
      setMounted(true);
      setAnimating(true);
      backdrop.stopAnimation();
      cardAlpha.stopAnimation();
      scale.stopAnimation();
      translateY.stopAnimation();
      backdrop.setValue(0);
      cardAlpha.setValue(0.5);
      scale.setValue(0.945);
      translateY.setValue(22);
      const id = requestAnimationFrame(() => {
        Animated.parallel([
          Animated.timing(backdrop, {
            toValue: 1,
            duration: 200,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(cardAlpha, {
            toValue: 1,
            duration: 100,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(scale, {
            toValue: 1,
            duration: 245,
            easing: enterCurve,
            useNativeDriver: true,
          }),
          Animated.timing(translateY, {
            toValue: 0,
            duration: 245,
            easing: enterCurve,
            useNativeDriver: true,
          }),
        ]).start(({ finished }) => {
          if (finished) {
            scale.setValue(1);
            translateY.setValue(0);
            cardAlpha.setValue(1);
            setAnimating(false);
          }
        });
      });
      return () => cancelAnimationFrame(id);
    }
    if (mounted) {
      setAnimating(true);
      Animated.parallel([
        Animated.timing(backdrop, {
          toValue: 0,
          duration: 150,
          easing: exitCurve,
          useNativeDriver: true,
        }),
        Animated.timing(cardAlpha, {
          toValue: 0,
          duration: 130,
          easing: exitCurve,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.96,
          duration: 150,
          easing: exitCurve,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 16,
          duration: 150,
          easing: exitCurve,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setAnimating(false);
          setMounted(false);
        }
      });
    }
    return undefined;
  }, [visible, mounted, backdrop, cardAlpha, scale, translateY]);

  useEffect(() => {
    if (!visible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [visible]);

  const handleClose = useCallback(() => {
    onCloseRef.current();
  }, []);

  const shouldRender = visible || mounted;
  const safePadTop = Math.max(insets.top, spacing.lg) + 8;
  const safePadBottom = Math.max(insets.bottom, spacing.lg) + 8;
  const maxCardHeight = Math.max(300, Math.round(winHeight - safePadTop - safePadBottom));

  const overlayNode = shouldRender ? (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.modalRoot, { paddingTop: safePadTop, paddingBottom: safePadBottom }]}
      collapsable={false}
    >
      <Animated.View
        style={[
          styles.modalBackdrop,
          {
            backgroundColor: isDark ? 'rgba(0, 0, 0, 0.62)' : 'rgba(15, 23, 42, 0.44)',
            opacity: backdrop,
          },
        ]}
      >
        <Pressable style={styles.fillPress} onPress={handleClose} accessibilityLabel="关闭弹窗" />
      </Animated.View>

      <Animated.View
        collapsable={false}
        renderToHardwareTextureAndroid={animating}
        style={[
          styles.modalShadowWrap,
          { maxHeight: maxCardHeight },
          animating
            ? {
                opacity: cardAlpha,
                transform: [{ translateY }, { scale }],
              }
            : null,
        ]}
      >
        <View
          collapsable={false}
          style={[
            styles.modalCard,
            {
              maxHeight: maxCardHeight,
              borderRadius: isTelegram ? 22 : 26,
              backgroundColor: isDark
                ? isTelegram
                  ? 'rgba(33, 45, 59, 0.98)'
                  : 'rgba(28, 28, 32, 0.98)'
                : 'rgba(255, 255, 255, 0.99)',
              borderWidth: 1,
              borderColor: isDark ? 'rgba(255, 255, 255, 0.13)' : colors.line,
            },
            cardStyle,
          ]}
        >
          {children}
        </View>
      </Animated.View>
    </KeyboardAvoidingView>
  ) : null;

  useLayoutEffect(() => {
    if (!portal) return;
    const id = portalIdRef.current;
    if (shouldRender && overlayNode) {
      portal.upsert(id, overlayNode);
    } else {
      portal.remove(id);
    }
  });

  useLayoutEffect(() => {
    if (!portal) return undefined;
    const id = portalIdRef.current;
    return () => {
      portal.remove(id);
    };
  }, [portal]);

  if (portal) {
    return null;
  }
  if (!shouldRender) return null;

  return (
    <Modal visible={shouldRender} transparent animationType="none" onRequestClose={handleClose}>
      {overlayNode}
    </Modal>
  );
}

/**
 * Telegram 风格二级子页面容器：
 * 配合 Stack `ios_from_right` 右侧原生推入，在进入完成瞬间叠加柔和的右侧 Q 弹弹性落位，
 * 让所有二级页面（除左侧导航抽屉外）具备统一「从右侧轻弹呼出、向右滑回」的物理直觉。
 */
export function TelegramSubPage({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const tx = useRef(new Animated.Value(26)).current;
  const opacity = useRef(new Animated.Value(0.82)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(tx, {
        toValue: 0,
        stiffness: 270,
        damping: 18,
        mass: 0.84,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start();
  }, [tx, opacity]);

  return (
    <Animated.View
      style={[
        styles.subPage,
        { backgroundColor: colors.bg, opacity, transform: [{ translateX: tx }] },
        style,
      ]}
    >
      <AmbientBackdrop asSource />
      {children}
    </Animated.View>
  );
}

/**
 * Telegram 风格二级子页面统一顶栏：
 * 左侧 Q 弹圆形返回键 + 清晰标题 + 右侧可选动作区，无多余英文标签或生硬边框。
 */
export function TelegramHeader({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack: () => void;
  right?: React.ReactNode;
}) {
  const { colors, isDark, isLiquidGlass, isTelegram } = useTheme();
  return (
    <View style={styles.tgHeader}>
      <SpringPressable
        onPress={onBack}
        scaleTo={0.86}
        hitSlop={8}
        accessibilityLabel="返回"
        style={[
          styles.tgBackShadow,
          {
            shadowOpacity: isDark ? 0.32 : 0.1,
          },
        ]}
      >
        <LiquidGlass variant="button" backdrop="ambient" interactive cornerRadius={21} style={styles.tgBackBtn}>
          <Icon name="chevronLeft" size={22} color={colors.ink} strokeWidth={2.1} />
        </LiquidGlass>
      </SpringPressable>
      <Text style={[styles.tgTitle, { color: colors.ink }]} numberOfLines={1}>
        {title}
      </Text>
      {right ? <View style={styles.tgRight}>{right}</View> : <View style={styles.tgSpacer} />}
    </View>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: string;
}

/**
 * Telegram 风格 Q 弹滑动胶囊分段器：
 * 选中背景块以弹性物理轨迹在选项间滑动，并在移动中附带轻微果冻拉伸形变（squash & stretch）。
 */
export function SlidingSegment<T extends string>({
  options,
  value,
  onChange,
  compact = false,
  disabled = false,
  style,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (next: T, origin?: ThemeRevealOrigin) => void;
  compact?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, isDark, isLiquidGlass, isTelegram } = useTheme();
  const [trackW, setTrackW] = useState(0);
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const pos = useRef(new Animated.Value(activeIdx)).current;
  const stretch = useRef(new Animated.Value(1)).current;
  const didMount = useRef(false);

  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      pos.setValue(activeIdx);
      return;
    }
    Animated.parallel([
      Animated.spring(pos, {
        toValue: activeIdx,
        stiffness: 270,
        damping: 17,
        mass: 0.85,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(stretch, {
          toValue: 1.12,
          duration: 85,
          useNativeDriver: true,
        }),
        Animated.spring(stretch, {
          toValue: 1,
          stiffness: 340,
          damping: 14,
          mass: 0.7,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [activeIdx, pos, stretch]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - trackW) > 1) setTrackW(w);
  };

  const pad = 3;
  const innerW = Math.max(0, trackW - pad * 2);
  const segW = options.length > 0 ? innerW / options.length : 0;

  const translateX = pos.interpolate({
    inputRange: options.map((_, i) => i),
    outputRange: options.map((_, i) => i * segW),
    extrapolate: 'clamp',
  });

  return (
    <View
      onLayout={onLayout}
      pointerEvents={disabled ? 'none' : 'auto'}
      style={[
        styles.track,
        {
          backgroundColor: isTelegram
            ? isDark
              ? 'rgba(121, 196, 252, 0.08)'
              : 'rgba(41, 138, 207, 0.08)'
            : isLiquidGlass
              ? isDark
                ? 'rgba(255, 255, 255, 0.10)'
                : 'rgba(255, 255, 255, 0.42)'
              : isDark
                ? 'rgba(255, 255, 255, 0.08)'
                : 'rgba(118, 118, 128, 0.12)',
          borderColor: isTelegram
            ? isDark
              ? 'rgba(121, 196, 252, 0.16)'
              : 'rgba(41, 138, 207, 0.16)'
            : isLiquidGlass
              ? isDark
                ? 'rgba(255, 255, 255, 0.22)'
                : 'rgba(255, 255, 255, 0.86)'
              : isDark
                ? 'rgba(255, 255, 255, 0.10)'
                : 'rgba(255, 255, 255, 0.65)',
          padding: pad,
        },
        style,
      ]}
    >
      {segW > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              width: segW,
              top: pad,
              bottom: pad,
              left: pad,
              backgroundColor: isTelegram
                ? isDark
                  ? 'rgba(100, 181, 239, 0.22)'
                  : '#FFFFFF'
                : isLiquidGlass
                  ? isDark
                    ? 'rgba(255, 255, 255, 0.22)'
                    : 'rgba(255, 255, 255, 0.86)'
                  : isDark
                    ? 'rgba(255, 255, 255, 0.16)'
                    : 'rgba(255, 255, 255, 0.92)',
              borderColor: isTelegram
                ? isDark
                  ? 'rgba(121, 196, 252, 0.34)'
                  : 'rgba(41, 138, 207, 0.18)'
                : isLiquidGlass
                  ? isDark
                    ? 'rgba(255, 255, 255, 0.38)'
                    : 'rgba(255, 255, 255, 1.0)'
                  : isDark
                    ? 'rgba(255, 255, 255, 0.22)'
                    : 'rgba(255, 255, 255, 0.98)',
              shadowOpacity: isDark ? 0.32 : 0.12,
              transform: [{ translateX }, { scaleX: stretch }],
            },
          ]}
        />
      )}
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            disabled={disabled}
            onPress={(e) => {
              if (disabled) return;
              if (opt.value !== value) hapticTick();
              const x = e?.nativeEvent?.pageX;
              const y = e?.nativeEvent?.pageY;
              onChange(
                opt.value,
                typeof x === 'number' && typeof y === 'number' ? { x, y } : undefined,
              );
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={opt.label}
            style={[
              styles.segBtn,
              {
                minHeight: compact ? 34 : 38,
                gap: compact ? 3.5 : 5,
                paddingHorizontal: compact ? 4 : spacing.sm,
              },
            ]}
          >
            {!!opt.icon && (
              <Icon
                name={opt.icon}
                size={compact ? 13 : 15}
                color={active ? colors.primary : colors.muted}
                strokeWidth={active ? 2.1 : 1.75}
              />
            )}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={[
                styles.segLabel,
                {
                  fontSize: compact ? 11.5 : 13,
                  color: active ? colors.ink : colors.muted,
                  fontWeight: active ? '700' : '500',
                },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  subPage: {
    flex: 1,
  },
  tgHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  tgBackShadow: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    shadowColor: '#000000',
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  tgBackBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tgTitle: {
    flex: 1,
    fontSize: font.title,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  tgRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tgSpacer: {
    width: 4,
  },
  portalProviderRoot: {
    flex: 1,
  },
  portalHost: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    elevation: 9999,
  },
  portalSlot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  fillPress: {
    flex: 1,
  },
  modalShadowWrap: {
    width: '100%',
    borderRadius: 26,
    shadowColor: '#000000',
    shadowOpacity: 0.24,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  modalCard: {
    width: '100%',
    borderRadius: 26,
    padding: spacing.xl,
    overflow: 'hidden',
  },
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  thumb: {
    position: 'absolute',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000000',
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  segBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    zIndex: 1,
  },
  segLabel: {
    includeFontPadding: false,
  },
});
