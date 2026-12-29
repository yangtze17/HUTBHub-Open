import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  AccessibilityInfo,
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

// 所有按钮共享一次系统订阅，避免每个按压控件各自访问原生桥。
const ReducedMotion = createContext(false);
export const useReducedMotion = () => useContext(ReducedMotion);

/** 让原生驱动直接绑定静态 style。减少动态效果时只改变透明度。 */
export function usePressFeedback(scaleTo: number, disabled = false) {
  const reduced = useReducedMotion();
  const [amount] = useState(() => new Animated.Value(0));
  // 快速点击周次边界、保存后禁用等场景不一定收到 onPressOut。
  useLayoutEffect(() => {
    if (disabled || reduced) amount.setValue(0);
  }, [amount, disabled, reduced]);
  return useMemo(() => {
    const animate = (toValue: number) => {
      if (reduced) {
        amount.setValue(toValue);
        return;
      }
      // 指尖压下时接近临界阻尼，松开时延续当前速度，给回弹留出极小余量。
      const pressing = toValue === 1;
      Animated.spring(amount, {
        toValue,
        stiffness: 540,
        damping: pressing ? 32 : 26,
        mass: 0.52,
        overshootClamping: pressing,
        isInteraction: false,
        useNativeDriver: true,
      }).start();
    };
    return {
      onPressIn: () => animate(1),
      onPressOut: () => animate(0),
      style: {
        opacity: amount.interpolate({ inputRange: [0, 1], outputRange: [1, reduced ? 0.8 : 0.92], extrapolate: 'clamp' }),
        transform: [{ scale: amount.interpolate({ inputRange: [0, 1], outputRange: [1, reduced ? 1 : scaleTo] }) }],
      },
    };
  }, [amount, reduced, scaleTo]);
}

export function SpringPressable({
  children,
  onPress,
  onLongPress,
  disabled,
  style,
  scaleTo = 0.97,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityHint,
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
  accessibilityHint?: string;
  accessibilityState?: { selected?: boolean; disabled?: boolean; checked?: boolean; busy?: boolean };
  hitSlop?: number;
}) {
  const feedback = usePressFeedback(scaleTo, disabled);

  return (
    <AnimatedPressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      onPressIn={feedback.onPressIn}
      onPressOut={feedback.onPressOut}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={disabled ? { ...accessibilityState, disabled: true } : accessibilityState}
      style={disabled ? style : [style, feedback.style]}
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
  const entries = useSyncExternalStore(registry.subscribe, registry.getEntries, registry.getEntries);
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
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let pending = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      pending = false;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (pending) setReduced(value);
    }).catch(() => {});
    return () => {
      pending = false;
      subscription.remove();
    };
  }, []);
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
    <ReducedMotion.Provider value={reduced}>
      <OverlayPortalContext.Provider value={registry}>
        <View style={styles.portalProviderRoot} collapsable={false}>
          {children}
          <OverlayPortalHost registry={registry} />
        </View>
      </OverlayPortalContext.Provider>
    </ReducedMotion.Provider>
  );
}

/** 同窗口弹窗。只在进退场时启用纹理缓存，静止时卸除变换以保证触摸坐标准确。 */
export function SpringModal({
  visible,
  onClose,
  onDismiss,
  children,
  cardStyle,
}: {
  visible: boolean;
  onClose: () => void;
  /** 仅在退场完成后释放懒加载弹窗的数据。中途重新打开不会触发。 */
  onDismiss?: () => void;
  children: React.ReactNode;
  cardStyle?: StyleProp<ViewStyle>;
}) {
  const { colors, isDark, isTelegram } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: winHeight } = useWindowDimensions();
  const portal = useOverlayPortal();
  const [portalId] = useState(() => `spring-modal-${nextPortalSeq++}`);
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const [animating, setAnimating] = useState(visible && !reduced);
  const [progress] = useState(() => new Animated.Value(visible && reduced ? 1 : 0));
  const cardMotion = useMemo(() => ({
    opacity: progress,
    transform: [
      { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
      { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.983, 1] }) },
    ],
  }), [progress]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useLayoutEffect(() => {
    if (reduced) {
      progress.setValue(visible ? 1 : 0);
      setAnimating(false);
      setMounted(visible);
      if (mounted && !visible) onDismissRef.current?.();
      return;
    }
    if (!mounted) {
      if (visible) {
        setAnimating(true);
        setMounted(true);
      }
      return;
    }

    // 首帧已经挂载透明卡片。切换方向时从当前进度继续，不重置或重复启动。
    setAnimating(true);
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 230 : 145,
      easing: visible ? Easing.bezier(0.23, 1, 0.32, 1) : Easing.bezier(0.4, 0, 1, 1),
      useNativeDriver: true,
    });
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      animation.start(({ finished }) => {
        if (!finished || cancelled) return;
        setAnimating(false);
        if (!visible) {
          setMounted(false);
          onDismissRef.current?.();
        }
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      animation.stop();
    };
  }, [visible, mounted, reduced, progress]);

  useEffect(() => {
    if (!mounted) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (visible) onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [mounted, visible]);

  const handleClose = useCallback(() => {
    onCloseRef.current();
  }, []);

  const safePadTop = Math.max(insets.top, spacing.lg) + 8;
  const safePadBottom = Math.max(insets.bottom, spacing.lg) + 8;
  const maxCardHeight = Math.max(0, Math.round(winHeight - safePadTop - safePadBottom));

  const overlayNode = mounted ? (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.modalRoot, { paddingTop: safePadTop, paddingBottom: safePadBottom }]}
      pointerEvents={visible ? 'auto' : 'box-only'}
      accessibilityViewIsModal
      importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
      collapsable={false}
    >
      <Animated.View
        style={[
          styles.modalBackdrop,
          {
            backgroundColor: isDark ? 'rgba(0, 0, 0, 0.62)' : 'rgba(15, 23, 42, 0.44)',
            opacity: progress,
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
          animating ? cardMotion : null,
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
    if (overlayNode) portal.upsert(portalId, overlayNode);
    else portal.remove(portalId);
  }, [portal, portalId, overlayNode]);

  useLayoutEffect(() => {
    if (portal) return () => portal.remove(portalId);
  }, [portal, portalId]);

  if (portal || !mounted) return null;

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={handleClose}>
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
  const reduced = useReducedMotion();
  const tx = useRef(new Animated.Value(26)).current;
  const opacity = useRef(new Animated.Value(0.82)).current;

  useEffect(() => {
    if (reduced) {
      tx.setValue(0);
      opacity.setValue(1);
      return;
    }
    const enter = Animated.parallel([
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
    ]);
    enter.start();
    return () => enter.stop();
  }, [tx, opacity, reduced]);

  return (
    <Animated.View
      style={[
        styles.subPage,
        { backgroundColor: colors.bg },
        !reduced && { opacity, transform: [{ translateX: tx }] },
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

/** 选中块只做平移，快速连点时接续当前位置。 */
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
  const reduced = useReducedMotion();
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const [pos] = useState(() => new Animated.Value(activeIdx));
  const lastIdx = useRef(activeIdx);

  useLayoutEffect(() => {
    if (reduced || lastIdx.current === activeIdx) {
      pos.setValue(activeIdx);
    } else {
      Animated.timing(pos, {
        toValue: activeIdx,
        duration: 210,
        easing: Easing.bezier(0.2, 0.8, 0.2, 1),
        useNativeDriver: true,
      }).start();
    }
    lastIdx.current = activeIdx;
    return () => pos.stopAnimation();
  }, [activeIdx, pos, reduced]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - trackW) > 1) setTrackW(w);
  };

  const pad = 3;
  const innerW = Math.max(0, trackW - (pad + StyleSheet.hairlineWidth) * 2);
  const segW = options.length > 0 ? innerW / options.length : 0;

  const translateX = useMemo(() => Animated.multiply(pos, segW), [pos, segW]);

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
              transform: [{ translateX }],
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
            accessibilityState={{ selected: active, checked: active, disabled }}
            accessibilityLabel={opt.label}
            style={[
              styles.segBtn,
              {
                minHeight: compact ? 42 : 46,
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
                  fontSize: compact ? 12.5 : 13,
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
    maxWidth: 480,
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
    elevation: 0,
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
