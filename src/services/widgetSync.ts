import { CAMPUS_LABEL, type CampusKey } from '@/config/school';
import {
  buildDaySummary,
  courseState,
  fromMinutes,
  minutesOfDay,
  visibleCourses,
  weekOf,
} from '@/services/academic';
import type {
  ScheduleWidgetCourseItem,
  WidgetSnapshotPayload,
} from '@/services/nativeBridge';
import type { Course, Period } from '@/types';

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

const FINISHED_MOODS: readonly { kaomoji: string; text: string }[] = [
  { kaomoji: "(〃'▽'〃)", text: '今天的课都上完啦，好好放松一下吧' },
  { kaomoji: '(ﾉ>ω<)ﾉ', text: '今日课程全部通关啦' },
  { kaomoji: '(｡･ω･｡)ﾉ♡', text: '今天已经没有课啦，自由时间开启' },
  { kaomoji: '٩(ˊᗜˋ*)و', text: '今日课表清空！明天继续加油' },
];

export function emptyScheduleMood(
  todayTotal: number,
  hasAnyCourse: boolean,
  now: Date = new Date(),
): { kaomoji: string; text: string } {
  if (!hasAnyCourse) {
    return { kaomoji: '(｡•̀ᴗ-)✧', text: '还没有课表，点此导入' };
  }
  if (todayTotal <= 0) {
    return { kaomoji: "(〃'▽'〃)", text: '今天没有课啦' };
  }
  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86_400_000,
  );
  return FINISHED_MOODS[Math.abs(dayOfYear) % FINISHED_MOODS.length];
}

export interface WidgetSnapshotInput {
  courses: Course[];
  periods: Period[];
  campus: CampusKey;
  termStart: string;
  totalWeeks: number;
  showLabCourses: boolean;
  now?: Date;
}

/**
 * 构造供课表桌面小组件（Android AppWidget）消费的完整快照：
 * 实时过滤今日未结束课程并同步下发 `scheduleData`，即使 App 关闭也可按精确节点定时刷新。
 */
export function buildWidgetSnapshot(input: WidgetSnapshotInput): WidgetSnapshotPayload {
  const now = input.now ?? new Date();
  const activeWeek = input.termStart ? weekOf(now, input.termStart, input.totalWeeks) : 0;
  const shown = visibleCourses(input.courses, input.showLabCourses);
  const summary = buildDaySummary(now, shown, [], {
    term: '',
    termStart: input.termStart,
    totalWeeks: input.totalWeeks,
    periods: input.periods,
  });
  const curMin = minutesOfDay(now);

  const weekdayLabel = WEEKDAYS[now.getDay()];
  const dateLabel = `${now.getMonth() + 1}月${now.getDate()}日 ${weekdayLabel}`;
  const weekLabel = activeWeek > 0 ? `第 ${activeWeek} 周` : '未设校历';
  const dateWeekShort =
    activeWeek > 0
      ? `${now.getMonth() + 1}.${now.getDate()} 第${activeWeek}周`
      : `${now.getMonth() + 1}.${now.getDate()}`;
  const campusLabel = CAMPUS_LABEL[input.campus] ?? '南校区';

  const remainingCourses: ScheduleWidgetCourseItem[] = summary.courses
    .filter((c) => c.endMin <= 0 || curMin < c.endMin)
    .map((c) => {
      const st = courseState(c, curMin);
      const time =
        c.startMin >= 0 && c.endMin >= 0
          ? `${fromMinutes(c.startMin)}-${fromMinutes(c.endMin)}`
          : `第${c.startSection}-${c.endSection}节`;
      return {
        name: c.name,
        room: c.room || '教室待定',
        time,
        section:
          c.startSection === c.endSection
            ? `第${c.startSection}节`
            : `第${c.startSection}-${c.endSection}节`,
        startMin: c.startMin,
        endMin: c.endMin,
        ongoing: st === 'live',
      };
    });

  const mood = emptyScheduleMood(summary.courses.length, input.courses.length > 0, now);
  const first = remainingCourses[0];

  let focusStatus = summary.courses.length > 0 ? '今日课程已结束' : '今日无课';
  let focusTitle = mood.text;
  let focusMeta = input.courses.length === 0 ? '点此导入教务课表' : '点击查看本周课表';

  if (first) {
    focusStatus = first.ongoing ? '正在上课' : '下一节课';
    focusTitle = first.name;
    focusMeta = [first.time, first.room].filter(Boolean).join(' · ');
  }

  return {
    updatedAt: now.getTime(),
    dateLabel,
    dateWeekShort,
    weekdayLabel,
    weekLabel,
    campusLabel,
    focusStatus,
    focusTitle,
    focusMeta,
    emptyKaomoji: mood.kaomoji,
    emptyMessage: mood.text,
    todayCount: summary.courses.length,
    remainingCount: remainingCourses.length,
    todayCourses: remainingCourses.slice(0, 6),
    scheduleData: {
      termStart: input.termStart,
      totalWeeks: input.totalWeeks,
      campusLabel,
      showLabCourses: input.showLabCourses,
      periods: input.periods.map((p) => ({ index: p.index, start: p.start, end: p.end })),
      courses: input.courses.map((c) => ({
        name: c.name,
        room: c.room || '',
        teacher: c.teacher || '',
        day: c.day,
        startSection: c.startSection,
        endSection: c.endSection,
        weeks: Array.isArray(c.weeks) ? c.weeks : [],
        kind: c.kind === 'lab' ? 'lab' : 'theory',
      })),
    },
  };
}
