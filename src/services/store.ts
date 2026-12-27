import type { Course, ExamEntry, ScheduleChangeRecord, ScoreRecord, StudentCard } from '@/types';
import { initDatabase } from './database';
import type { CampusKey, SeasonMode } from '@/config/school';
import type { ShortcutItem } from '@/config/shortcuts';
import type { HomePinKey } from '@/config/homePins';
import type { ThemeAccentId, ThemeMode, UiStyle } from '@/theme';

/**
 * 纯本地存储层：全部课表、教务数据与偏好仅保存在本机 SQLite，不向任何服务器上传。
 */
export interface Settings {
  currentTerm: string;
  termStart: string;
  termStartTerm: string;
  totalWeeks: number;
  profile: StudentCard | null;
  campus: CampusKey;
  seasonMode: SeasonMode;
  periods: { index: number; start: string; end: string }[];
  lastImportAt: number;
  showLabCourses: boolean;
  disclaimerAccepted: string;
  themeMode: ThemeMode;
  uiStyle: UiStyle;
  themeAccent: ThemeAccentId;
  glassEnabled: boolean;
  glassTranslucency: number;
  glassFrost: number;
  shortcuts: ShortcutItem[];
  shortcutsOtherExpanded: boolean;
  cainiaoHistory: string[];
  homePinnedItems: HomePinKey[] | null;
  scheduleView: 'grid' | 'list';
  scheduleDayIdx: number;
  scheduleChangeLog: ScheduleChangeRecord[];
}

const DEFAULT_SETTINGS: Settings = {
  currentTerm: '',
  termStart: '',
  termStartTerm: '',
  totalWeeks: 20,
  profile: null,
  campus: 'south',
  seasonMode: 'auto',
  periods: [],
  lastImportAt: 0,
  showLabCourses: true,
  disclaimerAccepted: '',
  themeMode: 'system',
  uiStyle: 'classic',
  themeAccent: 'blue',
  glassEnabled: true,
  glassTranslucency: 50,
  glassFrost: 50,
  shortcuts: [],
  shortcutsOtherExpanded: false,
  cainiaoHistory: [],
  homePinnedItems: null,
  scheduleView: 'grid',
  scheduleDayIdx: -1,
  scheduleChangeLog: [],
};

export async function getAllSettings(): Promise<Settings> {
  const db = await initDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (!(row.key in DEFAULT_SETTINGS)) continue;
    try {
      merged[row.key] = JSON.parse(row.value);
    } catch {
      // 保留默认值
    }
  }
  return merged as unknown as Settings;
}

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K]> {
  const db = await initDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  if (!row) return DEFAULT_SETTINGS[key];
  try {
    return JSON.parse(row.value) as Settings[K];
  } catch {
    return DEFAULT_SETTINGS[key];
  }
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  const db = await initDatabase();
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, JSON.stringify(value)],
  );
}

export async function saveProfile(card: StudentCard): Promise<void> {
  const keep = (prev: string, next: string) => (next.trim() ? next.trim() : prev);
  const old = await getSetting('profile');
  const merged: StudentCard = {
    name: keep(old?.name ?? '', card.name),
    studentId: keep(old?.studentId ?? '', card.studentId),
    className: keep(old?.className ?? '', card.className),
    college: keep(old?.college ?? '', card.college),
    major: keep(old?.major ?? '', card.major),
    duration: keep(old?.duration ?? '', card.duration),
  };
  await setSetting('profile', merged);
}

export async function getCourses(term: string): Promise<Course[]> {
  const db = await initDatabase();
  const rows = term
    ? await db.getAllAsync<CourseRow>('SELECT * FROM courses WHERE term = ? ORDER BY day, start_section', [term])
    : await db.getAllAsync<CourseRow>('SELECT * FROM courses ORDER BY day, start_section');
  return rows.map(rowToCourse);
}

export async function getCourseTerms(): Promise<string[]> {
  const db = await initDatabase();
  const rows = await db.getAllAsync<{ term: string }>(
    "SELECT term FROM courses WHERE term <> '' GROUP BY term ORDER BY term DESC",
  );
  return rows.map((r) => r.term);
}

export async function replaceCourses(term: string, kind: Course['kind'], courses: Course[]): Promise<void> {
  if (!term.trim()) throw new Error('课程学期为空，已拒绝写入');
  const db = await initDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM courses WHERE term = ? AND kind = ? AND is_custom = 0', [term, kind]);
    for (const c of courses) {
      await db.runAsync(
        `INSERT INTO courses (term, name, teacher, room, day, start_section, end_section, weeks, kind, color_index, is_custom)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          term,
          c.name,
          c.teacher,
          c.room,
          c.day,
          c.startSection,
          c.endSection,
          c.weeks.join(','),
          kind,
          c.colorIndex,
          c.isCustom ? 1 : 0,
        ],
      );
    }
  });
}

export async function getScores(): Promise<ScoreRecord[]> {
  const db = await initDatabase();
  const rows = await db.getAllAsync<ScoreRow>('SELECT * FROM scores ORDER BY term DESC, name');
  return rows.map(rowToScore);
}

export async function replaceScores(records: ScoreRecord[]): Promise<void> {
  const db = await initDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM scores');
    for (const r of records) {
      await db.runAsync(
        `INSERT INTO scores (term, course_no, name, unit, credit, hours, exam_form, category, score, score_str, grade_point, status, pending_review)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          r.term, r.courseNo, r.name, r.unit, r.credit, r.hours, r.examForm, r.category,
          r.score, r.scoreStr, r.gradePoint, r.status, r.pendingReview ? 1 : 0,
        ],
      );
    }
  });
}

export async function getExams(term?: string): Promise<ExamEntry[]> {
  const db = await initDatabase();
  const rows = term
    ? await db.getAllAsync<ExamRow>(
        "SELECT * FROM exams WHERE term = ? OR term = 'current' ORDER BY date, start_time",
        [term],
      )
    : await db.getAllAsync<ExamRow>('SELECT * FROM exams ORDER BY date, start_time');
  return rows.map(rowToExam);
}

export async function replaceExams(term: string, exams: ExamEntry[]): Promise<void> {
  const db = await initDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM exams WHERE term = ? OR term = 'current'", [term]);
    for (const e of exams) {
      await db.runAsync(
        `INSERT INTO exams (term, course_no, name, teacher, room, campus, date, start_time, end_time, seat_no, session_no)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [term, e.courseNo, e.name, e.teacher, e.room, e.campus, e.date, e.startTime, e.endTime, e.seatNo, e.sessionNo],
      );
    }
  });
}

export async function clearAllData(): Promise<void> {
  const db = await initDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM courses');
    await db.runAsync('DELETE FROM scores');
    await db.runAsync('DELETE FROM exams');
    await db.runAsync('DELETE FROM import_logs');
    for (const k of ['currentTerm', 'termStart', 'termStartTerm', 'profile', 'lastImportAt', 'scheduleChangeLog']) {
      await db.runAsync('DELETE FROM settings WHERE key = ?', [k]);
    }
  });
}

export async function addImportLog(kind: string, itemCount: number, status: 'ok' | 'fail', message = ''): Promise<void> {
  const db = await initDatabase();
  await db.runAsync(
    'INSERT INTO import_logs (kind, item_count, status, message, created_at) VALUES (?, ?, ?, ?, ?)',
    [kind, itemCount, status, message, Date.now()],
  );
}

interface CourseRow {
  id: number;
  term: string;
  name: string;
  teacher: string;
  room: string;
  day: number;
  start_section: number;
  end_section: number;
  weeks: string;
  kind: string;
  color_index: number;
  is_custom?: number;
}

interface ScoreRow {
  id: number;
  term: string;
  course_no: string;
  name: string;
  unit: string;
  credit: number;
  hours: number;
  exam_form: string;
  category: string;
  score: number | null;
  score_str: string;
  grade_point: number | null;
  status: string;
  pending_review: number;
}

interface ExamRow {
  id: number;
  term: string;
  course_no: string;
  name: string;
  teacher: string;
  room: string;
  campus: string;
  date: string;
  start_time: string;
  end_time: string;
  seat_no: string;
  session_no: string;
}

function rowToCourse(r: CourseRow): Course {
  return {
    id: r.id,
    term: r.term,
    name: r.name,
    teacher: r.teacher,
    room: r.room,
    day: r.day,
    startSection: r.start_section,
    endSection: r.end_section,
    weeks: r.weeks ? r.weeks.split(',').map(Number).filter((n) => n > 0) : [],
    kind: r.kind === 'lab' ? 'lab' : 'theory',
    colorIndex: r.color_index,
    isCustom: Boolean(r.is_custom),
  };
}

function rowToScore(r: ScoreRow): ScoreRecord {
  return {
    id: r.id,
    term: r.term,
    courseNo: r.course_no,
    name: r.name,
    unit: r.unit,
    credit: r.credit,
    hours: r.hours,
    examForm: r.exam_form,
    category: r.category,
    score: r.score,
    scoreStr: r.score_str,
    gradePoint: r.grade_point,
    status: (r.status as ScoreRecord['status']) || 'unknown',
    pendingReview: Boolean(r.pending_review),
  };
}

function rowToExam(r: ExamRow): ExamEntry {
  return {
    id: r.id,
    term: r.term,
    courseNo: r.course_no,
    name: r.name,
    teacher: r.teacher,
    room: r.room,
    campus: r.campus,
    date: r.date,
    startTime: r.start_time,
    endTime: r.end_time,
    seatNo: r.seat_no,
    sessionNo: r.session_no,
  };
}
