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
import { courseSwatchForIndex, font, radius, spacing, type CourseSwatch, type ThemeColors } from '@/theme';
import { courseColorForWeek } from '@/services/courseColors';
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
import { useOverlayPortal, useReducedMotion } from './Motion';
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
  isOngoing?: boolean;
}

export interface CourseDetailSheetHandle {
  open: (items: DetailCourseItem[], contextWeek?: number) => void;
}

interface CourseDetailSheetProps {
  activeWeek?: number;
}

/** 点按只读详情，长按管理。非原生路径只动画位移与透明度，正文可独立滚动。 */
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
  const [portalId] = useState(() => `course-detail-${nextDetailSheetSeq++}`);
  const reduced = useReducedMotion();
  const request = useRef(0);
  const dragY = useRef(0);

  const [mounted, setMounted] = useState(false);
  const [openSeq, setOpenSeq] = useState(0);
  const [items, setItems] = useState<DetailCourseItem[]>([]);
  const [sheetWeek, setSheetWeek] = useState<number>(activeWeek);

  const [backdrop] = useState(() => new Animated.Value(0));
  const [cardOpacity] = useState(() => new Animated.Value(0));
  const [sheetY] = useState(() => new Animated.Value(SHEET_ENTER_OFFSET_Y));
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
        duration: 280,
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
    if (reduced) {
      closingRef.current = false;
      setMounted(false);
      return;
    }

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
        // 手指已拖出一段距离时，退场继续向下，避免反向吸回固定终点。
        toValue: Math.max(0, dragY.current) + SHEET_EXIT_OFFSET_Y,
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
  }, [backdrop, cancelPendingRaf, cardOpacity, reduced, sheetY]);

  useImperativeHandle(
    ref,
    () => ({
      open: (nextItems: DetailCourseItem[], contextWeek?: number) => {
        if (nextItems.length === 0) return;
        const wk = contextWeek ?? activeWeek;
        const id = ++request.current;
        const openFallback = () => {
          if (id !== request.current) return;
          cancelPendingRaf();
          closingRef.current = false;
          visibleRef.current = true;
          dragY.current = 0;
          backdrop.setValue(reduced ? 1 : 0);
          cardOpacity.setValue(reduced ? 1 : 0);
          sheetY.setValue(reduced ? 0 : SHEET_ENTER_OFFSET_Y);
          setSheetWeek(wk);
          setItems(nextItems);
          setMounted(true);
          setOpenSeq((n) => n + 1);
        };

        if (reduced) return openFallback();
        if (hasNativeCourseDetailBridge()) {
          const headerTitle =
            nextItems.length > 1 ? `第 ${wk} 周 · 同格 ${nextItems.length} 门课程` : `第 ${wk} 周 · 课程详情`;
          void showNativeCourseDetail({
            headerTitle,
            footerHint: '长按课程可换色、编辑、调课或停课',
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
            items: nextItems.map(({ course, clockStr, isOngoing }) => {
              const palette = courseSwatchForIndex(courseColorForWeek(course, wk), coursePalette);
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
          }).then((shown) => {
            if (!shown) openFallback();
          });
          return;
        }
        openFallback();
      },
    }),
    [activeWeek, backdrop, cancelPendingRaf, cardOpacity, colors, coursePalette, isDark, isTelegram, reduced, sheetY],
  );

  // 首次布局提交后再进场。用户在弹层可见时切换减少动效，立即落位。
  useEffect(() => {
    if (!mounted || openSeq === 0 || !visibleRef.current) return undefined;
    cancelPendingRaf();
    if (reduced) {
      backdrop.setValue(1);
      cardOpacity.setValue(1);
      sheetY.setValue(0);
      return;
    }
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (visibleRef.current && !closingRef.current) {
        runEnterAnimation();
      }
    });
    return cancelPendingRaf;
  }, [backdrop, cancelPendingRaf, cardOpacity, mounted, openSeq, reduced, runEnterAnimation, sheetY]);

  useEffect(() => {
    if (!mounted) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!visibleRef.current) return false;
      close();
      return true;
    });
    return () => sub.remove();
  }, [close, mounted]);

  useEffect(() => () => {
    request.current += 1;
    cancelPendingRaf();
    backdrop.stopAnimation();
    cardOpacity.stopAnimation();
    sheetY.stopAnimation();
  }, [backdrop, cancelPendingRaf, cardOpacity, sheetY]);

  const settleDrag = useCallback(() => {
    if (!visibleRef.current) return;
    dragY.current = 0;
    if (reduced) {
      sheetY.setValue(0);
      backdrop.setValue(1);
      return;
    }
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
  }, [backdrop, reduced, sheetY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => visibleRef.current && Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.15,
        onPanResponderGrant: () => {
          cancelPendingRaf();
          cardOpacity.setValue(1);
        },
        onPanResponderMove: (_, g) => {
          if (!visibleRef.current) return;
          const dy = g.dy >= 0 ? g.dy : g.dy * 0.14;
          dragY.current = dy;
          sheetY.setValue(dy);
          backdrop.setValue(Math.max(0.2, 1 - Math.max(0, dy) / 220));
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 58 || (g.dy > 10 && g.vy > 0.52)) {
            close();
          } else {
            settleDrag();
          }
        },
        onPanResponderTerminate: settleDrag,
      }),
    [backdrop, cancelPendingRaf, cardOpacity, close, settleDrag, sheetY],
  );

  const padTop = Math.max(insets.top, 12) + 8;
  const padBottom = Math.max(insets.bottom, 12) + (winHeight >= 600 ? 40 : 8);
  const maxSheetH = Math.max(0, Math.min(Math.round(winHeight * 0.86), winHeight - padTop - padBottom));

  const sheetNode = useMemo(() => {
    if (!mounted) return null;

    const cards = items.map(({ course, clockStr, isOngoing }, idx) => {
      const palette = courseSwatchForIndex(courseColorForWeek(course, sheetWeek), coursePalette);
      return (
        <View
          key={`${course.id}-${course.name}-${idx}`}
          style={[styles.detailCard, idx > 0 && styles.detailCardNext]}
        >
          <View style={styles.detailTitleRow}>
            <View style={[styles.detailSwatch, { backgroundColor: palette.bar }]} />
            <Text style={styles.detailTitle}>{course.name}</Text>
            {isOngoing && (
              <View style={[styles.detailLiveTag, { backgroundColor: palette.fg }]}>
                <Text style={[styles.detailLiveTagText, { color: palette.bg }]}>进行中</Text>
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
            paddingTop: padTop,
            paddingBottom: padBottom,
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

        <Animated.View
          collapsable={false}
          accessibilityViewIsModal
          renderToHardwareTextureAndroid={!reduced}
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
              <Text style={styles.modalTag} numberOfLines={1} adjustsFontSizeToFit>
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

          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalScrollContent}
            bounces={false}
          >
            {cards}
            <Text style={styles.detailFooterHint}>长按课程可换色、编辑、调课或停课</Text>
          </ScrollView>

          <Pressable
            onPress={close}
            accessibilityRole="button"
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
    padBottom,
    padTop,
    reduced,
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
    if (mounted && sheetNode) {
      portal.upsert(portalId, sheetNode);
    } else {
      portal.remove(portalId);
    }
  }, [mounted, portal, portalId, sheetNode]);

  useLayoutEffect(() => {
    if (!portal) return undefined;
    return () => {
      portal.remove(portalId);
    };
  }, [portal, portalId]);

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

/** 日期和节次标尺保持静止。只在切周、切日期时轻推课程内容，更新时钟和换色不触发。 */
function useScheduleTransition(page: number) {
  const reduced = useReducedMotion();
  const previous = useRef(page);
  const [offset] = useState(() => new Animated.Value(0));
  useLayoutEffect(() => {
    const direction = Math.sign(page - previous.current);
    previous.current = page;
    if (reduced || !direction) {
      offset.setValue(0);
      return;
    }
    offset.setValue(direction);
    const motion = Animated.timing(offset, {
      toValue: 0,
      duration: 190,
      easing: Easing.bezier(0.2, 0.78, 0.24, 1),
      useNativeDriver: true,
    });
    motion.start();
    return () => motion.stop();
  }, [offset, page, reduced]);
  return useMemo(() => ({
    opacity: offset.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.78, 1, 0.78] }),
    transform: [{ translateX: Animated.multiply(offset, 6) }],
  }), [offset]);
}

/** 仅在进度变化时更新，使用原生缩放避免逐帧布局。 */
function CourseProgress({ value, color }: { value: number; color: string }) {
  const reduced = useReducedMotion();
  const [fraction] = useState(() => new Animated.Value(value));
  useEffect(() => {
    if (reduced) {
      fraction.setValue(value);
      return;
    }
    const animation = Animated.timing(fraction, {
      toValue: value, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [fraction, reduced, value]);
  return (
    <Animated.View
      style={{
        height: '100%',
        borderRadius: 2,
        backgroundColor: color,
        transformOrigin: 'left center',
        transform: [{ scaleX: fraction }],
      }}
    />
  );
}

/** 今日时间轴与课表列表共用。整行只用一个 Pressable 处理查看和长按管理。 */
export const CourseCard = React.memo(function CourseCard({
  course,
  activeWeek = 1,
  timeLabel,
  live,
  past,
  next,
  progress,
  timeline,
  onPress,
  onLongPress,
}: {
  course: Course;
  activeWeek?: number;
  timeLabel?: string;
  live?: boolean;
  past?: boolean;
  next?: boolean;
  progress?: number;
  timeline?: { start: string; end: string };
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const { colors, coursePalette, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const palette = courseSwatchForIndex(courseColorForWeek(course, activeWeek), coursePalette);
  const cleanRoom = (course.room || '').trim().replace(/^@+/, '');
  const status = live ? '进行中' : next ? '下一节' : '';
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
          <Text style={[styles.cardTitle, { color: palette.fg }]} numberOfLines={2}>
            {course.name}
          </Text>
          {!!status && (
            <View style={[styles.statusPill, { backgroundColor: live ? palette.fg : palette.liveBg }]}>
              <Text style={[styles.statusText, { color: live ? palette.bg : palette.fg }]}>{status}</Text>
            </View>
          )}
        </View>
        <View style={styles.cardLocation}>
          <Icon name="location" size={14} color={palette.roomFg} />
          <Text style={[styles.cardMeta, { color: palette.roomFg }]} numberOfLines={2}>
            {[cleanRoom, course.teacher].filter(Boolean).join(' · ') || '未注明地点'}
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
        {!!timeLabel && <Text style={[styles.cardTime, { color: palette.roomFg }]}>{timeLabel}</Text>}
        {live && progress != null && (
          <View style={[styles.progressTrack, { backgroundColor: colors.line }]}>
            <CourseProgress color={palette.bar} value={progress} />
          </View>
        )}
      </View>
    </View>
  );
  if (!onPress && !onLongPress) return content;
  return (
    <Pressable
      delayLongPress={320}
      accessibilityRole="button"
      accessibilityHint={onLongPress ? '点按查看详情，长按换色或管理课程' : '查看课程详情'}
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
      {timeline ? (
        <View style={styles.timelineRow}>
          <View style={styles.timelineLeft}>
            <Text style={[styles.timelineTime, (live || next) && styles.timelineTimeLive]}>{timeline.start}</Text>
            <Text style={styles.timelineEnd}>{timeline.end}</Text>
          </View>
          <View style={styles.timelineRail}>
            <View style={styles.timelineLine} />
            <View style={[styles.timelineMarker, { borderColor: past ? colors.lineStrong : palette.bar,
              backgroundColor: live ? palette.bar : colors.surface }]} />
          </View>
          <View style={styles.timelineBody}>{content}</View>
        </View>
      ) : content}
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
  const ref = nowMin ?? minutesOfDay(new Date());
  const nextIndex = courses.findIndex((c) => courseState(c, ref) === 'upcoming');
  const detailRef = useRef<CourseDetailSheetHandle>(null);
  const manageRef = useRef<CourseActionManagerHandle>(null);

  const openCourse = useCallback(
    (c: TimedCourse) => {
      const clockStr =
        c.startMin >= 0 && c.endMin >= 0 ? `${fromMinutes(c.startMin)}–${fromMinutes(c.endMin)}` : '';
      const isOngoing = courseState(c, ref) === 'live';
      detailRef.current?.open([{ course: c, clockStr, isOngoing }], activeWeek);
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
    <View style={{ gap: spacing.sm + 2 }}>
      {courses.map((c, i) => {
        const state = courseState(c, ref);
        const live = state === 'live';
        const past = state === 'past';
        return (
          <CourseCard
            key={`${c.id}-${i}`}
            course={c}
            activeWeek={activeWeek}
            live={live}
            past={past}
            next={i === nextIndex}
            progress={live ? (ref - c.startMin) / (c.endMin - c.startMin) : undefined}
            timeline={{
              start: c.startMin >= 0 ? fromMinutes(c.startMin) : '--:--',
              end: c.endMin >= 0 ? fromMinutes(c.endMin) : '--:--',
            }}
            onPress={() => openCourse(c)}
            onLongPress={() => openManage(c)}
          />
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
  liveCourse,
  styles,
  onSelect,
  onManage,
}: {
  slot: PlacedSlot;
  palette: CourseSwatch;
  liveCourse?: Course;
  styles: ReturnType<typeof makeStyles>;
  onSelect: (courses: Course[], isOngoing: boolean) => void;
  onManage: (courses: Course[]) => void;
}) {
  const c = liveCourse ?? slot.primary;
  const isOngoing = !!liveCourse;
  const top = sectionTop(slot.startSection) + 2;
  const height = Math.max(spanHeight(slot.startSection, slot.endSection) - 4, SECTION_HEIGHT - 4);
  const multi = slot.all.length > 1;
  const spanCount = Math.max(1, slot.endSection - slot.startSection + 1);
  const nameMaxLines = spanCount >= 3 ? 7 : spanCount === 2
    ? 5 - Number(isOngoing) - Number(multi)
    : isOngoing || multi ? 1 : 2;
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
      accessibilityHint="点按查看详情，长按换色或管理课程"
      accessibilityLabel={`${c.name} ${roomText}，${WEEKDAY_LABELS[c.day - 1]}第${c.startSection}至${c.endSection}节${isOngoing ? '，进行中' : ''}${multi ? `，同格共${slot.all.length}门` : ''}`}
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
        <View style={[styles.blockLivePill, { backgroundColor: palette.fg }]}>
          <Text style={[styles.blockLiveText, { color: palette.bg }]} numberOfLines={1}
            adjustsFontSizeToFit minimumFontScale={0.78} maxFontSizeMultiplier={1.1}>
            进行中
          </Text>
        </View>
      )}
      <Text style={[styles.blockName, { color: palette.fg }]} numberOfLines={nameMaxLines}
        maxFontSizeMultiplier={1.12}>
        {c.name}
      </Text>
      {!!roomText && !(spanCount === 1 && isOngoing && multi) && (
        <Text
          style={[styles.blockRoom, { color: palette.roomFg }]}
          numberOfLines={spanCount >= 2 ? 2 : 1}
          maxFontSizeMultiplier={1.12}
        >
          {roomText}
        </Text>
      )}
      {multi && (
        <View style={[styles.overlapBadge, { backgroundColor: palette.fg }]}>
          <Text style={[styles.overlapBadgeText, { color: palette.bg }]}>+{slot.all.length - 1}</Text>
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
  const { colors, coursePalette, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const detailRef = useRef<CourseDetailSheetHandle>(null);
  const fallbackManageRef = useRef<CourseActionManagerHandle>(null);
  const transition = useScheduleTransition(activeWeek);

  const handleSelectSlot = useCallback(
    (slotCourses: Course[], ongoing: boolean) => {
      const items: DetailCourseItem[] = slotCourses.map((course) => {
        const [stMin, enMin] = sectionRangeMinutes(periods, course.startSection, course.endSection);
        const clockStr = stMin >= 0 && enMin >= 0 ? `${fromMinutes(stMin)}–${fromMinutes(enMin)}` : '';
        return {
          course,
          clockStr,
          isOngoing: ongoing && nowMin != null && nowMin >= stMin && nowMin < enMin && stMin >= 0,
        };
      });
      detailRef.current?.open(items, activeWeek);
    },
    [activeWeek, nowMin, periods],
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
            return (
              <View key={short} style={[styles.dayCol, isTodayCol && styles.dayColToday]}>
                {/* 每列共用一层空格热区。课块之间的间隙仍按节次排除占用。 */}
                <Pressable
                  accessible={false}
                  delayLongPress={320}
                  style={StyleSheet.absoluteFill}
                  onLongPress={({ nativeEvent }) => {
                    const sec = Math.floor(nativeEvent.locationY / SECTION_HEIGHT) + 1;
                    if (!(sec >= 1 && sec <= sectionCount)) return;
                    if (slots.some((s) => sec >= s.startSection && sec <= s.endSection)) return;
                    handleEmptyLongPress(day, sec);
                  }}
                />
                {slots.length > 0 && (
                  <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, transition]}>
                    {slots.map((slot) => {
                      const liveCourse = isTodayCol ? slot.all.find(({ startSection, endSection }) =>
                        isSlotOngoingNow({ isCurrentWeek, isTodayCol, nowMin, periods, startSection, endSection }),
                      ) : undefined;
                      const index = courseColorForWeek(liveCourse ?? slot.primary, activeWeek);
                      return (
                        <GridCourseBlock
                          key={`${slot.primary.id}-${slot.startSection}`}
                          slot={slot}
                          palette={courseSwatchForIndex(index, coursePalette)}
                          liveCourse={liveCourse}
                          styles={styles}
                          onSelect={handleSelectSlot}
                          onManage={handleManageSlot}
                        />
                      );
                    })}
                  </Animated.View>
                )}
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
  const transition = useScheduleTransition(activeWeek * 7 + (courses[0]?.day ?? 1));
  const nextIndex = isToday ? courses.findIndex((c) => courseState(c, refMin) === 'upcoming') : -1;

  const openCourse = useCallback(
    (c: TimedCourse) => {
      const clockStr =
        c.startMin >= 0 && c.endMin >= 0 ? `${fromMinutes(c.startMin)}–${fromMinutes(c.endMin)}` : '';
      const isOngoing = isToday && courseState(c, refMin) === 'live';
      detailRef.current?.open([{ course: c, clockStr, isOngoing }], activeWeek);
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
    <Animated.View style={[{ gap: spacing.sm }, transition]}>
      {courses.map((c, i) => {
        const live = isToday && courseState(c, refMin) === 'live';
        return (
          <CourseCard
            key={`${c.id}-${i}`}
            course={c}
            activeWeek={activeWeek}
            live={live}
            past={isToday && courseState(c, refMin) === 'past'}
            next={i === nextIndex}
            progress={live ? (refMin - c.startMin) / (c.endMin - c.startMin) : undefined}
            timeLabel={[
              c.startMin >= 0 && c.endMin >= 0
                ? `${fromMinutes(c.startMin)}–${fromMinutes(c.endMin)}`
                : `第 ${c.startSection}–${c.endSection} 节`,
              weeksText(c.weeks),
            ].filter(Boolean).join('  ·  ')}
            onPress={() => openCourse(c)}
            onLongPress={() => handleManage(c)}
          />
        );
      })}
      <CourseDetailSheet ref={detailRef} activeWeek={activeWeek} />
      {!onManageCourse && <CourseActionManager ref={fallbackManageRef} activeWeek={activeWeek} />}
    </Animated.View>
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
    cardPast: { opacity: 0.8 },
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
    cardLocation: { marginTop: 5, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
    cardMeta: { flexGrow: 1, flexShrink: 1, fontSize: font.label, fontWeight: '500' },
    cardTime: { fontSize: font.caption, opacity: 0.82, marginTop: 3 },
    statusPill: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
    statusText: { fontSize: 11.5, fontWeight: '700' },
    progressTrack: { height: 4, marginTop: 10, borderRadius: 2, overflow: 'hidden' },
    timelineRow: { flexDirection: 'row', gap: spacing.sm },
    timelineLeft: { minWidth: 44, paddingTop: spacing.md, alignItems: 'flex-end', gap: 6 },
    timelineTime: { fontSize: 14, color: colors.inkSoft, fontWeight: '600', fontVariant: ['tabular-nums'] },
    timelineEnd: { fontSize: font.caption, color: colors.muted, fontVariant: ['tabular-nums'] },
    timelineTimeLive: { color: colors.onPrimarySoft, fontWeight: '700' },
    timelineRail: { width: 10, alignItems: 'center' },
    timelineLine: { width: 1, position: 'absolute', top: 2, bottom: 2, backgroundColor: colors.lineStrong },
    timelineMarker: { marginTop: 16, height: 10, width: 10, borderWidth: 2, borderRadius: 5 },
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
      color: colors.muted,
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
    block: {
      position: 'absolute',
      left: 2,
      right: 2,
      borderRadius: 10,
      paddingHorizontal: 3,
      paddingVertical: 5.5,
      overflow: 'hidden',
    },
    blockOngoing: {
      borderWidth: 1.5,
      paddingHorizontal: 1.5,
      shadowOpacity: isDark ? 0.36 : 0.2,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 0,
      zIndex: 4,
    },
    blockLivePill: {
      alignItems: 'center',
      borderRadius: radius.pill,
      paddingVertical: 2,
      marginBottom: 3,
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
      flexShrink: 1,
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
    modalScroll: { flexGrow: 0, flexShrink: 1, marginBottom: spacing.sm + 2 },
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
      color: colors.muted,
      textAlign: 'center',
      marginTop: spacing.md,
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
