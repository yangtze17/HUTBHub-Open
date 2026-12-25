/**
 * 取快递与快捷方式域模型 —— 完整移植自 JUWPHub-3.6.0（domain/Shortcuts.kt）。
 *
 * 拉起优先级：
 *  1. 显式组件（pkg + activity）
 *  2. 打开链接（uri，可选 pkg 限定宿主；限定宿主失败则去包名兜底重试）
 *  3. 仅包名（拉起应用启动页）
 */

export interface ShortcutItem {
  id: string;
  name: string;
  uri: string;
  pkg: string;
  activity: string;
  /** >= 0 为内置预设（0=拼多多 1=淘宝 2=菜鸟）；-1 为用户自定义 */
  presetIndex: number;
  icon: string;
}

export type ShortcutLaunchPlan =
  | { kind: 'explicit'; pkg: string; activity: string }
  | { kind: 'uri'; uri: string; pkg: string | null }
  | { kind: 'package'; pkg: string };

export const SHORTCUT_MAX_COUNT = 8;

export const PRESET_SHORTCUTS: readonly ShortcutItem[] = [
  {
    id: 'preset_pdd',
    name: '拼多多取件码',
    uri: 'pinduoduo://com.xunmeng.pinduoduo/mdkd/package?tab=ID_CODE',
    pkg: 'com.xunmeng.pinduoduo',
    activity: '',
    presetIndex: 0,
    icon: 'package',
  },
  {
    id: 'preset_taobao',
    name: '淘宝身份码',
    uri: 'https://pages-fast.m.taobao.com/wow/z/uniapp/1011717/last-mile-fe/end-collect-platform/identity-code',
    pkg: 'com.taobao.taobao',
    activity: '',
    presetIndex: 1,
    icon: 'package',
  },
  {
    id: 'preset_cainiao',
    name: '菜鸟取件码',
    uri: 'cainiao://startapp/take_express',
    pkg: 'com.cainiao.wireless',
    activity: '',
    presetIndex: 2,
    icon: 'package',
  },
];

export const PRESET_BRAND_STYLE: Record<number, { short: string; lightBg: string; lightFg: string; darkBg: string; darkFg: string }> = {
  0: { short: '拼', lightBg: '#FCE8E6', lightFg: '#C5221F', darkBg: '#3B1E1E', darkFg: '#F28B82' },
  1: { short: '淘', lightBg: '#FEF0E6', lightFg: '#D95B00', darkBg: '#3B2718', darkFg: '#FFB26B' },
  2: { short: '鸟', lightBg: '#E8F0FE', lightFg: '#1A73E8', darkBg: '#1E2D45', darkFg: '#8AB4F8' },
};

export function defaultShortcuts(): ShortcutItem[] {
  return PRESET_SHORTCUTS.map((item) => ({ ...item }));
}

export function normalizeShortcuts(raw: unknown): ShortcutItem[] {
  if (!Array.isArray(raw) || raw.length === 0) return defaultShortcuts();
  const valid: ShortcutItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : '';
    const name = typeof o.name === 'string' ? o.name.trim() : '';
    if (!id || !name) continue;
    valid.push({
      id,
      name,
      uri: typeof o.uri === 'string' ? o.uri.trim() : '',
      pkg: typeof o.pkg === 'string' ? o.pkg.trim() : '',
      activity: typeof o.activity === 'string' ? o.activity.trim() : '',
      presetIndex: typeof o.presetIndex === 'number' ? o.presetIndex : -1,
      icon: typeof o.icon === 'string' ? o.icon : '',
    });
  }
  return valid.length > 0 ? valid.slice(0, SHORTCUT_MAX_COUNT) : defaultShortcuts();
}

/** 校验不通过返回可读错误文案；null 表示可保存/可执行 */
export function validateShortcut(item: ShortcutItem): string | null {
  if (!item.name.trim()) return '请填写名称';
  const act = item.activity.trim();
  const pkg = item.pkg.trim();
  const uri = item.uri.trim();
  if (act) {
    if (!pkg) return '填了 Activity 必须同时填包名';
    if (!act.includes('.')) return 'Activity 需要完整类名（如 com.example.app.MainActivity）';
    if (!pkg.includes('.')) return '包名格式不对（如 com.cainiao.wireless）';
    return null;
  }
  if (uri) {
    if (!uri.includes('://')) return '链接缺少协议头（如 https:// 或 pinduoduo://）';
    if (pkg && !pkg.includes('.')) return '包名格式不对（如 com.cainiao.wireless）';
    return null;
  }
  if (pkg) {
    if (!pkg.includes('.')) return '包名格式不对（如 com.cainiao.wireless）';
    return null;
  }
  return '请填写链接、包名或 Activity 至少一项';
}

export function resolveShortcutLaunchPlan(item: ShortcutItem): ShortcutLaunchPlan | null {
  const act = item.activity.trim();
  const pkg = item.pkg.trim();
  const uri = item.uri.trim();
  if (act && pkg) return { kind: 'explicit', pkg, activity: act };
  if (uri) return { kind: 'uri', uri, pkg: pkg || null };
  if (pkg) return { kind: 'package', pkg };
  return null;
}

export function shortcutTargetSummary(item: ShortcutItem): string {
  const act = item.activity.trim();
  const pkg = item.pkg.trim();
  const uri = item.uri.trim();
  if (act && pkg) return `${pkg}/${act}`;
  if (uri) return uri;
  return pkg;
}

export function newCustomShortcutId(): string {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function moveShortcut(items: ShortcutItem[], id: string, delta: -1 | 1): ShortcutItem[] {
  const idx = items.findIndex((i) => i.id === id);
  if (idx < 0) return items;
  const target = idx + delta;
  if (target < 0 || target >= items.length) return items;
  const copy = items.slice();
  const [moved] = copy.splice(idx, 1);
  copy.splice(target, 0, moved);
  return copy;
}

export function resetShortcutPreset(items: ShortcutItem[], presetIndex: number): ShortcutItem[] {
  const preset = PRESET_SHORTCUTS.find((p) => p.presetIndex === presetIndex);
  if (!preset) return items;
  return items.map((item) => (item.presetIndex === presetIndex ? { ...preset } : item));
}
