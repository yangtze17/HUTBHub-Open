import type {
  Course,
  ExamEntry,
  LayuiPage,
  ParseDetailResult,
  RawCourseItem,
  ScoreRecord,
  StudentCard,
  TermOption,
} from '@/types';
import { colorIndexOf } from '@/theme';
import { safeTerm } from '@/config/jw';

/**
 * 教务数据解析层（移植自 JUWPHub data/jw 下的各 Parser，保持同一口径）。
 * 解析器契约固定为 { ok, items, term }，下游 UI / 存储零改动。
 */

const DAY_MAP: Record<string, number> = {
  一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7,
  '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7,
};

/**
 * 周次解析。
 *
 * 单双周限定必须按「段」判定：教务最常见的是 `1-16周(单)` / `1-16周(双)`，
 * 也可能是 `1-8(单),10-16(双)` 这种混合写法。旧实现先把区间全部抽出来，
 * 只在「一条区间都没抽到」时才用 `单周/双周` 兜底 —— 于是带区间的主流写法里
 * 单双周限定被整体忽略：隔周上一次的课被算成每周都上，首页「今天有课」、
 * 课表某一周的格子都会凭空多出这门课。
 * 现在按 , 、 ; 切段，每段套用它自己的单双周限定，再合并去重。
 */
export function parseWeeks(text: string): number[] {
  if (!text) return [];
  const out = new Set<number>();
  const normalized = text
    .replace(/第/g, '')
    .replace(/（/g, '(')
    .replace(/）/g, ')');
  // 强智常见尾部全局单双周后缀：如 "1-8,10-16(单周)" 或 "1-8,10-16单周"；
  // 仅当末尾带「单周/双周」且前面段落没有各自的单双标记时作为整体奇偶过滤，
  // 不影响 "1-8(单),10-16(双)" 这种按段混合写法。
  const rawSegs = normalized.split(/[,，、;；]+/);
  let globalParity: 'odd' | 'even' | null = null;
  if (rawSegs.length > 1) {
    const earlierHasParity = rawSegs.slice(0, -1).some((s) => /[单双]/.test(s));
    const tail = rawSegs[rawSegs.length - 1] ?? '';
    if (!earlierHasParity) {
      const tailOdd = /\(单周\)|单周/.test(tail);
      const tailEven = /\(双周\)|双周/.test(tail);
      if (tailOdd !== tailEven) globalParity = tailOdd ? 'odd' : 'even';
    }
  }
  const cleaned = normalized.replace(/周/g, ' ');
  for (const seg of cleaned.split(/[,，、;；]+/)) {
    const local = new Set<number>();
    // 形如 1-16 / 1~8 / 1—8 / 1至8
    const rangeRe = /(\d+)\s*[-—~至]\s*(\d+)/g;
    let m: RegExpExecArray | null;
    while ((m = rangeRe.exec(seg))) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      for (let w = Math.max(a, 1); w <= b && w <= 30; w += 1) local.add(w);
    }
    // 区间外剩下的孤立数字（2,4,6 这类枚举）
    for (const token of seg.replace(/(\d+)\s*[-—~至]\s*(\d+)/g, ' ').split(/\D+/)) {
      const n = Number(token);
      if (Number.isInteger(n) && n >= 1 && n <= 30) local.add(n);
    }
    const odd = /单/.test(seg) || globalParity === 'odd';
    const even = /双/.test(seg) || globalParity === 'even';
    // 「单双周」这种两个限定都出现的段落不猜，保持原样
    if (odd !== even) {
      // 只写了「单周 / 双周」没写周次时，按整学期奇偶补全
      if (local.size === 0) for (let w = 1; w <= 20; w += 1) local.add(w);
      for (const w of [...local]) {
        if (odd && w % 2 === 0) local.delete(w);
        if (even && w % 2 === 1) local.delete(w);
      }
    }
    for (const w of local) out.add(w);
  }
  return [...out].filter((w) => w > 0 && w <= 30).sort((a, b) => a - b);
}

export function parseDetail(text: string, courseName = ''): ParseDetailResult {
  const t = (text || '').replace(/\s+/g, '');
  let teacher = regexGroup(t, /老师[:：]([^;；]*)/)?.trim() ?? '';
  // 允许「时间:1-16周(单)[01-02节]」保留括号内的单双周限定，遇到分号、方括号、星期或「第N-M节/NN-MM节/地点」才截断
  let weeksRaw =
    regexGroup(
      t,
      /时间[:：]([^;；[]+?)(?=;|$|；|\[|(?:星期|周)[一二三四五六日天]|第\d+[-—~至]?\d*节|\d{1,2}[-—~至]\d{1,2}节|地点[:：])/,
    )?.trim() ?? '';
  let room = (regexGroup(t, /地点[:：](.+)$/) ?? '').replace(/[;；]+$/, '').trim();

  // JUWPHub QiangzhiScheduleParser 口径：支持多段逗号周次（1-8,10-16(周)）及括号内单双周（1-16(单周)/2-16(双周)）
  const weekRe =
    /(?:第)?\d+(?:[-—~至]\d+)?(?:[,，、]\d+(?:[-—~至]\d+)?)*(?:[（(](?:[单双全]?周|[单双全])[）)]|[单双全]?周)(?:[（(][单双全]周?[）)])?/;
  const weekMatch = weekRe.exec(t);
  if (weekMatch && weekMatch.index != null) {
    if (!weeksRaw) {
      weeksRaw = weekMatch[0]
        .replace(/[（(]周[）)]/g, '周')
        .replace(/[（(]([单双全])周[）)]/g, '($1周)');
    }
    if (!teacher) {
      const name = courseName.replace(/\s+/g, '');
      let prefix = t.slice(0, weekMatch.index);
      if (name && prefix.startsWith(name)) prefix = prefix.slice(name.length);
      // 课程属性（如截图中的 (V)）位于课程名和教师之间，不是教师姓名。
      teacher = prefix.replace(/^(?:[（(][^（）()]*[）)])+/, '').replace(/^@/, '');
    }
    if (!room) {
      const sectionRe =
        /\[\d+(?:[-—~,，]\d+)*节?\]节?|[（(]\d+(?:[-—~,，]\d+)+[）)]节|第\d+(?:[-—~至]\d+)?节/;
      const sectionMatch = sectionRe.exec(t);
      const afterWeek = weekMatch.index + weekMatch[0].length;
      if (sectionMatch && sectionMatch.index != null && sectionMatch.index > afterWeek) {
        room = t
          .slice(afterWeek, sectionMatch.index)
          .replace(/^[,，;；]+|[,，;；]+$/g, '');
      } else if (sectionMatch && sectionMatch.index != null && sectionMatch.index <= afterWeek) {
        // 节次在周次前面的模板（如 "1-16周[01-02节]三教201"）：取节次后面的地点
        const tail = t.slice(Math.max(afterWeek, sectionMatch.index + sectionMatch[0].length));
        const cleanedTail = tail.replace(/^[,，;；@]+/, '').replace(/^地点[:：]/, '').trim();
        if (cleanedTail && !/^(?:星期|周)[一二三四五六日天]$/.test(cleanedTail)) {
          room = cleanedTail;
        }
      }
    }
  }
  return { teacher, weeksRaw, sections: parseSections(t), room };
}

function regexGroup(source: string, re: RegExp): string | null {
  const m = re.exec(source);
  return m ? m[1] : null;
}

function parseSections(t: string): [number, number] | null {
  // 支持强智 2/3/4 连节：[01-02]节、[01-02-03节]、[09-10-11]节、[01,02,03节]、(01-02)节
  const multiBracket =
    /\[(\d+(?:\s*[-—~,，]\s*\d+)+)\s*节?\]节?/.exec(t) ||
    /\[(\d+)\s*节?\]节/.exec(t) ||
    /[（(](\d+(?:\s*[-—~,，]\s*\d+)+)\s*[）)]节/.exec(t);
  if (multiBracket) {
    const nums = (multiBracket[1].match(/\d+/g) ?? []).map(Number).filter((n) => n >= 1 && n <= 16);
    if (nums.length > 0) return [Math.min(...nums), Math.max(...nums)];
  }
  const range = /第(\d+)\s*[-—~至]\s*(\d+)\s*节/.exec(t);
  if (range) return [Number(range[1]), Number(range[2])];
  const single = /第(\d+)节/.exec(t);
  if (single) return [Number(single[1]), Number(single[1])];
  const pair = /(\d+)[-—~](\d+)节/.exec(t);
  if (pair) return [Number(pair[1]), Number(pair[2])];
  return null;
}

const BIG_SECTION_MAP: Record<string, [number, number]> = {
  一: [1, 2],
  '1': [1, 2],
  二: [3, 4],
  '2': [3, 4],
  三: [5, 6],
  '3': [5, 6],
  四: [7, 8],
  '4': [7, 8],
  五: [9, 10],
  '5': [9, 10],
  六: [11, 12],
  '6': [11, 12],
};

/** 仅用于验证过的表格节次标签（如 0102节 / 1-2 / 第一大节 / 第一大节 0102节 / 第1-2节 08:00-09:40）；识别不出返回 null，绝不瞎猜第 1 节 */
export function parseRowSectionLabel(label?: string): [number, number] | null {
  if (!label) return null;
  const t = label
    .replace(/\d{1,2}:\d{2}\s*[-—~至]?\s*\d{1,2}:\d{2}/g, '')
    .replace(/[\s()[\]【】]/g, '');
  const fourAny = /(\d{2})(\d{2})节?$/.exec(t);
  if (fourAny) {
    const a = Number(fourAny[1]);
    const b = Number(fourAny[2]);
    if (a >= 1 && b >= a && b <= 16) return [a, b];
  }
  const big = /^第?([一二三四五六1-6])大节/.exec(t);
  if (big) return BIG_SECTION_MAP[big[1]] ?? null;
  const multi = /^第?(\d{1,2}(?:[-—~至,，]\d{1,2})+)节?$/.exec(t);
  if (multi) {
    const nums = (multi[1].match(/\d+/g) ?? []).map(Number).filter((n) => n >= 1 && n <= 16);
    if (nums.length >= 2) return [Math.min(...nums), Math.max(...nums)];
  }
  const one = /^第?(\d{1,2})节$/.exec(t);
  if (one) {
    const n = Number(one[1]);
    if (n >= 1 && n <= 16) return [n, n];
  }
  return null;
}

export function parseDayFromText(text: string): number | null {
  const t = (text || '').replace(/\s+/g, '');
  const m = /(?:星期([一二三四五六日天1-7])|周([一二三四五六日天]))/.exec(t);
  const ch = m?.[1] || m?.[2] || '';
  if (ch) return DAY_MAP[ch] ?? null;
  return null;
}

/** 单条课表原始项 → Course；周次或节次解析不出来整条丢弃，不兜底成第 1 节 */
export function toCourse(
  raw: RawCourseItem,
  term: string,
  kind: Course['kind'] = 'theory',
): Course | null {
  if (!raw.name) return null;
  const day = raw.day >= 1 && raw.day <= 7 ? raw.day : parseDayFromText(raw.detail);
  if (!day) return null;
  const parsed = parseDetail(raw.detail, raw.name);
  let weeks = parseWeeks(parsed.weeksRaw);
  if (weeks.length === 0 && typeof raw.week === 'number' && raw.week >= 1 && raw.week <= 30) {
    weeks = [raw.week];
  }
  if (weeks.length === 0) return null;
  const sections = parsed.sections ?? parseRowSectionLabel(raw.rowSection);
  if (!sections) return null;
  return {
    id: 0,
    term,
    name: raw.name,
    teacher: parsed.teacher,
    room: parsed.room,
    day,
    startSection: sections[0],
    endSection: sections[1],
    weeks,
    kind,
    colorIndex: colorIndexOf(raw.name),
  };
}

/** 教务页偶尔把同一课块渲染两遍，必须去重，否则双份卡片与双份提醒 */
export function dedupeCourses(list: Course[]): Course[] {
  const seen = new Set<string>();
  const out: Course[] = [];
  for (const c of list) {
    const key = `${c.name}|${c.day}|${c.startSection}|${c.endSection}|${c.weeks.join(',')}|${c.room}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

/**
 * 识别「全部课表」页面中属于实验/实践性质的课程：
 * 结合课程名与教室关键字（实验/实训/上机/课设/实验室/机房/工程训练等）。
 */
const LAB_HINT_RE = /实验|实训|上机|课设|课程设计|工程训练|金工|机房|实训室|实训中心|实践课/;

export function isLabCourseCandidate(c: Pick<Course, 'name' | 'room'>): boolean {
  return LAB_HINT_RE.test(`${c.name} ${c.room}`);
}

function courseSlotSignature(c: Pick<Course, 'name' | 'day' | 'startSection' | 'endSection' | 'room'>): string {
  return `${c.name.trim()}|${c.day}|${c.startSection}-${c.endSection}|${c.room.trim()}`;
}

/**
 * 从「全部课表 / 个人课表 / 实验课表」统一拆分理论课与实验课：
 *  - 若来自专用实验课表页（dedicatedLabPage = true），全部归入实验课并按周聚合；
 *  - 若来自「全部课表」混合页：
 *      1) 命中实验/实训/实验室等特征的课程自动归入实验课（kind = 'lab'）；
 *      2) 当处于「导入实验课表」任务且本机已有理论课时，额外把「不在已有理论课中」的课程也归入实验课，
 *         避免不含「实验」二字的实验课被漏掉；
 *      3) 其余课程保留为理论课（kind = 'theory'），实现从「全部课表」界面一次导入理论 + 实验全部课程。
 */
export function splitImportedScheduleCourses(params: {
  courses: Course[];
  taskKind: Course['kind'];
  dedicatedLabPage: boolean;
  existingTheory?: Course[];
}): { theory: Course[]; lab: Course[] } {
  const { courses, taskKind, dedicatedLabPage, existingTheory = [] } = params;
  if (dedicatedLabPage) {
    return {
      theory: [],
      lab: mergeCoursesByWeeks(courses.map((c) => ({ ...c, kind: 'lab' as const }))),
    };
  }

  const existingTheorySigs = new Set(existingTheory.map((c) => courseSlotSignature(c)));
  const theoryRaw: Course[] = [];
  const labRaw: Course[] = [];

  for (const c of courses) {
    const byHint = isLabCourseCandidate(c);
    const byDiff =
      taskKind === 'lab' && existingTheorySigs.size > 0 && !existingTheorySigs.has(courseSlotSignature(c));
    if (byHint || byDiff) {
      labRaw.push({ ...c, kind: 'lab' });
    } else {
      theoryRaw.push({ ...c, kind: 'theory' });
    }
  }

  // 用户在「全部课表」发起实验课导入但没有任何课程命中关键词且本机尚无理论课时，
  // 不丢弃数据：同时保留提取结果（作为理论课入库，避免空手而归）。
  return {
    theory: dedupeCourses(theoryRaw),
    lab: mergeCoursesByWeeks(labRaw),
  };
}

/**
 * 参照 JUWPHub SyjxScheduleParser.toCourses：把周表中同一门实验课分散在各周的块
 * 按 (name, day, startSection, endSection, room, teacher) 合并为一条多周课程。
 */
export function mergeCoursesByWeeks(list: Course[]): Course[] {
  const grouped = new Map<string, Course>();
  for (const c of list) {
    const key = `${c.term}|${c.kind}|${c.name}|${c.day}|${c.startSection}|${c.endSection}|${c.room}|${c.teacher}`;
    const prev = grouped.get(key);
    if (!prev) {
      grouped.set(key, { ...c, weeks: [...new Set(c.weeks)].sort((a, b) => a - b) });
    } else {
      const merged = new Set([...prev.weeks, ...c.weeks]);
      prev.weeks = [...merged].sort((a, b) => a - b);
    }
  }
  return dedupeCourses([...grouped.values()]);
}

/* ------------------------------------------------------------------ *
 * 课表 HTML 解析（第 33 轮）
 *
 * 强智 `xskb_list.do` 返回的是整页 HTML 表格，不是 JSON。这里不依赖 DOM，
 * 用正则把 `<table>` 拆成行/单元格再按列序推星期 —— 与 wakeup 课程表同一口径：
 * 先拿到 HTML，再离线解析，避免「必须停在课表页才能注入」的脆弱前提。
 *
 * 列序规则：第 0 列是节次标签（1-2 / 3-4 …），1–7 列是周一至周日。
 * 合并单元格必须按 rowspan/colspan 占位，否则合并行之后的星期整体前移。
 * ------------------------------------------------------------------ */

interface HtmlBlock {
  name: string;
  detail: string;
}

interface HtmlCell {
  text: string;
  colspan: number;
  rowspan: number;
  /** th 表头单元格，用于逐行跳过任意位置的表头 */
  header: boolean;
  /** 单元格里每个课块（`<li>` 或 `<div class=kbcontent>`）的文本，按出现顺序 */
  blocks: string[];
  /** 结构化课块（强智 #kbtable 的 `<div class=kbcontent>` + `<font title="老师|周次(节次)|教室">`） */
  structured: HtmlBlock[];
  /** 按 `<br>` 拆分的分段文本（供列表视图 `#tbKxkc` 配对时间/地点使用） */
  brParts: string[];
}

/** 去掉标签、解实体、压缩空白 */
function htmlText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function attrNum(tag: string, name: string): number {
  const m = new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, 'i').exec(tag);
  const n = m ? Number(m[1]) : 1;
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** 把一张表拆成「行 → 单元格」，保留 colspan/rowspan、结构化课块与 `<br>` 分段 */
function parseTableRows(tableHtml: string): HtmlCell[][] {
  const rows: HtmlCell[][] = [];
  const parseStructuredChunk = (chunkHtml: string): HtmlBlock | null => {
    if (!/<font\b[^>]*title\s*=/i.test(chunkHtml)) {
      // 无 <font title> 且无 @ 符号时，按 <br> 分行提取首行为课程名（防止无 @ 课块把整格当课程名）
      if (!/[@＠]/.test(chunkHtml) && /<br\s*\/?>/i.test(chunkHtml)) {
        const lines = chunkHtml
          .split(/<br\s*\/?>/gi)
          .map((seg) => htmlText(seg))
          .filter((seg) => seg.length > 0 && !/^[-—=_]{4,}$/.test(seg));
        if (lines.length >= 2) {
          const first = lines[0];
          const joined = lines.join(' ');
          if (/周|节/.test(joined)) return { name: first, detail: joined };
        }
      }
      return null;
    }
    const readFont = (titleRe: RegExp): string => {
      const fRe = /<font\b[^>]*title\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/font>/gi;
      let fm: RegExpExecArray | null;
      while ((fm = fRe.exec(chunkHtml))) {
        if (titleRe.test(fm[1].trim())) {
          const val = htmlText(fm[2]);
          if (val) return val;
        }
      }
      return '';
    };
    const teacher = readFont(/^(?:老师|教师|授课教师)$/);
    const weeks = readFont(/周次/);
    const room = readFont(/^(?:教室|地点|上课地点)$/);
    const withoutFonts = chunkHtml.replace(/<font\b[^>]*>[\s\S]*?<\/font>/gi, '');
    const directLines = withoutFonts
      .split(/<br\s*\/?>/gi)
      .map((seg) => htmlText(seg))
      .filter((seg) => seg.length > 0 && !/^[-—=_]{4,}$/.test(seg));
    let secStr = '';
    let courseName = '';
    for (const ln of directLines) {
      const secM = /\[(\d+(?:\s*[-—~,，]\s*\d+)*)\s*节?\]节?/.exec(ln);
      if (secM) {
        if (!secStr) secStr = `[${secM[1].replace(/\s+/g, '')}]节`;
        const rest = ln.replace(secM[0], '').trim();
        if (!courseName && rest && !/^(?:节次|星期|周)/.test(rest)) courseName = rest;
        continue;
      }
      if (!courseName) courseName = ln;
    }
    if (!courseName) return null;
    if (!weeks && !secStr) return null;
    const detailParts: string[] = [];
    if (teacher) detailParts.push(`老师:${teacher}`);
    if (weeks || secStr) detailParts.push(`时间:${weeks}${secStr}`);
    if (room) detailParts.push(`地点:${room}`);
    return { name: courseName, detail: detailParts.join(';') };
  };

  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let tr: RegExpExecArray | null;
  while ((tr = trRe.exec(tableHtml))) {
    const cells: HtmlCell[] = [];
    const tdRe = /<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let td: RegExpExecArray | null;
    while ((td = tdRe.exec(tr[1]))) {
      const tag = `<${td[1]}${td[2]}>`;
      const inner = td[3];
      // 课块：强智用 <li>，湖工商 #kbtable 用 <div class="kbcontent">（长版，隐藏）与 <div class="kbcontent1">（短版，显示）
      const blocks: string[] = [];
      const structured: HtmlBlock[] = [];
      const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let li: RegExpExecArray | null;
      while ((li = liRe.exec(inner))) {
        const t = htmlText(li[1]);
        if (t) blocks.push(t);
      }
      if (blocks.length === 0) {
        // 严格只选一套模板（优先含教师与显式节次的详细 div.kbcontent，缺失时才降级到 kbcontent1），绝不重复计两份课
        const detailChunks: string[] = [];
        const briefChunks: string[] = [];
        const divRe = /<div\b[^>]*class\s*=\s*["']([^"']*kbcontent[^"']*)["'][^>]*>([\s\S]*?)<\/div>/gi;
        let dv: RegExpExecArray | null;
        while ((dv = divRe.exec(inner))) {
          const cls = dv[1];
          const chunks = dv[2].split(/<hr\b[^>]*>|-{5,}/gi);
          for (const ch of chunks) {
            if (!htmlText(ch)) continue;
            if (/\bkbcontent\b/.test(cls) && !/\bkbcontent1\b/.test(cls)) detailChunks.push(ch);
            else briefChunks.push(ch);
          }
        }
        let pickedChunks = briefChunks;
        if (detailChunks.length > 0) pickedChunks = detailChunks;
        for (const ch of pickedChunks) {
          const parsed = parseStructuredChunk(ch);
          if (parsed) {
            structured.push(parsed);
          } else {
            const t = htmlText(ch);
            if (t) blocks.push(t);
          }
        }
      }
      const text = htmlText(inner);
      if (blocks.length === 0 && structured.length === 0 && text) {
        const chunks = inner.split(/<hr\b[^>]*>|-{5,}/gi);
        for (const ch of chunks) {
          const parsed = parseStructuredChunk(ch);
          if (parsed) {
            structured.push(parsed);
          } else {
            const t = htmlText(ch);
            if (t) blocks.push(t);
          }
        }
      }
      const brParts = inner
        .split(/<br\s*\/?>/gi)
        .map((seg) => htmlText(seg))
        .filter((seg) => seg.length > 0);
      cells.push({
        text,
        colspan: attrNum(tag, 'colspan'),
        rowspan: attrNum(tag, 'rowspan'),
        header: td[1].toLowerCase() === 'th',
        blocks,
        structured,
        brParts,
      });
    }
    if (cells.length > 0) rows.push(cells);
  }
  return rows;
}

/** 从课块文本里取课程名：强智把课名放在最前面，后面跟 @老师 / 周次 / 地点 */
function courseNameOf(block: string): string {
  const head = block.split(/[@＠]/)[0] ?? '';
  const cleaned = head
    .replace(/\([^)]*\)|（[^）]*）/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || head.trim();
}

/** 节次标签只匹配完整首格，不能用「包含节」判断，否则课程详情会冒充节次列。 */
function isSectionLabel(text: string): boolean {
  const t = text
    .replace(/\d{1,2}:\d{2}\s*[-—~至]?\s*\d{1,2}:\d{2}/g, '')
    .replace(/[\s()[\]【】]/g, '');
  return /^(?:第?[一二三四五六1-6]大节)?(?:第)?(?:\d{1,2}(?:[-—~至]\d{1,2})?|\d{4}|[一二三四五六1-6]大)节?$/.test(t);
}

/** 表级判定：无节次列的实验/精简课表 base=0，普通理论课表 base=1。 */
function detectSectionBase(rows: HtmlCell[][]): number {
  for (let i = 0; i < Math.min(rows.length, 6); i += 1) {
    const first = (rows[i][0]?.text ?? '').replace(/\s+/g, ' ').trim();
    if (/^(节次|时间|时段)$/.test(first) || isSectionLabel(first)) return 1;
  }
  return 0;
}

/** 每行都独立判断表头，不能只跳过「第一张含星期的行」。 */
function isHeaderRow(row: HtmlCell[]): boolean {
  if (row.length > 0 && row.every((cell) => cell.header)) return true;
  const texts = row.map((cell) => cell.text.replace(/\s+/g, ' ').trim());
  const weekdayCells = texts.filter((text) => /^星期[一二三四五六日天]$/.test(text)).length;
  if (weekdayCells >= 3) return true;
  return /^(节次|时间|时段|日期|上午|下午|个人课表|课程表)$/.test(texts[0] ?? '');
}

export interface ScheduleHtmlResult {
  items: RawCourseItem[];
  /** 页面里出现的学期下拉选项（value 为学期号，label 为教务原文） */
  terms: TermOption[];
  /** 扫到的课表格子数，0 表示这张 HTML 不是课表页 */
  cells: number;
  /** 表格里出现的节次标签（用于排查列序是否对得上） */
  sectionLabels: string[];
}

/**
 * 解析强智理论课表 HTML。
 *
 * 返回的 `items` 与 DOM 注入版 `ScheduleExtract.items` 同构（name/detail/day），
 * 下游 `toCourse` 与落库逻辑零改动。
 */
export function parseScheduleHtml(html: string): ScheduleHtmlResult {
  const items: RawCourseItem[] = [];
  const terms: TermOption[] = [];
  const sectionLabels: string[] = [];
  if (!html) return { items, terms, cells: 0, sectionLabels };
  // 严禁把登录壳页当课表页（实测未登录 GET /jsxsd/xskb/xskb_list.do 也会返回 HTTP 200）
  if (/userAccount|userPwd|请先登录系统/.test(html)) {
    return { items, terms, cells: 0, sectionLabels };
  }

  // 学期下拉：优先严格从 <select id/name="xnxq01id"> 读取，绝不把周次下拉 <select id="zc"> (1..30) 误当作学期。
  const termSelectMatch = /<select\b[^>]*(?:id|name)\s*=\s*["']?xnxq01i?d["']?[^>]*>([\s\S]*?)<\/select>/i.exec(html);
  let optScope = html;
  if (termSelectMatch) optScope = termSelectMatch[1];
  const optRe = /<option\b[^>]*value\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/option>/gi;
  let opt: RegExpExecArray | null;
  while ((opt = optRe.exec(optScope))) {
    const value = (opt[1] ?? opt[2] ?? opt[3] ?? '').trim();
    const label = htmlText(opt[4] ?? '');
    if (!value || !label) continue;
    if (!termSelectMatch && !/^\d{4}-\d{4}-\d$/.test(value)) continue;
    terms.push({ value, label, selected: /\bselected\b/i.test(opt[0]) });
  }

  const tables = html.match(/<table\b[\s\S]*?<\/table>/gi) ?? [];
  const tableMeta = (table: string) => {
    const strong = /id\s*=\s*["']?kbtable["']?|kbcontent|kbDataTd|kbgrid|courselists|qz-hasCourse/i.test(table);
    let score = strong ? 200 : 0;
    const trs = table.match(/<tr\b/gi)?.length ?? 0;
    const weekdays = table.match(/星期[一二三四五六日天]/g)?.length ?? 0;
    score += trs;
    score += weekdays * 5;
    score += Math.min(30, (table.match(/周/g)?.length ?? 0) * 2);
    return { score, weekdays, strong };
  };
  /** 大行数导航表不再入选：必须有课表专属结构（含 #kbtable / .kbcontent），或至少 4 个星期表头。 */
  const candidates = tables
    .filter((table) => /<td/i.test(table))
    .map((table) => ({ table, meta: tableMeta(table) }))
    .filter(({ meta }) => meta.strong || meta.weekdays >= 4)
    .sort((a, b) => b.meta.score - a.meta.score);
  const target = candidates[0]?.table ?? '';
  console.log('[parsers] 挑表', {
    tables: tables.length,
    accepted: candidates.length,
    score: candidates[0]?.meta.score ?? 0,
    rows: target ? (target.match(/<tr\b/gi)?.length ?? 0) : 0,
    length: target.length,
  });

  // 兜底：若页面为教务列表视图 <table id="tbKxkc">（8 列：学年学期/课程号/课程名称/班级/学分/上课时间/上课地点/授课教师）
  if (!target) {
    const listTable = tables.find((t) => /id\s*=\s*["']?tbKxkc["']?/i.test(t)) ?? '';
    if (listTable) {
      const listRows = parseTableRows(listTable);
      let listCells = 0;
      for (let ri = 1; ri < listRows.length; ri += 1) {
        const row = listRows[ri];
        if (!row || row.length < 8 || row.every((c) => c.header)) continue;
        const courseName = (row[2]?.text ?? '').trim();
        const teacher = (row[7]?.text ?? '').trim();
        const timeSegs = row[5]?.brParts ?? [];
        const roomSegs = row[6]?.brParts ?? [];
        if (!courseName || timeSegs.length === 0) continue;
        for (let k = 0; k < timeSegs.length; k += 1) {
          const tSeg = timeSegs[k] ?? '';
          let rSeg = '';
          if (k < roomSegs.length) rSeg = roomSegs[k];
          if (!tSeg) continue;
          const detailParts: string[] = [];
          if (teacher) detailParts.push(`老师:${teacher}`);
          detailParts.push(`时间:${tSeg}`);
          if (rSeg) detailParts.push(`地点:${rSeg}`);
          const listItem: RawCourseItem = { name: courseName, detail: detailParts.join(';'), day: 0 };
          items.push(listItem);
          listCells += 1;
        }
      }
      return { items, terms, cells: listCells, sectionLabels };
    }
    console.log('[parsers] 课表 HTML 里没有可识别的表格', {
      length: html.length,
      tables: tables.length,
      illegal: /非法访问|no-open|无权限/.test(html),
      login: /userAccount|userPwd|lyuapServer/.test(html),
      head: html.slice(0, 160).replace(/\s+/g, ' '),
    });
    return { items, terms, cells: 0, sectionLabels };
  }

  const rows = parseTableRows(target);
  const carry: Record<number, number> = {};
  const base = detectSectionBase(rows);
  let cells = 0;
  let headerSkipped = false;
  let rowSecCarry = '';
  let rowSecLeft = 0;

  for (const row of rows) {
    /** 每处理一行才消耗一次 rowspan，包括中间出现的表头行。 */
    for (const key of Object.keys(carry)) {
      const left = carry[Number(key)] - 1;
      if (left <= 0) delete carry[Number(key)];
      else carry[Number(key)] = left;
    }
    if (rowSecLeft > 0) {
      rowSecLeft -= 1;
      if (rowSecLeft <= 0) rowSecCarry = '';
    }
    if (isHeaderRow(row)) {
      headerSkipped = true;
      continue;
    }
    // 跳过 #kbtable 末尾备注行（如 `<td>备注</td><td colspan="7">...</td>`）
    const firstRaw = (row[0]?.text ?? '').replace(/[:：\s]/g, '');
    if (/^(备注|说明|注)$/.test(firstRaw) || (row.length <= 2 && (row[row.length - 1]?.colspan ?? 1) >= 5)) {
      continue;
    }

    let col = 0;
    let rowSection = rowSecCarry;
    for (const cell of row) {
      while (carry[col] > 0) col += 1;
      /** rowspan 必须覆盖 colspan 的全部列，不能只给起始列占位。 */
      if (cell.rowspan > 1) {
        for (let offset = 0; offset < cell.colspan; offset += 1) {
          carry[col + offset] = cell.rowspan;
        }
      }
      const day = col - base + 1;
      if (base === 1 && col === 0) {
        if (cell.text) {
          sectionLabels.push(cell.text);
          if (isSectionLabel(cell.text)) {
            rowSection = cell.text;
            if (cell.rowspan > 1) {
              rowSecCarry = cell.text;
              rowSecLeft = cell.rowspan;
            }
          }
        }
      } else if (day >= 1 && day <= 7) {
        let added = false;
        if (cell.structured.length > 0) {
          for (const sb of cell.structured) {
            if (!sb.name || /^(星期[一二三四五六日天]|上午|下午|节次|时间|时段)$/.test(sb.name)) continue;
            const sItem: RawCourseItem = { name: sb.name, detail: sb.detail, day };
            if (rowSection) sItem.rowSection = rowSection;
            items.push(sItem);
            added = true;
          }
        } else {
          for (const block of cell.blocks) {
            const name = courseNameOf(block);
            if (!name || /^(星期[一二三四五六日天]|上午|下午|节次|时间|时段)$/.test(name)) continue;
            /** 没有周次和节次的说明文字不是课程，避免导航/备注让 cells 虚高。 */
            if (!/周|节/.test(block)) continue;
            const bItem: RawCourseItem = { name, detail: block, day };
            if (rowSection) bItem.rowSection = rowSection;
            items.push(bItem);
            added = true;
          }
        }
        /** cells 是有课程内容的格子数；一格两门课仍只算一个格子。 */
        if (added) cells += 1;
      }
      col += cell.colspan;
    }
  }
  console.log('[parsers] 课表表格解析', {
    rows: rows.length,
    base,
    cells,
    items: items.length,
    headerSkipped,
    sectionLabels: sectionLabels.slice(0, 4),
  });
  return { items, terms, cells, sectionLabels };
}

/**
 * 解析实验课表 HTML：结构是普通列表/表格，没有星期列，
 * 星期与节次都写在文本里（`星期一 第3-4节`），交给 `toCourse` 从 detail 里推。
 */
export function parseLabScheduleHtml(html: string): ScheduleHtmlResult {
  const items: RawCourseItem[] = [];
  const terms: TermOption[] = [];
  if (!html) return { items, terms, cells: 0, sectionLabels: [] };

  const optRe = /<option\b[^>]*value\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/option>/gi;
  let opt: RegExpExecArray | null;
  while ((opt = optRe.exec(html))) {
    const value = opt[1].trim();
    const label = htmlText(opt[2]);
    if (value && label) terms.push({ value, label, selected: /selected/i.test(opt[0]) });
  }

  const rows = parseTableRows(html);
  const headerRow = rows.find((row) =>
    row.some((cell) => /课程|名称|实验项目/.test(cell.text)) && row.some((cell) => /时间|星期/.test(cell.text)),
  );
  const nameIndex = headerRow?.findIndex((cell) => /课程|名称|实验项目/.test(cell.text)) ?? -1;
  const timeIndex = headerRow?.findIndex((cell) => /时间|星期/.test(cell.text)) ?? -1;
  let cells = 0;

  for (const row of rows) {
    if (row === headerRow || row.every((cell) => cell.header)) continue;
    const joined = row.map((cell) => cell.text).join(' ');
    let name = '';
    if (headerRow && nameIndex >= 0 && timeIndex >= 0) {
      /** 有表头时严格按列取值，课程列为空不能用后面的地点/教师顶替。 */
      const timeText = row[timeIndex]?.text ?? '';
      if (!/(星期|周)[一二三四五六日天]/.test(timeText)) continue;
      name = (row[nameIndex]?.text ?? '').trim();
    } else {
      /** 无表头模板至少要有课程、时间、地点三列，且课程列必须在时间列之前。 */
      if (row.length < 3) continue;
      const dayIndex = row.findIndex((cell) => /(星期|周)[一二三四五六日天]/.test(cell.text));
      if (dayIndex < 1) continue;
      name = row.slice(0, dayIndex).map((cell) => cell.text.trim())
        .find((text) => text && text.length > 1 && !/^\d+$/.test(text)) ?? '';
    }
    if (!name) continue;
    items.push({ name: courseNameOf(name), detail: joined, day: 0 });
    cells += 1;
  }
  return { items, terms, cells, sectionLabels: [] };
}

/** 强智 layui 表格接口统一响应：{ code, count, data: { rows, ... } } 或 { rows } */
export function parseLayuiPage<T>(text: string): LayuiPage<T> {
  if (!text) throw new Error('空响应');
  if (text.startsWith('ERR:')) throw new Error(text.slice(4));
  if (text.trimStart().startsWith('<')) {
    throw new Error('返回的是登录页，教务会话已失效，请重新登录后再导入');
  }
  let root: Record<string, unknown>;
  try {
    root = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('接口返回不是合法 JSON');
  }
  const data = (root.data ?? root) as Record<string, unknown>;
  const rowsSource = data.rows ?? data.data ?? root.rows ?? [];
  const rows = Array.isArray(rowsSource) ? (rowsSource as T[]) : [];
  const count = Number(data.count ?? root.count ?? rows.length) || rows.length;
  const term = typeof root.term === 'string' ? root.term : typeof data.term === 'string' ? data.term : undefined;
  return { count, rows, term };
}

interface RawScoreRow {
  kc_mc?: string;
  xnxqid?: string;
  kch?: string;
  ksdw?: string;
  xf?: number | string;
  zxs?: number | string;
  ksfs?: string;
  kcsx?: string;
  kcxzmc?: string;
  zcj?: number | string;
  zcjstr?: string;
  jd?: number | string;
  ksxz?: string;
  kz?: string;
}

export function parseScorePage(text: string): LayuiPage<ScoreRecord> {
  const page = parseLayuiPage<RawScoreRow>(text);
  const records = page.rows
    .filter((r) => (r.kc_mc ?? '').trim().length > 0)
    .map<ScoreRecord>((r, i) => ({
      id: i,
      term: (r.xnxqid ?? '').trim(),
      courseNo: (r.kch ?? '').trim(),
      name: (r.kc_mc ?? '').trim(),
      unit: (r.ksdw ?? '').trim(),
      credit: num(r.xf) ?? 0,
      hours: num(r.zxs) ?? 0,
      examForm: (r.ksfs ?? '').trim(),
      category: (r.kcxzmc ?? r.kcsx ?? '').trim(),
      score: num(r.zcj),
      scoreStr: (r.zcjstr ?? '').trim(),
      gradePoint: num(r.jd),
      status: (r.ksxz ?? '').trim(),
      pendingReview: r.kz === '1',
    }));
  return { count: page.count, rows: records, term: page.term };
}

interface RawExamRow {
  kskcmc?: string;
  kssj?: string;
  jsxm?: string;
  js_mc?: string;
  ksxq?: string;
  xqmc?: string;
  zwh?: string;
  ksccmc?: string;
  kch?: string;
  xnxqid?: string;
}

const EXAM_TIME_RE = /(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})\s*[~～\-—]\s*(\d{1,2}:\d{2})/;

export function parseExamPage(text: string, fallbackTerm: string): LayuiPage<ExamEntry> {
  const page = parseLayuiPage<RawExamRow>(text);
  const exams = page.rows
    .filter((r) => (r.kskcmc ?? '').trim().length > 0)
    .map<ExamEntry>((r, i) => {
      const m = EXAM_TIME_RE.exec(r.kssj ?? '');
      return {
        id: i,
        term: (r.xnxqid ?? fallbackTerm ?? '').trim(),
        courseNo: (r.kch ?? '').trim(),
        name: (r.kskcmc ?? '').trim(),
        teacher: (r.jsxm ?? '').trim(),
        room: (r.js_mc ?? '').trim(),
        campus: (r.ksxq ?? r.xqmc ?? '').trim(),
        date: m?.[1] ?? '',
        startTime: m?.[2] ?? '',
        endTime: m?.[3] ?? '',
        seatNo: (r.zwh ?? '').trim(),
        sessionNo: (r.ksccmc ?? '').trim(),
      };
    });
  return { count: page.count, rows: exams, term: page.term };
}

/**
 * 学籍卡解析：姓名走 `<label>姓名</label>…<input value="">`，
 * 班级 / 学号走顶栏 detiailtextItem 明文标签（强智模板拼写就是 detiailtextItem）。
 */
export function parseStudentCard(html: string): StudentCard | null {
  const inputAfter = (label: string): string => {
    const re = new RegExp(
      `<label[^>]*>\\s*${escapeRe(label)}\\s*</label>[\\s\\S]{0,400}?value\\s*=\\s*"([^"]*)"`,
      'i',
    );
    return (re.exec(html)?.[1] ?? '').trim();
  };
  const detailItem = (label: string): string => {
    const re = new RegExp(
      `detiailtextItem[^>]*>\\s*${escapeRe(label)}\\s*[：:]\\s*([^<]+?)\\s*<`,
      'i',
    );
    return (re.exec(html)?.[1] ?? '').trim();
  };
  const name = inputAfter('姓名') || detailItem('姓名');
  if (!name) return null;
  return {
    name,
    studentId: detailItem('学号'),
    className: detailItem('班级'),
    college: detailItem('院系'),
    major: detailItem('专业'),
    duration: detailItem('学制'),
  };
}

/** 教务学期文本（2025-2026学年第1学期）→ 学期号（2025-2026-1） */
export function normalizeTerm(text: string): string {
  const t = (text ?? '').replace(/\s/g, '');
  const m = /(\d{4})\s*[-—~]\s*(\d{4})学年?第?(\d)/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const direct = /(\d{4}-\d{4}-\d)/.exec(t);
  return direct ? direct[1] : '';
}

export function termLabel(term: string): string {
  if (!term) return '全部学期';
  const m = /^(\d{4})-(\d{4})-(\d)$/.exec(term);
  if (!m) return term;
  return `${m[1]}–${m[2]}学年 第${m[3]}学期`;
}

/** 学期号 → 该学期首周周一（用于周次计算） */
export function termStartHint(term: string): string | null {
  const m = /^(\d{4})-(\d{4})-(\d)$/.exec(term);
  if (!m) return null;
  return m[3] === '1' ? `${m[1]}-09-01` : `${m[2]}-03-01`;
}

export interface TeachingCalendarInfo {
  term: string;
  /** 第 1 周周一 YYYY-MM-DD */
  termStart: string;
  totalWeeks: number;
}

function alignYmdToMonday(ymd: string): string {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(ymd.trim());
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return '';
  const dow = d.getDay() === 0 ? 7 : d.getDay(); // 1=Mon..7=Sun
  if (dow >= 5) d.setDate(d.getDate() + (8 - dow));
  else if (dow >= 2) d.setDate(d.getDate() - (dow - 1));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isCalendarStartPlausible(term: string, startYmd: string): boolean {
  const tm = /^(\d{4})-(\d{4})-(\d)$/.exec(term);
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startYmd);
  if (!dm) return false;
  if (!tm) return true;
  const y1 = Number(tm[1]);
  const y2 = Number(tm[2]);
  const xq = tm[3];
  const sy = Number(dm[1]);
  const sm = Number(dm[2]);
  if (xq === '1') {
    return sy === y1 && sm >= 8 && sm <= 10;
  }
  if (xq === '2') {
    return sy === y2 && sm >= 1 && sm <= 4;
  }
  return sy >= y1 && sy <= y2;
}

/**
 * 解析强智教务官方「教学周历」HTML（`/jsxsd/jxzl/jxzl_query`）。
 *
 * 兼容强智常见两种周历渲染：
 *  1) 单元格带 `title="2026年09月07日"` 或 `title="2026-09-07"`（最精准，每格自带完整公历日期）；
 *  2) 首列周次（`1` / `第1周`）+ 某列年月标记（`2026年9月` / `2026-09`）+ 7 列日期数字（`7..13`）。
 * 自动排除登录页/非法访问页，并校验提取日期是否落在该学期的合理月份区间内。
 */
export function parseTeachingCalendarHtml(html: string, expectedTerm = ''): TeachingCalendarInfo | null {
  if (!html || typeof html !== 'string') return null;
  if (/userAccount|userPwd|请先登录系统|非法访问/.test(html)) return null;

  // 1) 提取页面实际展示的学期号
  let pageTerm = '';
  const selMatch = /<select[^>]*(?:id|name)=["']?xnxq01id["']?[^>]*>([\s\S]*?)<\/select>/i.exec(html);
  if (selMatch) {
    const optRe = /<option([^>]*)>([\s\S]*?)<\/option>/gi;
    let om: RegExpExecArray | null;
    while ((om = optRe.exec(selMatch[1]))) {
      if (!/selected/i.test(om[1])) continue;
      const valM = /value=["']?([^"'\s>]+)/i.exec(om[1]);
      const candidate = safeTerm((valM?.[1] ?? '').trim()) || normalizeTerm(om[2].replace(/<[^>]+>/g, ''));
      if (candidate) {
        pageTerm = candidate;
        break;
      }
    }
  }
  if (!pageTerm) {
    const bodyTerm = /\b(20\d{2}-20\d{2}-[12])\b/.exec(html);
    if (bodyTerm) pageTerm = bodyTerm[1];
  }
  const term = pageTerm || safeTerm(expectedTerm) || normalizeTerm(expectedTerm);
  if (expectedTerm && pageTerm && safeTerm(expectedTerm) && pageTerm !== safeTerm(expectedTerm)) {
    // 教务返回了另一学期的周历，切勿拿别的学期起点覆盖当前导入学期
    return null;
  }

  // 2) 扫描 <tr> 行：按周次抽取第 1 周日期与最大周数
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trM: RegExpExecArray | null;
  let week1Date = '';
  let maxWeek = 0;
  let currentYm: { y: number; m: number } | null = null;
  const weekDates = new Map<number, string>();

  while ((trM = trRe.exec(html))) {
    const rowHtml = trM[1];
    const cellRe = /<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi;
    const cells: Array<{ attrs: string; text: string }> = [];
    let cm: RegExpExecArray | null;
    while ((cm = cellRe.exec(rowHtml))) {
      const txt = cm[2]
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      cells.push({ attrs: cm[1], text: txt });
    }
    if (cells.length < 3) continue;

    // 追踪行内或前导列的年月标签（如 2026年09月 / 2026-09）
    for (const c of cells) {
      const ym = /(20\d{2})\s*[年\-/.]\s*(\d{1,2})\s*月?/.exec(c.text);
      if (ym) {
        const y = Number(ym[1]);
        const mo = Number(ym[2]);
        if (mo >= 1 && mo <= 12) currentYm = { y, m: mo };
      }
    }

    // 识别该行的周次号（通常在第 0 列或第 1 列：如 "1"、"第1周"）
    let weekNum = 0;
    for (let i = 0; i < Math.min(2, cells.length); i += 1) {
      const wm = /^第?\s*(\d{1,2})\s*周?$/.exec(cells[i].text);
      if (wm) {
        const n = Number(wm[1]);
        if (n >= 1 && n <= 30) {
          weekNum = n;
          break;
        }
      }
    }
    if (weekNum === 0) continue;

    // 方法 A：优先取单元格 title / 文本里的完整公历日期（YYYY年MM月DD日 / YYYY-MM-DD）
    const fullDates: string[] = [];
    for (const c of cells) {
      const titleM = /title=["']([^"']+)["']/i.exec(c.attrs);
      const src = titleM ? `${titleM[1]} ${c.text}` : c.text;
      const dm = /(20\d{2})\s*[年\-/.]\s*(\d{1,2})\s*[月\-/.]\s*(\d{1,2})\s*日?/.exec(src);
      if (dm) {
        const y = Number(dm[1]);
        const mo = Number(dm[2]);
        const da = Number(dm[3]);
        if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
          fullDates.push(`${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`);
        }
      }
    }

    if (fullDates.length > 0) {
      maxWeek = Math.max(maxWeek, weekNum);
      if (!weekDates.has(weekNum)) {
        weekDates.set(weekNum, fullDates[0]);
      }
      if (weekNum === 1 && !week1Date) {
        week1Date = fullDates[0];
      }
      continue;
    }

    // 方法 B：无 title 日期时，若本行存在 5..7 个纯日数字且已知年月，拼出该周首日
    if (currentYm) {
      const dayNums: number[] = [];
      for (let i = 1; i < cells.length; i += 1) {
        if (/^\d{1,2}$/.test(cells[i].text)) {
          const dn = Number(cells[i].text);
          if (dn >= 1 && dn <= 31) dayNums.push(dn);
        }
      }
      if (dayNums.length >= 5) {
        maxWeek = Math.max(maxWeek, weekNum);
        const ymd = `${currentYm.y}-${String(currentYm.m).padStart(2, '0')}-${String(dayNums[0]).padStart(2, '0')}`;
        if (!weekDates.has(weekNum)) weekDates.set(weekNum, ymd);
        if (weekNum === 1 && !week1Date) week1Date = ymd;
      }
    }
  }

  // 若表里缺第 1 周但有其它周，反推第 1 周周一
  if (!week1Date && weekDates.size > 0) {
    const entries = [...weekDates.entries()].sort((a, b) => a[0] - b[0]);
    const [w, ymd] = entries[0];
    const aligned = alignYmdToMonday(ymd);
    if (aligned) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(aligned)!;
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      d.setDate(d.getDate() - (w - 1) * 7);
      week1Date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }

  if (!week1Date) return null;
  const termStart = alignYmdToMonday(week1Date);
  if (!termStart || !isCalendarStartPlausible(term, termStart)) return null;
  const totalWeeks = maxWeek >= 10 && maxWeek <= 30 ? maxWeek : 20;
  return { term, termStart, totalWeeks };
}

/** 等级制成绩里的不通过字样（「不合格」含「合格」，必须排在前面的规则先吃掉） */
const SCORE_FAIL_RE = /不及格|不合格|未通过|缺考|缓考|旷考|违纪|作弊|取消/;
const SCORE_PASS_RE = /优秀|良好|中等|及格|合格|通过/;

/**
 * 单条成绩是否通过。教务对五级制课程只返回 zcjstr（优秀/良好/…），zcj 为空，
 * 旧实现用 `score >= 60` 判定会把这些课全判成未通过 → 已获学分少算一整批课。
 */
export function isScorePassed(r: ScoreRecord): boolean {
  if (r.score != null) return r.score >= 60;
  const s = (r.scoreStr || '').replace(/\s/g, '');
  if (!s) return false;
  if (SCORE_FAIL_RE.test(s)) return false;
  // 五级制的简写「优 / 良 / 中」也要认，否则只有「优秀」这种全称才通过
  if (/^(优|良|中)$/.test(s)) return true;
  return SCORE_PASS_RE.test(s);
}

function betterScore(a: ScoreRecord, b: ScoreRecord): boolean {
  const pa = isScorePassed(a) ? 1 : 0;
  const pb = isScorePassed(b) ? 1 : 0;
  if (pa !== pb) return pa > pb;
  const sa = a.score ?? a.gradePoint ?? -1;
  const sb = b.score ?? b.gradePoint ?? -1;
  return sa > sb;
}

/**
 * 统计口径用的有效成绩：同一门课（课程号优先，缺号退化用课程名）只保留最好的一条。
 * 教务成绩表会把「正考 + 补考/重修」逐条列出，直接累加会把学分算两遍，
 * 还会用挂科那次的分把平均分和绩点压下去，与学校口径对不上。
 */
export function effectiveScores(records: ScoreRecord[]): ScoreRecord[] {
  const best = new Map<string, ScoreRecord>();
  for (const r of records) {
    const key = r.courseNo.trim() || r.name.trim();
    if (!key) continue;
    const prev = best.get(key);
    if (!prev || betterScore(r, prev)) best.set(key, r);
  }
  return [...best.values()];
}

export function scoreGpa(records: ScoreRecord[]): number | null {
  let credit = 0;
  let point = 0;
  for (const r of records) {
    if (r.gradePoint == null || r.credit <= 0) continue;
    credit += r.credit;
    point += r.gradePoint * r.credit;
  }
  if (credit <= 0) return null;
  return Math.round((point / credit) * 100) / 100;
}

export function scoreTotalCredit(records: ScoreRecord[]): number {
  return Math.round(records.filter(isScorePassed).reduce((s, r) => s + r.credit, 0) * 10) / 10;
}

export function scoreAverage(records: ScoreRecord[]): number | null {
  const valid = records.filter((r) => r.score != null);
  if (valid.length === 0) return null;
  return Math.round((valid.reduce((s, r) => s + (r.score ?? 0), 0) / valid.length) * 10) / 10;
}

/** 每学期已获学分（只算通过的课，与顶部「已获学分」同口径，两处数字才对得上） */
export function creditByTerm(records: ScoreRecord[]): { term: string; credit: number }[] {
  const map = new Map<string, number>();
  for (const r of records) {
    if (!r.term || !isScorePassed(r)) continue;
    map.set(r.term, (map.get(r.term) ?? 0) + r.credit);
  }
  return [...map.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([term, credit]) => ({ term, credit: Math.round(credit * 10) / 10 }));
}

export function filterCoursesByWeek(courses: Course[], week: number): Course[] {
  return courses.filter((c) => c.weeks.includes(week));
}

export function safeTermFor(term: string): string {
  return safeTerm(term);
}

function num(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
