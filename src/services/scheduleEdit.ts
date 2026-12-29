import type {
  Course,
  CourseKind,
  ScheduleChangeKind,
  ScheduleChangeRecord,
  ScheduleCourseMutation,
} from '@/types';
import { inferCalendarTermKey } from '@/config/school';
import { colorIndexOf, customCourseHex, LIGHT_COURSE_PALETTE_ALL, normalizeCourseColorIndex } from '@/theme';
import { WEEKDAY_LABELS, resolveTermStart, weeksText } from './academic';
import { compactWeekColors, courseColorForWeek, serializeWeekColors } from './courseColors';
import { initDatabase } from './database';
import { getCourses, getSetting, setSetting } from './store';

/**
 * 课表自定义编辑、调课、取消当天/后续安排与可撤销引擎（参考原项目 JUWPHub `CourseEditSheet` / `CourseTweak` / `ScheduleUndo`）：
 *  - 所有规则规划层（`plan*`）均为无副作用纯函数，可直接跑离线单测验证；
 *  - 每次落库变更同步生成 `ScheduleChangeRecord`（完整记录前后行快照 `before` / `after`），
 *    支持即时气泡「一键撤销」与历史记录面板任意单条撤销 / 全部还原；
 *  - 直接作用在 `courses` 表，确保「今日」主页时间轴、周课表网格、列表视图与原生桌面小组件四端实时一致。
 */

const MAX_CHANGE_LOG = 60;

export function normalizeWeeksList(weeks: number[], maxWeek = 30): number[] {
  const cap = Math.max(1, maxWeek);
  const set = new Set<number>();
  for (const w of weeks) {
    const n = Math.trunc(Number(w));
    if (Number.isFinite(n) && n >= 1 && n <= cap) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

/**
 * 解析用户输入的周次文本（兼容 `1-16`、`1,3,5-9`、`1-16单`、`2-16(双)`、`第5周` 等写法）。
 */
export function parseWeeksInputText(raw: string, maxWeek = 30): number[] {
  const text = (raw || '').trim();
  if (!text) return [];
  const cap = Math.max(1, maxWeek);
  const out = new Set<number>();
  const segments = text.split(/[,，、;；\s]+/).filter(Boolean);

  for (const seg of segments) {
    const oddOnly = /单/.test(seg);
    const evenOnly = /双/.test(seg);
    const clean = seg.replace(/[第周()（）单双]/g, '').trim();
    if (!clean) continue;
    const rangeMatch = /^(\d+)\s*[-~—–至到]\s*(\d+)$/.exec(clean);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      const lo = Math.max(1, Math.min(a, b));
      const hi = Math.min(cap, Math.max(a, b));
      for (let w = lo; w <= hi; w += 1) {
        if (oddOnly && w % 2 === 0) continue;
        if (evenOnly && w % 2 !== 0) continue;
        out.add(w);
      }
      continue;
    }
    const singleMatch = /^(\d+)$/.exec(clean);
    if (singleMatch) {
      const w = Number(singleMatch[1]);
      if (w >= 1 && w <= cap) {
        if (oddOnly && w % 2 === 0) continue;
        if (evenOnly && w % 2 !== 0) continue;
        out.add(w);
      }
    }
  }

  return [...out].sort((a, b) => a - b);
}

/** 将周次数组格式化为编辑器可读输入串，如 `1-8,10,12-16` */
export function formatWeeksInputText(weeks: number[]): string {
  const sorted = normalizeWeeksList(weeks, 40);
  if (sorted.length === 0) return '';
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    parts.push(i === j ? `${sorted[i]}` : `${sorted[i]}-${sorted[j]}`);
    i = j + 1;
  }
  return parts.join(',');
}

/** 对齐 JUWPHub `nextColorIndex`：同名课程复用同色，新课程优先挑尚未占用的色板下标 */
export function pickCourseColorIndex(existing: Course[], name: string, preferred?: number): number {
  const size = LIGHT_COURSE_PALETTE_ALL.length;
  if (typeof preferred === 'number' && Number.isFinite(preferred) && preferred >= 0) {
    return normalizeCourseColorIndex(preferred);
  }
  const cleanName = name.trim();
  const same = existing.find((c) => c.name.trim() === cleanName);
  if (same) return normalizeCourseColorIndex(same.colorIndex);
  const used = new Set(
    existing
      .map((c) => normalizeCourseColorIndex(c.colorIndex))
      .filter((index) => !customCourseHex(index)),
  );
  const hashed = colorIndexOf(cleanName || '课程');
  if (!used.has(hashed)) return hashed;
  for (let step = 1; step < size; step += 1) {
    const cand = (hashed + step) % size;
    if (!used.has(cand)) return cand;
  }
  return hashed;
}

export interface PlannedScheduleEdit {
  kind: ScheduleChangeKind;
  title: string;
  detail: string;
  /** 待写入操作：before=null 表示 INSERT；after=null 表示 DELETE；两者非空表示 UPDATE */
  mutations: ScheduleCourseMutation[];
  /** 纯内存套用后的课程列表（供离线单测直接断言） */
  previewCourses: Course[];
}

function cloneCourse(c: Course, weeks = c.weeks, weekColors = c.weekColors): Course {
  const result = { ...c, weeks: [...weeks] };
  const overrides = compactWeekColors(weeks, c.colorIndex, weekColors);
  if (overrides) result.weekColors = overrides;
  else delete result.weekColors;
  return result;
}

function courseIdentityKey(c: Pick<Course, 'term' | 'name' | 'teacher' | 'room' | 'day' | 'startSection' | 'endSection' | 'kind'>): string {
  return [
    c.term.trim(),
    c.name.trim(),
    c.teacher.trim(),
    c.room.trim(),
    c.day,
    c.startSection,
    c.endSection,
    c.kind,
  ].join('|');
}

function dayText(day: number): string {
  return WEEKDAY_LABELS[day - 1] ?? `周${day}`;
}

function sectionText(start: number, end: number): string {
  return start === end ? `第 ${start} 节` : `第 ${start}–${end} 节`;
}

/** 纯函数规划：取消当天/当周这一节课（仅移除指定 `targetWeek`） */
export function planCancelSingleSession(
  allCourses: Course[],
  courseId: number,
  targetWeek: number,
): PlannedScheduleEdit {
  const target = allCourses.find((c) => c.id === courseId);
  if (!target) throw new Error('未找到要取消的课程');
  if (!target.weeks.includes(targetWeek)) {
    throw new Error(`「${target.name}」在第 ${targetWeek} 周本就没有安排`);
  }

  const remaining = target.weeks.filter((w) => w !== targetWeek);
  const before = cloneCourse(target);
  const after = remaining.length > 0 ? cloneCourse(target, remaining) : null;

  const previewCourses = allCourses
    .map((c) => (c.id === courseId ? after : cloneCourse(c)))
    .filter((c): c is Course => c !== null);

  return {
    kind: 'cancel_once',
    title: `已取消第 ${targetWeek} 周「${target.name}」`,
    detail: `${dayText(target.day)} ${sectionText(target.startSection, target.endSection)} · 仅停本次`,
    mutations: [{ before, after }],
    previewCourses,
  };
}

/** 纯函数规划：取消这节课及以后的安排（移除所有 `week >= fromWeek`） */
export function planCancelFromWeekOnward(
  allCourses: Course[],
  courseId: number,
  fromWeek: number,
): PlannedScheduleEdit {
  const target = allCourses.find((c) => c.id === courseId);
  if (!target) throw new Error('未找到要取消的课程');
  const removedWeeks = target.weeks.filter((w) => w >= fromWeek);
  if (removedWeeks.length === 0) {
    throw new Error(`「${target.name}」在第 ${fromWeek} 周及之后已无安排`);
  }

  const kept = target.weeks.filter((w) => w < fromWeek);
  const before = cloneCourse(target);
  const after = kept.length > 0 ? cloneCourse(target, kept) : null;

  const previewCourses = allCourses
    .map((c) => (c.id === courseId ? after : cloneCourse(c)))
    .filter((c): c is Course => c !== null);

  return {
    kind: 'cancel_future',
    title: `已取消「${target.name}」后续安排`,
    detail: `第 ${fromWeek} 周起共停课 ${removedWeeks.length} 次（${dayText(target.day)} ${sectionText(target.startSection, target.endSection)}）`,
    mutations: [{ before, after }],
    previewCourses,
  };
}

export interface RescheduleParams {
  courseId: number;
  sourceWeek: number;
  /** `once`：仅调本次（sourceWeek → toWeek）；`from_here`：从 sourceWeek 起全部调到新星期/节次/地点 */
  scope: 'once' | 'from_here';
  toWeek: number;
  toDay: number;
  toStartSection: number;
  toEndSection: number;
  toRoom: string;
  maxWeek?: number;
  maxSection?: number;
}

/** 纯函数规划：调课（支持单次换周/换天/换节次/换教室，以及从本周起批量改时段；自动合并同身份课块防重） */
export function planRescheduleCourse(
  allCourses: Course[],
  params: RescheduleParams,
): PlannedScheduleEdit {
  const maxWeek = Math.max(1, params.maxWeek ?? 30);
  const maxSection = Math.max(12, params.maxSection ?? 12);
  const target = allCourses.find((c) => c.id === params.courseId);
  if (!target) throw new Error('未找到要调课的课程');

  const toDay = Math.min(7, Math.max(1, Math.trunc(params.toDay)));
  const toStart = Math.min(maxSection, Math.max(1, Math.trunc(params.toStartSection)));
  const toEnd = Math.min(maxSection, Math.max(toStart, Math.trunc(params.toEndSection)));
  const toWeek = Math.min(maxWeek, Math.max(1, Math.trunc(params.toWeek)));
  const toRoom = (params.toRoom ?? '').trim();

  const movingSourceWeeks =
    params.scope === 'once'
      ? target.weeks.includes(params.sourceWeek)
        ? [params.sourceWeek]
        : []
      : target.weeks.filter((w) => w >= params.sourceWeek);

  if (movingSourceWeeks.length === 0) {
    throw new Error(
      params.scope === 'once'
        ? `「${target.name}」在第 ${params.sourceWeek} 周没有课可调`
        : `「${target.name}」在第 ${params.sourceWeek} 周及之后没有课可调`,
    );
  }

  const destinationWeeks =
    params.scope === 'once' ? [toWeek] : normalizeWeeksList(movingSourceWeeks, maxWeek);

  const sameSlot =
    toDay === target.day &&
    toStart === target.startSection &&
    toEnd === target.endSection &&
    toRoom === target.room.trim() &&
    (params.scope === 'from_here' || toWeek === params.sourceWeek);

  if (sameSlot) {
    throw new Error('调课目标时间与地点未发生变化');
  }

  const remainingWeeks =
    params.scope === 'once'
      ? target.weeks.filter((w) => w !== params.sourceWeek)
      : target.weeks.filter((w) => w < params.sourceWeek);

  const candidateIdentity = courseIdentityKey({
    term: target.term,
    name: target.name,
    teacher: target.teacher,
    room: toRoom,
    day: toDay,
    startSection: toStart,
    endSection: toEnd,
    kind: target.kind,
  });

  // 查找是否已有同身份课程行（对齐 JUWPHub §4.11 身份去重：调过去再调回来不会叠出两条重复行）
  const existingSibling = allCourses.find(
    (c) => c.id !== target.id && courseIdentityKey(c) === candidateIdentity,
  );

  // 跨周时把覆盖色跟随课程移动。并入已有课块时，其余周继续沿用目标课块原配色。
  const destinationColors = { ...existingSibling?.weekColors };
  for (const week of destinationWeeks) {
    const originalWeek = params.scope === 'once' ? params.sourceWeek : week;
    destinationColors[week] = courseColorForWeek(target, originalWeek);
  }

  const mutations: ScheduleCourseMutation[] = [];
  const nextList: Course[] = [];
  let syntheticNewId = -Math.max(1, Date.now() % 1_000_000);

  if (existingSibling) {
    const mergedWeeks = normalizeWeeksList([...existingSibling.weeks, ...destinationWeeks], maxWeek);
    const updatedSource = remainingWeeks.length > 0 ? cloneCourse(target, remainingWeeks) : null;
    const updatedSibling = cloneCourse(existingSibling, mergedWeeks, destinationColors);
    mutations.push({ before: cloneCourse(target), after: updatedSource });
    mutations.push({ before: cloneCourse(existingSibling), after: updatedSibling });
    for (const c of allCourses) {
      if (c.id === target.id) {
        if (updatedSource) nextList.push(updatedSource);
      } else if (c.id === existingSibling.id) {
        nextList.push(updatedSibling);
      } else {
        nextList.push(cloneCourse(c));
      }
    }
  } else if (remainingWeeks.length === 0) {
    // 整门课直接平移到新槽位（无需拆行）
    const movedInPlace: Course = {
      ...cloneCourse(target, destinationWeeks, destinationColors),
      day: toDay,
      startSection: toStart,
      endSection: toEnd,
      room: toRoom,
    };
    mutations.push({ before: cloneCourse(target), after: movedInPlace });
    for (const c of allCourses) {
      nextList.push(c.id === target.id ? movedInPlace : cloneCourse(c));
    }
  } else {
    // 多周课拆行：原行保留剩余周次，克隆新行承载调课目标周次（继承颜色、教师、类型）
    const shortenedSource = cloneCourse(target, remainingWeeks);
    const spawnedCourse: Course = {
      ...cloneCourse(target, destinationWeeks, destinationColors),
      id: syntheticNewId--,
      day: toDay,
      startSection: toStart,
      endSection: toEnd,
      room: toRoom,
    };
    mutations.push({ before: cloneCourse(target), after: shortenedSource });
    mutations.push({ before: null, after: spawnedCourse });
    for (const c of allCourses) {
      nextList.push(c.id === target.id ? shortenedSource : cloneCourse(c));
    }
    nextList.push(spawnedCourse);
  }

  const fromLabel =
    params.scope === 'once'
      ? `第 ${params.sourceWeek} 周 ${dayText(target.day)} ${sectionText(target.startSection, target.endSection)}`
      : `第 ${params.sourceWeek} 周起 ${dayText(target.day)} ${sectionText(target.startSection, target.endSection)}`;
  const toLabel =
    params.scope === 'once'
      ? `第 ${toWeek} 周 ${dayText(toDay)} ${sectionText(toStart, toEnd)}`
      : `第 ${params.sourceWeek} 周起 ${dayText(toDay)} ${sectionText(toStart, toEnd)}`;

  return {
    kind: 'reschedule',
    title: `已调课「${target.name}」`,
    detail: `${fromLabel} → ${toLabel}${toRoom ? `（${toRoom}）` : ''}`,
    mutations,
    previewCourses: nextList,
  };
}

/** 纯函数规划：在内存中按逆序撤销一条变更记录（供离线单测核验 100% 无损还原） */
export function applyUndoMutationsInMemory(
  currentCourses: Course[],
  mutations: ScheduleCourseMutation[],
): Course[] {
  let list = currentCourses.map(c => cloneCourse(c));
  for (let i = mutations.length - 1; i >= 0; i -= 1) {
    const m = mutations[i];
    if (m.before === null && m.after !== null) {
      list = list.filter((c) => c.id !== m.after!.id);
    } else if (m.before !== null) {
      const targetId = m.after?.id ?? m.before.id;
      const restored = cloneCourse(m.before);
      const idx = list.findIndex((c) => c.id === targetId || c.id === restored.id);
      if (idx >= 0) {
        list[idx] = restored;
      } else {
        list.push(restored);
      }
    }
  }
  return list.sort((a, b) => a.day - b.day || a.startSection - b.startSection || a.id - b.id);
}

/* ── SQLite 事务执行层 ── */

function newRecordId(): string {
  return `chg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function ensureActiveTerm(): Promise<string> {
  const cur = (await getSetting('currentTerm'))?.trim();
  if (cur) return cur;
  const inferred = inferCalendarTermKey();
  const start = resolveTermStart(inferred);
  await Promise.all([
    setSetting('currentTerm', inferred),
    setSetting('termStart', start),
    setSetting('termStartTerm', inferred),
    setSetting('totalWeeks', 20),
  ]);
  return inferred;
}

async function pushChangeRecord(record: ScheduleChangeRecord): Promise<void> {
  const prev = await getSetting('scheduleChangeLog');
  const safePrev = Array.isArray(prev) ? prev : [];
  const next = [record, ...safePrev].slice(0, MAX_CHANGE_LOG);
  await setSetting('scheduleChangeLog', next);
}

async function applyMutationsToDb(
  mutations: ScheduleCourseMutation[],
): Promise<ScheduleCourseMutation[]> {
  const db = await initDatabase();
  const committed: ScheduleCourseMutation[] = [];

  await db.withTransactionAsync(async () => {
    for (const m of mutations) {
      if (m.before === null && m.after !== null) {
        const c = m.after;
        const res = await db.runAsync(
          `INSERT INTO courses (term, name, teacher, room, day, start_section, end_section, weeks, kind, color_index, is_custom, week_colors)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            c.term,
            c.name,
            c.teacher,
            c.room,
            c.day,
            c.startSection,
            c.endSection,
            c.weeks.join(','),
            c.kind,
            c.colorIndex,
            c.isCustom ? 1 : 0,
            serializeWeekColors(c),
          ],
        );
        committed.push({
          before: null,
          after: { ...cloneCourse(c), id: Number(res.lastInsertRowId) },
        });
      } else if (m.before !== null && m.after === null) {
        await db.runAsync('DELETE FROM courses WHERE id = ?', [m.before.id]);
        committed.push({ before: cloneCourse(m.before), after: null });
      } else if (m.before !== null && m.after !== null) {
        const c = m.after;
        await db.runAsync(
          `UPDATE courses
           SET term = ?, name = ?, teacher = ?, room = ?, day = ?, start_section = ?, end_section = ?, weeks = ?, kind = ?, color_index = ?, is_custom = ?, week_colors = ?
           WHERE id = ?`,
          [
            c.term,
            c.name,
            c.teacher,
            c.room,
            c.day,
            c.startSection,
            c.endSection,
            c.weeks.join(','),
            c.kind,
            c.colorIndex,
            c.isCustom ? 1 : 0,
            serializeWeekColors(c),
            m.before.id,
          ],
        );
        committed.push({
          before: cloneCourse(m.before),
          after: { ...cloneCourse(c), id: m.before.id },
        });
      }
    }
  });

  return committed;
}

export interface CourseFormDraft {
  id?: number;
  name: string;
  teacher: string;
  room: string;
  day: number;
  startSection: number;
  endSection: number;
  weeks: number[];
  kind?: CourseKind;
  colorIndex?: number;
}

/** 新建自定义课程或编辑已有课程（全程落可撤销日志） */
export async function saveCourseEdit(
  draft: CourseFormDraft,
  maxWeek = 25,
  maxSection = 12,
): Promise<ScheduleChangeRecord> {
  const name = draft.name.trim();
  if (!name) throw new Error('请填写课程名称');
  const weeks = normalizeWeeksList(draft.weeks, Math.max(20, maxWeek));
  if (weeks.length === 0) throw new Error('请至少选择 1 个上课周次');

  const day = Math.min(7, Math.max(1, Math.trunc(draft.day)));
  const startSection = Math.min(maxSection, Math.max(1, Math.trunc(draft.startSection)));
  const endSection = Math.min(maxSection, Math.max(startSection, Math.trunc(draft.endSection)));
  const term = await ensureActiveTerm();
  const existing = await getCourses(term);

  const oldCourse = draft.id && draft.id > 0 ? existing.find((c) => c.id === draft.id) ?? null : null;
  const colorIndex = pickCourseColorIndex(
    existing,
    name,
    typeof draft.colorIndex === 'number' ? draft.colorIndex : oldCourse?.colorIndex,
  );
  const kind: CourseKind = draft.kind ?? oldCourse?.kind ?? 'theory';

  const nextCourse: Course = {
    id: oldCourse?.id ?? -1,
    term: oldCourse?.term || term,
    name,
    teacher: draft.teacher.trim(),
    room: draft.room.trim(),
    day,
    startSection,
    endSection,
    weeks,
    kind,
    colorIndex,
    weekColors: compactWeekColors(weeks, colorIndex, oldCourse?.weekColors),
    isCustom: oldCourse ? Boolean(oldCourse.isCustom) : true,
  };

  const rawMutations: ScheduleCourseMutation[] = oldCourse
    ? [{ before: oldCourse, after: nextCourse }]
    : [{ before: null, after: nextCourse }];

  const committed = await applyMutationsToDb(rawMutations);
  const record: ScheduleChangeRecord = {
    id: newRecordId(),
    term: nextCourse.term,
    kind: oldCourse ? 'edit_course' : 'add_course',
    title: oldCourse ? `已修改「${name}」` : `已添加课程「${name}」`,
    detail: `${dayText(day)} ${sectionText(startSection, endSection)} · ${weeksText(weeks)}`,
    createdAt: Date.now(),
    mutations: committed,
  };
  await pushChangeRecord(record);
  return record;
}

/** 颜色变更只写颜色列。指定周次只影响当周，未指定则统一当前课块的所有周次。 */
export async function saveCourseColor(
  courseId: number,
  index: number,
  week?: number,
): Promise<ScheduleChangeRecord> {
  if (index !== normalizeCourseColorIndex(index)) throw new Error('请选择有效的课块颜色');
  const term = await ensureActiveTerm();
  const before = (await getCourses(term)).find(c => c.id === courseId);
  if (!before) throw new Error('课程已更新，请重新选择');
  if (week != null && !before.weeks.includes(week)) throw new Error(`这门课在第 ${week} 周没有安排`);
  const after: Course = week != null
    ? cloneCourse(before, before.weeks, { ...before.weekColors, [week]: index })
    : { ...cloneCourse(before), colorIndex: index, weekColors: undefined };
  const record: ScheduleChangeRecord = {
    id: newRecordId(),
    term,
    kind: 'change_color',
    title: `已更改「${before.name}」颜色`,
    detail: `${week == null ? '全部周次' : `仅第 ${week} 周`} · ${dayText(before.day)} ${sectionText(before.startSection, before.endSection)}`,
    createdAt: Date.now(),
    mutations: [{ before, after }],
  };
  const db = await initDatabase();
  await db.withTransactionAsync(async () => {
    const result = await db.runAsync(
      'UPDATE courses SET color_index = ?, week_colors = ? WHERE id = ? AND term = ?',
      [after.colorIndex, serializeWeekColors(after), after.id, term],
    );
    if (!result.changes) throw new Error('课程已更新，请重新选择');
    await pushChangeRecord(record);
  });
  return record;
}

/** 删除整门课程（支持一键撤销恢复） */
export async function deleteCourseWithUndo(courseId: number): Promise<ScheduleChangeRecord> {
  const term = await ensureActiveTerm();
  const existing = await getCourses(term);
  const target = existing.find((c) => c.id === courseId);
  if (!target) throw new Error('未找到要删除的课程');

  const committed = await applyMutationsToDb([{ before: target, after: null }]);
  const record: ScheduleChangeRecord = {
    id: newRecordId(),
    term: target.term,
    kind: 'delete_course',
    title: `已删除课程「${target.name}」`,
    detail: `${dayText(target.day)} ${sectionText(target.startSection, target.endSection)} · ${weeksText(target.weeks)}`,
    createdAt: Date.now(),
    mutations: committed,
  };
  await pushChangeRecord(record);
  return record;
}

/** 取消当天 / 指定周次这一节课（可撤销） */
export async function cancelSingleCourseSession(
  courseId: number,
  targetWeek: number,
): Promise<ScheduleChangeRecord> {
  const term = await ensureActiveTerm();
  const existing = await getCourses(term);
  const planned = planCancelSingleSession(existing, courseId, targetWeek);
  const committed = await applyMutationsToDb(planned.mutations);
  const record: ScheduleChangeRecord = {
    id: newRecordId(),
    term,
    kind: planned.kind,
    title: planned.title,
    detail: planned.detail,
    createdAt: Date.now(),
    mutations: committed,
  };
  await pushChangeRecord(record);
  return record;
}

/** 取消这节课及以后的所有安排（可撤销） */
export async function cancelFutureCourseSessions(
  courseId: number,
  fromWeek: number,
): Promise<ScheduleChangeRecord> {
  const term = await ensureActiveTerm();
  const existing = await getCourses(term);
  const planned = planCancelFromWeekOnward(existing, courseId, fromWeek);
  const committed = await applyMutationsToDb(planned.mutations);
  const record: ScheduleChangeRecord = {
    id: newRecordId(),
    term,
    kind: planned.kind,
    title: planned.title,
    detail: planned.detail,
    createdAt: Date.now(),
    mutations: committed,
  };
  await pushChangeRecord(record);
  return record;
}

/** 调课（支持仅调本周单次或调本周及以后安排，自动拆行/去重合并，可撤销） */
export async function rescheduleCourse(params: RescheduleParams): Promise<ScheduleChangeRecord> {
  const term = await ensureActiveTerm();
  const existing = await getCourses(term);
  const planned = planRescheduleCourse(existing, params);
  const committed = await applyMutationsToDb(planned.mutations);
  const record: ScheduleChangeRecord = {
    id: newRecordId(),
    term,
    kind: planned.kind,
    title: planned.title,
    detail: planned.detail,
    createdAt: Date.now(),
    mutations: committed,
  };
  await pushChangeRecord(record);
  return record;
}

async function revertRecordInTransaction(
  db: Awaited<ReturnType<typeof initDatabase>>,
  record: ScheduleChangeRecord,
): Promise<void> {
  for (let i = record.mutations.length - 1; i >= 0; i -= 1) {
    const m = record.mutations[i];
    if (m.before === null && m.after !== null) {
      await db.runAsync('DELETE FROM courses WHERE id = ?', [m.after.id]);
    } else if (m.before !== null) {
      const c = m.before;
      if (record.kind === 'change_color') {
        await db.runAsync(
          'UPDATE courses SET color_index = ?, week_colors = ? WHERE id = ? AND term = ?',
          [c.colorIndex, serializeWeekColors(c), c.id, c.term],
        );
        continue;
      }
      if (m.after !== null && m.after.id !== c.id) {
        await db.runAsync('DELETE FROM courses WHERE id = ?', [m.after.id]);
      }
      await db.runAsync(
        `INSERT OR REPLACE INTO courses (id, term, name, teacher, room, day, start_section, end_section, weeks, kind, color_index, is_custom, week_colors)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          c.id,
          c.term,
          c.name,
          c.teacher,
          c.room,
          c.day,
          c.startSection,
          c.endSection,
          c.weeks.join(','),
          c.kind,
          c.colorIndex,
          c.isCustom ? 1 : 0,
          serializeWeekColors(c),
        ],
      );
    }
  }
}

/** 撤销单条课表变更记录 */
export async function undoScheduleChange(recordId: string): Promise<ScheduleChangeRecord | null> {
  const log = await getSetting('scheduleChangeLog');
  const list = Array.isArray(log) ? log : [];
  const target = list.find((r) => r.id === recordId);
  if (!target) return null;

  const db = await initDatabase();
  await db.withTransactionAsync(async () => {
    await revertRecordInTransaction(db, target);
  });

  const remaining = list.filter((r) => r.id !== recordId);
  await setSetting('scheduleChangeLog', remaining);
  return target;
}

/** 按时间倒序一键撤销当前学期的全部调课/停课/编辑变更 */
export async function undoAllScheduleChanges(term?: string): Promise<number> {
  const log = await getSetting('scheduleChangeLog');
  const list = Array.isArray(log) ? log : [];
  const matching = term ? list.filter((r) => !r.term || r.term === term) : list;
  if (matching.length === 0) return 0;

  const db = await initDatabase();
  // list 本身是最新在前（LIFO），顺序遍历即严格按时间倒序回滚
  await db.withTransactionAsync(async () => {
    for (const rec of matching) {
      await revertRecordInTransaction(db, rec);
    }
  });

  const kept = term ? list.filter((r) => r.term && r.term !== term) : [];
  await setSetting('scheduleChangeLog', kept);
  return matching.length;
}

export async function getScheduleChangeLog(term?: string): Promise<ScheduleChangeRecord[]> {
  const log = await getSetting('scheduleChangeLog');
  const list = Array.isArray(log) ? log : [];
  if (!term) return list;
  return list.filter((r) => !r.term || r.term === term);
}
