import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Dimensions,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { SCHOOL } from '@/config/school';
import {
  DEFAULT_HOME_PINS,
  HOME_PIN_MAP,
  emitHomePins,
  normalizeHomePins,
  subscribeHomePins,
  toggleHomePin,
  type HomePinKey,
  type HomePinTint,
} from '@/config/homePins';
import { getSetting, setSetting } from '@/services/store';
import { useAcademicData } from '@/hooks/useAcademicData';
import { useImport } from '@/services/importContext';
import { Icon } from '@/components/Icon';
import { AmbientBackdrop, BackdropSource, LiquidGlass } from '@/components/LiquidGlass';
import { SpringModal, SpringPressable } from '@/components/Motion';
import {
  GlassTuningControl,
  QuickThemeOrb,
  ThemeAccentControl,
  ThemeModeControl,
  UiStyleControl,
} from '@/components/ThemeModeControl';
import { hapticLongPress, hapticSuccess, hapticTick } from '@/services/haptics';
import { openNativeAgora } from '@/services/nativeBridge';

const BRAND_MARK = require('../../assets/brand-mark.png');

interface DrawerApi {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
}

const DrawerContext = createContext<DrawerApi | null>(null);

export function useDrawer(): DrawerApi {
  const ctx = useContext(DrawerContext);
  if (!ctx) {
    return { isOpen: false, open: () => {}, close: () => {}, toggle: () => {} };
  }
  return ctx;
}

/** 顶栏左上角 Q 弹液态玻璃圆形菜单键 */
export function DrawerMenuButton() {
  const { toggle } = useDrawer();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  return (
    <SpringPressable
      onPress={toggle}
      scaleTo={0.86}
      accessibilityRole="button"
      accessibilityLabel="打开侧边栏导航"
      style={styles.menuBtnShadow}
    >
      <LiquidGlass variant="button" backdrop="ambient" interactive cornerRadius={21} style={styles.menuBtn}>
        <Icon name="menu" size={21} color={colors.ink} strokeWidth={1.95} />
      </LiquidGlass>
    </SpringPressable>
  );
}

/**
 * Telegram 风格左侧覆层侧边栏（严格遵守主从物理层级）：
 *  - 主页始终稳固停留在底层原位，不缩小、不平移，保持绝对主体感；
 *  - 侧边栏作为附属副面板，以 Q 弹弹性物理轨迹从屏幕左侧滑出覆盖在主页上方，
 *    同时主页上方浮起柔和半透明遮罩，支持左边缘 1:1 跟手划出与左滑收起；
 *  - 底部安全区充分抬升，避免任何按钮与系统手势导航条重叠。
 */
export function DrawerShell({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const data = useAcademicData();
  const { start, progress } = useImport();
  const { colors, isDark, isTelegram, glassEnabled, glassTranslucency, glassFrost } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);

  const screenWidth = Dimensions.get('window').width;
  const drawerWidth = Math.min(312, Math.max(276, Math.round(screenWidth * 0.8)));

  const [isOpen, setIsOpen] = useState(false);
  const isOpenRef = useRef(false);
  const anim = useRef(new Animated.Value(0)).current;
  const [pinnedItems, setPinnedItems] = useState<HomePinKey[]>([...DEFAULT_HOME_PINS]);
  const [pinModalKey, setPinModalKey] = useState<HomePinKey | null>(null);
  const [showGlassTuning, setShowGlassTuning] = useState(false);

  useEffect(() => {
    let alive = true;
    void getSetting('homePinnedItems')
      .then((saved) => {
        if (alive) setPinnedItems(normalizeHomePins(saved));
      })
      .catch(() => {});
    const unsub = subscribeHomePins((next) => {
      if (alive) setPinnedItems(next);
    });
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const handleConfirmPinToggle = useCallback(async () => {
    if (!pinModalKey) return;
    hapticSuccess();
    const { next } = toggleHomePin(pinnedItems, pinModalKey);
    setPinModalKey(null);
    setPinnedItems(next);
    emitHomePins(next);
    try {
      await setSetting('homePinnedItems', next);
    } catch {
      // 忽略落盘异常
    }
  }, [pinModalKey, pinnedItems]);

  const openPinPrompt = useCallback((key: HomePinKey) => {
    hapticLongPress();
    setPinModalKey(key);
  }, []);

  const animateTo = useCallback(
    (target: 0 | 1) => {
      const changed = isOpenRef.current !== (target === 1);
      isOpenRef.current = target === 1;
      setIsOpen(target === 1);
      if (changed) hapticTick();
      Animated.spring(anim, {
        toValue: target,
        stiffness: target === 1 ? 265 : 335,
        damping: target === 1 ? 22 : 28,
        mass: target === 1 ? 0.88 : 0.8,
        useNativeDriver: true,
      }).start();
    },
    [anim],
  );

  const open = useCallback(() => animateTo(1), [animateTo]);
  const close = useCallback(() => animateTo(0), [animateTo]);
  const toggle = useCallback(() => animateTo(isOpenRef.current ? 0 : 1), [animateTo]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isOpenRef.current) {
        close();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [close]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => {
          if (Math.abs(g.dx) <= Math.abs(g.dy) * 1.35) return false;
          if (!isOpenRef.current) return g.x0 <= 30 && g.dx > 12;
          return g.dx < -12;
        },
        onPanResponderMove: (_, g) => {
          const base = isOpenRef.current ? 1 : 0;
          const next = Math.max(0, Math.min(1, base + g.dx / drawerWidth));
          anim.setValue(next);
        },
        onPanResponderRelease: (_, g) => {
          if (!isOpenRef.current) {
            animateTo(g.dx > 48 || g.vx > 0.3 ? 1 : 0);
          } else {
            animateTo(g.dx < -44 || g.vx < -0.3 ? 0 : 1);
          }
        },
        onPanResponderTerminate: () => {
          animateTo(isOpenRef.current ? 1 : 0);
        },
      }),
    [anim, animateTo, drawerWidth],
  );

  const navigateTab = useCallback(
    (href: '/' | '/schedule' | '/ai' | '/life' | '/profile') => {
      close();
      router.replace(href);
    },
    [close, router],
  );

  const pushPage = useCallback(
    (href: '/express' | '/toolbox' | '/widgets') => {
      close();
      router.push(href);
    },
    [close, router],
  );

  const triggerImport = useCallback(
    (kind: 'schedule' | 'lab') => {
      close();
      start(kind);
    },
    [close, start],
  );

  // 侧边栏从屏幕左外侧弹性滑出覆盖在主页上，主页本身稳如磐石
  const drawerTranslateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [-drawerWidth - 20, 0],
  });
  const scrimOpacity = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  const activeNav =
    pathname === '/' || pathname === '/index'
      ? '/'
      : pathname.startsWith('/schedule')
        ? '/schedule'
        : pathname.startsWith('/ai')
          ? '/ai'
          : pathname.startsWith('/life')
            ? '/life'
            : pathname.startsWith('/profile')
              ? '/profile'
              : '';

  const tintOf = useCallback(
    (tint: HomePinTint): { bg: string; fg: string } => {
      switch (tint) {
        case 'crimson':
          return { bg: colors.crimsonSoft, fg: colors.crimson };
        case 'teal':
          return { bg: colors.tealSoft, fg: colors.teal };
        case 'gold':
          return { bg: colors.goldSoft, fg: colors.gold };
        default:
          return { bg: colors.primarySoft, fg: colors.primary };
      }
    },
    [colors],
  );

  const api = useMemo<DrawerApi>(() => ({ isOpen, open, close, toggle }), [isOpen, open, close, toggle]);
  const bottomSafe = spacing.md;
  const drawerTopInset = Math.max(insets.top, 14) + 6;
  const drawerBottomInset = Math.max(insets.bottom, 12) + 8;

  return (
    <DrawerContext.Provider value={api}>
      <View style={styles.container} {...panResponder.panHandlers}>
        {/* Layer 0（严格同级背景源 "ambient"）：全屏丝绸流光液态壁纸 */}
        <AmbientBackdrop asSource />

        {/* Layer 1（严格同级背景源 "main"）：主页面容器，供悬浮抽屉实时折射页面内容 */}
        <BackdropSource sourceId="main" style={styles.mainCanvas}>
          {children}
        </BackdropSource>

        {/* 中层遮罩：抽屉打开时柔和压暗主页，点击空白处弹回关闭 */}
        <Animated.View
          pointerEvents={isOpen ? 'auto' : 'none'}
          style={[styles.scrim, { opacity: scrimOpacity }]}
        >
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="返回主界面"
            style={styles.scrimPress}
          />
        </Animated.View>

        {/* Layer 2（严格同级浮层）：Glasmio 悬浮圆角液态玻璃侧边抽屉 */}
        <Animated.View
          pointerEvents={isOpen ? 'auto' : 'none'}
          style={[
            styles.drawerShadow,
            {
              width: drawerWidth,
              top: drawerTopInset,
              bottom: drawerBottomInset,
              left: 10,
              transform: [{ translateX: drawerTranslateX }],
            },
          ]}
        >
          <LiquidGlass
            variant="drawer"
            backdrop="main"
            cornerRadius={isTelegram ? 22 : 30}
            style={[
              styles.drawerPanel,
              {
                paddingTop: spacing.md,
                paddingBottom: bottomSafe,
              },
            ]}
          >
            <View style={styles.brandRow}>
              <SpringPressable
                onPress={() => navigateTab('/profile')}
                scaleTo={0.96}
                accessibilityLabel="我的与校历"
                style={styles.brandMain}
              >
                <View style={styles.emblemWrap}>
                  <Image source={BRAND_MARK} style={styles.emblemImg} resizeMode="contain" />
                </View>
                <View style={styles.brandTextWrap}>
                  <Text style={styles.brandName} numberOfLines={1}>
                    {data.profile?.name || SCHOOL.appDisplayName}
                  </Text>
                  <Text style={styles.brandSub} numberOfLines={1}>
                    {data.profile?.studentId || SCHOOL.name}
                  </Text>
                </View>
              </SpringPressable>
              <QuickThemeOrb size={34} />
              <SpringPressable
                onPress={close}
                scaleTo={0.86}
                hitSlop={10}
                accessibilityLabel="关闭侧边栏"
                style={styles.closeBtn}
              >
                <Icon name="close" size={17} color={colors.drawerMuted} />
              </SpringPressable>
            </View>

          <ScrollView
            style={styles.drawerScroll}
            contentContainerStyle={styles.drawerScrollBody}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.sectionBlock}>
              <DrawerRow
                icon="home"
                label="今日"
                tintBg={colors.primarySoft}
                tintFg={colors.primary}
                active={activeNav === '/'}
                onPress={() => navigateTab('/')}
              />
              <DrawerRow
                icon="calendar"
                label="课表"
                tintBg={colors.tealSoft}
                tintFg={colors.teal}
                active={activeNav === '/schedule'}
                onPress={() => navigateTab('/schedule')}
              />
              <DrawerRow
                icon="spark"
                label="AI 对话"
                tintBg={colors.primarySoft}
                tintFg={colors.primary}
                active={activeNav === '/ai'}
                onPress={() => {
                  close();
                  void openNativeAgora().then((ok) => {
                    if (!ok) router.replace('/ai');
                  });
                }}
              />
              <DrawerRow
                icon="globe"
                label="生活"
                tintBg={colors.goldSoft}
                tintFg={colors.gold}
                active={activeNav === '/life'}
                onPress={() => navigateTab('/life')}
              />
              <DrawerRow
                icon="settings"
                label="我的与校历"
                tintBg={colors.surfaceAlt}
                tintFg={colors.inkSoft}
                active={activeNav === '/profile'}
                onPress={() => navigateTab('/profile')}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.sectionBlock}>
              <DrawerRow
                icon="package"
                label="取快递"
                tintBg={colors.crimsonSoft}
                tintFg={colors.crimson}
                pinned={pinnedItems.includes('express')}
                onPress={() => pushPage('/express')}
                onLongPress={() => openPinPrompt('express')}
              />
              <DrawerRow
                icon="toolbox"
                label="百宝箱"
                tintBg={colors.primarySoft}
                tintFg={colors.primary}
                pinned={pinnedItems.includes('toolbox')}
                onPress={() => pushPage('/toolbox')}
                onLongPress={() => openPinPrompt('toolbox')}
              />
              <DrawerRow
                icon="widgets"
                label="桌面小组件"
                tintBg={colors.tealSoft}
                tintFg={colors.teal}
                pinned={pinnedItems.includes('widgets')}
                onPress={() => pushPage('/widgets')}
                onLongPress={() => openPinPrompt('widgets')}
              />
            </View>

            <Text style={styles.pinHintText}>长按上方功能可固定到「今日」主页</Text>
          </ScrollView>

          <View style={styles.footerActions}>
            <ThemeModeControl compact />
            <UiStyleControl compact />
            <ThemeAccentControl compact />
            {glassEnabled && (
              <View style={styles.glassTuneWrap}>
                <SpringPressable
                  onPress={() => {
                    hapticTick();
                    setShowGlassTuning((prev) => !prev);
                  }}
                  scaleTo={0.96}
                  accessibilityRole="button"
                  accessibilityLabel="调节液态玻璃通透度与磨砂度"
                  style={styles.glassTuneToggle}
                >
                  <View style={styles.glassTuneLeft}>
                    <Icon name="sliders" size={14} color={colors.primary} strokeWidth={2} />
                    <Text style={styles.glassTuneTitle}>玻璃调节</Text>
                  </View>
                  <View style={styles.glassTuneRight}>
                    <Text style={styles.glassTuneMeta}>
                      通透 {glassTranslucency}% · 磨砂 {glassFrost}%
                    </Text>
                    <Icon
                      name={showGlassTuning ? 'chevronUp' : 'chevronDown'}
                      size={14}
                      color={colors.drawerMuted}
                      strokeWidth={2}
                    />
                  </View>
                </SpringPressable>
                {showGlassTuning && (
                  <View style={styles.glassTuneBody}>
                    <GlassTuningControl compact />
                  </View>
                )}
              </View>
            )}
            <View style={styles.importRow}>
              <SpringPressable
                disabled={progress.active}
                onPress={() => triggerImport('schedule')}
                scaleTo={0.94}
                style={[styles.importBtnPrimary, progress.active && styles.cmdDisabled]}
              >
                <Icon name="download" size={15} color={colors.onPrimary} strokeWidth={2} />
                <Text style={styles.importPrimaryText} numberOfLines={1}>
                  {progress.active ? '同步中…' : '理论课表'}
                </Text>
              </SpringPressable>
              <SpringPressable
                disabled={progress.active}
                onPress={() => triggerImport('lab')}
                scaleTo={0.94}
                style={[styles.importBtnGhost, progress.active && styles.cmdDisabled]}
              >
                <Icon name="book" size={15} color={colors.drawerInk} />
                <Text style={styles.importGhostText} numberOfLines={1}>
                  实验课表
                </Text>
              </SpringPressable>
            </View>
          </View>
          </LiquidGlass>
        </Animated.View>

        {/* 长按侧边栏二级页面：固定 / 取消固定到「今日」主页 */}
        <SpringModal visible={pinModalKey !== null} onClose={() => setPinModalKey(null)}>
          {pinModalKey &&
            (() => {
              const meta = HOME_PIN_MAP[pinModalKey];
              const isPinned = pinnedItems.includes(pinModalKey);
              const t = tintOf(meta.tint);
              return (
                <View style={styles.pinModalWrap}>
                  <View style={[styles.pinModalIcon, { backgroundColor: t.bg }]}>
                    <Icon name={meta.icon} size={24} color={t.fg} strokeWidth={1.9} />
                  </View>
                  <Text style={styles.pinModalTitle}>{meta.drawerLabel}</Text>
                  <Text style={styles.pinModalDesc}>
                    {isPinned
                      ? '当前已固定显示在「今日」主页的快捷操作区'
                      : '固定后将在「今日」主页的快捷操作区显示，点击一键直达'}
                  </Text>
                  <SpringPressable
                    onPress={() => void handleConfirmPinToggle()}
                    scaleTo={0.96}
                    style={[styles.pinConfirmBtn, isPinned && styles.pinRemoveBtn]}
                  >
                    <Text style={[styles.pinConfirmText, isPinned && { color: colors.danger }]}>
                      {isPinned ? '从「今日」主页取消固定' : '添加到「今日」主页'}
                    </Text>
                  </SpringPressable>
                  <Pressable onPress={() => setPinModalKey(null)} style={styles.pinCancelBtn}>
                    <Text style={styles.pinCancelText}>取消</Text>
                  </Pressable>
                </View>
              );
            })()}
        </SpringModal>
      </View>
    </DrawerContext.Provider>
  );
}

function DrawerRow({
  icon,
  label,
  tintBg,
  tintFg,
  active = false,
  pinned = false,
  onPress,
  onLongPress,
}: {
  icon: string;
  label: string;
  tintBg: string;
  tintFg: string;
  active?: boolean;
  pinned?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  return (
    <SpringPressable
      onPress={onPress}
      onLongPress={onLongPress}
      scaleTo={0.96}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.rowBtn, active && styles.rowBtnActive]}
    >
      <View style={[styles.rowBadge, { backgroundColor: active ? colors.primary : tintBg }]}>
        <Icon
          name={icon}
          size={17}
          color={active ? colors.onPrimary : tintFg}
          strokeWidth={active ? 2.1 : 1.85}
        />
      </View>
      <Text style={[styles.rowLabel, active && styles.rowLabelActive]} numberOfLines={1}>
        {label}
      </Text>
      {pinned && (
        <View style={styles.pinnedPill}>
          <Text style={styles.pinnedPillText}>今日</Text>
        </View>
      )}
    </SpringPressable>
  );
}

const makeStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    mainCanvas: {
      flex: 1,
      backgroundColor: 'transparent',
    },
    scrim: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      zIndex: 10,
      backgroundColor: isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(15, 23, 42, 0.36)',
    },
    scrimPress: {
      flex: 1,
    },
    drawerShadow: {
      position: 'absolute',
      zIndex: 20,
      borderRadius: 30,
      shadowColor: '#000000',
      shadowOpacity: isDark ? 0.56 : 0.22,
      shadowRadius: 28,
      shadowOffset: { width: 8, height: 10 },
      elevation: 24,
    },
    drawerPanel: {
      flex: 1,
      paddingHorizontal: spacing.md,
      justifyContent: 'space-between',
      borderRadius: 30,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.sm,
      marginBottom: spacing.xs,
    },
    brandMain: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 4,
    },
    emblemWrap: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: '#FFFFFF',
      padding: 3,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOpacity: isDark ? 0.25 : 0.08,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 2,
    },
    emblemImg: { width: 38, height: 38 },
    brandTextWrap: { flex: 1, minWidth: 0 },
    brandName: { color: colors.drawerInk, fontSize: 16.5, fontWeight: '700' },
    brandSub: { color: colors.drawerMuted, fontSize: 12, marginTop: 2 },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: radius.pill,
      backgroundColor: colors.drawerSurface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    drawerScroll: { flex: 1 },
    drawerScrollBody: { paddingVertical: spacing.xs },
    sectionBlock: { gap: 2 },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.drawerLine,
      marginVertical: spacing.sm,
      marginHorizontal: spacing.sm,
    },
    rowBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 46,
      paddingHorizontal: spacing.sm + 2,
      borderRadius: radius.md,
    },
    rowBtnActive: {
      backgroundColor: colors.drawerActive,
    },
    rowBadge: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowLabel: {
      flex: 1,
      color: colors.drawerInk,
      fontSize: 15,
      fontWeight: '500',
    },
    rowLabelActive: {
      color: colors.drawerActiveText,
      fontWeight: '700',
    },
    pinnedPill: {
      paddingHorizontal: 7,
      paddingVertical: 2.5,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    pinnedPillText: {
      fontSize: 10.5,
      fontWeight: '700',
      color: colors.primary,
    },
    pinHintText: {
      fontSize: 11.5,
      color: colors.drawerMuted,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm + 2,
      paddingBottom: spacing.xs,
    },
    pinModalWrap: {
      alignItems: 'center',
      gap: spacing.sm + 2,
    },
    pinModalIcon: {
      width: 52,
      height: 52,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pinModalTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: colors.ink,
    },
    pinModalDesc: {
      fontSize: 13,
      color: colors.muted,
      textAlign: 'center',
      lineHeight: 19,
      marginBottom: 4,
    },
    pinConfirmBtn: {
      alignSelf: 'stretch',
      minHeight: 46,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    pinRemoveBtn: {
      backgroundColor: colors.dangerSoft,
    },
    pinConfirmText: {
      fontSize: 14.5,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    pinCancelBtn: {
      paddingVertical: 6,
      paddingHorizontal: 18,
    },
    pinCancelText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: colors.muted,
    },
    footerActions: {
      gap: spacing.sm + 2,
      paddingTop: spacing.sm + 4,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.drawerLine,
    },
    glassTuneWrap: {
      borderRadius: 14,
      backgroundColor: colors.drawerSurface,
      overflow: 'hidden',
    },
    glassTuneToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.sm + 2,
      paddingVertical: 8,
    },
    glassTuneLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    glassTuneTitle: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.drawerInk,
    },
    glassTuneRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    glassTuneMeta: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.drawerMuted,
      fontVariant: ['tabular-nums'],
    },
    glassTuneBody: {
      paddingHorizontal: spacing.sm + 2,
      paddingBottom: spacing.sm + 2,
      paddingTop: 2,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.drawerLine,
    },
    importRow: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    importBtnPrimary: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 42,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      paddingHorizontal: spacing.sm,
    },
    importPrimaryText: {
      color: colors.onPrimary,
      fontSize: 13.5,
      fontWeight: '600',
    },
    importBtnGhost: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 42,
      borderRadius: radius.pill,
      backgroundColor: colors.drawerSurface,
      paddingHorizontal: spacing.sm,
    },
    importGhostText: {
      color: colors.drawerInk,
      fontSize: 13.5,
      fontWeight: '600',
    },
    cmdDisabled: { opacity: 0.45 },
    menuBtnShadow: {
      width: 42,
      height: 42,
      borderRadius: radius.pill,
      shadowColor: '#000000',
      shadowOpacity: isDark ? 0.34 : 0.1,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
    menuBtn: {
      width: 42,
      height: 42,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
