import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Course, TimedCourse } from '@/types';
import { font, radius, spacing, weekColorOverrides, type CourseSwatch, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import {
  WEEKDAY_LABELS,
  courseState,
  fromMinutes,
  minutesOfDay,
  sectionRangeMinutes,
  weekDateOf,
  weeksText,
} from '@/services/academic';
import { hapticLongPress, hapticTap } from '@/services/haptics';
import { hasNativeCourseDetailBridge, showNativeCourseDetail } from '@/services/nativeBridge';
import { Icon } from './Icon';
import { useOverlayPortal } from './Motion';
import { CourseActionManager, type CourseActionManagerHandle } from './ScheduleModals';

const SHORT_DAYS = ['一', '二', '三', '四', '五', '六', '日'] as const;
export const SECTION_HEIGHT = 64;
const RAIL_WIDTH = 40;
const SHEET_ENTER_OFFSET_Y = 58;
const SHEET_EXIT_OFFSET_Y = 44;
/** 1:1 复刻高速原生弹窗 `EASE_OUT_QUINT` (0.23, 1, 0.32, 1) 与平滑退场曲线 */
const SHEET_ENTER_EASING = Easing.bezier(0.23, 1, 0.32, 1);
const SHEET_EXIT_EASING = Easing.bezier(0.0, 0, 0.58, 1);

export function sectionTop(section: number): number {
  return Math.max(0, section - 1) * SECTION_HEIGHT;
}

export function spanHeight(start: number, end: number): number {
  const safeEnd = Math.max(start, end);
  return (safeEnd - start + 1) * SECTION_HEIGHT;
}

/**
 * 网格内精简教室文案（对齐参考图二）：
 *  - 去掉前导 `@` 与末尾 `*`；
 *  - 剥离括号内的冗长实验室说明（完整教室名保留在点击弹出的详情抽屉中）；
 *  - 将教务简写 `实503` 还原为更自然的 `实验楼503`。
 */
export function formatGridRoom(raw: string): string {
  const trimmed = (raw || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/\*+$/g, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim();
  if (!trimmed) return '';
  return trimmed.replace(/^实(\d)/, '实验楼$1');
}

/** 判定某个课程槽位是否正处于「正在上课（进行中）」状态 */
export function isSlotOngoingNow(opts: {
  isCurrentWeek: boolean;
  isTodayCol: boolean;
  nowMin?: number;
  periods: { index: number; start: string; end: string }[];
  startSection: number;
  endSection: number;
}): boolean {
  if (!opts.isCurrentWeek || !opts.isTodayCol || opts.nowMin == null) return false;
  const [stMin, enMin] = sectionRangeMinutes(opts.periods, opts.startSection, opts.endSection);
  if (stMin < 0 || enMin <= stMin) return false;
  return opts.nowMin >= stMin && opts.nowMin < enMin;
}

interface DetailCourseItem {
  course: Course;
  clockStr: string;
  colorIndex: number;
  isOngoing?: boolean;
}

export interface CourseDetailSheetHandle {
  open: (items: DetailCourseItem[], contextWeek?: number) => void;
}

interface CourseDetailSheetProps {
  activeWeek?: number;
}

/**
 * 纯净只读、高帧率原生驱动课程详情底部抽屉（点按课程触发）：
 *  - 彻底与编辑/调课/停课按钮解耦，杜绝点开详情时误触修改课表；
 *  - 单门课程直接渲染普通 View（免挂载 ScrollView），零 `scale` 重光栅化、零动画结束 React 重绘与离屏 FBO 抖动；
 *  - 依赖首帧布局就绪后的 `requestAnimationFrame` 启动纯 UI 线程 `translateY + opacity` 贝塞尔缓动，全程满帧跟手。
 */
let nextDetailSheetSeq = 1;

const CourseDetailSheet = forwardRef<CourseDetailSheetHandle, CourseDetailSheetProps>(function CourseDetailSheet(
  { activeWeek = 1 },
  ref,
) {
  const insets = useSafeAreaInsets();
  const { height: winHeight } = useWindowDimensions();
  const { colors, coursePalette, isDark, isTelegram } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark, isTelegram), [colors, isDark, isTelegram]);
  const portal = useOverlayPortal();
  const portalIdRef = useRef<string>(`course-detail-${nextDetailSheetSeq++}`);

  const [mounted, setMounted] = useState(false);
  const [openSeq, setOpenSeq] = useState(0);
  const [items, setItems] = useState<DetailCourseItem[]>([]);
  const [sheetWeek, setSheetWeek] = useState<number>(activeWeek);

  const backdrop = useRef(new Animated.Value(0)).current;
  const cardOpacity = useRef(new Animated.Value(0)).current;
  const sheetY = useRef(new Animated.Value(SHEET_ENTER_OFFSET_Y)).current;
  const visibleRef = useRef(false);
  const closingRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  const cancelPendingRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const runEnterAnimation = useCallback(() => {
    Animated.parallel([
      Animated.timing(backdrop, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(cardOpacity, {
        toValue: 1,
        duration: 115,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(sheetY, {
        toValue: 0,
        duration: 360,
        easing: SHEET_ENTER_EASING,
        useNativeDriver: true,
      }),
    ]).start();
  }, [backdrop, cardOpacity, sheetY]);

  const close = useCallback(() => {
    if (!visibleRef.current || closingRef.current) return;
    closingRef.current = true;
    visibleRef.current = false;
    cancelPendingRaf();
    backdrop.stopAnimation();
    cardOpacity.stopAnimation();
    sheetY.stopAnimation();

    Animated.parallel([
      Animated.timing(backdrop, {
        toValue: 0,
        duration: 175,
        easing: SHEET_EXIT_EASING,
        useNativeDriver: true,
      }),
      Animated.timing(cardOpacity, {
        toValue: 0,
        duration: 145,
        easing: SHEET_EXIT_EASING,
        useNativeDriver: true,
      }),
      Animated.timing(sheetY, {
        toValue: SHEET_EXIT_OFFSET_Y,
        duration: 180,
        easing: SHEET_EXIT_EASING,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      closingRef.current = false;
      if (finished && !visibleRef.current) {
        setMounted(false);
      }
    });
  }, [backdrop, cancelPendingRaf, cardOpacity, sheetY]);

  useImperativeHandle(
    ref,
    () => ({
      open: (nextItems: DetailCourseItem[], contextWeek?: number) => {
        if (nextItems.length === 0) return;
        const wk = contextWeek ?? activeWeek;

        // Android 端优先走 100% 纯原生 CourseDetailOverlay（零 React 重绘/零 Fabric/零 SVG 冷挂载，120fps 锁帧）
        if (hasNativeCourseDetailBridge()) {
          const headerTitle =
            nextItems.length > 1 ? `第 ${wk} 周 · 同格 ${nextItems.length} 门课程` : `第 ${wk} 周 · 课程详情`;
          void showNativeCourseDetail({
            headerTitle,
            footerHint: '长按课程或点课表页右上角「管理」可编辑、调课与停课',
            doneLabel: '知道了',
            cornerRadius: isTelegram ? 22 : 28,
            colors: {
              cardBg: isDark
                ? isTelegram
                  ? 'rgba(33, 45, 59, 0.985)'
                  : 'rgba(28, 28, 32, 0.985)'
                : 'rgba(255, 255, 255, 0.99)',
              cardBorder: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.08)',
              backdrop: isDark ? 'rgba(0, 0, 0, 0.58)' : 'rgba(15, 23, 42, 0.38)',
              handle: isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.14)',
              surfaceAlt: colors.surfaceAlt,
              line: colors.line,
              ink: colors.ink,
              muted: colors.muted,
              faint: colors.faint,
              primary: colors.primary,
              primarySoft: colors.primarySoft,
              onPrimary: colors.onPrimary,
              teal: colors.teal,
              tealSoft: colors.tealSoft,
            },
            items: nextItems.map(({ course, clockStr, colorIndex, isOngoing }) => {
              const palette = coursePalette[colorIndex % coursePalette.length];
              return {
                name: course.name,
                timeText: `${WEEKDAY_LABELS[course.day - 1] ?? ''} 第 ${course.startSection}–${course.endSection} 节${
                  clockStr ? `（${clockStr}）` : ''
                }`,
                roomText: course.room || '未注明地点',
                teacherText: course.teacher || '未注明教师',
                weeksText: weeksText(course.weeks) || '未注明',
                isOngoing: Boolean(isOngoing),
                isLab: course.kind === 'lab',
                isCustom: Boolean(course.isCustom),
                barColor: palette.bar,
                tintBgColor: palette.bg,
              };
            }),
          });
          return;
        }

        cancelPendingRaf();
        closingRef.current = false;
        visibleRef.current = true;
        backdrop.stopAnimation();
        cardOpacity.stopAnimation();
        sheetY.stopAnimation();
        backdrop.setValue(0);
        cardOpacity.setValue(0);
        sheetY.setValue(SHEET_ENTER_OFFSET_Y);
        setSheetWeek(wk);
        setItems(nextItems);
        setMounted(true);
        setOpenSeq((n) => n + 1);
      },
    }),
    [activeWeek, backdrop, cancelPendingRaf, cardOpacity, colors, coursePalette, isDark, isTelegram, sheetY],
  );

  // 等待首帧原生布局提交后在下一 VSync 帧启动纯原生驱动动画，彻底避免冷挂载吞掉前 3–4 帧
  useEffect(() => {
    if (!mounted || openSeq === 0 || !visibleRef.current) return undefined;
    cancelPendingRaf();
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (visibleRef.current && !closingRef.current) {
        runEnterAnimation();
      }
    });
    return cancelPendingRaf;
  }, [cancelPendingRaf, mounted, openSeq, runEnterAnimation]);

  useEffect(() => {
    if (!mounted) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!visibleRef.current) return false;
      close();
      return true;
    });
    return () => sub.remove();
  }, [close, mounted]);

  useEffect(() => cancelPendingRaf, [cancelPendingRaf]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.15,
        onPanResponderMove: (_, g) => {
          // 向上拖曳给 Telegram BottomSheet 柔和橡皮筋阻尼，向下拖曳 1:1 丝滑跟手
          const dy = g.dy >= 0 ? g.dy : g.dy * 0.14;
          sheetY.setValue(dy);
          if (g.dy >= 0) {
            backdrop.setValue(Math.max(0.2, 1 - g.dy / 220));
          }
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 58 || g.vy > 0.52) {
            close();
          } else {
            Animated.parallel([
              Animated.timing(sheetY, {
                toValue: 0,
                duration: 210,
                easing: SHEET_ENTER_EASING,
                useNativeDriver: true,
              }),
              Animated.timing(backdrop, {
                toValue: 1,
                duration: 170,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
              }),
            ]).start();
          }
        },
      }),
    [backdrop, close, sheetY],
  );

  const maxSheetH = Math.max(300, Math.round(winHeight * 0.8));

  const sheetNode = useMemo(() => {
    if (!mounted) return null;

    const cards = items.map(({ course, clockStr, colorIndex, isOngoing }, idx) => {
      const palette: CourseSwatch = coursePalette[colorIndex % coursePalette.length];
      return (
        <View
          key={`${course.id}-${course.name}-${idx}`}
          style={[styles.detailCard, idx > 0 && styles.detailCardNext]}
        >
          <View style={styles.detailTitleRow}>
            <View style={[styles.detailSwatch, { backgroundColor: palette.bar }]} />
            <Text style={styles.detailTitle}>{course.name}</Text>
            {isOngoing && (
              <View style={[styles.detailLiveTag, { backgroundColor: palette.bar }]}>
                <Text style={styles.detailLiveTagText}>进行中</Text>
              </View>
            )}
            {course.kind === 'lab' && (
              <View style={styles.labTag}>
                <Text style={styles.labTagText}>实验课</Text>
              </View>
            )}
            {course.isCustom && (
              <View style={[styles.labTag, { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.labTagText, { color: colors.primary }]}>自定义</Text>
              </View>
            )}
          </View>

          <View style={styles.detailInfoBox}>
            <DetailLine
              icon="clock"
              tint={palette.bar}
              tintBg={palette.bg}
              label="时间"
              value={`${WEEKDAY_LABELS[course.day - 1] ?? ''} 第 ${course.startSection}–${course.endSection} 节${
                clockStr ? `（${clockStr}）` : ''
              }`}
              colors={colors}
              styles={styles}
            />
            <DetailLine
              icon="location"
              tint={palette.bar}
              tintBg={palette.bg}
              label="地点"
              value={course.room || '未注明地点'}
              colors={colors}
              styles={styles}
            />
            <DetailLine
              icon="user"
              tint={palette.bar}
              tintBg={palette.bg}
              label="教师"
              value={course.teacher || '未注明教师'}
              colors={colors}
              styles={styles}
            />
            <DetailLine
              icon="calendar"
              tint={palette.bar}
              tintBg={palette.bg}
              label="周次"
              value={weeksText(course.weeks) || '未注明'}
              noBorder
              colors={colors}
              styles={styles}
            />
          </View>
        </View>
      );
    });

    return (
      <View
        style={[
          styles.sheetRoot,
          {
            paddingTop: Math.max(insets.top, 20) + 12,
            paddingBottom: Math.max(insets.bottom, 20) + 52,
          },
        ]}
        collapsable={false}
      >
        <Animated.View
          style={[
            styles.sheetBackdrop,
            {
              backgroundColor: isDark ? 'rgba(0, 0, 0, 0.58)' : 'rgba(15, 23, 42, 0.38)',
              opacity: backdrop,
            },
          ]}
        >
          <Pressable style={styles.fillPress} onPress={close} accessibilityLabel="关闭课程详情" />
        </Animated.View>

        {/* 非 Android 回退容器：零缩放重光栅化 + GPU 硬件层纹理缓存 + EASE_OUT_QUINT 360ms 丝滑滑入 */}
        <Animated.View
          collapsable={false}
          renderToHardwareTextureAndroid
          style={[
            styles.sheetCard,
            {
              maxHeight: maxSheetH,
              opacity: cardOpacity,
              transform: [{ translateY: sheetY }],
            },
          ]}
        >
          <View {...panResponder.panHandlers} style={styles.sheetDragZone}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHead}>
              <Text style={styles.modalTag}>
                {items.length > 1 ? `第 ${sheetWeek} 周 · 同格 ${items.length} 门课程` : `第 ${sheetWeek} 周 · 课程详情`}
              </Text>
              <Pressable
                onPress={close}
                hitSlop={10}
                accessibilityLabel="关闭课程详情"
                style={({ pressed }) => [styles.modalCloseBtn, pressed && styles.pressed]}
              >
                <Icon name="close" size={18} color={colors.muted} />
              </Pressable>
            </View>
          </View>

          {items.length > 1 ? (
            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              {cards}
            </ScrollView>
          ) : (
            <View style={styles.modalBodySingle}>{cards}</View>
          )}

          <Text style={styles.detailFooterHint}>长按课程或点课表页右上角「管理」可编辑、调课与停课</Text>

          <Pressable
            onPress={close}
            style={({ pressed }) => [styles.modalDoneBtn, pressed && styles.pressed]}
          >
            <Text style={styles.modalDoneText}>知道了</Text>
          </Pressable>
        </Animated.View>
      </View>
    );
  }, [
    backdrop,
    cardOpacity,
    close,
    colors,
    coursePalette,
    insets.bottom,
    insets.top,
    isDark,
    items,
    maxSheetH,
    mounted,
    panResponder.panHandlers,
    sheetWeek,
    sheetY,
    styles,
  ]);

  useLayoutEffect(() => {
    if (!portal) return;
    const id = portalIdRef.current;
    if (mounted && sheetNode) {
      portal.upsert(id, sheetNode);
    } else {
      portal.remove(id);
    }
  }, [mounted, portal, sheetNode]);

  useLayoutEffect(() => {
    if (!portal) return undefined;
    const id = portalIdRef.current;
    return () => {
      portal.remove(id);
    };
  }, [portal]);

  if (portal) return null;
  if (!mounted) return null;
  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={close}>
      {sheetNode}
    </Modal>
  );
});

const DetailLine = React.memo(function DetailLine({
  icon,
  tint,
  tintBg,
  label,
  value,
  noBorder = false,
  colors,
  styles,
}: {
  icon: string;
  tint: string;
  tintBg: string;
  label: string;
  value: string;
  noBorder?: boolean;
  colors: ThemeColors;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={[styles.detailLine, !noBorder && styles.detailLineBorder]}>
      <View style={[styles.detailIconBadge, { backgroundColor: tintBg }]}>
        <Icon name={icon} size={14} color={tint || colors.primary} />
      </View>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
});

/**
 * 单门课程卡片（今日页 / 周视图列表共用，莫兰迪柔和配色 + 进行中高亮）：
 * 采用轻量 Pressable 替代 BackdropSource 内的回弹弹簧，确保点开课程详情时不触发底部液态玻璃每帧重绘模糊。
 */
export const CourseCard = React.memo(function CourseCard({
  course,
  timeLabel,
  live,
  past,
  onPress,
  onLongPress,
}: {
  course: Course;
  timeLabel?: string;
  live?: boolean;
  past?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const { colors, coursePalette, isDark, isLiquidGlass } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const palette = coursePalette[course.colorIndex % coursePalette.length];
  const cleanRoom = (course.room || '').trim().replace(/^@+/, '');
  const content = (
    <View
      style={[
        styles.card,
        { backgroundColor: live ? palette.liveBg : palette.bg },
        live && { borderWidth: 1.5, borderColor: palette.bar },
        past && styles.cardPast,
      ]}
    >
      <View style={styles.cardBody}>
        <View style={styles.cardTop}>
          <Text style={[styles.cardTitle, { color: palette.fg }]} numberOfLines={1}>
            {course.name}
          </Text>
          {course.kind === 'lab' && (
            <View style={styles.labTag}>
              <Text style={styles.labTagText}>实验</Text>
            </View>
          )}
          {course.isCustom && (
            <View style={[styles.labTag, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.labTagText, { color: colors.primary }]}>自定义</Text>
            </View>
          )}
        </View>
        <Text style={[styles.cardMeta, { color: palette.roomFg }]} numberOfLines={1}>
          {[cleanRoom, course.teacher].filter(Boolean).join(' · ') || '未注明地点'}
        </Text>
        {!!timeLabel && <Text style={[styles.cardTime, { color: palette.roomFg }]}>{timeLabel}</Text>}
      </View>
      {live && (
        <View style={[styles.liveDot, { backgroundColor: palette.bar }]}>
          <Text style={styles.liveDotText}>进行中</Text>
        </View>
      )}
    </View>
  );
  if (!onPress && !onLongPress) return content;
  return (
    <Pressable
      delayLongPress={320}
      onPress={
        onPress
          ? () => {
              hapticTap();
              onPress();
            }
          : undefined
      }
      onLongPress={
        onLongPress
          ? () => {
              hapticLongPress();
              onLongPress();
            }
          : undefined
      }
      style={({ pressed }) => pressed && styles.cardPressed}
    >
      {content}
    </Pressable>
  );
});

/** 今日课程时间轴（点按查看纯净详情，长按可调课/取消当天课程并支持二次确认与撤销） */
export function DayTimeline({
  courses,
  nowMin,
  activeWeek = 1,
}: {
  courses: TimedCourse[];
  nowMin?: number;
  activeWeek?: number;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const ref = nowMin ?? minutesOfDay(new Date());
  const detailRef = useRef<CourseDetailSheetHandle>(null);
  const manageRef = useRef<CourseActionManagerHandle>(null);

  const openCourse = useCallback(
    (c: TimedCourse) => {
      const clockStr =
        c.startMin >= 0 && c.endMin >= 0 ? `${fromMinutes(c.startMin)}–${fromMinutes(c.endMin)}` : '';
      const isOngoing = courseState(c, ref) === 'live';
      detailRef.current?.open([{ course: c, clockStr, colorIndex: c.colorIndex, isOngoing }], activeWeek);
    },
    [activeWeek, ref],
  );

  const openManage = useCallback(
    (c: TimedCourse) => {
      manageRef.current?.openActions([c], activeWeek);
    },
    [activeWeek],
  );

  return (
    <View>
      {courses.map((c, i) => {
        const state = courseState(c, ref);
        const live = state === 'live';
        const past = state === 'past';
        return (
          <View key={`${c.id}-${i}`} style={styles.timelineRow}>
            <View style={styles.timelineLeft}>
              <Text style={[styles.timelineTime, live && styles.timelineTimeLive]}>
                {c.startMin >= 0 ? fromMinutes(c.startMin) : '--:--'}
              </Text>
              <Text style={styles.timelineTime}>{c.endMin >= 0 ? fromMinutes(c.endMin) : '--:--'}</Text>
            </View>
            <View style={[styles.timelineRail, live && styles.timelineRailLive]} />
            <View style={styles.timelineBody}>
              <CourseCard
                course={c}
                live={live}
                past={past}
                onPress={() => openCourse(c)}
                onLongPress={() => openManage(c)}
              />
            </View>
          </View>
        );
      })}
      <CourseDetailSheet ref={detailRef} activeWeek={activeWeek} />
      <CourseActionManager ref={manageRef} activeWeek={activeWeek} />
    </View>
  );
}

interface PlacedSlot {
  primary: Course;
  all: Course[];
  startSection: number;
  endSection: number;
}

function groupDayCourses(dayCourses: Course[], sectionCount: number): PlacedSlot[] {
  const sorted = [...dayCourses].sort((a, b) => a.startSection - b.startSection || b.endSection - a.endSection);
  const clusters: PlacedSlot[] = [];
  for (const c of sorted) {
    const start = Math.max(1, Math.min(c.startSection, sectionCount));
    const end = Math.max(start, Math.min(c.endSection, sectionCount));
    const hit = clusters.find((cl) => !(end < cl.startSection || start > cl.endSection));
    if (!hit) {
      clusters.push({ primary: c, all: [c], startSection: start, endSection: end });
    } else {
      hit.all.push(c);
      hit.startSection = Math.min(hit.startSection, start);
      hit.endSection = Math.max(hit.endSection, end);
    }
  }
  return clusters;
}

/**
 * 网格课程块：
 *  - 点按：只打开纯净课程详情抽屉（`onSelect`）；
 *  - 长按（320ms + 线性马达震动）：打开专属课程调整/停课菜单（`onManage`）；
 *  - 使用轻量原生 Pressable（无 BackdropSource 内持续 380ms 的弹簧回弹），彻底消除详情弹窗弹出时的液态玻璃重绘掉帧。
 */
const GridCourseBlock = React.memo(function GridCourseBlock({
  slot,
  palette,
  isOngoing,
  styles,
  onSelect,
  onManage,
}: {
  slot: PlacedSlot;
  palette: CourseSwatch;
  isOngoing: boolean;
  styles: ReturnType<typeof makeStyles>;
  onSelect: (courses: Course[], isOngoing: boolean) => void;
  onManage: (courses: Course[]) => void;
}) {
  const c = slot.primary;
  const top = sectionTop(slot.startSection) + 2;
  const height = Math.max(spanHeight(slot.startSection, slot.endSection) - 4, SECTION_HEIGHT - 4);
  const multi = slot.all.length > 1;
  const spanCount = Math.max(1, slot.endSection - slot.startSection + 1);
  const nameMaxLines = spanCount >= 3 ? 7 : spanCount >= 2 ? (isOngoing ? 4 : 5) : isOngoing ? 1 : 2;
  const roomText = useMemo(() => formatGridRoom(c.room), [c.room]);

  const handlePress = useCallback(() => {
    hapticTap();
    onSelect(slot.all, isOngoing);
  }, [isOngoing, onSelect, slot.all]);

  const handleLongPress = useCallback(() => {
    hapticLongPress();
    onManage(slot.all);
  }, [onManage, slot.all]);

  return (
    <Pressable
      delayLongPress={320}
      onPress={handlePress}
      onLongPress={handleLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${c.name} ${roomText}${isOngoing ? ' 进行中' : ''}`}
      style={({ pressed }) => [
        styles.block,
        {
          top,
          height,
          backgroundColor: isOngoing ? palette.liveBg : palette.bg,
        },
        isOngoing && [
          styles.blockOngoing,
          {
            borderColor: palette.bar,
            shadowColor: palette.bar,
          },
        ],
        pressed && styles.blockPressed,
      ]}
    >
      {isOngoing && (
        <View style={[styles.blockLivePill, { backgroundColor: palette.bar }]}>
          <View style={styles.blockLiveDot} />
          <Text style={styles.blockLiveText} numberOfLines={1}>
            进行中
          </Text>
        </View>
      )}
      <Text style={[styles.blockName, { color: palette.fg }]} numberOfLines={nameMaxLines}>
        {c.name}
      </Text>
      {!!roomText && (
        <Text
          style={[styles.blockRoom, { color: palette.roomFg }]}
          numberOfLines={spanCount >= 2 ? 2 : 1}
        >
          {roomText}
        </Text>
      )}
      {multi && (
        <View style={[styles.overlapBadge, { backgroundColor: palette.bar }]}>
          <Text style={styles.overlapBadgeText}>+{slot.all.length - 1}</Text>
        </View>
      )}
    </Pressable>
  );
});

/**
 * 满宽 7 列莫兰迪清爽周课表网格（对齐参考图二）：
 *  - 顶部纯白清爽星期行 + 今日圆形蓝底白字日期徽章；
 *  - 完整细腻二维网格线 + 柔和圆角无左竖条莫兰迪卡片，2 节大课支持完整 5 行课程名与简洁教室显示；
 *  - 彻底移除红色时间横杠，正在进行中的课程区块本身高亮描边与胶囊标识；
 *  - 点按课程只展示纯净详情，长按课程触发编辑/调课/停课，长按空白格快速加课。
 */
export const WeekGrid = React.memo(function WeekGrid({
  courses,
  sectionCount,
  periods,
  termStart = '',
  activeWeek = 1,
  today,
  nowMin,
  isCurrentWeek = false,
  onAddAtCell,
  onManageSlot,
}: {
  courses: Course[];
  sectionCount: number;
  periods: { index: number; start: string; end: string }[];
  termStart?: string;
  activeWeek?: number;
  today?: Date;
  nowMin?: number;
  isCurrentWeek?: boolean;
  onAddAtCell?: (day: number, section: number) => void;
  onManageSlot?: (courses: Course[], week: number) => void;
}) {
  const { colors, coursePalette, isDark, isLiquidGlass } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const detailRef = useRef<CourseDetailSheetHandle>(null);
  const fallbackManageRef = useRef<CourseActionManagerHandle>(null);
  const colorMap = useMemo(() => weekColorOverrides(courses), [courses]);

  const handleSelectSlot = useCallback(
    (slotCourses: Course[], ongoing: boolean) => {
      const items: DetailCourseItem[] = slotCourses.map((course) => {
        const [stMin, enMin] = sectionRangeMinutes(periods, course.startSection, course.endSection);
        const clockStr = stMin >= 0 && enMin >= 0 ? `${fromMinutes(stMin)}–${fromMinutes(enMin)}` : '';
        return {
          course,
          clockStr,
          colorIndex: colorMap[course.name] ?? course.colorIndex,
          isOngoing: ongoing,
        };
      });
      detailRef.current?.open(items, activeWeek);
    },
    [activeWeek, colorMap, periods],
  );

  const handleManageSlot = useCallback(
    (slotCourses: Course[]) => {
      if (onManageSlot) {
        onManageSlot(slotCourses, activeWeek);
      } else {
        fallbackManageRef.current?.openActions(slotCourses, activeWeek);
      }
    },
    [activeWeek, onManageSlot],
  );

  const handleEmptyLongPress = useCallback(
    (day: number, section: number) => {
      hapticLongPress();
      if (onAddAtCell) {
        onAddAtCell(day, section);
      } else {
        fallbackManageRef.current?.openEditor({
          defaultDay: day,
          defaultStartSection: section,
          defaultEndSection: Math.min(sectionCount, section + 1),
          defaultWeek: activeWeek,
        });
      }
    },
    [activeWeek, onAddAtCell, sectionCount],
  );

  const sections = useMemo(() => Array.from({ length: sectionCount }, (_, i) => i + 1), [sectionCount]);
  const totalHeight = useMemo(() => sectionCount * SECTION_HEIGHT, [sectionCount]);

  const dayDates = useMemo(
    () => SHORT_DAYS.map((_, idx) => weekDateOf(termStart, activeWeek, idx + 1)),
    [termStart, activeWeek],
  );
  const monthLabel = useMemo(() => {
    const mon = dayDates[0];
    return mon ? `${mon.getMonth() + 1}月` : '节次';
  }, [dayDates]);

  const todayDayNum = useMemo(() => {
    if (!today) return 0;
    const d = today.getDay();
    return d === 0 ? 7 : d;
  }, [today]);

  const byDay = useMemo(() => {
    return SHORT_DAYS.map((_, idx) => {
      const day = idx + 1;
      return groupDayCourses(
        courses.filter((c) => c.day === day),
        sectionCount,
      );
    });
  }, [courses, sectionCount]);

  return (
    <View style={styles.grid}>
      <View style={styles.headRow}>
        <View style={styles.cornerCell}>
          <Text style={styles.cornerText} numberOfLines={1}>
            {monthLabel}
          </Text>
        </View>
        {SHORT_DAYS.map((short, idx) => {
          const day = idx + 1;
          const dateObj = dayDates[idx];
          const isToday = Boolean(
            isCurrentWeek &&
              today &&
              (dateObj
                ? dateObj.getFullYear() === today.getFullYear() &&
                  dateObj.getMonth() === today.getMonth() &&
                  dateObj.getDate() === today.getDate()
                : day === todayDayNum),
          );
          const dateStr = dateObj
            ? dateObj.getDate() === 1 && !isToday
              ? `${dateObj.getMonth() + 1}/1`
              : `${dateObj.getDate()}`
            : '';
          return (
            <View key={short} style={styles.headDay}>
              <Text style={[styles.headDayLabel, isToday && styles.headDayLabelToday]}>{short}</Text>
              {!!dateStr && (
                <View style={[styles.headDateBadge, isToday && styles.headDateBadgeToday]}>
                  <Text style={[styles.headDateLabel, isToday && styles.headDateLabelToday]}>{dateStr}</Text>
                </View>
              )}
            </View>
          );
        })}
      </View>

      <View style={[styles.bodyWrap, { height: totalHeight }]}>
        <View style={styles.railCol}>
          {sections.map((section) => {
            const p = periods.find((item) => item.index === section) ?? periods[section - 1];
            const top = sectionTop(section);
            return (
              <View key={section} style={[styles.railCell, { top, height: SECTION_HEIGHT }]}>
                <Text style={styles.railNum}>{section}</Text>
                <Text style={styles.railTime}>{p?.start?.slice(0, 5) ?? ''}</Text>
                <Text style={styles.railTimeSub}>{p?.end?.slice(0, 5) ?? ''}</Text>
              </View>
            );
          })}
        </View>

        <View style={styles.colsWrap}>
          {sections.map((section) => {
            if (section === 1) return null;
            const top = sectionTop(section);
            return <View key={`line-${section}`} pointerEvents="none" style={[styles.hLine, { top }]} />;
          })}

          {SHORT_DAYS.map((short, idx) => {
            const day = idx + 1;
            const slots = byDay[idx];
            const isTodayCol = isCurrentWeek && day === todayDayNum;
            const occupiedSet = new Set<number>();
            for (const sl of slots) {
              for (let s = sl.startSection; s <= sl.endSection; s += 1) occupiedSet.add(s);
            }

            return (
              <View key={short} style={[styles.dayCol, isTodayCol && styles.dayColToday]}>
                {sections.map((sec) =>
                  occupiedSet.has(sec) ? null : (
                    <Pressable
                      key={`empty-${day}-${sec}`}
                      delayLongPress={320}
                      onLongPress={() => handleEmptyLongPress(day, sec)}
                      style={[styles.emptyCellHit, { top: sectionTop(sec), height: SECTION_HEIGHT }]}
                    />
                  ),
                )}

                {slots.map((slot, sIdx) => {
                  const c = slot.primary;
                  const pIdx = colorMap[c.name] ?? c.colorIndex;
                  const palette = coursePalette[pIdx % coursePalette.length];
                  const ongoing = isSlotOngoingNow({
                    isCurrentWeek,
                    isTodayCol,
                    nowMin,
                    periods,
                    startSection: slot.startSection,
                    endSection: slot.endSection,
                  });
                  return (
                    <GridCourseBlock
                      key={`${c.id}-${c.name}-${slot.startSection}-${sIdx}`}
                      slot={slot}
                      palette={palette}
                      isOngoing={ongoing}
                      styles={styles}
                      onSelect={handleSelectSlot}
                      onManage={handleManageSlot}
                    />
                  );
                })}
              </View>
            );
          })}
        </View>
      </View>

      <CourseDetailSheet ref={detailRef} activeWeek={activeWeek} />
      {!onManageSlot && <CourseActionManager ref={fallbackManageRef} activeWeek={activeWeek} sectionCount={sectionCount} />}
    </View>
  );
});

export function DayCourseList({
  courses,
  activeWeek = 1,
  nowMin,
  isToday = false,
  onManageCourse,
}: {
  courses: TimedCourse[];
  activeWeek?: number;
  nowMin?: number;
  isToday?: boolean;
  onManageCourse?: (course: Course, week: number) => void;
}) {
  const detailRef = useRef<CourseDetailSheetHandle>(null);
  const fallbackManageRef = useRef<CourseActionManagerHandle>(null);
  const refMin = nowMin ?? minutesOfDay(new Date());

  const openCourse = useCallback(
    (c: TimedCourse) => {
      const clockStr =
        c.startMin >= 0 && c.endMin >= 0 ? `${fromMinutes(c.startMin)}–${fromMinutes(c.endMin)}` : '';
      const isOngoing = isToday && courseState(c, refMin) === 'live';
      detailRef.current?.open([{ course: c, clockStr, colorIndex: c.colorIndex, isOngoing }], activeWeek);
    },
    [activeWeek, isToday, refMin],
  );

  const handleManage = useCallback(
    (c: TimedCourse) => {
      if (onManageCourse) {
        onManageCourse(c, activeWeek);
      } else {
        fallbackManageRef.current?.openActions([c], activeWeek);
      }
    },
    [activeWeek, onManageCourse],
  );

  return (
    <View style={{ gap: spacing.sm }}>
      {courses.map((c, i) => {
        const live = isToday && courseState(c, refMin) === 'live';
        return (
          <CourseCard
            key={`${c.id}-${i}`}
            course={c}
            live={live}
            timeLabel={`${fromMinutes(c.startMin)}–${fromMinutes(c.endMin)}  ${weeksText(c.weeks)}`}
            onPress={() => openCourse(c)}
            onLongPress={() => handleManage(c)}
          />
        );
      })}
      <CourseDetailSheet ref={detailRef} activeWeek={activeWeek} />
      {!onManageCourse && <CourseActionManager ref={fallbackManageRef} activeWeek={activeWeek} />}
    </View>
  );
}

const makeStyles = (colors: ThemeColors, isDark: boolean, isTelegram = false) =>
  StyleSheet.create({
    pressed: { opacity: 0.72 },
    cardPressed: { opacity: 0.78 },
    blockPressed: { opacity: 0.78 },
    card: {
      flexDirection: 'row',
      borderRadius: 16,
      overflow: 'hidden',
    },
    cardPast: { opacity: 0.56 },
    cardBody: { flex: 1, paddingHorizontal: spacing.md + 2, paddingVertical: spacing.md },
    cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    cardTitle: { flex: 1, fontSize: font.body, fontWeight: '700' },
    labTag: {
      backgroundColor: colors.tealSoft,
      borderRadius: radius.pill,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    labTagText: { fontSize: 10.5, color: colors.teal, fontWeight: '700' },
    cardMeta: { fontSize: font.caption, marginTop: 3, fontWeight: '500' },
    cardTime: { fontSize: font.caption, opacity: 0.82, marginTop: 3 },
    liveDot: {
      alignSelf: 'center',
      marginRight: spacing.md,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.sm + 2,
      paddingVertical: 4,
    },
    liveDotText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '700' },
    timelineRow: { flexDirection: 'row', marginBottom: spacing.sm + 2 },
    timelineLeft: { width: 46, paddingTop: spacing.md, alignItems: 'flex-end', marginRight: spacing.sm },
    timelineTime: { fontSize: font.caption, color: colors.faint, fontWeight: '500' },
    timelineTimeLive: { color: colors.primary, fontWeight: '700' },
    timelineRail: { width: 2.5, borderRadius: 2, backgroundColor: colors.lineStrong, marginRight: spacing.sm },
    timelineRailLive: { backgroundColor: colors.primary },
    timelineBody: { flex: 1 },

    grid: {
      backgroundColor: 'transparent',
      borderRadius: radius.lg,
      overflow: 'hidden',
    },
    headRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'transparent',
      paddingTop: 8,
      paddingBottom: 7,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.lineStrong,
    },
    cornerCell: {
      width: RAIL_WIDTH,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cornerText: {
      fontSize: 11.5,
      fontWeight: '500',
      color: colors.muted,
    },
    headDay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    headDayLabel: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.muted,
    },
    headDayLabelToday: {
      color: colors.primary,
      fontWeight: '700',
    },
    headDateBadge: {
      minWidth: 25,
      height: 25,
      paddingHorizontal: 4,
      borderRadius: 12.5,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headDateBadgeToday: {
      backgroundColor: colors.primary,
    },
    headDateLabel: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.ink,
      includeFontPadding: false,
    },
    headDateLabelToday: {
      fontSize: 13.5,
      fontWeight: '800',
      color: '#FFFFFF',
    },
    bodyWrap: {
      flexDirection: 'row',
      position: 'relative',
    },
    railCol: {
      width: RAIL_WIDTH,
      backgroundColor: 'transparent',
      borderRightWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      position: 'relative',
    },
    railCell: {
      position: 'absolute',
      left: 0,
      right: 0,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 2,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
    },
    railNum: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.ink,
      includeFontPadding: false,
    },
    railTime: {
      fontSize: 9.2,
      lineHeight: 11.5,
      color: colors.muted,
      marginTop: 2,
      includeFontPadding: false,
    },
    railTimeSub: {
      fontSize: 9.2,
      lineHeight: 11.5,
      color: colors.faint,
      includeFontPadding: false,
    },
    colsWrap: {
      flex: 1,
      flexDirection: 'row',
      position: 'relative',
    },
    hLine: {
      position: 'absolute',
      left: 0,
      right: 0,
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.line,
    },
    dayCol: {
      flex: 1,
      position: 'relative',
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    dayColToday: {
      backgroundColor: isDark ? 'rgba(0, 145, 255, 0.065)' : 'rgba(37, 99, 235, 0.038)',
    },
    emptyCellHit: {
      position: 'absolute',
      left: 0,
      right: 0,
    },
    block: {
      position: 'absolute',
      left: 2,
      right: 2,
      borderRadius: 10,
      paddingHorizontal: 4.5,
      paddingVertical: 5.5,
      overflow: 'hidden',
    },
    blockOngoing: {
      borderWidth: 1.5,
      shadowOpacity: isDark ? 0.36 : 0.2,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 3,
      zIndex: 4,
    },
    blockLivePill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 3,
      borderRadius: radius.pill,
      paddingHorizontal: 4.5,
      paddingVertical: 1.5,
      marginBottom: 3,
    },
    blockLiveDot: {
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: '#FFFFFF',
    },
    blockLiveText: {
      color: '#FFFFFF',
      fontSize: 8.5,
      fontWeight: '800',
      includeFontPadding: false,
    },
    blockName: {
      fontSize: 11.3,
      fontWeight: '700',
      lineHeight: 14.8,
    },
    blockRoom: {
      fontSize: 9.8,
      fontWeight: '500',
      lineHeight: 12.5,
      marginTop: 3.5,
    },
    overlapBadge: {
      position: 'absolute',
      right: 3,
      bottom: 3,
      borderRadius: 5,
      paddingHorizontal: 4,
      paddingVertical: 1,
    },
    overlapBadgeText: {
      color: '#FFFFFF',
      fontSize: 8.5,
      fontWeight: '700',
    },

    sheetRoot: {
      flex: 1,
      justifyContent: 'center',
    },
    sheetBackdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    fillPress: {
      flex: 1,
    },
    sheetCard: {
      marginHorizontal: 18,
      borderRadius: isTelegram ? 22 : 28,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.sm + 2,
      paddingBottom: spacing.lg + 2,
      backgroundColor: isDark
        ? isTelegram
          ? 'rgba(33, 45, 59, 0.98)'
          : 'rgba(28, 28, 32, 0.98)'
        : 'rgba(255, 255, 255, 0.985)',
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.08)',
    },
    sheetDragZone: {
      paddingTop: 2,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 38,
      height: 4,
      borderRadius: 2,
      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.14)',
      marginBottom: spacing.sm + 2,
    },
    modalHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
    },
    modalTag: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.muted,
    },
    modalCloseBtn: {
      width: 34,
      height: 34,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalBodySingle: {
      marginBottom: spacing.sm + 2,
    },
    modalScroll: { marginBottom: spacing.sm + 2 },
    modalScrollContent: { paddingBottom: 4 },
    detailCard: { gap: spacing.sm + 2 },
    detailCardNext: {
      marginTop: spacing.lg,
      paddingTop: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    detailTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    detailSwatch: { width: 5, height: 22, borderRadius: 2.5 },
    detailTitle: { flex: 1, fontSize: 18.5, fontWeight: '700', color: colors.ink, lineHeight: 24 },
    detailLiveTag: {
      borderRadius: radius.pill,
      paddingHorizontal: 8,
      paddingVertical: 2.5,
    },
    detailLiveTagText: {
      color: '#FFFFFF',
      fontSize: 10.5,
      fontWeight: '700',
    },
    detailInfoBox: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.lg,
      paddingHorizontal: spacing.md,
      paddingVertical: 4,
    },
    detailLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 2,
      paddingVertical: 9.5,
    },
    detailLineBorder: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.line,
    },
    detailIconBadge: {
      width: 28,
      height: 28,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    detailLabel: { width: 38, fontSize: font.label, fontWeight: '600', color: colors.muted },
    detailValue: { flex: 1, fontSize: font.body, fontWeight: '500', color: colors.ink, lineHeight: 20 },
    detailFooterHint: {
      fontSize: 11.5,
      color: colors.faint,
      textAlign: 'center',
      marginTop: 2,
      marginBottom: spacing.md,
    },
    modalDoneBtn: {
      minHeight: 46,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalDoneText: { color: colors.onPrimary, fontSize: font.body, fontWeight: '700' },
  });
