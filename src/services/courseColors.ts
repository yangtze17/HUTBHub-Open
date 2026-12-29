import type { Course } from '@/types';
import { normalizeCourseColorIndex } from '@/theme';

/** 色号 0 是有效预设。只有缺少覆盖值的周次才回退到本课块的常规配色。 */
export function courseColorForWeek(course: Course, week?: number): number {
  return (week != null ? course.weekColors?.[week] : undefined) ?? course.colorIndex;
}

/** 更新周次时一并清理失效配色。旧值不会因为停课后又加回同一周而重新出现。 */
export function compactWeekColors(
  weeks: readonly number[],
  base: number,
  source?: Record<number, number>,
): Course['weekColors'] {
  if (!source) return undefined;
  let result: Course['weekColors'];
  for (const week of weeks) {
    const value = source[week];
    if (value !== base && Number.isInteger(value) && normalizeCourseColorIndex(value) === value) {
      (result ??= {})[week] = value;
    }
  }
  return result;
}

export function readWeekColors(raw: string | null | undefined, weeks: number[], base: number) {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return compactWeekColors(weeks, base, parsed);
    }
  } catch {
    // 旧版数据或损坏的个别覆盖项不影响整张课表。
  }
  return undefined;
}

export function serializeWeekColors(course: Course): string | null {
  return course.weekColors ? JSON.stringify(course.weekColors) : null;
}
