import type { Course, DaySummary, ExamEntry, Period, TimedCourse } from '@/types';
import { DEFAULT_PERIODS, defaultTermStartFor } from '@/config/school';

/** 学期与周次计算（移植自 JUWPHub domain/ScheduleCalculator） */

export function toMinutes(hhmm: string): number {
  const m = /(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function fromMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const mm = min % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function parseDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function weekdayOf(date: Date): number {
  const d = date.getDay();
  return d === 0 ? 7 : d;
}

/** 该日期落在学期第几周；不在学期内返回 0 */
export function weekOf(date: Date, termStart: string, totalWeeks = 20): number {
  if (!termStart) return 0;
  const start = startOfWeekMonday(parseISODate(termStart));
  if (!start) return 0;
  const target = startOfWeekMonday(date);
  const diff = Math.round((target.getTime() - start.getTime()) / 86400000);
  const week = Math.floor(diff / 7) + 1;
  if (week < 1 || week > totalWeeks) return 0;
  return week;
}

function parseISODate(key: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(key ?? '');
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function startOfWeekMonday(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = weekdayOf(d) - 1;
  d.setDate(d.getDate() - offset);
  return d;
}

/** 推算指定周次（1 起）和星期（1=周一…7=周日）的公历日期；未设校历起点时返回 null */
export function weekDateOf(termStart: string, week: number, day: number): Date | null {
  if (!termStart || week < 1 || day < 1 || day > 7) return null;
  if (!/^\d{4}-\d{2}-\d{2}/.test(termStart)) return null;
  const mon = startOfWeekMonday(parseISODate(termStart));
  mon.setDate(mon.getDate() + (week - 1) * 7 + (day - 1));
  return mon;
}

/** 学期号推断周次起点：优先用户设置，其次官方核验锚点与周一对齐的动态推算 */
export function resolveTermStart(term: string, configured?: string): string {
  if (configured) return configured;
  return defaultTermStartFor(term);
}

export function periodsOrDefault(periods?: Period[]): Period[] {
  if (periods && periods.length > 0) return periods;
  return DEFAULT_PERIODS;
}

export function sectionRangeMinutes(periods: Period[], start: number, end: number): [number, number] {
  const a = periods.find((p) => p.index === start) ?? periods[start - 1];
  const b = periods.find((p) => p.index === end) ?? periods[end - 1];
  if (!a || !b) return [-1, -1];
  return [toMinutes(a.start), toMinutes(b.end)];
}

export function withTimes(courses: Course[], periods: Period[]): TimedCourse[] {
  return courses.map((c) => {
    const [startMin, endMin] = sectionRangeMinutes(periods, c.startSection, c.endSection);
    return { ...c, startMin, endMin };
  });
}

export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

export type CourseState = 'live' | 'upcoming' | 'past' | 'unknown';

/**
 * 单节课相对「现在」的状态，今日时间轴与课表页共用这一份判定。
 * 下课那一分钟（nowMin === endMin）算已下课，不再显示「进行中」——
 * 旧实现两页都写成 nowMin <= endMin，课间休息时上一节还挂着 live。
 */
export function courseState(c: TimedCourse, nowMin: number): CourseState {
  if (c.startMin < 0 || c.endMin < 0) return 'unknown';
  if (nowMin < c.startMin) return 'upcoming';
  if (nowMin < c.endMin) return 'live';
  return 'past';
}

/** The summary already excludes courses without a mapped time. */
export function dayStatus(summary: DaySummary, nowMin: number): string {
  const next = summary.nextCourse;
  if (!next) {
    return summary.courses.length && summary.courses.every((c) => courseState(c, nowMin) === 'past')
      ? '今日课程已结束'
      : '';
  }
  const live = courseState(next, nowMin) === 'live';
  const minutes = (live ? next.endMin : next.startMin) - nowMin;
  const duration = minutes < 60
    ? `${minutes} 分钟`
    : `${Math.floor(minutes / 60)} 小时${minutes % 60 ? ` ${minutes % 60} 分钟` : ''}`;
  return `${duration}后${live ? '下课' : '上课'}`;
}

/**
 * 按「显示实验课」设置过滤课程。
 *
 * 实验课表是独立的导入任务（`kind === 'lab'`），与理论课同周次同节次，
 * 一格叠两门、今日课程翻倍都很常见，所以设置里留了开关。
 * 首页与课表页必须走同一个函数，否则一个页面隐藏、另一个页面还显示，用户会认为数据错乱。
 */
export function visibleCourses(courses: Course[], showLabCourses: boolean): Course[] {
  return showLabCourses ? courses : courses.filter((c) => c.kind !== 'lab');
}

export function buildDaySummary(
  date: Date,
  courses: Course[],
  exams: ExamEntry[],
  opts: { term: string; termStart: string; totalWeeks: number; periods: Period[] },
): DaySummary {
  const week = weekOf(date, opts.termStart, opts.totalWeeks);
  const weekday = weekdayOf(date);
  const todayCourses = courses.filter((c) => c.day === weekday);
  /**
   * 校历已配置但日期不在学期内（寒暑假、开学前）时不能再把当天的课端上来：
   * 课表是整学期的，会把「今天 6 节课」显示成假的。
   * 只有还没配学期起点（termStart 为空）时才退回全量展示，
   * 否则刚导完课、还没填校历的用户打开首页会是一片空。
   */
  const visible = opts.termStart
    ? week > 0
      ? todayCourses.filter((c) => c.weeks.includes(week))
      : []
    : todayCourses;
  const timed = withTimes(visible, opts.periods).sort((a, b) => a.startMin - b.startMin);
  const key = parseDateKey(date);
  const nowMin = minutesOfDay(date);
  // 「正在上」和「还没上」都算下一节；时间未映射出来（-1）的不参与
  const next =
    timed.find((c) => {
      const s = courseState(c, nowMin);
      return s === 'live' || s === 'upcoming';
    }) ?? null;
  return {
    date,
    term: opts.term,
    week,
    weekday,
    courses: timed,
    exams: exams.filter((e) => e.date === key),
    nextCourse: next,
  };
}

export const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function weeksText(weeks: number[]): string {
  if (weeks.length === 0) return '';
  const sorted = [...weeks].sort((a, b) => a - b);
  const out: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    out.push(i === j ? `${sorted[i]}周` : `${sorted[i]}-${sorted[j]}周`);
    i = j + 1;
  }
  return out.join('、');
}

export function countdownDays(dateKey: string, from: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateKey ?? '');
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const base = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((target.getTime() - base.getTime()) / 86400000);
}

export function greeting(date: Date): string {
  const h = date.getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}
