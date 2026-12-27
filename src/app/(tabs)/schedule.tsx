import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Course, ScheduleChangeRecord } from '@/types';
import { font, radius, shadow, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import {
  CAMPUS_LABEL,
  SEASON_LABEL,
  resolveSeason,
  type CampusKey,
  type SeasonMode,
} from '@/config/school';
import { useAcademicData } from '@/hooks/useAcademicData';
import { useNow } from '@/hooks/useNow';
import { useImport } from '@/services/importContext';
import { DrawerMenuButton } from '@/providers/DrawerProvider';
import { getSetting, setSetting } from '@/services/store';
import { WEEKDAY_LABELS, minutesOfDay, visibleCourses, weekOf, withTimes } from '@/services/academic';
import { filterCoursesByWeek } from '@/services/parsers';
import { getScheduleChangeLog } from '@/services/scheduleEdit';
import { hapticTap, hapticTick } from '@/services/haptics';
import { DayCourseList, WeekGrid } from '@/components/Schedule';
import { CourseActionManager, type CourseActionManagerHandle } from '@/components/ScheduleModals';
import { Badge, Card, Chip, EmptyState, GlassSwitch, PrimaryButton, Row, Section } from '@/components/ui';
import { SlidingSegment, SpringPressable } from '@/components/Motion';
import { BackdropSource, LiquidGlass } from '@/components/LiquidGlass';
import { QuickThemeOrb } from '@/components/ThemeModeControl';
import { FLOATING_TAB_CLEARANCE } from '@/components/BouncyTabBar';
import { Icon } from '@/components/Icon';

const VIEW_OPTIONS = [
  { value: 'grid' as const, label: '网格' },
  { value: 'list' as const, label: '列表' },
];

const CAMPUS_OPTIONS = [
  { value: 'south' as const, label: CAMPUS_LABEL.south },
  { value: 'north' as const, label: CAMPUS_LABEL.north },
];

export default function ScheduleScreen() {
  const insets = useSafeAreaInsets();
  const data = useAcademicData();
  const { start, progress } = useImport();
  const today = useNow();
  const { colors, isDark, isTelegram } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark, isTelegram), [colors, isDark, isTelegram]);

  const todayIdx = useMemo(() => {
    const d = today.getDay();
    return d === 0 ? 6 : d - 1;
  }, [today]);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [manualDay, setManualDay] = useState<number | null>(null);
  const dayIdx = manualDay ?? todayIdx;
  const prefTouched = useRef(false);

  const [changeRecords, setChangeRecords] = useState<ScheduleChangeRecord[]>([]);
  const manageRef = useRef<CourseActionManagerHandle>(null);

  const reloadChangeLog = useCallback(async () => {
    try {
      const list = await getScheduleChangeLog(data.currentTerm || undefined);
      setChangeRecords(list);
    } catch {
      // 忽略
    }
  }, [data.currentTerm]);

  useEffect(() => {
    void reloadChangeLog();
  }, [reloadChangeLog, data.courses.length]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [savedView, savedDay] = await Promise.all([
          getSetting('scheduleView'),
          getSetting('scheduleDayIdx'),
        ]);
        if (!alive) return;
        if (!prefTouched.current) {
          if (savedView === 'grid' || savedView === 'list') setView(savedView);
          if (typeof savedDay === 'number' && savedDay >= 0 && savedDay <= 6) setManualDay(savedDay);
        }
      } catch (e) {
        console.warn('[schedule] 读取课表视图偏好失败', e);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const changeView = (next: 'grid' | 'list') => {
    prefTouched.current = true;
    setView(next);
    void setSetting('scheduleView', next).catch(() => {});
  };

  const changeDay = (i: number) => {
    hapticTick();
    prefTouched.current = true;
    setManualDay(i);
    void setSetting('scheduleDayIdx', i).catch(() => {});
  };

  const resetDay = () => {
    hapticTick();
    prefTouched.current = true;
    setManualDay(null);
    void setSetting('scheduleDayIdx', -1).catch(() => {});
  };

  const liveWeek = useMemo(
    () => (data.termStart ? weekOf(today, data.termStart, data.totalWeeks) : 0),
    [today, data.termStart, data.totalWeeks],
  );
  const outOfTerm = !!data.termStart && liveWeek === 0;
  const currentWeek = liveWeek || 1;

  const [manualWeek, setManualWeek] = useState<number | null>(null);
  const termRef = useRef(data.currentTerm);
  useEffect(() => {
    if (termRef.current === data.currentTerm) return;
    termRef.current = data.currentTerm;
    setManualWeek(null);
  }, [data.currentTerm]);

  const totalWeeks = data.totalWeeks || 20;
  const activeWeek = Math.min(Math.max(manualWeek ?? currentWeek, 1), totalWeeks);
  const isCurrentWeek = !outOfTerm && activeWeek === currentWeek;

  const baseCourses = useMemo(
    () => visibleCourses(data.courses, data.showLabCourses),
    [data.courses, data.showLabCourses],
  );
  const hiddenLabCount = data.courses.length - baseCourses.length;
  const weekCourses = useMemo(
    () => filterCoursesByWeek(baseCourses, activeWeek),
    [baseCourses, activeWeek],
  );
  const dayCourses = useMemo(
    () =>
      withTimes(
        weekCourses.filter((c) => c.day === dayIdx + 1),
        data.periods,
      ).sort((a, b) => a.startMin - b.startMin),
    [weekCourses, dayIdx, data.periods],
  );
  const sectionCount = useMemo(() => {
    const max = baseCourses.reduce((m, c) => Math.max(m, c.endSection), 0);
    return Math.max(max, 12);
  }, [baseCourses]);

  const activeSeason = useMemo(() => resolveSeason(data.seasonMode, today), [data.seasonMode, today]);

  const switchCampus = (next: CampusKey) => {
    if (next === data.campus && !data.hasCustomPeriods) return;
    void (async () => {
      try {
        await setSetting('campus', next);
        await setSetting('periods', []);
        await data.refresh();
      } catch (e) {
        console.warn('[schedule] 切换校区失败', e);
      }
    })();
  };

  const cycleSeasonMode = () => {
    hapticTap();
    const order: SeasonMode[] = ['auto', 'summer', 'winter'];
    const next = order[(order.indexOf(data.seasonMode) + 1) % order.length];
    void (async () => {
      try {
        await setSetting('seasonMode', next);
        await setSetting('periods', []);
        await data.refresh();
      } catch (e) {
        console.warn('[schedule] 切换作息季节失败', e);
      }
    })();
  };

  const weeks = useMemo(() => Array.from({ length: totalWeeks }, (_, i) => i + 1), [totalWeeks]);

  const toggleLab = () => {
    const next = !data.showLabCourses;
    void (async () => {
      try {
        await setSetting('showLabCourses', next);
        await data.refresh();
      } catch (e) {
        console.warn('[schedule] 保存「显示实验课」设置失败', e);
      }
    })();
  };

  const openAddCourse = useCallback(
    (day?: number, section?: number) => {
      manageRef.current?.openEditor({
        defaultDay: day ?? todayIdx + 1,
        defaultStartSection: section ?? 1,
        defaultEndSection: Math.min(sectionCount, (section ?? 1) + 1),
        defaultWeek: activeWeek,
      });
    },
    [activeWeek, sectionCount, todayIdx],
  );

  const handleManageSlot = useCallback((courses: Course[], week: number) => {
    manageRef.current?.openActions(courses, week);
  }, []);

  const handleManageCourse = useCallback((course: Course, week: number) => {
    manageRef.current?.openActions([course], week);
  }, []);

  return (
    <BackdropSource sourceId="tabContent" style={styles.root}>
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.head}>
          <DrawerMenuButton />
          <View style={styles.headTitleWrap}>
            <Text style={styles.title}>课表</Text>
            {!!data.currentTerm && <Text style={styles.termTag}>{data.currentTerm}</Text>}
          </View>
          <View style={styles.viewSwitchWrap}>
            <SlidingSegment options={VIEW_OPTIONS} value={view} onChange={changeView} compact />
          </View>
          <QuickThemeOrb size={40} />
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: insets.bottom + FLOATING_TAB_CLEARANCE },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.weekBar}>
            <SpringPressable
              onPress={() => {
                if (activeWeek > 1) hapticTick();
                setManualWeek(Math.max(1, activeWeek - 1));
              }}
              scaleTo={0.88}
              accessibilityLabel="上一周"
              style={styles.arrowShadow}
            >
              <LiquidGlass variant="button" backdrop="ambient" interactive cornerRadius={21} style={styles.arrow}>
                <Icon name="chevronLeft" size={20} color={colors.ink} strokeWidth={2} />
              </LiquidGlass>
            </SpringPressable>
            <View style={styles.weekCenter}>
              <Text style={styles.weekText}>第 {activeWeek} 周</Text>
              <Text style={styles.weekStatus}>
                {isCurrentWeek ? '本周' : outOfTerm ? '学期外' : `当前第 ${currentWeek} 周`}
              </Text>
            </View>
            <SpringPressable
              onPress={() => {
                if (activeWeek < totalWeeks) hapticTick();
                setManualWeek(Math.min(totalWeeks, activeWeek + 1));
              }}
              scaleTo={0.88}
              accessibilityLabel="下一周"
              style={styles.arrowShadow}
            >
              <LiquidGlass variant="button" backdrop="ambient" interactive cornerRadius={21} style={styles.arrow}>
                <Icon name="chevronRight" size={20} color={colors.ink} strokeWidth={2} />
              </LiquidGlass>
            </SpringPressable>
            <View style={styles.flex1} />

            {/* 课表页面独立管理入口：编辑、调课、停课与撤销记录统一由此进入 */}
            <SpringPressable
              onPress={() => {
                hapticTap();
                manageRef.current?.openManageCenter();
              }}
              scaleTo={0.92}
              accessibilityLabel="课表管理与调课"
              style={styles.manageBtn}
            >
              <Icon name="swap" size={14} color={colors.primary} strokeWidth={2.1} />
              <Text style={styles.manageBtnText}>管理</Text>
              {changeRecords.length > 0 && (
                <View style={styles.manageBadge}>
                  <Text style={styles.manageBadgeText}>{changeRecords.length}</Text>
                </View>
              )}
            </SpringPressable>

            <SpringPressable
              onPress={() => {
                hapticTap();
                openAddCourse();
              }}
              scaleTo={0.92}
              accessibilityLabel="添加自定义课程"
              style={styles.addCourseBtn}
            >
              <Icon name="plus" size={15} color={colors.onPrimary} strokeWidth={2.2} />
              <Text style={styles.addCourseText}>加课</Text>
            </SpringPressable>
          </View>

          <View style={styles.campusBar}>
            <View style={styles.campusSwitchWrap}>
              <SlidingSegment options={CAMPUS_OPTIONS} value={data.campus} onChange={switchCampus} compact />
            </View>

            <View style={styles.campusRightRow}>
              {manualWeek !== null && activeWeek !== currentWeek ? (
                <SpringPressable
                  onPress={() => {
                    hapticTick();
                    setManualWeek(null);
                  }}
                  scaleTo={0.92}
                  style={styles.backWeekBtn}
                >
                  <Text style={styles.backWeekText}>回本周</Text>
                </SpringPressable>
              ) : (
                <Badge label={`${weekCourses.length} 节`} tone="primary" />
              )}

              <SpringPressable
                onPress={cycleSeasonMode}
                scaleTo={0.93}
                accessibilityLabel="切换夏冬季作息模式"
                style={styles.seasonShadow}
              >
                <LiquidGlass variant="button" backdrop="ambient" interactive cornerRadius={999} style={styles.seasonBtn}>
                  <Icon name="clock" size={14} color={colors.primary} />
                  <Text style={styles.seasonText}>
                    {data.seasonMode === 'auto'
                      ? `${activeSeason === 'summer' ? '夏季' : '冬季'} · 自动`
                      : SEASON_LABEL[activeSeason]}
                  </Text>
                </LiquidGlass>
              </SpringPressable>
            </View>
          </View>

          {hiddenLabCount > 0 && <Text style={styles.outOfTerm}>已隐藏 {hiddenLabCount} 节实验课</Text>}

          {data.courses.length === 0 ? (
            <Card>
              <EmptyState
                icon="calendar"
                title="还没有课表"
                desc="可从教务系统自动抓取，或直接点击右上角「加课」手动创建课程"
                actionLabel={progress.active ? '导入中…' : '导入教务课表'}
                onAction={progress.active ? undefined : () => start('schedule')}
              />
              <Pressable
                onPress={() => {
                  hapticTap();
                  openAddCourse();
                }}
                style={styles.emptyCustomBtn}
              >
                <Text style={styles.emptyCustomText}>+ 手动添加自定义课程</Text>
              </Pressable>
            </Card>
          ) : view === 'grid' ? (
            <View style={styles.gridWrap}>
              <Card style={styles.gridCard}>
                <WeekGrid
                  courses={weekCourses}
                  sectionCount={sectionCount}
                  periods={data.periods}
                  termStart={data.termStart}
                  activeWeek={activeWeek}
                  today={today}
                  nowMin={minutesOfDay(today)}
                  isCurrentWeek={isCurrentWeek}
                  onAddAtCell={openAddCourse}
                  onManageSlot={handleManageSlot}
                />
              </Card>
              <Text style={styles.gridHint}>
                点按查看课程详情 · 长按课程或点右上角「管理」编辑/调课/停课 · 长按空白格加课
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.dayBar}>
                {WEEKDAY_LABELS.map((w, i) => (
                  <View key={w} style={styles.flex1}>
                    <SpringPressable
                      onPress={() => changeDay(i)}
                      scaleTo={0.9}
                      style={[styles.dayTab, i === dayIdx && styles.dayTabActive]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: i === dayIdx }}
                    >
                      <Text style={[styles.dayTabText, i === dayIdx && styles.dayTabTextActive]}>
                        {w.replace('周', '')}
                      </Text>
                      {i === todayIdx && <View style={[styles.todayDot, i === dayIdx && styles.todayDotOn]} />}
                    </SpringPressable>
                  </View>
                ))}
              </View>
              {manualDay !== null && manualDay !== todayIdx && (
                <SpringPressable onPress={resetDay} scaleTo={0.93} style={styles.backToday}>
                  <Text style={styles.backTodayText}>回到今天</Text>
                </SpringPressable>
              )}
              <Section title={`${WEEKDAY_LABELS[dayIdx]} · ${dayCourses.length} 节`}>
                {dayCourses.length === 0 ? (
                  <Card>
                    <EmptyState
                      icon="coffee"
                      title="这天没有课"
                      actionLabel="添加课程"
                      onAction={() => openAddCourse(dayIdx + 1, 1)}
                    />
                  </Card>
                ) : (
                  <DayCourseList
                    courses={dayCourses}
                    activeWeek={activeWeek}
                    nowMin={minutesOfDay(today)}
                    isToday={isCurrentWeek && dayIdx === todayIdx}
                    onManageCourse={handleManageCourse}
                  />
                )}
              </Section>
            </>
          )}

          <Section title="快速切周">
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {weeks.map((w) => (
                <Chip
                  key={w}
                  label={`${w}`}
                  active={w === activeWeek}
                  onPress={() => {
                    if (w !== activeWeek) hapticTick();
                    setManualWeek(w);
                  }}
                />
              ))}
            </ScrollView>
          </Section>

          <Section title="数据与导入">
            <Card>
              <Row
                icon="book"
                title="显示实验课"
                onPress={toggleLab}
                right={<GlassSwitch value={data.showLabCourses} onValueChange={toggleLab} />}
              />
              <Row
                icon="swap"
                title="课表管理与调课"
                desc="手动加课、编辑课程、调课、停课（含二次确认）"
                onPress={() => {
                  hapticTap();
                  manageRef.current?.openManageCenter();
                }}
                noBorder={changeRecords.length === 0}
                right={<Icon name="chevronRight" size={18} color={colors.muted} />}
              />
              {changeRecords.length > 0 && (
                <Row
                  icon="undo"
                  title="课表调整与停课记录"
                  desc={`已记录 ${changeRecords.length} 条编辑、调课或停课变更，支持随时撤销还原`}
                  onPress={() => {
                    hapticTap();
                    manageRef.current?.openHistory();
                  }}
                  noBorder
                  right={<Icon name="chevronRight" size={18} color={colors.muted} />}
                />
              )}
              <View style={styles.btnRow}>
                <View style={styles.flex1}>
                  <PrimaryButton
                    label="导入理论课"
                    icon="refresh"
                    disabled={progress.active}
                    onPress={() => start('schedule')}
                  />
                </View>
                <View style={styles.flex1}>
                  <PrimaryButton
                    label="导入实验课"
                    icon="book"
                    disabled={progress.active}
                    onPress={() => start('lab')}
                  />
                </View>
              </View>
            </Card>
          </Section>
        </ScrollView>

        <CourseActionManager
          ref={manageRef}
          activeWeek={activeWeek}
          sectionCount={sectionCount}
          weekCourses={weekCourses}
          allCourses={baseCourses}
          changeRecords={changeRecords}
          onMutated={reloadChangeLog}
        />
      </SafeAreaView>
    </BackdropSource>
  );
}

const makeStyles = (colors: ThemeColors, isDark: boolean, isTelegram = false) =>
  StyleSheet.create({
    outOfTerm: {
      fontSize: font.caption,
      color: colors.muted,
      marginBottom: spacing.sm,
      paddingHorizontal: spacing.xs,
    },
    root: { flex: 1, backgroundColor: 'transparent' },
    scroll: { padding: spacing.md, paddingTop: spacing.xs },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm + 2,
    },
    headTitleWrap: { flex: 1 },
    title: { fontSize: font.title, fontWeight: '700', color: colors.ink },
    termTag: { fontSize: 12, color: colors.muted, marginTop: 1 },
    viewSwitchWrap: { width: 112 },
    weekBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      marginBottom: spacing.sm + 2,
      paddingHorizontal: spacing.xs,
    },
    arrowShadow: {
      width: 40,
      height: 40,
      borderRadius: radius.pill,
      ...(isDark ? shadow.none : shadow.card),
    },
    arrow: {
      width: 40,
      height: 40,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    weekCenter: { alignItems: 'center', marginHorizontal: 2, minWidth: 66 },
    weekText: { fontSize: 16, fontWeight: '700', color: colors.ink },
    weekStatus: { fontSize: 11, color: colors.muted, marginTop: 1 },
    manageBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 36,
      paddingHorizontal: 11,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    manageBtnText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.primary,
    },
    manageBadge: {
      minWidth: 17,
      height: 17,
      paddingHorizontal: 4,
      borderRadius: 8.5,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 1,
    },
    manageBadgeText: {
      fontSize: 10,
      fontWeight: '800',
      color: '#FFFFFF',
      includeFontPadding: false,
    },
    addCourseBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 36,
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    addCourseText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.onPrimary,
    },
    backWeekBtn: {
      minHeight: 34,
      paddingHorizontal: spacing.md,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backWeekText: { fontSize: 12.5, fontWeight: '700', color: colors.onPrimarySoft },
    campusBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      marginBottom: spacing.md,
      paddingHorizontal: spacing.xs,
    },
    campusSwitchWrap: { width: 152 },
    campusRightRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    seasonShadow: {
      borderRadius: radius.pill,
      ...(isDark ? shadow.none : shadow.card),
    },
    seasonBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 38,
      paddingHorizontal: 12,
      borderRadius: radius.pill,
    },
    seasonText: { fontSize: 12.5, fontWeight: '600', color: colors.ink },
    flex1: { flex: 1 },
    gridWrap: { marginBottom: spacing.lg },
    gridCard: { padding: 0, overflow: 'hidden' },
    gridHint: {
      fontSize: 11.5,
      color: colors.muted,
      textAlign: 'center',
      marginTop: 8,
    },
    emptyCustomBtn: {
      alignSelf: 'center',
      paddingHorizontal: 16,
      paddingVertical: 8,
      marginBottom: 6,
    },
    emptyCustomText: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.primary,
    },
    dayBar: { flexDirection: 'row', gap: 6, marginBottom: spacing.md },
    dayTab: {
      minHeight: 46,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.sm,
      borderRadius: isTelegram ? 12 : radius.md,
      backgroundColor: colors.surface,
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: isTelegram
        ? colors.line
        : isDark
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(15, 23, 42, 0.06)',
    },
    dayTabActive: { backgroundColor: colors.primary, borderColor: 'transparent' },
    dayTabText: { fontSize: font.label, color: colors.ink, fontWeight: '600' },
    dayTabTextActive: { color: colors.onPrimary, fontWeight: '700' },
    todayDot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 3, backgroundColor: colors.primary },
    todayDotOn: { backgroundColor: colors.onPrimary },
    backToday: {
      alignSelf: 'flex-end',
      minHeight: 34,
      paddingHorizontal: spacing.md,
      marginTop: -spacing.xs,
      marginBottom: spacing.sm,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      justifyContent: 'center',
    },
    backTodayText: { fontSize: font.label, fontWeight: '600', color: colors.onPrimarySoft },
    btnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  });
