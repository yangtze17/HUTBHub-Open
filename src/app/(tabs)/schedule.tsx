import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useScrollToTop } from 'expo-router';
import type { Course, ScheduleChangeRecord } from '@/types';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import {
  CAMPUS_LABEL,
  periodsForCampus,
  resolveSeason,
  type CampusKey,
  type SeasonMode,
} from '@/config/school';
import { useAcademicData } from '@/hooks/useAcademicData';
import { useNow } from '@/hooks/useNow';
import { useImport } from '@/services/importContext';
import { DrawerMenuButton } from '@/providers/DrawerProvider';
import { getSetting, setSetting } from '@/services/store';
import { WEEKDAY_LABELS, minutesOfDay, visibleCourses, weekDateOf, weekOf, withTimes } from '@/services/academic';
import { filterCoursesByWeek } from '@/services/parsers';
import { getScheduleChangeLog } from '@/services/scheduleEdit';
import { hapticTap, hapticTick } from '@/services/haptics';
import { DayCourseList, WeekGrid } from '@/components/Schedule';
import { CourseActionManager, type CourseActionManagerHandle } from '@/components/ScheduleModals';
import { Card, EmptyState, GlassSwitch, PrimaryButton, Row, Section } from '@/components/ui';
import { SlidingSegment, SpringModal, SpringPressable } from '@/components/Motion';
import { BackdropSource } from '@/components/LiquidGlass';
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

const SEASON_OPTIONS = [
  { value: 'auto' as const, label: '自动' },
  { value: 'summer' as const, label: '夏季' },
  { value: 'winter' as const, label: '冬季' },
];

export default function ScheduleScreen() {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  useScrollToTop(scrollRef);
  const data = useAcademicData();
  const { start, progress } = useImport();
  const today = useNow();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 360;
  const [weekPicker, setWeekPicker] = useState(false);
  const [timetablePicker, setTimetablePicker] = useState(false);
  const [campus, setCampus] = useState<CampusKey>(data.campus);
  const [seasonMode, setSeasonMode] = useState<SeasonMode>(data.seasonMode);
  const [saving, setSaving] = useState(false);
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
    if (i === dayIdx) return;
    hapticTick();
    prefTouched.current = true;
    setManualDay(i);
    void setSetting('scheduleDayIdx', i).catch(() => {});
  };

  const resetDay = () => {
    hapticTick();
    setManualWeek(null);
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
  const dates = useMemo(
    () => WEEKDAY_LABELS.map((_, i) => weekDateOf(data.termStart, activeWeek, i + 1)),
    [data.termStart, activeWeek],
  );
  const selectWeek = (week: number) => {
    if (week !== activeWeek) hapticTick();
    setManualWeek(week === currentWeek ? null : week);
    setWeekPicker(false);
  };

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

  const activeSeason = resolveSeason(data.seasonMode, today) === 'summer' ? '夏季' : '冬季';
  const timetableName = data.hasCustomPeriods ? '自定义' : activeSeason;
  const changed = campus !== data.campus || seasonMode !== data.seasonMode;
  const preview = useMemo(
    () => changed ? periodsForCampus(campus, seasonMode, today) : data.periods,
    [changed, campus, seasonMode, today, data.periods],
  );
  const openTimetable = () => {
    hapticTick();
    setCampus(data.campus);
    setSeasonMode(data.seasonMode);
    setTimetablePicker(true);
  };

  const saveTimetable = async () => {
    setSaving(true);
    try {
      if (campus !== data.campus) await setSetting('campus', campus);
      if (seasonMode !== data.seasonMode) await setSetting('seasonMode', seasonMode);
      if (data.hasCustomPeriods) await setSetting('periods', []);
      await data.refresh();
      setTimetablePicker(false);
    } catch {
      Alert.alert('作息未能保存', '请稍后重试。');
    } finally {
      setSaving(false);
    }
  };

  const applyTimetable = () => {
    if (!changed || saving) return;
    hapticTap();
    if (!data.hasCustomPeriods) {
      void saveTimetable();
      return;
    }
    Alert.alert('切换作息？', '切换后将使用校区的默认时间，当前自定义节次时间会被清除。', [
      { text: '保留', style: 'cancel' },
      { text: '切换', onPress: () => void saveTimetable() },
    ]);
  };

  const showReturn = !outOfTerm && (!isCurrentWeek || (view === 'list' && dayIdx !== todayIdx));
  const weekStatus = outOfTerm ? '学期外' : isCurrentWeek ? '本周' : '';
  const weekCount = `${weekCourses.length} 节`;
  const showWeekCount = width >= 390 && fontScale <= 1.15;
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
        defaultDay: day ?? (view === 'list' ? dayIdx : todayIdx) + 1,
        defaultStartSection: section ?? 1,
        defaultEndSection: Math.min(sectionCount, (section ?? 1) + 1),
        defaultWeek: activeWeek,
      });
    },
    [activeWeek, sectionCount, todayIdx, dayIdx, view],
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
        <View style={[styles.head, narrow && styles.headNarrow]}>
          <DrawerMenuButton />
          <SpringPressable
            onPress={openTimetable}
            scaleTo={0.98}
            style={styles.headTitleWrap}
            accessibilityLabel={`课表，${CAMPUS_LABEL[data.campus]}，${timetableName}作息，选择校区与作息`}
          >
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>课表</Text>
            <View style={styles.subheading}>
              <Text style={styles.caption} adjustsFontSizeToFit numberOfLines={1}>
                {CAMPUS_LABEL[data.campus]} · {timetableName}
              </Text>
              <Icon name="chevronDown" size={13} color={colors.muted} />
            </View>
          </SpringPressable>
          <View style={styles.headActions}>
            <SpringPressable
              onPress={() => {
                hapticTap();
                manageRef.current?.openManageCenter();
              }}
              style={styles.headerActionButton}
              accessibilityLabel="课表管理与调课"
              accessibilityHint={changeRecords.length ? `有 ${changeRecords.length} 条调整记录` : undefined}
            >
              <Icon name="edit" size={20} color={colors.ink} />
              {changeRecords.length > 0 && <View style={styles.manageBadge} />}
            </SpringPressable>
            <View style={styles.actionDivider} />
            <SpringPressable
              onPress={() => {
                hapticTap();
                openAddCourse();
              }}
              style={styles.headerActionButton}
              accessibilityLabel="添加自定义课程"
            >
              <Icon name="plus" size={23} color={colors.primary} strokeWidth={2.2} />
            </SpringPressable>
          </View>
          <QuickThemeOrb size={44} />
        </View>

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: insets.bottom + FLOATING_TAB_CLEARANCE },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.weekBar, narrow && styles.weekBarNarrow]}>
            <SpringPressable
              onPress={() => selectWeek(activeWeek - 1)}
              disabled={activeWeek <= 1}
              accessibilityLabel="上一周"
              style={styles.weekArrow}
            >
              <Icon name="chevronLeft" size={20} color={activeWeek <= 1 ? colors.faint : colors.ink} />
            </SpringPressable>
            <SpringPressable
              style={[styles.weekPicker, narrow && styles.weekPickerNarrow]}
              onPress={() => setWeekPicker(true)}
              accessibilityLabel={`第 ${activeWeek} 周，选择周次`}
              accessibilityHint={`${weekStatus}共 ${weekCount}`}
            >
              <Text style={[styles.weekText, narrow && styles.weekTextNarrow]} numberOfLines={1} adjustsFontSizeToFit>
                第 {activeWeek} 周
              </Text>
              <Icon name="chevronDown" size={14} color={colors.muted} />
            </SpringPressable>
            <SpringPressable
              onPress={() => selectWeek(activeWeek + 1)}
              disabled={activeWeek >= totalWeeks}
              accessibilityLabel="下一周"
              style={styles.weekArrow}
            >
              <Icon name="chevronRight" size={20} color={activeWeek >= totalWeeks ? colors.faint : colors.ink} />
            </SpringPressable>
            {/* 复用状态区，切周时箭头和视图切换器始终留在同一位置。 */}
            <View style={styles.weekStatus}>
              {showReturn ? (
                <SpringPressable onPress={view === 'grid' ? () => selectWeek(currentWeek) : resetDay} style={styles.returnButton}>
                  <Text style={[styles.backWeekText, narrow && styles.returnTextNarrow]} numberOfLines={1} adjustsFontSizeToFit>
                    {view === 'grid' ? '回本周' : '回到今天'}
                  </Text>
                </SpringPressable>
              ) : (
                <Text style={styles.caption} numberOfLines={1} adjustsFontSizeToFit>
                  {showWeekCount ? `${weekStatus} · ${weekCount}` : weekStatus}
                </Text>
              )}
            </View>
            <SlidingSegment
              options={VIEW_OPTIONS}
              value={view}
              onChange={changeView}
              compact
              style={narrow ? styles.viewSwitchNarrow : styles.viewSwitch}
            />
          </View>

          {hiddenLabCount > 0 && <Text style={styles.outOfTerm}>已隐藏 {hiddenLabCount} 节实验课</Text>}

          {data.courses.length === 0 ? (
            <Card>
              <EmptyState
                icon="calendar"
                title="还没有课表"
                desc="导入教务课表，或点右上角的加号手动添加课程"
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
                点按查看详情 · 长按课程换色或管理 · 长按空白格加课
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
                      accessibilityLabel={`${w}${dates[i] ? `，${dates[i]!.getMonth() + 1}月${dates[i]!.getDate()}日` : ''}${isCurrentWeek && i === todayIdx ? '，今天' : ''}`}
                      accessibilityState={{ selected: i === dayIdx }}
                    >
                      <Text style={[styles.dayTabText, i === dayIdx && styles.dayTabTextActive]}>
                        {w.replace('周', '')}
                      </Text>
                      {dates[i] && (
                        <Text style={[styles.dayNumber, i === dayIdx && styles.dayTabTextActive]}>
                          {dates[i]!.getDate()}
                        </Text>
                      )}
                      {isCurrentWeek && i === todayIdx && <View style={[styles.todayDot, i === dayIdx && styles.todayDotOn]} />}
                    </SpringPressable>
                  </View>
                ))}
              </View>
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

          <SpringPressable onPress={() => setWeekPicker(true)} style={styles.weekShortcut}>
            <Icon name="calendar" size={18} color={colors.onPrimarySoft} />
            <Text style={styles.backWeekText}>快速切周 · 第 {activeWeek} 周</Text>
            <Icon name="chevronDown" size={16} color={colors.onPrimarySoft} />
          </SpringPressable>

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

        <SpringModal visible={timetablePicker} onClose={() => !saving && setTimetablePicker(false)}>
          <View style={styles.pickerHead}>
            <Text accessibilityRole="header" style={styles.weekText}>校区与作息</Text>
            <SpringPressable
              onPress={() => setTimetablePicker(false)}
              disabled={saving}
              accessibilityLabel="关闭作息设置"
              style={styles.iconButton}
            >
              <Icon name="close" size={20} color={colors.ink} />
            </SpringPressable>
          </View>
          <ScrollView style={styles.shrink} contentContainerStyle={styles.timetable}>
            <Text style={styles.dayTabText}>上课校区</Text>
            <SlidingSegment options={CAMPUS_OPTIONS} value={campus} onChange={setCampus} compact disabled={saving} />
            <Text style={styles.dayTabText}>作息时间</Text>
            <SlidingSegment options={SEASON_OPTIONS} value={seasonMode} onChange={setSeasonMode} compact disabled={saving} />
            <Text style={styles.timetableHint}>
              {data.hasCustomPeriods && !changed
                ? '当前使用自定义作息'
                : seasonMode === 'auto'
                  ? '5 月至 9 月使用夏季作息，其余月份使用冬季作息'
                  : `全年使用${seasonMode === 'summer' ? '夏季' : '冬季'}作息`}
            </Text>
            {!!preview[0] && !!preview[4] && (
              <View style={styles.periodPreview}>
                <Icon name="clock" size={16} color={colors.primary} />
                <Text style={[styles.dayTabText, styles.flex1]}>第 1 节 {preview[0].start}</Text>
                <Text style={[styles.dayTabText, styles.flex1]}>第 5 节 {preview[4].start}</Text>
              </View>
            )}
          </ScrollView>
          <PrimaryButton label="应用作息" onPress={applyTimetable} disabled={!changed} loading={saving} />
        </SpringModal>

        <SpringModal visible={weekPicker} onClose={() => setWeekPicker(false)}>
          <View style={styles.pickerHead}>
            <View style={styles.flex1}>
              <Text accessibilityRole="header" style={styles.weekText}>选择周次</Text>
              {!!data.currentTerm && (
                <Text style={styles.caption} numberOfLines={1} adjustsFontSizeToFit>{data.currentTerm}</Text>
              )}
            </View>
            <SpringPressable onPress={() => setWeekPicker(false)} accessibilityLabel="关闭周次选择" style={styles.iconButton}>
              <Icon name="close" size={20} color={colors.ink} />
            </SpringPressable>
          </View>
          <ScrollView style={styles.shrink} contentContainerStyle={styles.weekGrid}>
            {weeks.map((w) => (
              <SpringPressable key={w} onPress={() => selectWeek(w)}
                accessibilityLabel={`第 ${w} 周${w === liveWeek ? '，本周' : ''}`}
                accessibilityState={{ selected: activeWeek === w }}
                style={[styles.weekOption, w === liveWeek && styles.liveOption, w === activeWeek && styles.selectedOption]}>
                <Text style={[styles.dayTabText, w === activeWeek && styles.dayTabTextActive]}>{w}</Text>
              </SpringPressable>
            ))}
          </ScrollView>
          {liveWeek > 0 && (
            <SpringPressable onPress={() => selectWeek(liveWeek)} style={styles.backWeekBtn}>
              <Text style={styles.backWeekText}>回本周 · 第 {liveWeek} 周</Text>
            </SpringPressable>
          )}
        </SpringModal>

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
      paddingVertical: spacing.sm,
    },
    headNarrow: { paddingHorizontal: spacing.md, gap: 6 },
    headTitleWrap: { flex: 1, minHeight: 48, justifyContent: 'center', gap: 1 },
    title: { fontSize: font.title, fontWeight: '700', color: colors.ink },
    subheading: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    caption: { fontSize: font.caption, color: colors.muted, flexShrink: 1 },
    headActions: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radius.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    headerActionButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    actionDivider: { width: StyleSheet.hairlineWidth, height: 16, backgroundColor: colors.lineStrong },
    manageBadge: {
      position: 'absolute',
      right: 6,
      top: 6,
      width: 7,
      height: 7,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    weekBar: {
      flexDirection: 'row',
      alignItems: 'center',
      marginLeft: -spacing.sm,
      marginBottom: spacing.sm + 2,
    },
    weekBarNarrow: { marginLeft: -spacing.md },
    weekArrow: { width: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
    weekPicker: {
      width: 84,
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    weekPickerNarrow: { width: 74 },
    weekTextNarrow: { fontSize: 15 },
    returnTextNarrow: { fontSize: 11.5 },
    weekText: { fontSize: 16, fontWeight: '700', color: colors.ink, flexShrink: 1, fontVariant: ['tabular-nums'] },
    weekStatus: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    returnButton: { minHeight: 48, width: '100%', alignItems: 'center', justifyContent: 'center' },
    viewSwitch: { width: 112 },
    viewSwitchNarrow: { width: 96 },
    shrink: { flexShrink: 1 },
    timetable: { paddingVertical: spacing.md, gap: spacing.md },
    timetableHint: { fontSize: font.caption, color: colors.muted },
    periodPreview: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.sm,
      backgroundColor: colors.surfaceAlt,
    },
    iconButton: { width: 48, minHeight: 48, paddingHorizontal: 0, alignItems: 'center', justifyContent: 'center' },
    pickerHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    weekGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', paddingVertical: spacing.md },
    weekOption: { width: '18%', minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center',
      backgroundColor: colors.surfaceAlt, borderRadius: 14 },
    liveOption: { borderColor: colors.primary, borderWidth: 1.5 },
    selectedOption: { backgroundColor: colors.primary },
    weekShortcut: { flexDirection: 'row', gap: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center',
      marginBottom: spacing.lg, backgroundColor: colors.primarySoft, borderRadius: radius.pill },
    backWeekBtn: {
      minHeight: 48,
      paddingHorizontal: 10,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backWeekText: { fontSize: 12.5, fontWeight: '700', color: colors.onPrimarySoft },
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
      minHeight: 48,
      justifyContent: 'center',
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
    dayBar: { flexDirection: 'row', gap: 4, marginBottom: spacing.md },
    dayTab: {
      minHeight: 58,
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
    dayNumber: { fontSize: 12, color: colors.muted, marginTop: 2, fontVariant: ['tabular-nums'] },
    todayDot: { position: 'absolute', bottom: 4, width: 5, height: 5, borderRadius: 2.5, backgroundColor: colors.primary },
    todayDotOn: { backgroundColor: colors.onPrimary },
    btnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  });
