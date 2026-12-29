/**
 * 湖工商Hub 全局共享类型（移植自 JUWPHub 的 domain 层，按 Expo RN 重写）。
 * 所有页面与组件必须 import 本文件的类型，不得各自内联重复定义。
 */

export type CourseKind = 'theory' | 'lab';

export interface Course {
  id: number;
  term: string;
  name: string;
  teacher: string;
  room: string;
  /** 1=周一 … 7=周日 */
  day: number;
  startSection: number;
  endSection: number;
  /** 已展开的周次数组，如 [1,2,3] */
  weeks: number[];
  kind: CourseKind;
  colorIndex: number;
  /** 仅保存与课块常规颜色不同的周次，避免换色改变调课、停课和统计逻辑。 */
  weekColors?: Record<number, number>;
  /** 是否为用户手动新增的自定义课程（重导教务课表时自动保留） */
  isCustom?: boolean;
}

export type ScheduleChangeKind =
  | 'add_course'
  | 'edit_course'
  | 'change_color'
  | 'delete_course'
  | 'reschedule'
  | 'cancel_once'
  | 'cancel_future';

export interface ScheduleCourseMutation {
  /** 变更前该课程行完整快照；null 表示本次新增了行 */
  before: Course | null;
  /** 变更后该课程行完整快照（含真实 id）；null 表示本次删除了行 */
  after: Course | null;
}

export interface ScheduleChangeRecord {
  id: string;
  term: string;
  kind: ScheduleChangeKind;
  title: string;
  detail: string;
  createdAt: number;
  mutations: ScheduleCourseMutation[];
}

export interface ScoreRecord {
  id: number;
  term: string;
  courseNo: string;
  name: string;
  unit: string;
  credit: number;
  hours: number;
  examForm: string;
  category: string;
  score: number | null;
  scoreStr: string;
  gradePoint: number | null;
  /** 重修 / 补考等标记 */
  status: string;
  pendingReview: boolean;
}

export interface ExamEntry {
  id: number;
  term: string;
  courseNo: string;
  name: string;
  teacher: string;
  room: string;
  campus: string;
  /** YYYY-MM-DD */
  date: string;
  startTime: string;
  endTime: string;
  seatNo: string;
  sessionNo: string;
}

export interface TermOption {
  value: string;
  label: string;
  selected: boolean;
}

export interface ScheduleExtract {
  ok: boolean;
  items: RawCourseItem[];
  term: string;
  terms: TermOption[];
  cells: number;
  title?: string;
  url?: string;
  /** 每个文档（顶层 + 子框架）的扫描结果，用来确认表格到底落在哪个框架里 */
  frames?: { tag: string; cells: number; rows: number; url: string }[];
  /** 最终选中的课表 table 的诊断信息（段落/列数/打分），用于确认挑表是否正确 */
  picked?: { tag: string; rows: number; cols: number; hint: number; score: number; url: string } | null;
  /** 选中 table 的 outerHTML 前 1200 字符，解析失败时用它对齐真实结构 */
  sample?: string;
  error?: string;
}

export interface RawCourseItem {
  name: string;
  detail: string;
  day: number;
  /** 表格第 0 列验证过的节次标签（如 0102节 / 第一大节），仅单元格文本缺节次时兜底 */
  rowSection?: string;
  /** 实验课周表（qz-weeklyTable）的行周次号（1–30） */
  week?: number;
}

export interface ParseDetailResult {
  teacher: string;
  weeksRaw: string;
  sections: [number, number] | null;
  room: string;
}

export interface LayuiPage<T> {
  count: number;
  rows: T[];
  term?: string;
}

export interface StudentCard {
  name: string;
  studentId: string;
  className: string;
  college: string;
  major: string;
  duration: string;
}

export interface Period {
  index: number;
  start: string;
  end: string;
}

/** 今日页 / 周课表用的带时间轴课程 */
export interface TimedCourse extends Course {
  startMin: number;
  endMin: number;
}

export type ImportTaskKind = 'schedule' | 'lab' | 'scores' | 'exams';

export interface ImportProgress {
  active: boolean;
  task: ImportTaskKind | null;
  stage: string;
  detail: string;
  done: number;
  total: number;
}

/** 失败归因：决定提示的结论、下一步动作与图标（教务导入与生活服务共用） */
export interface ServiceIssue {
  category: 'auth' | 'network' | 'structure' | 'empty' | 'config' | 'unknown';
  /** 一句话结论，如「教务会话已失效」 */
  title: string;
  /** 可操作建议，告诉用户下一步该做什么 */
  hint: string;
  /** 原始提示，折叠展示，便于用户反馈问题 */
  raw: string;
}

/** 教务数据共享快照：由 AcademicProvider 统一读取，页面只消费，不再各自跑一遍 SQLite */
export interface AcademicSnapshot {
  loading: boolean;
  courses: Course[];
  scores: ScoreRecord[];
  exams: ExamEntry[];
  currentTerm: string;
  termStart: string;
  totalWeeks: number;
  profile: StudentCard | null;
  campus: 'south' | 'north';
  seasonMode: 'auto' | 'summer' | 'winter';
  hasCustomPeriods: boolean;
  periods: Period[];
  lastImportAt: number;
  /** 当前学期曾导入教务课程，独立于成绩、考试和课程可见性。 */
  hasImportedSchedule: boolean;
  showLabCourses: boolean;
  refresh: () => Promise<void>;
}

export interface LifeLink {
  key: string;
  title: string;
  desc: string;
  url: string;
  icon: string;
  group: string;
}

export interface DaySummary {
  date: Date;
  term: string;
  week: number;
  weekday: number;
  courses: TimedCourse[];
  exams: ExamEntry[];
  nextCourse: TimedCourse | null;
}
