import React, { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { font, radius, shadow, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { Icon } from './Icon';
import { LiquidGlass, type LiquidGlassVariant } from './LiquidGlass';
import { SpringPressable, useReducedMotion } from './Motion';
import { hapticTap } from '@/services/haptics';

/** Split the available width after the gap, keeping both cards in a row equally tall. */
export function TileGrid({ children }: { children: React.ReactNode }) {
  const { width, fontScale } = useWindowDimensions();
  const items = React.Children.toArray(children);
  const columns = width - 2 * spacing.lg >= 2 * (32 + 102 * Math.max(1, fontScale)) + spacing.md ? 2 : 1;
  const rows = [];
  for (let i = 0; i < items.length; i += columns) {
    rows.push(
      <View key={i} style={{ flexDirection: 'row', gap: spacing.md }}>
        {items.slice(i, i + columns)}
        {columns === 2 && i + 1 === items.length && <View style={{ flex: 1 }} />}
      </View>,
    );
  }
  return <View style={{ gap: spacing.md }}>{rows}</View>;
}

/**
 * Glasmio 哑光卡片：
 * 默认采用纯净无杂乱描边的哑光 elevated 卡片（深色 `#1C1C1E` / 浅色 `#FFFFFF`），对齐 Glasmio 主页图二；
 * 仅在显式传入 `glass={true}` 时启用克制液态玻璃，避免全屏过度发光。
 */
export function Card({
  children,
  style,
  onPress,
  onLongPress,
  glass = false,
  solidOnly = false,
  variant = 'card',
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onLongPress?: () => void;
  glass?: boolean;
  solidOnly?: boolean;
  variant?: LiquidGlassVariant;
}) {
  const { colors, isDark, isTelegram } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark, isTelegram), [colors, isDark, isTelegram]);
  // 对齐 Apple iOS 26 原生 HIG：常规内容卡片始终保持清爽纯色，仅显式传 glass={true} 的浮层使用液态玻璃
  const useGlass = !solidOnly && glass;
  const body = useGlass ? (
    <View style={[styles.glassShadow, isDark && shadow.none]}>
      <LiquidGlass
        variant={variant}
        backdrop="ambient"
        interactive={Boolean(onPress || onLongPress)}
        cornerRadius={isTelegram ? 16 : radius.lg}
        style={[styles.cardGlass, style]}
      >
        {children}
      </LiquidGlass>
    </View>
  ) : (
    <View style={[styles.cardSolid, style]}>{children}</View>
  );
  if (!onPress && !onLongPress) return body;
  return (
    <SpringPressable onPress={onPress} onLongPress={onLongPress} scaleTo={0.975}>
      {body}
    </SpringPressable>
  );
}

/** Glasmio Controls 风格液态玻璃胶囊开关（iOS 26 鲜绿滑道 + 浮雕白圆钮） */
export function GlassSwitch({
  value,
  onValueChange,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  const { colors, isDark, isTelegram } = useTheme();
  const anim = useRef(new Animated.Value(value ? 1 : 0)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    const toValue = value ? 1 : 0;
    if (reduced) {
      anim.setValue(toValue);
      return;
    }
    const animation = Animated.spring(anim, {
      toValue,
      stiffness: 420,
      damping: 26,
      mass: 0.7,
      useNativeDriver: true,
      overshootClamping: true,
    });
    animation.start();
    return () => animation.stop();
  }, [anim, value, reduced]);

  const translateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [2, 22],
  });

  const activeTrack = isTelegram
    ? colors.primary
    : isDark
      ? '#30D158'
      : '#34C759';

  return (
    <SpringPressable
      onPress={() => {
        hapticTap();
        onValueChange(!value);
      }}
      scaleTo={0.94}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      style={[
        switchStyles.track,
        {
          backgroundColor: value
            ? activeTrack
            : isDark
              ? 'rgba(255, 255, 255, 0.16)'
              : 'rgba(15, 23, 42, 0.14)',
        },
      ]}
    >
      <Animated.View style={[switchStyles.thumb, { transform: [{ translateX }] }]} />
    </SpringPressable>
  );
}

const switchStyles = StyleSheet.create({
  track: {
    width: 50,
    height: 30,
    borderRadius: 999,
    justifyContent: 'center',
  },
  thumb: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});

export function Section({
  title,
  right,
  children,
  style,
}: {
  title?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, isDark, isTelegram } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark, isTelegram), [colors, isDark, isTelegram]);
  return (
    <View style={[styles.section, style]}>
      {(title || right) && (
        <View style={styles.sectionHead}>
          {!!title && <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>}
          {right}
        </View>
      )}
      {children}
    </View>
  );
}

export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'primary' | 'gold' | 'success' | 'danger' | 'warn' | 'teal';
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const map: Record<string, { bg: string; fg: string }> = {
    neutral: { bg: colors.surfaceAlt, fg: colors.muted },
    primary: { bg: colors.primarySoft, fg: colors.onPrimarySoft },
    gold: { bg: colors.goldSoft, fg: colors.gold },
    success: { bg: colors.successSoft, fg: colors.success },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
    warn: { bg: colors.warnSoft, fg: colors.warn },
    teal: { bg: colors.tealSoft, fg: colors.teal },
  };
  const c = map[tone] ?? map.neutral;
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }]}>
      <Text style={[styles.badgeText, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

export function Stat({
  value,
  label,
  tone,
}: {
  value: string;
  label: string;
  tone?: string;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  return (
    <View style={styles.stat}>
      <Text
        style={[styles.statValue, { color: tone ?? colors.ink }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.65}
      >
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  icon = 'book',
  title,
  desc,
  actionLabel,
  onAction,
}: {
  icon?: string;
  title: string;
  desc?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIconWrap}>
        <Icon name={icon} size={23} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {!!desc && <Text style={styles.emptyDesc}>{desc}</Text>}
      {!!actionLabel && !!onAction && (
        <SpringPressable onPress={onAction} style={styles.emptyAction}>
          <Text style={styles.emptyActionText}>{actionLabel}</Text>
        </SpringPressable>
      )}
    </View>
  );
}

export function Row({
  icon,
  title,
  desc,
  right,
  onPress,
  danger,
  noBorder,
}: {
  icon?: string;
  title: string;
  desc?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
  noBorder?: boolean;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const inner = (
    <View style={[styles.row, noBorder && styles.rowNoBorder]}>
      {!!icon && (
        <View style={[styles.rowIcon, danger && { backgroundColor: colors.dangerSoft }]}>
          <Icon name={icon} size={19} color={danger ? colors.danger : colors.primary} />
        </View>
      )}
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, danger && { color: colors.danger }]}>{title}</Text>
        {!!desc && <Text style={styles.rowDesc}>{desc}</Text>}
      </View>
      {right ?? null}
    </View>
  );
  if (!onPress) return inner;
  return (
    <SpringPressable onPress={onPress} scaleTo={0.975}>
      {inner}
    </SpringPressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  return (
    <SpringPressable
      onPress={onPress}
      scaleTo={0.92}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </SpringPressable>
  );
}

/** Glasmio `Glass Prominent` 亮蓝液态主操作胶囊 */
export function PrimaryButton({
  label,
  onPress,
  disabled,
  loading,
  icon,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: string;
}) {
  const { colors, isDark, isTelegram } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark, isTelegram), [colors, isDark, isTelegram]);
  return (
    <SpringPressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityState={{ busy: !!loading }}
      scaleTo={0.96}
      style={[styles.primaryBtn, (disabled || loading) && styles.primaryBtnDisabled]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.onPrimary} />
      ) : (
        !!icon && <Icon name={icon} size={18} color={colors.onPrimary} />
      )}
      <Text style={styles.primaryBtnText}>{label}</Text>
    </SpringPressable>
  );
}

const makeStyles = (colors: ThemeColors, isDark: boolean, isTelegram = false) =>
  StyleSheet.create({
    // 彻底移除 Android Fabric 平铺卡片上的 elevation（规避 RN 0.85 圆角卡片背后叠出方角灰框的原生 Outline 缺陷），
    // 统一采用 Apple iOS 26 / Telegram 原生超细克制描边 + overflow: 'hidden' 保证 4 角 100% 干净利落
    cardSolid: {
      backgroundColor: colors.surface,
      borderRadius: isTelegram ? 16 : radius.lg,
      padding: spacing.lg,
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: isTelegram
        ? colors.line
        : isDark
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(15, 23, 42, 0.06)',
    },
    glassShadow: {
      borderRadius: isTelegram ? 16 : radius.lg,
    },
    cardGlass: {
      borderRadius: isTelegram ? 16 : radius.lg,
      padding: spacing.lg + 2,
      overflow: 'hidden',
    },
    section: { marginBottom: spacing.xl },
    sectionHead: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
      paddingHorizontal: spacing.xs,
    },
    sectionTitle: {
      fontSize: isTelegram ? 14.5 : 17,
      fontWeight: '700',
      color: isTelegram ? colors.primary : colors.ink,
      letterSpacing: isTelegram ? 0.1 : -0.2,
    },
    badge: {
      paddingHorizontal: spacing.sm + 3,
      paddingVertical: 4.5,
      borderRadius: radius.pill,
      alignSelf: 'flex-start',
    },
    badgeText: { fontSize: 11.5, fontWeight: '700' },
    stat: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm },
    statValue: { fontSize: font.display - 4, fontWeight: '800', letterSpacing: -0.6 },
    statLabel: { fontSize: font.caption, color: colors.muted, marginTop: 2, fontWeight: '500' },
    empty: { alignItems: 'center', paddingVertical: spacing.lg + 4, paddingHorizontal: spacing.lg },
    emptyIconWrap: {
      width: 52,
      height: 52,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.sm + 2,
    },
    emptyTitle: { fontSize: font.body, fontWeight: '700', color: colors.ink },
    emptyDesc: {
      fontSize: font.label,
      color: colors.muted,
      marginTop: spacing.xs,
      textAlign: 'center',
      lineHeight: 20,
    },
    emptyAction: {
      marginTop: spacing.lg,
      minHeight: 48,
      minWidth: 140,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.sm + 2,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: 'rgba(255,255,255,0.45)',
    },
    emptyActionText: { color: colors.onPrimary, fontSize: font.body, fontWeight: '700' },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 54,
      paddingVertical: spacing.sm + 4,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
    },
    rowNoBorder: { borderBottomWidth: 0 },
    rowIcon: {
      width: 38,
      height: 38,
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.md,
    },
    rowBody: { flex: 1 },
    rowTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
    rowDesc: { fontSize: 12.5, color: colors.muted, marginTop: 2, lineHeight: 17.5 },
    chip: {
      minHeight: 48,
      minWidth: 48,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md + 2,
      paddingVertical: spacing.xs + 3,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      marginRight: spacing.sm,
    },
    chipActive: {
      backgroundColor: colors.primary,
      borderColor: 'rgba(255,255,255,0.35)',
    },
    chipText: { fontSize: 13.5, color: colors.inkSoft, fontWeight: '600' },
    chipTextActive: { color: colors.onPrimary, fontWeight: '700' },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      alignSelf: 'stretch',
      backgroundColor: colors.primary,
      borderRadius: isTelegram ? 14 : radius.pill,
      paddingVertical: spacing.md + 2,
      paddingHorizontal: spacing.lg,
      minHeight: 52,
      borderTopWidth: 1,
      borderTopColor: 'rgba(255, 255, 255, 0.38)',
      shadowColor: colors.primary,
      shadowOpacity: isDark ? 0.35 : 0.28,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 5,
    },
    primaryBtnDisabled: { opacity: 0.45 },
    primaryBtnText: {
      color: colors.onPrimary,
      fontSize: 15.5,
      fontWeight: '700',
      flexShrink: 1,
      textAlign: 'center',
    },
  });
