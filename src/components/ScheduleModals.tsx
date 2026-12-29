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
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Course, CourseKind, ScheduleChangeKind, ScheduleChangeRecord } from '@/types';
import { courseSwatchForIndex, customCourseHex, encodeCourseColor, font, normalizeHexColor, radius, spacing, type CourseSwatch, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAcademicSnapshot } from '@/providers/AcademicProvider';
import { WEEKDAY_LABELS, weeksText } from '@/services/academic';
import {
  cancelFutureCourseSessions,
  cancelSingleCourseSession,
  deleteCourseWithUndo,
  formatWeeksInputText,
  normalizeWeeksList,
  parseWeeksInputText,
  rescheduleCourse,
  saveCourseEdit,
  undoAllScheduleChanges,
  undoScheduleChange,
  type CourseFormDraft,
  type RescheduleParams,
} from '@/services/scheduleEdit';
import { hapticSuccess, hapticTap, hapticTick, hapticWarning } from '@/services/haptics';
import { FLOATING_TAB_CLEARANCE } from './BouncyTabBar';
import { Icon } from './Icon';
import { SpringModal, SpringPressable, useOverlayPortal } from './Motion';

const SHORT_DAYS = ['一', '二', '三', '四', '五', '六', '日'] as const;

export interface CourseEditorSeed {
  course?: Course | null;
  defaultDay?: number;
  defaultStartSection?: number;
  defaultEndSection?: number;
  defaultWeek?: number;
}

export interface ConfirmDialogSpec {
  title: string;
  message: string;
  detail?: string;
  tone?: 'primary' | 'warn' | 'danger';
  confirmLabel: string;
  cancelLabel?: string;
}

/**
 * 统一二次确认弹窗（用于取消当天这节课、取消以后安排、调课确认、删除课程、全部撤销还原）：
 * 取消与确认按钮间距充裕且色彩语义明确，杜绝误触导致课表变更。
 */
export function ScheduleConfirmModal({
  visible,
  spec,
  busy = false,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  spec: ConfirmDialogSpec | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);

  if (!spec) return null;
  const tone = spec.tone ?? 'warn';
  const toneColor =
    tone === 'danger' ? colors.danger : tone === 'primary' ? colors.primary : colors.warn;
  const toneSoft =
    tone === 'danger' ? colors.dangerSoft : tone === 'primary' ? colors.primarySoft : colors.warnSoft;
  const iconName = tone === 'danger' ? 'trash' : tone === 'primary' ? 'swap' : 'alert';

  return (
    <SpringModal visible={visible} onClose={busy ? () => {} : onCancel} cardStyle={styles.confirmCard}>
      <View style={styles.confirmHead}>
        <View style={[styles.confirmIconWrap, { backgroundColor: toneSoft }]}>
          <Icon name={iconName} size={20} color={toneColor} strokeWidth={2} />
        </View>
        <Text style={styles.confirmTitle}>{spec.title}</Text>
      </View>

      <Text style={styles.confirmMessage}>{spec.message}</Text>

      {!!spec.detail && (
        <View style={styles.confirmDetailBox}>
          <Text style={styles.confirmDetailText}>{spec.detail}</Text>
        </View>
      )}

      <View style={styles.confirmActions}>
        <Pressable
          disabled={busy}
          onPress={() => {
            hapticTap();
            onCancel();
          }}
          style={[styles.confirmCancelBtn, busy && { opacity: 0.5 }]}
        >
          <Text style={styles.confirmCancelText}>{spec.cancelLabel || '再想想'}</Text>
        </Pressable>
        <Pressable
          disabled={busy}
          onPress={() => {
            hapticTap();
            onConfirm();
          }}
          style={[styles.confirmOkBtn, { backgroundColor: toneColor }, busy && { opacity: 0.55 }]}
        >
          <Text style={styles.confirmOkText}>{busy ? '处理中…' : spec.confirmLabel}</Text>
        </Pressable>
      </View>
    </SpringModal>
  );
}

/**
 * 课程管理与调整动作菜单（通过长按课程卡片或课表页「管理」入口打开，绝不混入单点课程详情）：
 *  - 编辑课程 / 调课 与 停课操作明确分区留白，所有停课动作均必须经过二次确认弹窗。
 */
export function CourseActionSheet({
  visible,
  courses,
  contextWeek,
  onClose,
  onEdit,
  onReschedule,
  onRequestCancelOnce,
  onRequestCancelFuture,
}: {
  visible: boolean;
  courses: Course[];
  contextWeek: number;
  onClose: () => void;
  onEdit: (course: Course) => void;
  onReschedule: (course: Course) => void;
  onRequestCancelOnce: (course: Course) => void;
  onRequestCancelFuture: (course: Course) => void;
}) {
  const { colors, coursePalette, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (visible) setSelectedIdx(0);
  }, [visible, courses]);

  const activeCourse = courses[selectedIdx] ?? courses[0] ?? null;
  if (!activeCourse) return null;

  const palette: CourseSwatch = courseSwatchForIndex(activeCourse.colorIndex, coursePalette);
  const hasThisWeek = activeCourse.weeks.includes(contextWeek);
  const futureCount = activeCourse.weeks.filter((w) => w >= contextWeek).length;
  const weekdayLabel = WEEKDAY_LABELS[activeCourse.day - 1] ?? '';

  return (
    <SpringModal visible={visible} onClose={onClose} cardStyle={styles.modalCardCompact}>
      <View style={styles.modalHead}>
        <View style={styles.flex1}>
          <Text style={styles.modalTitle}>课程调整与停课</Text>
          <Text style={styles.modalSub}>第 {contextWeek} 周 · 所有变更均支持二次确认与随时撤销</Text>
        </View>
        <SpringPressable onPress={onClose} scaleTo={0.86} hitSlop={8} style={styles.iconCloseBtn}>
          <Icon name="close" size={17} color={colors.muted} />
        </SpringPressable>
      </View>

      {courses.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.multiPickRow}
          style={styles.multiPickScroll}
        >
          {courses.map((c, idx) => {
            const picked = idx === selectedIdx;
            return (
              <Pressable
                key={`${c.id}-${idx}`}
                onPress={() => {
                  hapticTick();
                  setSelectedIdx(idx);
                }}
                style={[styles.choicePill, picked && styles.choicePillActive]}
              >
                <Text style={[styles.choicePillText, picked && styles.choicePillTextActive]} numberOfLines={1}>
                  {c.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <View style={[styles.actionCourseCard, { backgroundColor: palette.bg }]}>
        <View style={[styles.actionCourseBar, { backgroundColor: palette.bar }]} />
        <View style={styles.flex1}>
          <Text style={[styles.actionCourseTitle, { color: palette.fg }]} numberOfLines={2}>
            {activeCourse.name}
          </Text>
          <Text style={[styles.actionCourseMeta, { color: palette.roomFg }]} numberOfLines={1}>
            {weekdayLabel} 第 {activeCourse.startSection}–{activeCourse.endSection} 节 ·{' '}
            {activeCourse.room || '未注明地点'}
          </Text>
        </View>
      </View>

      <Text style={styles.actionSectionLabel}>编辑与调课</Text>
      <View style={styles.actionMenuGroup}>
        <Pressable
          onPress={() => {
            hapticTap();
            onEdit(activeCourse);
          }}
          style={({ pressed }) => [styles.actionMenuRow, pressed && styles.actionMenuRowPressed]}
        >
          <View style={[styles.actionMenuIcon, { backgroundColor: colors.primarySoft }]}>
            <Icon name="edit" size={17} color={colors.primary} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.actionMenuTitle}>编辑课程信息</Text>
            <Text style={styles.actionMenuDesc}>修改课程名称、教室、教师、节次、周次或配色</Text>
          </View>
          <Icon name="chevronRight" size={16} color={colors.faint} />
        </Pressable>

        <Pressable
          disabled={!hasThisWeek}
          onPress={() => {
            hapticTap();
            onReschedule(activeCourse);
          }}
          style={({ pressed }) => [
            styles.actionMenuRow,
            pressed && styles.actionMenuRowPressed,
            !hasThisWeek && styles.actionMenuRowDisabled,
          ]}
        >
          <View style={[styles.actionMenuIcon, { backgroundColor: colors.primarySoft }]}>
            <Icon name="swap" size={17} color={colors.primary} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.actionMenuTitle}>调课</Text>
            <Text style={styles.actionMenuDesc}>
              {hasThisWeek
                ? `仅调第 ${contextWeek} 周单次，或从本周起修改后续时间与教室`
                : `该课程第 ${contextWeek} 周未排课，可点击上方编辑调整周次`}
            </Text>
          </View>
          <Icon name="chevronRight" size={16} color={colors.faint} />
        </Pressable>
      </View>

      <Text style={[styles.actionSectionLabel, { marginTop: spacing.md }]}>停课操作（需二次确认）</Text>
      <View style={styles.actionMenuGroup}>
        <Pressable
          disabled={!hasThisWeek}
          onPress={() => {
            hapticWarning();
            onRequestCancelOnce(activeCourse);
          }}
          style={({ pressed }) => [
            styles.actionMenuRow,
            pressed && styles.actionMenuRowPressed,
            !hasThisWeek && styles.actionMenuRowDisabled,
          ]}
        >
          <View style={[styles.actionMenuIcon, { backgroundColor: colors.warnSoft }]}>
            <Icon name="close" size={17} color={colors.warn} />
          </View>
          <View style={styles.flex1}>
            <Text style={[styles.actionMenuTitle, { color: colors.warn }]}>取消当天这节课</Text>
            <Text style={styles.actionMenuDesc}>
              仅取消第 {contextWeek} 周这一次，不影响其他周次
            </Text>
          </View>
          <Icon name="chevronRight" size={16} color={colors.faint} />
        </Pressable>

        <Pressable
          disabled={futureCount === 0}
          onPress={() => {
            hapticWarning();
            onRequestCancelFuture(activeCourse);
          }}
          style={({ pressed }) => [
            styles.actionMenuRow,
            pressed && styles.actionMenuRowPressed,
            futureCount === 0 && styles.actionMenuRowDisabled,
          ]}
        >
          <View style={[styles.actionMenuIcon, { backgroundColor: colors.dangerSoft }]}>
            <Icon name="trash" size={17} color={colors.danger} />
          </View>
          <View style={styles.flex1}>
            <Text style={[styles.actionMenuTitle, { color: colors.danger }]}>取消以后安排</Text>
            <Text style={styles.actionMenuDesc}>
              取消第 {contextWeek} 周及之后共 {futureCount} 次安排
            </Text>
          </View>
          <Icon name="chevronRight" size={16} color={colors.faint} />
        </Pressable>
      </View>

      <Pressable
        onPress={() => {
          hapticTap();
          onClose();
        }}
        style={styles.actionCloseFooterBtn}
      >
        <Text style={styles.ghostBtnText}>取消</Text>
      </Pressable>
    </SpringModal>
  );
}

/**
 * 课表页面独立「课表管理」中心入口弹窗：
 * 集中承载新增自定义课程、调整与停课记录（可撤销），以及课程快速选择列表（点选任一门课进入编辑/调课/停课）。
 */
export function ScheduleManageModal({
  visible,
  activeWeek,
  weekCourses,
  allCourses,
  undoCount,
  onClose,
  onAddCourse,
  onOpenHistory,
  onPickCourse,
}: {
  visible: boolean;
  activeWeek: number;
  weekCourses: Course[];
  allCourses: Course[];
  undoCount: number;
  onClose: () => void;
  onAddCourse: () => void;
  onOpenHistory: () => void;
  onPickCourse: (course: Course) => void;
}) {
  const { colors, coursePalette, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const [scope, setScope] = useState<'week' | 'all'>('week');

  useEffect(() => {
    if (visible) {
      setScope(weekCourses.length > 0 ? 'week' : 'all');
    }
  }, [visible, weekCourses.length]);

  const list = scope === 'week' ? weekCourses : allCourses;

  return (
    <SpringModal visible={visible} onClose={onClose} cardStyle={styles.modalCardCompact}>
      <View style={styles.modalHead}>
        <View style={styles.flex1}>
          <Text style={styles.modalTitle}>课表管理与调课</Text>
          <Text style={styles.modalSub}>选择课程进行编辑、调课或停课（长按课表卡片也可快速进入）</Text>
        </View>
        <SpringPressable onPress={onClose} scaleTo={0.86} hitSlop={8} style={styles.iconCloseBtn}>
          <Icon name="close" size={17} color={colors.muted} />
        </SpringPressable>
      </View>

      <View style={styles.manageTopRow}>
        <Pressable
          onPress={() => {
            hapticTap();
            onAddCourse();
          }}
          style={({ pressed }) => [styles.manageQuickCard, pressed && styles.actionMenuRowPressed]}
        >
          <View style={[styles.actionMenuIcon, { backgroundColor: colors.primarySoft }]}>
            <Icon name="plus" size={17} color={colors.primary} strokeWidth={2.2} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.manageQuickTitle}>添加课程</Text>
            <Text style={styles.manageQuickSub}>自定义课程/自习</Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => {
            hapticTap();
            onOpenHistory();
          }}
          style={({ pressed }) => [styles.manageQuickCard, pressed && styles.actionMenuRowPressed]}
        >
          <View style={[styles.actionMenuIcon, { backgroundColor: undoCount > 0 ? colors.warnSoft : colors.surface }]}>
            <Icon name="undo" size={16} color={undoCount > 0 ? colors.warn : colors.muted} strokeWidth={2.1} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.manageQuickTitle}>调整记录</Text>
            <Text style={styles.manageQuickSub}>{undoCount > 0 ? `可撤销 ${undoCount} 条` : '暂无变更'}</Text>
          </View>
        </Pressable>
      </View>

      <View style={styles.manageScopeRow}>
        <Pressable
          onPress={() => {
            hapticTick();
            setScope('week');
          }}
          style={[styles.choicePill, styles.flex1, scope === 'week' && styles.choicePillActive]}
        >
          <Text style={[styles.choicePillText, scope === 'week' && styles.choicePillTextActive]}>
            第 {activeWeek} 周（{weekCourses.length}）
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            hapticTick();
            setScope('all');
          }}
          style={[styles.choicePill, styles.flex1, scope === 'all' && styles.choicePillActive]}
        >
          <Text style={[styles.choicePillText, scope === 'all' && styles.choicePillTextActive]}>
            本学期全部（{allCourses.length}）
          </Text>
        </Pressable>
      </View>

      {list.length === 0 ? (
        <View style={styles.emptyLogBox}>
          <Text style={styles.emptyLogText}>
            {scope === 'week' ? `第 ${activeWeek} 周暂无排课，可切换「本学期全部」或添加课程` : '本学期暂无课程'}
          </Text>
        </View>
      ) : (
        <ScrollView style={styles.manageCourseScroll} contentContainerStyle={styles.manageCourseList} showsVerticalScrollIndicator={false}>
          {list.map((c) => {
            const palette: CourseSwatch = courseSwatchForIndex(c.colorIndex, coursePalette);
            const cleanRoom = (c.room || '').trim().replace(/^@+/, '');
            return (
              <Pressable
                key={c.id}
                onPress={() => {
                  hapticTap();
                  onPickCourse(c);
                }}
                style={({ pressed }) => [styles.manageCourseItem, pressed && styles.actionMenuRowPressed]}
              >
                <View style={[styles.manageColorBar, { backgroundColor: palette.bar }]} />
                <View style={styles.flex1}>
                  <View style={styles.manageCourseTop}>
                    <Text style={styles.manageCourseName} numberOfLines={1}>
                      {c.name}
                    </Text>
                    {c.isCustom && (
                      <View style={[styles.logTag, { backgroundColor: colors.primarySoft }]}>
                        <Text style={[styles.logTagText, { color: colors.primary }]}>自定义</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.manageCourseMeta} numberOfLines={1}>
                    {WEEKDAY_LABELS[c.day - 1] ?? ''} 第 {c.startSection}–{c.endSection} 节
                    {cleanRoom ? ` · ${cleanRoom}` : ''}
                    {scope === 'all' ? ` · ${weeksText(c.weeks)}` : ''}
                  </Text>
                </View>
                <Text style={styles.manageCourseHint}>调整</Text>
                <Icon name="chevronRight" size={15} color={colors.faint} />
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <Pressable onPress={onClose} style={styles.actionCloseFooterBtn}>
        <Text style={styles.ghostBtnText}>关闭</Text>
      </Pressable>
    </SpringModal>
  );
}

/**
 * 课程自定义新建 / 编辑弹窗（对齐原项目 JUWPHub `CourseEditSheet`）：
 *  - 支持课程名、地点、教师、类型（理论 / 实验）、星期、起止节次、16 色莫兰迪色板选择；
 *  - 周次同时支持快捷预设（1-16周 / 单周 / 双周 / 仅本周）、5 列可视化周次点选网格与文本输入；
 *  - 编辑既有课程时支持「删除整门课」（需二次确认，且同样进可撤销记录，可一键还原）。
 */
export function CourseEditorModal({
  visible,
  seed,
  totalWeeks = 20,
  sectionCount = 12,
  onClose,
  onSave,
  onDeleteCourse,
}: {
  visible: boolean;
  seed: CourseEditorSeed | null;
  totalWeeks?: number;
  sectionCount?: number;
  onClose: () => void;
  onSave: (draft: CourseFormDraft) => Promise<void>;
  onDeleteCourse?: (course: Course) => Promise<void>;
}) {
  const { colors, coursePalette, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const maxWeek = Math.max(20, totalWeeks);
  const maxSec = Math.max(12, sectionCount);

  const editingCourse = seed?.course ?? null;
  const [name, setName] = useState('');
  const [room, setRoom] = useState('');
  const [teacher, setTeacher] = useState('');
  const [kind, setKind] = useState<CourseKind>('theory');
  const [day, setDay] = useState(1);
  const [startSection, setStartSection] = useState(1);
  const [endSection, setEndSection] = useState(2);
  const [weeks, setWeeks] = useState<number[]>([]);
  const [weeksInput, setWeeksInput] = useState('1-16');
  const [colorIndex, setColorIndex] = useState<number>(0);
  const [customHex, setCustomHex] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    if (!visible || !seed) return;
    const c = seed.course;
    if (c) {
      setName(c.name);
      setRoom(c.room);
      setTeacher(c.teacher);
      setKind(c.kind);
      setDay(c.day);
      setStartSection(c.startSection);
      setEndSection(Math.max(c.startSection, c.endSection));
      const norm = normalizeWeeksList(c.weeks, maxWeek);
      setWeeks(norm);
      setWeeksInput(formatWeeksInputText(norm));
      setColorIndex(c.colorIndex);
      setCustomHex(customCourseHex(c.colorIndex) ?? '');
    } else {
      const defStart = Math.min(maxSec, Math.max(1, seed.defaultStartSection ?? 1));
      const defEnd = Math.min(maxSec, Math.max(defStart, seed.defaultEndSection ?? Math.min(maxSec, defStart + 1)));
      const defWeeks = Array.from({ length: Math.min(16, maxWeek) }, (_, i) => i + 1);
      setName('');
      setRoom('');
      setTeacher('');
      setKind('theory');
      setDay(Math.min(7, Math.max(1, seed.defaultDay ?? 1)));
      setStartSection(defStart);
      setEndSection(defEnd);
      setWeeks(defWeeks);
      setWeeksInput(formatWeeksInputText(defWeeks));
      setColorIndex(Math.floor(Math.random() * coursePalette.length));
      setCustomHex('');
    }
    setError(null);
    setSaving(false);
    setConfirmDeleteOpen(false);
  }, [visible, seed, maxWeek, maxSec, coursePalette.length]);

  const applyWeeks = (next: number[]) => {
    const norm = normalizeWeeksList(next, maxWeek);
    setWeeks(norm);
    setWeeksInput(formatWeeksInputText(norm));
    if (error) setError(null);
  };

  const toggleSingleWeek = (w: number) => {
    hapticTick();
    if (weeks.includes(w)) {
      applyWeeks(weeks.filter((x) => x !== w));
    } else {
      applyWeeks([...weeks, w]);
    }
  };

  const handleWeeksTextChange = (txt: string) => {
    setWeeksInput(txt);
    setWeeks(parseWeeksInputText(txt, maxWeek));
    if (error) setError(null);
  };

  const handleSubmit = async () => {
    if (saving) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setError('请填写课程名称');
      return;
    }
    const finalWeeks = weeks.length > 0 ? weeks : parseWeeksInputText(weeksInput, maxWeek);
    if (finalWeeks.length === 0) {
      setError('请至少选择 1 个上课周次（如 1-16）');
      return;
    }
    const normalizedCustom = normalizeHexColor(customHex);
    if (customHex.trim() && !normalizedCustom) {
      setError('请输入有效的 HEX 颜色，例如 #A7C7E7');
      return;
    }
    const finalColorIndex = normalizedCustom ? encodeCourseColor(normalizedCustom) ?? colorIndex : colorIndex;
    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: editingCourse?.id,
        name: cleanName,
        room: room.trim(),
        teacher: teacher.trim(),
        day,
        startSection,
        endSection: Math.max(startSection, endSection),
        weeks: finalWeeks,
        kind,
        colorIndex: finalColorIndex,
      });
      hapticSuccess();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存课程失败');
    } finally {
      setSaving(false);
    }
  };

  const executeDelete = async () => {
    if (!editingCourse || !onDeleteCourse || saving) return;
    setSaving(true);
    try {
      await onDeleteCourse(editingCourse);
      hapticSuccess();
      setConfirmDeleteOpen(false);
      onClose();
    } catch (e) {
      setConfirmDeleteOpen(false);
      setError(e instanceof Error ? e.message : '删除课程失败');
    } finally {
      setSaving(false);
    }
  };

  const allSections = useMemo(() => Array.from({ length: maxSec }, (_, i) => i + 1), [maxSec]);
  const weekGridRows = useMemo(() => {
    const rows: number[][] = [];
    for (let w = 1; w <= maxWeek; w += 5) {
      const chunk: number[] = [];
      for (let k = w; k < w + 5 && k <= maxWeek; k += 1) chunk.push(k);
      rows.push(chunk);
    }
    return rows;
  }, [maxWeek]);

  const activeWeekNum = seed?.defaultWeek ?? 1;

  const deleteConfirmSpec = useMemo<ConfirmDialogSpec | null>(() => {
    if (!editingCourse) return null;
    return {
      title: '确认删除该课程？',
      message: `将从当前学期课表中移除「${editingCourse.name}」，操作后随时可在调整记录中撤销还原。`,
      detail: `${WEEKDAY_LABELS[editingCourse.day - 1] ?? ''} 第 ${editingCourse.startSection}–${editingCourse.endSection} 节 · ${weeksText(editingCourse.weeks)}`,
      tone: 'danger',
      confirmLabel: '确认删除',
      cancelLabel: '再想想',
    };
  }, [editingCourse]);

  return (
    <>
      <SpringModal visible={visible} onClose={onClose} cardStyle={styles.modalCardCompact}>
        <View style={styles.modalHead}>
          <Text style={styles.modalTitle}>{editingCourse ? '编辑课程' : '添加自定义课程'}</Text>
          <SpringPressable onPress={onClose} scaleTo={0.86} hitSlop={8} style={styles.iconCloseBtn}>
            <Icon name="close" size={17} color={colors.muted} />
          </SpringPressable>
        </View>

        <ScrollView
          style={styles.formScroll}
          contentContainerStyle={styles.formContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>课程名称 *</Text>
            <TextInput
              value={name}
              onChangeText={(v) => {
                setName(v);
                if (error) setError(null);
              }}
              placeholder="例如：半导体物理及固体物理 / 考研自习"
              placeholderTextColor={colors.faint}
              style={styles.input}
            />
          </View>

          <View style={styles.twoColRow}>
            <View style={[styles.fieldGroup, styles.flex1]}>
              <Text style={styles.fieldLabel}>上课地点</Text>
              <TextInput
                value={room}
                onChangeText={setRoom}
                placeholder="如 乐知楼E105"
                placeholderTextColor={colors.faint}
                style={styles.input}
              />
            </View>
            <View style={[styles.fieldGroup, styles.flex1]}>
              <Text style={styles.fieldLabel}>授课教师</Text>
              <TextInput
                value={teacher}
                onChangeText={setTeacher}
                placeholder="选填"
                placeholderTextColor={colors.faint}
                style={styles.input}
              />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>课程类型</Text>
            <View style={styles.pillRow}>
              {(
                [
                  ['theory', '理论 / 自定义'],
                  ['lab', '实验课'],
                ] as const
              ).map(([k, label]) => {
                const active = kind === k;
                return (
                  <Pressable
                    key={k}
                    onPress={() => {
                      hapticTick();
                      setKind(k);
                    }}
                    style={[styles.choicePill, active && styles.choicePillActive]}
                  >
                    <Text style={[styles.choicePillText, active && styles.choicePillTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>星期</Text>
            <View style={styles.dayChipRow}>
              {SHORT_DAYS.map((dLabel, idx) => {
                const d = idx + 1;
                const active = day === d;
                return (
                  <Pressable
                    key={d}
                    onPress={() => {
                      hapticTick();
                      setDay(d);
                    }}
                    style={[styles.dayChip, active && styles.dayChipActive]}
                  >
                    <Text style={[styles.dayChipText, active && styles.dayChipTextActive]}>{dLabel}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              上课节次（当前：第 {startSection}–{endSection} 节）
            </Text>
            <Text style={styles.subHint}>起始节</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.secScroll}>
              {allSections.map((sec) => {
                const active = startSection === sec;
                return (
                  <Pressable
                    key={`st-${sec}`}
                    onPress={() => {
                      hapticTick();
                      const span = Math.max(0, endSection - startSection);
                      setStartSection(sec);
                      setEndSection(Math.min(maxSec, Math.max(sec, sec + span)));
                    }}
                    style={[styles.secChip, active && styles.secChipActive]}
                  >
                    <Text style={[styles.secChipText, active && styles.secChipTextActive]}>{sec}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Text style={styles.subHint}>结束节</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.secScroll}>
              {allSections
                .filter((sec) => sec >= startSection)
                .map((sec) => {
                  const active = endSection === sec;
                  return (
                    <Pressable
                      key={`en-${sec}`}
                      onPress={() => {
                        hapticTick();
                        setEndSection(sec);
                      }}
                      style={[styles.secChip, active && styles.secChipActive]}
                    >
                      <Text style={[styles.secChipText, active && styles.secChipTextActive]}>{sec}</Text>
                    </Pressable>
                  );
                })}
            </ScrollView>
          </View>

          <View style={styles.fieldGroup}>
            <View style={styles.labelBetween}>
              <Text style={styles.fieldLabel}>上课周次（已选 {weeks.length} 周）</Text>
              <Text style={styles.weeksPreview} numberOfLines={1}>
                {weeksText(weeks) || '未选'}
              </Text>
            </View>
            <TextInput
              value={weeksInput}
              onChangeText={handleWeeksTextChange}
              placeholder="如 1-16 或 1,3,5-11"
              placeholderTextColor={colors.faint}
              style={styles.input}
            />
            <View style={styles.presetRow}>
              <Pressable
                onPress={() => {
                  hapticTick();
                  applyWeeks(Array.from({ length: Math.min(16, maxWeek) }, (_, i) => i + 1));
                }}
                style={styles.presetBtn}
              >
                <Text style={styles.presetBtnText}>1-16周</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticTick();
                  applyWeeks(
                    Array.from({ length: Math.min(16, maxWeek) }, (_, i) => i + 1).filter((w) => w % 2 === 1),
                  );
                }}
                style={styles.presetBtn}
              >
                <Text style={styles.presetBtnText}>单周</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticTick();
                  applyWeeks(
                    Array.from({ length: Math.min(16, maxWeek) }, (_, i) => i + 1).filter((w) => w % 2 === 0),
                  );
                }}
                style={styles.presetBtn}
              >
                <Text style={styles.presetBtnText}>双周</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticTick();
                  applyWeeks([activeWeekNum]);
                }}
                style={styles.presetBtn}
              >
                <Text style={styles.presetBtnText}>仅第{activeWeekNum}周</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticTick();
                  applyWeeks([]);
                }}
                style={styles.presetBtn}
              >
                <Text style={styles.presetBtnText}>清空</Text>
              </Pressable>
            </View>

            <View style={styles.weekGrid}>
              {weekGridRows.map((row, rIdx) => (
                <View key={`wr-${rIdx}`} style={styles.weekGridRow}>
                  {row.map((w) => {
                    const active = weeks.includes(w);
                    return (
                      <Pressable
                        key={w}
                        onPress={() => toggleSingleWeek(w)}
                        style={[styles.weekCell, active && styles.weekCellActive]}
                      >
                        <Text style={[styles.weekCellText, active && styles.weekCellTextActive]}>{w}</Text>
                      </Pressable>
                    );
                  })}
                  {row.length < 5 &&
                    Array.from({ length: 5 - row.length }, (_, k) => <View key={`sp-${k}`} style={styles.flex1} />)}
                </View>
              ))}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>卡片莫兰迪配色</Text>
            <View style={styles.swatchWrap}>
              {coursePalette.map((sw: CourseSwatch, idx: number) => {
                const active = colorIndex === idx;
                return (
                  <Pressable
                    key={`sw-${idx}`}
                    onPress={() => {
                      hapticTick();
                      setColorIndex(idx);
                      setCustomHex('');
                    }}
                    style={[
                      styles.swatchDot,
                      { backgroundColor: sw.bg, borderColor: active ? sw.bar : colors.line },
                      active && styles.swatchDotActive,
                    ]}
                  >
                    <View style={[styles.swatchCore, { backgroundColor: sw.bar }]} />
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.customColorRow}>
              <TextInput
                value={customHex}
                onChangeText={(value) => {
                  setCustomHex(value.toUpperCase());
                  const normalized = normalizeHexColor(value);
                  if (normalized) {
                    const encoded = encodeCourseColor(normalized);
                    if (encoded != null) setColorIndex(encoded);
                  }
                  if (error) setError(null);
                }}
                placeholder="自定义 HEX 颜色，如 #A7C7E7"
                placeholderTextColor={colors.faint}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={7}
                style={[styles.input, styles.colorInput]}
                accessibilityLabel="自定义颜色"
              />
              <View
                style={[
                  styles.customColorPreview,
                  { backgroundColor: courseSwatchForIndex(colorIndex, coursePalette).bg },
                ]}
              />
            </View>
            <Text style={styles.colorHint}>支持 3 位或 6 位 HEX 颜色</Text>
          </View>
        </ScrollView>

        {!!error && <Text style={styles.errorText}>{error}</Text>}

        <View style={styles.footerRow}>
          {editingCourse && onDeleteCourse && (
            <Pressable
              disabled={saving}
              onPress={() => {
                hapticWarning();
                setConfirmDeleteOpen(true);
              }}
              style={styles.dangerBtn}
            >
              <Icon name="trash" size={15} color={colors.danger} />
              <Text style={styles.dangerBtnText}>删除课程</Text>
            </Pressable>
          )}
          <Pressable
            disabled={saving}
            onPress={() => void handleSubmit()}
            style={[styles.saveBtn, styles.flex1, saving && { opacity: 0.5 }]}
          >
            <Text style={styles.saveBtnText}>{saving ? '保存中…' : '保存课程'}</Text>
          </Pressable>
        </View>
      </SpringModal>

      <ScheduleConfirmModal
        visible={confirmDeleteOpen}
        spec={deleteConfirmSpec}
        busy={saving}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void executeDelete()}
      />
    </>
  );
}

/**
 * 调课弹窗（对齐原项目 JUWPHub §4.11 调课体验，新增提交前二次确认对比核对）：
 *  - 支持「仅调整第 X 周这一次」（临时换周 / 换星期 / 换节次 / 换教室）
 *  - 以及「调整第 X 周及以后所有安排」（长期改教室或改时间段）；
 *  - 执行前弹出清晰的原安排 → 新安排二次确认，确认后写入可撤销记录。
 */
export function CourseRescheduleModal({
  visible,
  course,
  sourceWeek,
  totalWeeks = 20,
  sectionCount = 12,
  onClose,
  onReschedule,
}: {
  visible: boolean;
  course: Course | null;
  sourceWeek: number;
  totalWeeks?: number;
  sectionCount?: number;
  onClose: () => void;
  onReschedule: (params: RescheduleParams) => Promise<void>;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const maxWeek = Math.max(20, totalWeeks);
  const maxSec = Math.max(12, sectionCount);

  const [scope, setScope] = useState<'once' | 'from_here'>('once');
  const [toWeek, setToWeek] = useState(sourceWeek);
  const [toDay, setToDay] = useState(1);
  const [toStartSection, setToStartSection] = useState(1);
  const [toEndSection, setToEndSection] = useState(2);
  const [toRoom, setToRoom] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (!visible || !course) return;
    setScope('once');
    setToWeek(sourceWeek);
    setToDay(course.day);
    setToStartSection(course.startSection);
    setToEndSection(Math.max(course.startSection, course.endSection));
    setToRoom(course.room);
    setError(null);
    setSaving(false);
    setConfirmOpen(false);
  }, [visible, course, sourceWeek]);

  if (!course) return null;

  const allSections = Array.from({ length: maxSec }, (_, i) => i + 1);
  const futureCount = course.weeks.filter((w) => w >= sourceWeek).length;
  const safeEnd = Math.max(toStartSection, toEndSection);
  const trimmedRoom = toRoom.trim();
  const unchanged =
    (scope === 'once' ? toWeek === sourceWeek : true) &&
    toDay === course.day &&
    toStartSection === course.startSection &&
    safeEnd === course.endSection &&
    trimmedRoom === (course.room || '').trim();

  const requestConfirm = () => {
    if (saving) return;
    if (unchanged) {
      setError('目标周次、星期、节次与地点均未变化，请先调整后再保存');
      return;
    }
    setError(null);
    hapticTap();
    setConfirmOpen(true);
  };

  const executeReschedule = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await onReschedule({
        courseId: course.id,
        sourceWeek,
        scope,
        toWeek,
        toDay,
        toStartSection,
        toEndSection: safeEnd,
        toRoom: trimmedRoom,
        maxWeek,
        maxSection: maxSec,
      });
      hapticSuccess();
      setConfirmOpen(false);
      onClose();
    } catch (e) {
      setConfirmOpen(false);
      setError(e instanceof Error ? e.message : '调课失败');
    } finally {
      setSaving(false);
    }
  };

  const confirmSpec: ConfirmDialogSpec = {
    title: '确认执行本次调课？',
    message: `请核对「${course.name}」的调整前后安排，操作后随时可在调整记录中撤销。`,
    detail:
      `原安排：${scope === 'once' ? `第 ${sourceWeek} 周` : `第 ${sourceWeek} 周及以后（${futureCount}次）`} ` +
      `${WEEKDAY_LABELS[course.day - 1] ?? ''} 第 ${course.startSection}–${course.endSection} 节 · ${course.room || '未注明地点'}\n` +
      `调整为：${scope === 'once' ? `第 ${toWeek} 周` : `第 ${sourceWeek} 周及以后`} ` +
      `${WEEKDAY_LABELS[toDay - 1] ?? ''} 第 ${toStartSection}–${safeEnd} 节 · ${trimmedRoom || '未注明地点'}`,
    tone: 'primary',
    confirmLabel: '确认调课',
    cancelLabel: '返回修改',
  };

  return (
    <>
      <SpringModal visible={visible} onClose={onClose} cardStyle={styles.modalCardCompact}>
        <View style={styles.modalHead}>
          <View style={styles.flex1}>
            <Text style={styles.modalTitle} numberOfLines={1}>
              调课 · {course.name}
            </Text>
            <Text style={styles.modalSub}>
              原安排：第 {sourceWeek} 周 {WEEKDAY_LABELS[course.day - 1]} 第 {course.startSection}–{course.endSection} 节
            </Text>
          </View>
          <SpringPressable onPress={onClose} scaleTo={0.86} hitSlop={8} style={styles.iconCloseBtn}>
            <Icon name="close" size={17} color={colors.muted} />
          </SpringPressable>
        </View>

        <ScrollView
          style={styles.formScroll}
          contentContainerStyle={styles.formContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>调课范围</Text>
            <View style={styles.pillRow}>
              <Pressable
                onPress={() => {
                  hapticTick();
                  setScope('once');
                }}
                style={[styles.choicePill, styles.flex1, scope === 'once' && styles.choicePillActive]}
              >
                <Text style={[styles.choicePillText, scope === 'once' && styles.choicePillTextActive]}>
                  仅第 {sourceWeek} 周这一次
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticTick();
                  setScope('from_here');
                }}
                style={[styles.choicePill, styles.flex1, scope === 'from_here' && styles.choicePillActive]}
              >
                <Text style={[styles.choicePillText, scope === 'from_here' && styles.choicePillTextActive]}>
                  第 {sourceWeek} 周及以后（{futureCount} 次）
                </Text>
              </Pressable>
            </View>
          </View>

          {scope === 'once' && (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>调整到哪一周</Text>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => {
                    hapticTick();
                    setToWeek((w) => Math.max(1, w - 1));
                  }}
                  style={styles.stepBtn}
                >
                  <Icon name="chevronLeft" size={18} color={colors.ink} />
                </Pressable>
                <Text style={styles.stepValue}>第 {toWeek} 周</Text>
                <Pressable
                  onPress={() => {
                    hapticTick();
                    setToWeek((w) => Math.min(maxWeek, w + 1));
                  }}
                  style={styles.stepBtn}
                >
                  <Icon name="chevronRight" size={18} color={colors.ink} />
                </Pressable>
              </View>
            </View>
          )}

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>调整到星期</Text>
            <View style={styles.dayChipRow}>
              {SHORT_DAYS.map((dLabel, idx) => {
                const d = idx + 1;
                const active = toDay === d;
                return (
                  <Pressable
                    key={d}
                    onPress={() => {
                      hapticTick();
                      setToDay(d);
                      if (error) setError(null);
                    }}
                    style={[styles.dayChip, active && styles.dayChipActive]}
                  >
                    <Text style={[styles.dayChipText, active && styles.dayChipTextActive]}>{dLabel}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              调整到节次（第 {toStartSection}–{toEndSection} 节）
            </Text>
            <Text style={styles.subHint}>起始节</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.secScroll}>
              {allSections.map((sec) => {
                const active = toStartSection === sec;
                return (
                  <Pressable
                    key={`rst-${sec}`}
                    onPress={() => {
                      hapticTick();
                      const span = Math.max(0, toEndSection - toStartSection);
                      setToStartSection(sec);
                      setToEndSection(Math.min(maxSec, Math.max(sec, sec + span)));
                      if (error) setError(null);
                    }}
                    style={[styles.secChip, active && styles.secChipActive]}
                  >
                    <Text style={[styles.secChipText, active && styles.secChipTextActive]}>{sec}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Text style={styles.subHint}>结束节</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.secScroll}>
              {allSections
                .filter((sec) => sec >= toStartSection)
                .map((sec) => {
                  const active = toEndSection === sec;
                  return (
                    <Pressable
                      key={`ren-${sec}`}
                      onPress={() => {
                        hapticTick();
                        setToEndSection(sec);
                        if (error) setError(null);
                      }}
                      style={[styles.secChip, active && styles.secChipActive]}
                    >
                      <Text style={[styles.secChipText, active && styles.secChipTextActive]}>{sec}</Text>
                    </Pressable>
                  );
                })}
            </ScrollView>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>上课地点（可改临时教室）</Text>
            <TextInput
              value={toRoom}
              onChangeText={(v) => {
                setToRoom(v);
                if (error) setError(null);
              }}
              placeholder="填写新教室地点"
              placeholderTextColor={colors.faint}
              style={styles.input}
            />
          </View>
        </ScrollView>

        {!!error && <Text style={styles.errorText}>{error}</Text>}

        <View style={styles.footerRow}>
          <Pressable onPress={onClose} style={styles.ghostBtn}>
            <Text style={styles.ghostBtnText}>取消</Text>
          </Pressable>
          <Pressable
            disabled={saving}
            onPress={requestConfirm}
            style={[styles.saveBtn, styles.flex1, saving && { opacity: 0.5 }]}
          >
            <Text style={styles.saveBtnText}>{saving ? '正在调课…' : '下一步：确认调课'}</Text>
          </Pressable>
        </View>
      </SpringModal>

      <ScheduleConfirmModal
        visible={confirmOpen}
        spec={confirmSpec}
        busy={saving}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void executeReschedule()}
      />
    </>
  );
}

function kindBadgeOf(kind: ScheduleChangeKind, colors: ThemeColors): { label: string; bg: string; fg: string } {
  switch (kind) {
    case 'cancel_once':
      return { label: '单次停课', bg: colors.warnSoft, fg: colors.warn };
    case 'cancel_future':
      return { label: '后续停课', bg: colors.dangerSoft, fg: colors.danger };
    case 'reschedule':
      return { label: '调课', bg: colors.primarySoft, fg: colors.primary };
    case 'add_course':
      return { label: '新增课程', bg: colors.tealSoft, fg: colors.teal };
    case 'edit_course':
      return { label: '编辑课程', bg: colors.primarySoft, fg: colors.primary };
    case 'delete_course':
      return { label: '删除课程', bg: colors.dangerSoft, fg: colors.danger };
    default:
      return { label: '变更', bg: colors.surfaceAlt, fg: colors.muted };
  }
}

function formatRecordTime(ts: number): string {
  const d = new Date(ts);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${m}月${day}日 ${hh}:${mm}`;
}

/**
 * 调课与停课变更历史弹窗（单条秒撤，全部撤销还原带二次确认）。
 */
export function ScheduleUndoHistoryModal({
  visible,
  records,
  onClose,
  onUndoOne,
  onUndoAll,
}: {
  visible: boolean;
  records: ScheduleChangeRecord[];
  onClose: () => void;
  onUndoOne: (id: string) => Promise<void>;
  onUndoAll: () => Promise<void>;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmUndoAllOpen, setConfirmUndoAllOpen] = useState(false);

  const handleOne = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await onUndoOne(id);
      hapticSuccess();
    } finally {
      setBusyId(null);
    }
  };

  const executeAll = async () => {
    if (busyId) return;
    setBusyId('__ALL__');
    try {
      await onUndoAll();
      hapticSuccess();
      setConfirmUndoAllOpen(false);
      onClose();
    } finally {
      setBusyId(null);
    }
  };

  const undoAllSpec = useMemo<ConfirmDialogSpec>(
    () => ({
      title: '确认恢复全部课表调整？',
      message: `将按时间倒序撤销全部 ${records.length} 条调课、停课与编辑记录，课表恢复至调整前状态。`,
      tone: 'danger',
      confirmLabel: '确认全部恢复',
      cancelLabel: '取消',
    }),
    [records.length],
  );

  return (
    <>
      <SpringModal visible={visible} onClose={onClose} cardStyle={styles.modalCardCompact}>
        <View style={styles.modalHead}>
          <View style={styles.flex1}>
            <Text style={styles.modalTitle}>课表调整记录（可撤销）</Text>
            <Text style={styles.modalSub}>所有调课、单次停课、后续停课与编辑均可随时无损还原</Text>
          </View>
          <SpringPressable onPress={onClose} scaleTo={0.86} hitSlop={8} style={styles.iconCloseBtn}>
            <Icon name="close" size={17} color={colors.muted} />
          </SpringPressable>
        </View>

        {records.length === 0 ? (
          <View style={styles.emptyLogBox}>
            <Text style={styles.emptyLogText}>当前学期暂无调课或停课变更记录</Text>
          </View>
        ) : (
          <ScrollView style={styles.logScroll} contentContainerStyle={styles.logList} showsVerticalScrollIndicator={false}>
            {records.map((rec) => {
              const badge = kindBadgeOf(rec.kind, colors);
              const loading = busyId === rec.id;
              return (
                <View key={rec.id} style={styles.logItem}>
                  <View style={styles.flex1}>
                    <View style={styles.logTopRow}>
                      <View style={[styles.logTag, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.logTagText, { color: badge.fg }]}>{badge.label}</Text>
                      </View>
                      <Text style={styles.logTime}>{formatRecordTime(rec.createdAt)}</Text>
                    </View>
                    <Text style={styles.logTitle} numberOfLines={2}>
                      {rec.title}
                    </Text>
                    {!!rec.detail && (
                      <Text style={styles.logDetail} numberOfLines={2}>
                        {rec.detail}
                      </Text>
                    )}
                  </View>
                  <Pressable
                    disabled={!!busyId}
                    onPress={() => void handleOne(rec.id)}
                    style={[styles.undoPillBtn, loading && { opacity: 0.5 }]}
                  >
                    <Icon name="undo" size={13} color={colors.primary} strokeWidth={2.2} />
                    <Text style={styles.undoPillText}>{loading ? '还原…' : '撤销'}</Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        )}

        <View style={styles.footerRow}>
          {records.length >= 2 && (
            <Pressable
              disabled={!!busyId}
              onPress={() => {
                hapticWarning();
                setConfirmUndoAllOpen(true);
              }}
              style={styles.dangerBtn}
            >
              <Icon name="undo" size={15} color={colors.danger} />
              <Text style={styles.dangerBtnText}>全部撤销还原</Text>
            </Pressable>
          )}
          <Pressable onPress={onClose} style={[styles.saveBtn, styles.flex1]}>
            <Text style={styles.saveBtnText}>完成</Text>
          </Pressable>
        </View>
      </SpringModal>

      <ScheduleConfirmModal
        visible={confirmUndoAllOpen}
        spec={undoAllSpec}
        busy={busyId === '__ALL__'}
        onCancel={() => setConfirmUndoAllOpen(false)}
        onConfirm={() => void executeAll()}
      />
    </>
  );
}

/**
 * 即时可撤销悬浮提示横幅（挂载到同窗口 OverlayPortal，悬浮在底部导航栏上方，支持一键秒撤）。
 */
export function ScheduleUndoToast({
  record,
  onUndo,
  onDismiss,
}: {
  record: ScheduleChangeRecord | null;
  onUndo: (record: ScheduleChangeRecord) => Promise<void>;
  onDismiss: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  const portal = useOverlayPortal();
  const portalIdRef = useRef(`sched-undo-toast-${Math.random().toString(36).slice(2, 7)}`);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setBusy(false);
    if (!record) return undefined;
    const timer = setTimeout(() => {
      onDismiss();
    }, 6500);
    return () => clearTimeout(timer);
  }, [record, onDismiss]);

  const toastNode = useMemo(
    () =>
      record ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.toastHost,
            { bottom: Math.max(insets.bottom, 10) + FLOATING_TAB_CLEARANCE - 8 },
          ]}
        >
          <View style={styles.toastCard} collapsable={false}>
            <View style={styles.flex1}>
              <Text style={styles.toastTitle} numberOfLines={1}>
                {record.title}
              </Text>
              {!!record.detail && (
                <Text style={styles.toastSub} numberOfLines={1}>
                  {record.detail}
                </Text>
              )}
            </View>
            <Pressable
              collapsable={false}
              disabled={busy}
              onPress={async () => {
                if (busy) return;
                setBusy(true);
                hapticTap();
                await onUndo(record);
                hapticSuccess();
                onDismiss();
              }}
              style={styles.toastUndoBtn}
            >
              <Icon name="undo" size={14} color="#FFFFFF" strokeWidth={2.2} />
              <Text style={styles.toastUndoText}>{busy ? '还原中' : '撤销'}</Text>
            </Pressable>
            <Pressable collapsable={false} hitSlop={8} onPress={onDismiss} style={styles.toastCloseBtn}>
              <Icon name="close" size={15} color="rgba(255,255,255,0.72)" />
            </Pressable>
          </View>
        </View>
      ) : null,
    [busy, insets.bottom, onDismiss, onUndo, record, styles],
  );

  useLayoutEffect(() => {
    if (!portal) return;
    const id = portalIdRef.current;
    if (toastNode) {
      portal.upsert(id, toastNode);
    } else {
      portal.remove(id);
    }
  }, [portal, toastNode]);

  useLayoutEffect(() => {
    if (!portal) return undefined;
    const id = portalIdRef.current;
    return () => portal.remove(id);
  }, [portal]);

  if (portal) return null;
  return toastNode;
}

export interface CourseActionManagerHandle {
  openActions: (courses: Course[], contextWeek?: number) => void;
  openEditor: (seed: CourseEditorSeed) => void;
  openManageCenter: () => void;
  openHistory: () => void;
}

interface PendingCancelAction {
  kind: 'cancel_once' | 'cancel_future';
  course: Course;
  week: number;
}

/**
 * 统一懒加载课程管理宿主（空载时返回 null，零渲染开销）：
 * 协调「课表管理中心」「长按课程调整菜单」「二次确认弹窗」「编辑」「调课」「历史撤销」与「即时撤销条」。
 */
export const CourseActionManager = forwardRef<
  CourseActionManagerHandle,
  {
    activeWeek?: number;
    sectionCount?: number;
    weekCourses?: Course[];
    allCourses?: Course[];
    changeRecords?: ScheduleChangeRecord[];
    onMutated?: () => Promise<void> | void;
  }
>(function CourseActionManager(
  {
    activeWeek = 1,
    sectionCount = 12,
    weekCourses = [],
    allCourses = [],
    changeRecords = [],
    onMutated,
  },
  ref,
) {
  const academic = useAcademicSnapshot();
  const totalWeeks = academic.totalWeeks || 20;

  const [manageOpen, setManageOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [actionState, setActionState] = useState<{ courses: Course[]; week: number } | null>(null);
  const [editorSeed, setEditorSeed] = useState<CourseEditorSeed | null>(null);
  const [rescheduleState, setRescheduleState] = useState<{ course: Course; week: number } | null>(null);
  const [pendingCancel, setPendingCancel] = useState<PendingCancelAction | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [toastRecord, setToastRecord] = useState<ScheduleChangeRecord | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      openActions: (courses: Course[], contextWeek?: number) => {
        if (!courses.length) return;
        setActionState({ courses, week: contextWeek ?? activeWeek });
      },
      openEditor: (seed: CourseEditorSeed) => {
        setEditorSeed({ ...seed, defaultWeek: seed.defaultWeek ?? activeWeek });
      },
      openManageCenter: () => {
        setManageOpen(true);
      },
      openHistory: () => {
        setHistoryOpen(true);
      },
    }),
    [activeWeek],
  );

  const notifyAfterMutation = useCallback(
    async (rec: ScheduleChangeRecord | null) => {
      await academic.refresh();
      await onMutated?.();
      if (rec) setToastRecord(rec);
    },
    [academic, onMutated],
  );

  const handleSaveEditor = useCallback(
    async (draft: CourseFormDraft) => {
      const rec = await saveCourseEdit(draft, totalWeeks, sectionCount);
      await notifyAfterMutation(rec);
    },
    [notifyAfterMutation, sectionCount, totalWeeks],
  );

  const handleDeleteCourse = useCallback(
    async (course: Course) => {
      const rec = await deleteCourseWithUndo(course.id);
      await notifyAfterMutation(rec);
    },
    [notifyAfterMutation],
  );

  const handleReschedule = useCallback(
    async (params: RescheduleParams) => {
      const rec = await rescheduleCourse(params);
      await notifyAfterMutation(rec);
    },
    [notifyAfterMutation],
  );

  const handleUndoOne = useCallback(
    async (id: string) => {
      await undoScheduleChange(id);
      await notifyAfterMutation(null);
    },
    [notifyAfterMutation],
  );

  const handleUndoAll = useCallback(async () => {
    await undoAllScheduleChanges(academic.currentTerm || undefined);
    await notifyAfterMutation(null);
  }, [academic.currentTerm, notifyAfterMutation]);

  const executePendingCancel = useCallback(async () => {
    if (!pendingCancel || cancelBusy) return;
    setCancelBusy(true);
    try {
      const rec =
        pendingCancel.kind === 'cancel_once'
          ? await cancelSingleCourseSession(pendingCancel.course.id, pendingCancel.week)
          : await cancelFutureCourseSessions(pendingCancel.course.id, pendingCancel.week);
      hapticSuccess();
      setPendingCancel(null);
      setActionState(null);
      await notifyAfterMutation(rec);
    } finally {
      setCancelBusy(false);
    }
  }, [cancelBusy, notifyAfterMutation, pendingCancel]);

  const cancelConfirmSpec = useMemo<ConfirmDialogSpec | null>(() => {
    if (!pendingCancel) return null;
    const { kind, course, week } = pendingCancel;
    const weekday = WEEKDAY_LABELS[course.day - 1] ?? '';
    if (kind === 'cancel_once') {
      return {
        title: '确认取消当天这节课？',
        message: `仅取消第 ${week} 周这一次排课，其他周次保持不变。操作后随时可在调整记录中撤销。`,
        detail: `${course.name}\n第 ${week} 周 ${weekday} 第 ${course.startSection}–${course.endSection} 节 · ${course.room || '未注明地点'}`,
        tone: 'warn',
        confirmLabel: '确认取消本次',
        cancelLabel: '再想想',
      };
    }
    const futureCount = course.weeks.filter((w) => w >= week).length;
    return {
      title: '确认取消以后全部安排？',
      message: `将取消「${course.name}」第 ${week} 周及之后共 ${futureCount} 次课程安排（第 ${week} 周之前记录不变）。操作后随时可在调整记录中撤销。`,
      detail: `${course.name}\n取消范围：第 ${week} 周起后续 ${futureCount} 周 · ${weekday} 第 ${course.startSection}–${course.endSection} 节`,
      tone: 'danger',
      confirmLabel: '确认取消以后',
      cancelLabel: '再想想',
    };
  }, [pendingCancel]);

  const idle =
    !manageOpen &&
    !historyOpen &&
    actionState === null &&
    editorSeed === null &&
    rescheduleState === null &&
    pendingCancel === null &&
    toastRecord === null;

  if (idle) return null;

  return (
    <>
      {manageOpen && (
        <ScheduleManageModal
          visible={manageOpen}
          activeWeek={activeWeek}
          weekCourses={weekCourses}
          allCourses={allCourses}
          undoCount={changeRecords.length}
          onClose={() => setManageOpen(false)}
          onAddCourse={() => {
            setManageOpen(false);
            setEditorSeed({ defaultWeek: activeWeek, defaultDay: 1, defaultStartSection: 1, defaultEndSection: 2 });
          }}
          onOpenHistory={() => {
            setManageOpen(false);
            setHistoryOpen(true);
          }}
          onPickCourse={(course) => {
            setManageOpen(false);
            const fallbackWeek = course.weeks.includes(activeWeek) ? activeWeek : course.weeks[0] ?? activeWeek;
            setActionState({ courses: [course], week: fallbackWeek });
          }}
        />
      )}

      {actionState !== null && (
        <CourseActionSheet
          visible={actionState !== null}
          courses={actionState.courses}
          contextWeek={actionState.week}
          onClose={() => setActionState(null)}
          onEdit={(course) => {
            const w = actionState.week;
            setActionState(null);
            setEditorSeed({ course, defaultWeek: w });
          }}
          onReschedule={(course) => {
            const w = actionState.week;
            setActionState(null);
            setRescheduleState({ course, week: w });
          }}
          onRequestCancelOnce={(course) => {
            setPendingCancel({ kind: 'cancel_once', course, week: actionState.week });
          }}
          onRequestCancelFuture={(course) => {
            setPendingCancel({ kind: 'cancel_future', course, week: actionState.week });
          }}
        />
      )}

      {editorSeed !== null && (
        <CourseEditorModal
          visible={editorSeed !== null}
          seed={editorSeed}
          totalWeeks={totalWeeks}
          sectionCount={sectionCount}
          onClose={() => setEditorSeed(null)}
          onSave={handleSaveEditor}
          onDeleteCourse={handleDeleteCourse}
        />
      )}

      {rescheduleState !== null && (
        <CourseRescheduleModal
          visible={rescheduleState !== null}
          course={rescheduleState.course}
          sourceWeek={rescheduleState.week}
          totalWeeks={totalWeeks}
          sectionCount={sectionCount}
          onClose={() => setRescheduleState(null)}
          onReschedule={handleReschedule}
        />
      )}

      {historyOpen && (
        <ScheduleUndoHistoryModal
          visible={historyOpen}
          records={changeRecords}
          onClose={() => setHistoryOpen(false)}
          onUndoOne={handleUndoOne}
          onUndoAll={handleUndoAll}
        />
      )}

      {pendingCancel !== null && (
        <ScheduleConfirmModal
          visible={pendingCancel !== null}
          spec={cancelConfirmSpec}
          busy={cancelBusy}
          onCancel={() => setPendingCancel(null)}
          onConfirm={() => void executePendingCancel()}
        />
      )}

      {toastRecord !== null && (
        <ScheduleUndoToast
          record={toastRecord}
          onUndo={(rec) => handleUndoOne(rec.id)}
          onDismiss={() => setToastRecord(null)}
        />
      )}
    </>
  );
});

const makeStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    flex1: { flex: 1 },
    modalCardCompact: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.md + 2,
    },
    confirmCard: {
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.xl,
      paddingBottom: spacing.lg,
    },
    confirmHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 2,
      marginBottom: spacing.sm + 2,
    },
    confirmIconWrap: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    confirmTitle: {
      flex: 1,
      fontSize: 17.5,
      fontWeight: '700',
      color: colors.ink,
    },
    confirmMessage: {
      fontSize: 14,
      lineHeight: 21,
      color: colors.inkSoft,
    },
    confirmDetailBox: {
      marginTop: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 2,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
    },
    confirmDetailText: {
      fontSize: 12.5,
      lineHeight: 19,
      color: colors.ink,
      fontWeight: '600',
    },
    confirmActions: {
      flexDirection: 'row',
      gap: spacing.md,
      marginTop: spacing.xl,
    },
    confirmCancelBtn: {
      flex: 1,
      height: 46,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    confirmCancelText: {
      fontSize: 14.5,
      fontWeight: '600',
      color: colors.inkSoft,
    },
    confirmOkBtn: {
      flex: 1.15,
      height: 46,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    confirmOkText: {
      fontSize: 14.5,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    multiPickScroll: {
      marginBottom: spacing.sm,
    },
    multiPickRow: {
      gap: 8,
    },
    actionCourseCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 2,
      borderRadius: 14,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 3,
      marginBottom: spacing.md,
    },
    actionCourseBar: {
      width: 4,
      alignSelf: 'stretch',
      borderRadius: 2,
    },
    actionCourseTitle: {
      fontSize: 15.5,
      fontWeight: '700',
      lineHeight: 20,
    },
    actionCourseMeta: {
      fontSize: 12,
      marginTop: 2,
      fontWeight: '500',
    },
    actionSectionLabel: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.muted,
      marginBottom: 8,
      paddingHorizontal: 2,
    },
    actionMenuGroup: {
      gap: 10,
    },
    actionMenuRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      borderRadius: 14,
      backgroundColor: colors.surfaceAlt,
    },
    actionMenuRowPressed: {
      opacity: 0.72,
    },
    actionMenuRowDisabled: {
      opacity: 0.42,
    },
    actionMenuIcon: {
      width: 36,
      height: 36,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionMenuTitle: {
      fontSize: 14.5,
      fontWeight: '700',
      color: colors.ink,
    },
    actionMenuDesc: {
      fontSize: 11.8,
      color: colors.muted,
      marginTop: 2,
      lineHeight: 16,
    },
    actionCloseFooterBtn: {
      height: 44,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: spacing.md + 2,
    },
    manageTopRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginBottom: spacing.md,
    },
    manageQuickCard: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.sm + 3,
      paddingVertical: 11,
      borderRadius: 14,
      backgroundColor: colors.surfaceAlt,
    },
    manageQuickTitle: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.ink,
    },
    manageQuickSub: {
      fontSize: 11,
      color: colors.muted,
      marginTop: 1,
    },
    manageScopeRow: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: spacing.sm,
    },
    manageCourseScroll: {
      maxHeight: 300,
    },
    manageCourseList: {
      gap: 8,
      paddingVertical: 2,
    },
    manageCourseItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 2,
      paddingHorizontal: spacing.md,
      paddingVertical: 11,
      borderRadius: 13,
      backgroundColor: colors.surfaceAlt,
    },
    manageColorBar: {
      width: 4,
      height: 30,
      borderRadius: 2,
    },
    manageCourseTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    manageCourseName: {
      flex: 1,
      fontSize: 14,
      fontWeight: '700',
      color: colors.ink,
    },
    manageCourseMeta: {
      fontSize: 11.8,
      color: colors.muted,
      marginTop: 2,
    },
    manageCourseHint: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.primary,
    },
    modalHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
      marginBottom: spacing.sm + 2,
    },
    modalTitle: {
      fontSize: 17.5,
      fontWeight: '700',
      color: colors.ink,
    },
    modalSub: {
      fontSize: 12,
      color: colors.muted,
      marginTop: 2,
    },
    iconCloseBtn: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    formScroll: {
      maxHeight: 420,
    },
    formContent: {
      gap: spacing.md,
      paddingBottom: spacing.xs,
    },
    fieldGroup: {
      gap: 6,
    },
    fieldLabel: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.inkSoft,
    },
    subHint: {
      fontSize: 11.5,
      color: colors.muted,
      marginTop: 2,
    },
    labelBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    weeksPreview: {
      flex: 1,
      textAlign: 'right',
      fontSize: 11.5,
      color: colors.primary,
      fontWeight: '600',
    },
    twoColRow: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    input: {
      height: 42,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
      paddingHorizontal: 12,
      fontSize: 14,
      color: colors.ink,
    },
    pillRow: {
      flexDirection: 'row',
      gap: 8,
    },
    choicePill: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 11,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    choicePillActive: {
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    choicePillText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.muted,
    },
    choicePillTextActive: {
      color: colors.primary,
      fontWeight: '700',
    },
    dayChipRow: {
      flexDirection: 'row',
      gap: 6,
    },
    dayChip: {
      flex: 1,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayChipActive: {
      backgroundColor: colors.primary,
    },
    dayChipText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.ink,
    },
    dayChipTextActive: {
      color: colors.onPrimary,
      fontWeight: '700',
    },
    secScroll: {
      gap: 6,
      paddingVertical: 2,
    },
    secChip: {
      minWidth: 34,
      height: 34,
      paddingHorizontal: 8,
      borderRadius: 9,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secChipActive: {
      backgroundColor: colors.primary,
    },
    secChipText: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.ink,
    },
    secChipTextActive: {
      color: colors.onPrimary,
      fontWeight: '700',
    },
    presetRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 2,
    },
    presetBtn: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    presetBtnText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: colors.primary,
    },
    weekGrid: {
      gap: 6,
      marginTop: 4,
    },
    weekGridRow: {
      flexDirection: 'row',
      gap: 6,
    },
    weekCell: {
      flex: 1,
      height: 34,
      borderRadius: 9,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    weekCellActive: {
      backgroundColor: colors.primary,
    },
    weekCellText: {
      fontSize: 12.5,
      fontWeight: '600',
      color: colors.inkSoft,
    },
    weekCellTextActive: {
      color: colors.onPrimary,
      fontWeight: '700',
    },
    swatchWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 2,
    },
    swatchDot: {
      width: 32,
      height: 32,
      borderRadius: 16,
      borderWidth: 1.5,
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchDotActive: {
      borderWidth: 2.5,
    },
    swatchCore: {
      width: 12,
      height: 12,
      borderRadius: 6,
    },
    customColorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 10,
    },
    colorInput: {
      flex: 1,
      height: 38,
      fontSize: 13,
    },
    customColorPreview: {
      width: 38,
      height: 38,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.line,
    },
    colorHint: {
      marginTop: 6,
      fontSize: 11.5,
      color: colors.muted,
    },
    stepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surfaceAlt,
      borderRadius: 12,
      padding: 6,
    },
    stepBtn: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepValue: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.ink,
    },
    errorText: {
      fontSize: 12.5,
      color: colors.danger,
      marginTop: spacing.xs,
    },
    footerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginTop: spacing.md,
    },
    saveBtn: {
      height: 46,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 16,
    },
    saveBtnText: {
      color: colors.onPrimary,
      fontSize: font.body,
      fontWeight: '700',
    },
    ghostBtn: {
      height: 46,
      paddingHorizontal: 18,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ghostBtnText: {
      color: colors.inkSoft,
      fontSize: 14,
      fontWeight: '600',
    },
    dangerBtn: {
      height: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      backgroundColor: colors.dangerSoft,
    },
    dangerBtnText: {
      color: colors.danger,
      fontSize: 13.5,
      fontWeight: '700',
    },
    emptyLogBox: {
      paddingVertical: spacing.xl,
      alignItems: 'center',
    },
    emptyLogText: {
      fontSize: 13.5,
      color: colors.muted,
      textAlign: 'center',
    },
    logScroll: {
      maxHeight: 380,
    },
    logList: {
      gap: spacing.sm,
      paddingVertical: 4,
    },
    logItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: 14,
      backgroundColor: colors.surfaceAlt,
    },
    logTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 4,
    },
    logTag: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: radius.pill,
    },
    logTagText: {
      fontSize: 10.5,
      fontWeight: '700',
    },
    logTime: {
      fontSize: 11,
      color: colors.muted,
    },
    logTitle: {
      fontSize: 13.5,
      fontWeight: '700',
      color: colors.ink,
    },
    logDetail: {
      fontSize: 11.5,
      color: colors.muted,
      marginTop: 2,
    },
    undoPillBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    undoPillText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.primary,
    },
    toastHost: {
      position: 'absolute',
      left: 16,
      right: 16,
      alignItems: 'center',
    },
    toastCard: {
      width: '100%',
      maxWidth: 420,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 11,
      paddingHorizontal: 14,
      borderRadius: 18,
      backgroundColor: isDark ? 'rgba(34, 36, 42, 0.97)' : 'rgba(20, 24, 33, 0.95)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255, 255, 255, 0.14)',
      shadowColor: '#000000',
      shadowOpacity: 0.25,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 10,
    },
    toastTitle: {
      color: '#FFFFFF',
      fontSize: 13.5,
      fontWeight: '700',
    },
    toastSub: {
      color: 'rgba(255, 255, 255, 0.72)',
      fontSize: 11.5,
      marginTop: 1,
    },
    toastUndoBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    toastUndoText: {
      color: '#FFFFFF',
      fontSize: 12.5,
      fontWeight: '700',
    },
    toastCloseBtn: {
      padding: 4,
    },
  });
