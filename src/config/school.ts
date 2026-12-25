import type { LifeLink, Period } from '@/types';

/**
 * 换校适配总入口（对应 JUWPHub DEVELOPER.md §9「换一所学校」第 3、5 条）。
 * 二开时只需改本文件与 config/jw.ts，UI / 存储 / 解析层不动。
 */
export const SCHOOL = {
  name: '湖南工商大学',
  shortName: '湖工商',
  enName: 'Hunan University of Technology and Business',
  appDisplayName: '湖工商Hub Open',
  motto: '至诚至信，为实为新',
  address: '湖南省长沙市岳麓区岳麓大道 569 号',
  founded: 1949,
  /** 非学校官方应用，免责声明必须保留 */
  isOfficial: false,
  upstream: 'https://github.com/Inonvation/JUWPHub',
} as const;

export const DOMAINS = {
  /** 教务一体化服务平台（强智 QZZK），仅 HTTP，实测 443 不通 */
  jwgl: 'http://jwgl.hutb.edu.cn',
  /** 统一身份认证（lupos / lyuapServer），学生登录必经 */
  cas: 'https://cas.hutb.edu.cn',
  www: 'https://www.hutb.edu.cn',
  lib: 'https://lib.hutb.edu.cn',
} as const;

export type CampusKey = 'south' | 'north';
export type SeasonMode = 'auto' | 'summer' | 'winter';
export type ResolvedSeason = 'summer' | 'winter';

export const CAMPUS_LABEL: Record<CampusKey, string> = {
  south: '南校区',
  north: '北校区',
};

export const SEASON_LABEL: Record<ResolvedSeason, string> = {
  summer: '夏季（5月1日起）',
  winter: '冬季（10月1日起）',
};

/**
 * 湖南工商大学南北校区夏/冬季上课时间表（第 1–12 节）：
 *  · 夏季：5 月 1 日 – 9 月 30 日
 *  · 冬季：10 月 1 日 – 次年 4 月 30 日
 */
export const CAMPUS_PERIODS: Record<CampusKey, Record<ResolvedSeason, Period[]>> = {
  south: {
    summer: [
      { index: 1, start: '08:00', end: '08:45' },
      { index: 2, start: '08:55', end: '09:40' },
      { index: 3, start: '10:05', end: '10:50' },
      { index: 4, start: '11:00', end: '11:45' },
      { index: 5, start: '14:30', end: '15:15' },
      { index: 6, start: '15:20', end: '16:05' },
      { index: 7, start: '16:20', end: '17:05' },
      { index: 8, start: '17:10', end: '17:55' },
      { index: 9, start: '19:00', end: '19:45' },
      { index: 10, start: '19:50', end: '20:35' },
      { index: 11, start: '20:40', end: '21:25' },
      { index: 12, start: '21:30', end: '22:15' },
    ],
    winter: [
      { index: 1, start: '08:00', end: '08:45' },
      { index: 2, start: '08:55', end: '09:40' },
      { index: 3, start: '10:05', end: '10:50' },
      { index: 4, start: '11:00', end: '11:45' },
      { index: 5, start: '14:00', end: '14:45' },
      { index: 6, start: '14:50', end: '15:35' },
      { index: 7, start: '15:50', end: '16:35' },
      { index: 8, start: '16:40', end: '17:25' },
      { index: 9, start: '19:00', end: '19:45' },
      { index: 10, start: '19:50', end: '20:35' },
      { index: 11, start: '20:40', end: '21:25' },
      { index: 12, start: '21:30', end: '22:15' },
    ],
  },
  north: {
    summer: [
      { index: 1, start: '08:10', end: '08:55' },
      { index: 2, start: '09:05', end: '09:50' },
      { index: 3, start: '10:05', end: '10:50' },
      { index: 4, start: '11:00', end: '11:45' },
      { index: 5, start: '14:30', end: '15:15' },
      { index: 6, start: '15:20', end: '16:05' },
      { index: 7, start: '16:15', end: '17:00' },
      { index: 8, start: '17:05', end: '17:50' },
      { index: 9, start: '19:00', end: '19:45' },
      { index: 10, start: '19:50', end: '20:35' },
      { index: 11, start: '20:40', end: '21:25' },
      { index: 12, start: '21:30', end: '22:15' },
    ],
    winter: [
      { index: 1, start: '08:10', end: '08:55' },
      { index: 2, start: '09:05', end: '09:50' },
      { index: 3, start: '10:05', end: '10:50' },
      { index: 4, start: '11:00', end: '11:45' },
      { index: 5, start: '14:00', end: '14:45' },
      { index: 6, start: '14:50', end: '15:35' },
      { index: 7, start: '15:45', end: '16:30' },
      { index: 8, start: '16:35', end: '17:20' },
      { index: 9, start: '19:00', end: '19:45' },
      { index: 10, start: '19:50', end: '20:35' },
      { index: 11, start: '20:40', end: '21:25' },
      { index: 12, start: '21:30', end: '22:15' },
    ],
  },
};

/** 5 月 1 日 – 9 月 30 日为夏季作息，10 月 1 日 – 次年 4 月 30 日为冬季作息 */
export function resolveSeason(mode: SeasonMode, date: Date = new Date()): ResolvedSeason {
  if (mode === 'summer' || mode === 'winter') return mode;
  const month = date.getMonth() + 1;
  return month >= 5 && month <= 9 ? 'summer' : 'winter';
}

export function periodsForCampus(
  campus: CampusKey = 'south',
  seasonMode: SeasonMode = 'auto',
  date: Date = new Date(),
): Period[] {
  const safeCampus: CampusKey = campus === 'north' ? 'north' : 'south';
  const season = resolveSeason(seasonMode, date);
  return CAMPUS_PERIODS[safeCampus][season].map((p) => ({ ...p }));
}

/** 默认作息表（按南校区 + 当前日期对应夏/冬季自动取表） */
export const DEFAULT_PERIODS: Period[] = periodsForCampus('south', 'auto');

export interface TermAnchor {
  term: string;
  start: string;
  weeks: number;
  /** 是否来自官方核验校历锚点（false 表示面向未来学期的动态推算值，同步教务时会被 jxzl_query 自动覆盖） */
  verified?: boolean;
}

/**
 * 校历锚点：每学期第 1 周周一与总周数。
 * 2026-2027 学年已对照湖南工商大学教务处官方校历（jwc.hutb.edu.cn/ggfw/jxxl，2026-07-06 发布）核验：
 *  · 2026-2027-1：2026-09-07（老生正式上课第 1 周周一）起共 20 周（至 2027-01-24）
 *  · 2026-2027-2：2027-03-01（第 1 周周一）起共 20 周（至 2027-07-18）
 * 教务同步时仍会自动抓取官方教学周历（jxzl_query）动态校准；超出锚点表的所有未来学期由 buildRollingTermAnchors 动态推算。
 */
export const DEFAULT_TERM_ANCHORS: readonly TermAnchor[] = [
  { term: '2025-2026-2', start: '2026-03-02', weeks: 20, verified: true },
  { term: '2026-2027-1', start: '2026-09-07', weeks: 20, verified: true },
  { term: '2026-2027-2', start: '2027-03-01', weeks: 20, verified: true },
];

/** 将 YYYY-MM-DD 对齐到所在/下一周的第 1 周周一（周五/六/日向后对齐至周一，周二至周四向前对齐至周一） */
export function alignTermStartMonday(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return '';
  const jsDow = d.getDay();
  const dow = jsDow === 0 ? 7 : jsDow;
  if (dow >= 5) {
    d.setDate(d.getDate() + (8 - dow));
  } else if (dow >= 2) {
    d.setDate(d.getDate() - (dow - 1));
  }
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

/** 根据学期号推算默认第 1 周周一（优先官方核验锚点，未来任意学年均自动按 9 月/3 月对齐周一） */
export function defaultTermStartFor(term: string): string {
  const anchor = DEFAULT_TERM_ANCHORS.find((a) => a.term === term);
  if (anchor) return anchor.start;
  const m = /^(\d{4})-(\d{4})-([12])$/.exec((term || '').trim());
  if (!m) return '';
  const raw = m[3] === '1' ? `${m[1]}-09-01` : `${m[2]}-03-01`;
  return alignTermStartMonday(raw) || raw;
}

/** 按学期步进：stepTermKey('2026-2027-1', 1) === '2026-2027-2'，stepTermKey('2026-2027-2', 1) === '2027-2028-1' */
export function stepTermKey(term: string, delta: number): string {
  const m = /^(\d{4})-(\d{4})-([12])$/.exec((term || '').trim());
  if (!m) return '';
  const baseIdx = Number(m[1]) * 2 + (m[3] === '2' ? 1 : 0);
  const nextIdx = baseIdx + delta;
  if (nextIdx < 0) return '';
  const startYear = Math.floor(nextIdx / 2);
  const sem = nextIdx % 2 === 0 ? '1' : '2';
  return `${startYear}-${startYear + 1}-${sem}`;
}

/** 根据当前日期推算基础学期号（8~1 月为第 1 学期，2~7 月为第 2 学期） */
export function inferCalendarTermKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month >= 8) return `${year}-${year + 1}-1`;
  if (month === 1) return `${year - 1}-${year}-1`;
  return `${year - 1}-${year}-2`;
}

/**
 * 动态生成滚动学期锚点列表（自动覆盖上学期、本学期及未来 N 个学期，永不锁死在固定年份）。
 * 例：2026 年底自动生成 2025-2026-2、2026-2027-1、2026-2027-2、2027-2028-1、2027-2028-2、2028-2029-1，
 * 并合并本机已同步的教务/课表学期，按学年从旧到新排列便于用户顺序切换。
 */
export function buildRollingTermAnchors(
  now: Date = new Date(),
  extraTerms: Array<string | TermAnchor> = [],
  pastCount = 1,
  futureCount = 4,
): TermAnchor[] {
  const byTerm = new Map<string, TermAnchor>();
  const upsert = (item: TermAnchor) => {
    if (!/^\d{4}-\d{4}-[12]$/.test(item.term)) return;
    const prev = byTerm.get(item.term);
    if (!prev) {
      byTerm.set(item.term, item);
      return;
    }
    byTerm.set(item.term, {
      term: item.term,
      start: prev.verified ? prev.start : item.start || prev.start,
      weeks: prev.verified ? prev.weeks : item.weeks || prev.weeks,
      verified: Boolean(prev.verified || item.verified),
    });
  };

  const base = inferCalendarTermKey(now);
  for (let d = -pastCount; d <= futureCount; d += 1) {
    const key = stepTermKey(base, d);
    if (!key) continue;
    const known = DEFAULT_TERM_ANCHORS.find((a) => a.term === key);
    upsert(known ?? { term: key, start: defaultTermStartFor(key), weeks: 20, verified: false });
  }

  for (const extra of extraTerms) {
    if (typeof extra === 'string') {
      const key = extra.trim();
      if (!/^\d{4}-\d{4}-[12]$/.test(key)) continue;
      const known = DEFAULT_TERM_ANCHORS.find((a) => a.term === key);
      upsert(known ?? { term: key, start: defaultTermStartFor(key), weeks: 20, verified: false });
    } else if (extra && typeof extra.term === 'string') {
      upsert({
        term: extra.term.trim(),
        start: extra.start || defaultTermStartFor(extra.term.trim()),
        weeks: extra.weeks || 20,
        verified: extra.verified,
      });
    }
  }

  return [...byTerm.values()].sort((a, b) => a.term.localeCompare(b.term));
}

/**
 * 校园公开网页入口：仅包含学校官方公开服务链接，点击后在应用内浏览器打开。
 */
export const LIFE_LINKS: LifeLink[] = [
  {
    key: 'score',
    title: '成绩查询',
    desc: '全部学期成绩与绩点',
    url: `${DOMAINS.jwgl}/jsxsd/kscj/cjcx_frm`,
    icon: 'chart',
    group: '教务',
  },
  {
    key: 'lib',
    title: '图书馆',
    desc: '馆藏检索 · 续借 · 座位',
    url: `${DOMAINS.lib}/`,
    icon: 'library',
    group: '学习',
  },
  {
    key: 'jwgl',
    title: '教务一体化服务平台',
    desc: '课表 · 成绩 · 选课 · 评教',
    url: `${DOMAINS.jwgl}/jsxsd/`,
    icon: 'book',
    group: '教务',
  },
  {
    key: 'exam',
    title: '考试安排',
    desc: '考试时间 · 座位',
    url: `${DOMAINS.jwgl}/jsxsd/xsks/xsksap_query`,
    icon: 'clock',
    group: '教务',
  },
  {
    key: 'selection',
    title: '选课记录',
    desc: '选课轮次与结果',
    url: `${DOMAINS.jwgl}/jsxsd/xsxk/xklc_list`,
    icon: 'list',
    group: '教务',
  },
  {
    key: 'textbook',
    title: '教材确认',
    desc: '本学期选用教材',
    url: `${DOMAINS.jwgl}/jsxsd/nxsjc/xsjcqr`,
    icon: 'file',
    group: '学习',
  },
  {
    key: 'calendar',
    title: '教学周历',
    desc: '教务官方学期校历与周次',
    url: `${DOMAINS.jwgl}/jsxsd/jxzl/jxzl_query`,
    icon: 'calendar',
    group: '教务',
  },
  {
    key: 'jxxl',
    title: '教学校历（官网）',
    desc: '教务处最新年度校历与作息表',
    url: 'https://jwc.hutb.edu.cn/ggfw/jxxl',
    icon: 'calendar',
    group: '学习',
  },
  {
    key: 'profile',
    title: '学籍信息',
    desc: '姓名 · 班级 · 院系',
    url: `${DOMAINS.jwgl}/jsxsd/grxx/xsxx`,
    icon: 'user',
    group: '教务',
  },
  {
    key: 'www',
    title: '学校官网',
    desc: '通知公告 · 新闻',
    url: `${DOMAINS.www}/`,
    icon: 'globe',
    group: '学习',
  },
  {
    key: 'cas',
    title: '统一身份认证',
    desc: '一次登录通行校内系统',
    url: `${DOMAINS.cas}/lyuapServer/login`,
    icon: 'shield',
    group: '教务',
  },
];
