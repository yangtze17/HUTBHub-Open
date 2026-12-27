import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { CAMPUS_LABEL, SCHOOL } from '@/config/school';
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
import { useNow } from '@/hooks/useNow';
import { useImport } from '@/services/importContext';
import { DrawerMenuButton } from '@/providers/DrawerProvider';
import { buildDaySummary, countdownDays, greeting, minutesOfDay, visibleCourses, weekOf } from '@/services/academic';
import { DayTimeline } from '@/components/Schedule';
import { Badge, Card, EmptyState, PrimaryButton, Section } from '@/components/ui';
import { SpringModal, SpringPressable } from '@/components/Motion';
import { BackdropSource, LiquidGlass } from '@/components/LiquidGlass';
import { QuickThemeOrb } from '@/components/ThemeModeControl';
import { FLOATING_TAB_CLEARANCE } from '@/components/BouncyTabBar';
import { Icon } from '@/components/Icon';
import { hapticLongPress, hapticSuccess } from '@/services/haptics';

const BRAND_MARK = require('../../../assets/brand-mark.png');

export default function TodayScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const data = useAcademicData();
  const { start, progress } = useImport();
  const now = useNow();
  const { colors, isDark, isTelegram } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark, isTelegram), [colors, isDark, isTelegram]);

  const [pinnedItems, setPinnedItems] = useState<HomePinKey[]>([...DEFAULT_HOME_PINS]);
  const [unpinTarget, setUnpinTarget] = useState<HomePinKey | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    void getSetting('homePinnedItems')
      .then((saved) => {
        if (mountedRef.current) setPinnedItems(normalizeHomePins(saved));
      })
      .catch(() => {});
    const unsub = subscribeHomePins((next) => {
      if (mountedRef.current) setPinnedItems(next);
    });
    return () => {
      mountedRef.current = false;
      unsub();
    };
  }, []);

  const handleUnpinConfirm = useCallback(async () => {
    if (!unpinTarget) return;
    hapticSuccess();
    const { next } = toggleHomePin(pinnedItems, unpinTarget);
    setUnpinTarget(null);
    setPinnedItems(next);
    emitHomePins(next);
    try {
      await setSetting('homePinnedItems', next);
    } catch {
      // 忽略落盘异常
    }
  }, [pinnedItems, unpinTarget]);

  const promptUnpin = useCallback((key: HomePinKey) => {
    hapticLongPress();
    setUnpinTarget(key);
  }, []);

  const pinTintOf = useCallback(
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

  const courses = useMemo(
    () => visibleCourses(data.courses, data.showLabCourses),
    [data.courses, data.showLabCourses],
  );
  const labsHidden = data.courses.length > 0 && courses.length === 0;

  const summary = useMemo(
    () =>
      buildDaySummary(now, courses, data.exams, {
        term: data.currentTerm,
        termStart: data.termStart,
        totalWeeks: data.totalWeeks,
        periods: data.periods,
      }),
    [now, courses, data.exams, data.termStart, data.totalWeeks, data.periods, data.currentTerm],
  );

  const upcoming = useMemo(() => {
    return data.exams
      .filter((e) => {
        const d = countdownDays(e.date, now);
        return d != null && d >= 0 && d <= 21;
      })
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 4);
  }, [data.exams, now]);

  const week = data.termStart ? weekOf(now, data.termStart, data.totalWeeks) : summary.week;
  const dateLabel = `${now.getMonth() + 1}月${now.getDate()}日`;
  const weekdayLabel = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()];

  const subtitleOfPin = (key: HomePinKey): string => {
    switch (key) {
      case 'express':
        return '官方直达与本地短信码';
      case 'toolbox':
        return '水印与长图拼接';
      case 'widgets':
        return '桌面课表小组件';
      default:
        return '快捷直达';
    }
  };

  return (
    <BackdropSource sourceId="tabContent" style={styles.root}>
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.topBar}>
          <DrawerMenuButton />
          <View style={styles.topRight}>
            <SpringPressable
              onPress={() => router.push('/schedule')}
              scaleTo={0.92}
              accessibilityLabel="查看本周课表"
              style={styles.weekBadgeShadow}
            >
              <LiquidGlass variant="button" backdrop="ambient" interactive cornerRadius={999} style={styles.weekBadge}>
                <Text style={styles.weekValue}>{week > 0 ? `第 ${week} 周` : '周次'}</Text>
              </LiquidGlass>
            </SpringPressable>
            <QuickThemeOrb size={42} />
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: insets.bottom + FLOATING_TAB_CLEARANCE },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.hero}>
            <View style={styles.heroMetaRow}>
              <View style={styles.topEmblemWrap}>
                <Image source={BRAND_MARK} style={styles.topEmblem} resizeMode="contain" />
              </View>
              <Text style={styles.heroMetaText}>
                {dateLabel} {weekdayLabel} · {CAMPUS_LABEL[data.campus]}
              </Text>
            </View>
            <Text style={styles.name}>{data.profile?.name || SCHOOL.appDisplayName}</Text>
            <Text style={styles.greeting}>
              {greeting(now)}
              {data.courses.length > 0
                ? summary.courses.length > 0
                  ? ` · 今日 ${summary.courses.length} 节安排`
                  : ' · 今天没课，轻松一下'
                : ' · 欢迎回到校园课表中枢'}
            </Text>
          </View>

          {data.courses.length === 0 && !data.loading && (
            <Card style={styles.importCard}>
              <Text style={styles.importTitle}>还没有课表</Text>
              <PrimaryButton
                label={progress.active ? '导入中…' : '导入教务课表'}
                icon="download"
                disabled={progress.active}
                onPress={() => start('schedule')}
              />
            </Card>
          )}

          <Section
            title="今日课程"
            right={
              data.courses.length > 0 ? (
                <Badge label={`${summary.courses.length} 节`} tone={summary.courses.length ? 'primary' : 'neutral'} />
              ) : undefined
            }
          >
            {summary.courses.length > 0 ? (
              <Card style={styles.tight}>
                <DayTimeline courses={summary.courses} nowMin={minutesOfDay(now)} activeWeek={week || 1} />
              </Card>
            ) : (
              <Card style={styles.tight}>
                <EmptyState
                  icon="coffee"
                  title={data.courses.length === 0 ? '暂无课表' : '今天没有课'}
                  desc={labsHidden ? '当前仅含实验课，可在课表页开启显示' : undefined}
                  actionLabel={data.courses.length === 0 ? '导入课表' : undefined}
                  onAction={data.courses.length === 0 ? () => start('schedule') : undefined}
                />
              </Card>
            )}
          </Section>

          {upcoming.length > 0 && (
            <Section title="近期考试">
              <Card style={styles.tight}>
                {upcoming.map((e, i) => {
                  const days = countdownDays(e.date, now) ?? 0;
                  return (
                    <View key={`${e.date}-${e.name}-${i}`} style={styles.examRow}>
                      <View style={[styles.examDay, days <= 3 && styles.examDaySoon]}>
                        <Text style={[styles.examDayNum, days <= 3 && styles.examDayNumSoon]}>
                          {days === 0 ? '今' : `${days}d`}
                        </Text>
                      </View>
                      <View style={styles.examBody}>
                        <Text style={styles.examName} numberOfLines={1}>
                          {e.name}
                        </Text>
                        <Text style={styles.examMeta} numberOfLines={1}>
                          {e.date.slice(5)} {e.startTime}–{e.endTime} · {e.room || '待定'}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </Card>
            </Section>
          )}

          <Section title="快捷入口">
            <View style={styles.quickGrid}>
              <QuickTile
                icon="calendar"
                label="周课表"
                subtitle={week > 0 ? `第 ${week} 周全景` : '查看全周安排'}
                tintBg={colors.primarySoft}
                tintFg={colors.primary}
                onPress={() => router.push('/schedule')}
              />
              {pinnedItems.map((key) => {
                const meta = HOME_PIN_MAP[key];
                if (!meta) return null;
                const t = pinTintOf(meta.tint);
                return (
                  <QuickTile
                    key={key}
                    icon={meta.icon}
                    label={meta.homeLabel}
                    subtitle={subtitleOfPin(key)}
                    tintBg={t.bg}
                    tintFg={t.fg}
                    onPress={() => router.push(meta.href)}
                    onLongPress={() => promptUnpin(key)}
                  />
                );
              })}
            </View>

            <View style={styles.syncBtnWrap}>
              <PrimaryButton
                icon="refresh"
                label={progress.active ? '正在同步教务课表…' : '同步教务课表'}
                disabled={progress.active}
                onPress={() => start('schedule')}
              />
            </View>
          </Section>
        </ScrollView>

        <SpringModal visible={unpinTarget !== null} onClose={() => setUnpinTarget(null)}>
          {unpinTarget && (
            <View style={styles.unpinWrap}>
              <Text style={styles.unpinTitle}>{HOME_PIN_MAP[unpinTarget].drawerLabel}</Text>
              <Text style={styles.unpinDesc}>是否取消该功能在「今日」主页的固定显示？随时可在左侧边栏长按重新添加。</Text>
              <SpringPressable
                onPress={() => void handleUnpinConfirm()}
                scaleTo={0.96}
                style={styles.unpinBtn}
              >
                <Text style={styles.unpinBtnText}>取消固定</Text>
              </SpringPressable>
              <SpringPressable onPress={() => setUnpinTarget(null)} scaleTo={0.96} style={styles.unpinCancel}>
                <Text style={styles.unpinCancelText}>保留</Text>
              </SpringPressable>
            </View>
          )}
        </SpringModal>
      </SafeAreaView>
    </BackdropSource>
  );
}

function QuickTile({
  icon,
  label,
  subtitle,
  tintBg,
  tintFg,
  onPress,
  onLongPress,
}: {
  icon: string;
  label: string;
  subtitle?: string;
  tintBg?: string;
  tintFg: string;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { colors, isDark, isTelegram } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark, isTelegram), [colors, isDark, isTelegram]);
  return (
    <View style={styles.quickCell}>
      <SpringPressable
        onPress={onPress}
        onLongPress={onLongPress}
        scaleTo={0.95}
        accessibilityLabel={label}
        style={styles.quickTile}
      >
        <View style={styles.quickTopRow}>
          <View style={[styles.quickIconBadge, { backgroundColor: tintBg ?? colors.primarySoft }]}>
            <Icon name={icon} size={21} color={tintFg} strokeWidth={2} />
          </View>
        </View>
        <View style={styles.quickTextBlock}>
          <Text style={styles.quickLabel} numberOfLines={1}>
            {label}
          </Text>
          {!!subtitle && (
            <Text style={styles.quickSub} numberOfLines={1}>
              {subtitle}
            </Text>
          )}
        </View>
      </SpringPressable>
    </View>
  );
}

const makeStyles = (colors: ThemeColors, isDark: boolean, isTelegram = false) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    flex1: { flex: 1 },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm + 2,
      gap: spacing.md,
    },
    heroMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: 6,
    },
    topEmblemWrap: {
      width: 24,
      height: 24,
      borderRadius: 7,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    topEmblem: { width: 24, height: 24 },
    heroMetaText: { fontSize: 13, fontWeight: '600', color: colors.muted },
    topRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    weekBadgeShadow: {
      borderRadius: radius.pill,
      shadowColor: '#000000',
      shadowOpacity: isDark ? 0.34 : 0.1,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 3 },
      elevation: 4,
    },
    weekBadge: {
      minHeight: 42,
      paddingHorizontal: spacing.md + 2,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    weekValue: { color: colors.primary, fontSize: 13.5, fontWeight: '700' },
    scroll: { padding: spacing.lg, paddingTop: spacing.xs },
    hero: { marginBottom: spacing.lg + 2, paddingHorizontal: spacing.xs },
    greeting: { fontSize: 13.5, color: colors.muted, fontWeight: '500', marginTop: 4 },
    name: { fontSize: font.display, fontWeight: '800', color: colors.ink, letterSpacing: -0.6 },
    importCard: { gap: spacing.md, marginBottom: spacing.xl },
    importTitle: { fontSize: font.heading, fontWeight: '700', color: colors.ink },
    tight: { padding: spacing.md },
    examRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.sm + 2,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    examDay: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.md,
    },
    examDaySoon: { backgroundColor: colors.dangerSoft },
    examDayNum: { fontSize: font.label, fontWeight: '700', color: colors.onPrimarySoft },
    examDayNumSoon: { color: colors.danger },
    examBody: { flex: 1 },
    examName: { fontSize: font.body, fontWeight: '600', color: colors.ink },
    examMeta: { fontSize: font.caption, color: colors.muted, marginTop: 2 },
    quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    quickCell: { width: '48%' },
    unpinWrap: { alignItems: 'center', gap: spacing.sm + 2 },
    unpinTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
    unpinDesc: { fontSize: 13, color: colors.muted, textAlign: 'center', lineHeight: 19, marginBottom: 4 },
    unpinBtn: {
      alignSelf: 'stretch',
      minHeight: 46,
      borderRadius: radius.pill,
      backgroundColor: colors.dangerSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    unpinBtnText: { fontSize: 14.5, fontWeight: '700', color: colors.danger },
    unpinCancel: { paddingVertical: 6, paddingHorizontal: 18 },
    unpinCancelText: { fontSize: 13.5, fontWeight: '600', color: colors.muted },
    quickTile: {
      minHeight: 120,
      justifyContent: 'space-between',
      padding: spacing.lg,
      borderRadius: isTelegram ? 16 : 24,
      backgroundColor: colors.surface,
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: isTelegram
        ? colors.line
        : isDark
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(15, 23, 42, 0.06)',
    },
    quickIconBadge: {
      width: 38,
      height: 38,
      borderRadius: isTelegram ? 11 : 13,
      alignItems: 'center',
      justifyContent: 'center',
    },
    quickTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 28,
    },
    quickTextBlock: {
      marginTop: spacing.md + 4,
    },
    quickLabel: { fontSize: 17, color: colors.ink, fontWeight: '700', letterSpacing: -0.2 },
    quickSub: { fontSize: 12.5, color: colors.muted, marginTop: 3, fontWeight: '400' },
    syncBtnWrap: { marginTop: spacing.md + 2 },
  });
