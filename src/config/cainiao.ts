/**
 * 菜鸟批量查纯逻辑 —— 完整移植自 JUWPHub-3.6.0（domain/CainiaoQuery.kt）。
 *
 * 链路：`cainiao://startapp/search_alert?querySourceId=68719476739&prePath=Pasteboard&content=...`
 * 不发网络请求、不碰菜鸟账号，只负责清洗拆分运单号并交给菜鸟 App 内置路由。
 */

export const CAINIAO_PKG = 'com.cainiao.wireless';
export const CAINIAO_MAX_COUNT = 20;
export const CAINIAO_MAX_HISTORY = 5;
export const CAINIAO_MIN_LEN = 8;
export const CAINIAO_MAX_LEN = 40;

const CAINIAO_LINK_PREFIX =
  'cainiao://startapp/search_alert?querySourceId=68719476739&prePath=Pasteboard&content=';

const SEPARATORS = /[,\uFF0C\u3001;；\s\u3000\u00A0]+/;

export interface CainiaoParseResult {
  numbers: string[];
  duplicates: number;
  ignored: number;
  overflow: number;
}

function sanitizeToken(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    // 全角 ASCII（！..～）折回半角
    const c = code >= 0xff01 && code <= 0xff5e ? String.fromCharCode(code - 0xfee0) : raw[i];
    if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '-') {
      out += c;
    }
  }
  return out.replace(/^-+|-+$/g, '');
}

/**
 * 拆分并清洗输入：
 * 1. 按中英文逗号、顿号、分号、空白（含全角空格与不换行空格）切分；
 * 2. 全角转半角，保留 [A-Za-z0-9-] 并去首尾连字符；
 * 3. 长度 8~40 且至少含 1 位数字才视为运单号，否则计入 ignored；
 * 4. 大小写不敏感去重，重复计入 duplicates；
 * 5. 超过 20 条截断，超出计入 overflow。
 */
export function parseCainiaoInput(text: string): CainiaoParseResult {
  const seen = new Set<string>();
  const kept: string[] = [];
  let duplicates = 0;
  let ignored = 0;
  let overflow = 0;

  for (const raw of text.split(SEPARATORS)) {
    if (!raw.trim()) continue;
    const token = sanitizeToken(raw);
    if (token.length < CAINIAO_MIN_LEN || token.length > CAINIAO_MAX_LEN || !/\d/.test(token)) {
      ignored += 1;
      continue;
    }
    const upper = token.toUpperCase();
    if (seen.has(upper)) {
      duplicates += 1;
      continue;
    }
    seen.add(upper);
    if (kept.length >= CAINIAO_MAX_COUNT) {
      overflow += 1;
      continue;
    }
    kept.push(token);
  }
  return { numbers: kept, duplicates, ignored, overflow };
}

function encodeCainiaoToken(token: string): string {
  let out = '';
  for (let i = 0; i < token.length; i += 1) {
    const ch = token[i];
    if (/^[A-Za-z0-9\-_.]$/.test(ch)) {
      out += ch;
    } else {
      out += encodeURIComponent(ch);
    }
  }
  return out;
}

export function buildCainiaoBatchLink(numbers: string[]): string {
  return CAINIAO_LINK_PREFIX + numbers.map(encodeCainiaoToken).join(',');
}

export function cainiaoEntryOf(numbers: string[]): string {
  return numbers.join(',');
}

export function cainiaoEntryCount(entry: string): number {
  return entry.split(',').filter((s) => s.trim().length > 0).length;
}

export function pushCainiaoHistory(history: string[], entry: string): string[] {
  const clean = entry.trim();
  if (!clean) return history.slice(0, CAINIAO_MAX_HISTORY);
  return [clean, ...history.filter((h) => h !== clean)].slice(0, CAINIAO_MAX_HISTORY);
}
