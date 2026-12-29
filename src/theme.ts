/**
 * 严格对齐 Glasmio-0.1.7 (`GlassTokens.kt` / `GlasmioTheme.kt`) 的纯色高质感视觉令牌：
 *  - 深色：纯正 OLED 黑 `#000000` 画布 + `#1C1C1E` 哑光卡片 + `#0091FF` 苹果蓝；
 *  - 浅色：纯净分组灰 `#F2F2F6` 画布 + `#FFFFFF` 纯白卡片 + `#0088FF` 苹果蓝。
 */

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';
export type UiStyle = 'classic' | 'liquidGlass' | 'telegram';
export type ThemeAccentSource = 'preset' | 'auto24h' | 'custom' | 'wallpaper';
export const THEME_ACCENT_ROTATE_INTERVAL_MS = 24 * 60 * 60 * 1000;
export type ThemeAccentId =
  | 'blue'
  | 'emerald'
  | 'lavender'
  | 'rose'
  | 'amber'
  | 'cyan'
  | 'crimson'
  | 'graphite';

export interface ThemeAccentPreset {
  id: ThemeAccentId;
  label: string;
  /** 预览色块（浅色 / 深色） */
  swatchLight: string;
  swatchDark: string;
  light: {
    primary: string;
    primaryDeep: string;
    primarySoft: string;
    onPrimarySoft: string;
  };
  dark: {
    primary: string;
    primaryDeep: string;
    primarySoft: string;
    onPrimarySoft: string;
    /** Telegram 深色模式下极柔和的同色系深底调和（参考 Theme.java fillAccentValues） */
    tgBg: string;
    tgSurface: string;
    tgSurfaceAlt: string;
  };
}

/**
 * 官方 Telegram Android 8 套主题强调色（直接提取自 `Telegram-Android-master` `Theme.java` `setAccentColorOptions`）：
 * 既可在 Telegram 风格下呈现原汁原味调色盘，也可在原版简约与液态玻璃风格下全局实时生效。
 */
export const TELEGRAM_ACCENT_PRESETS: readonly ThemeAccentPreset[] = [
  {
    id: 'blue',
    label: '晴空蓝',
    swatchLight: '#298ACF',
    swatchDark: '#64B5EF',
    light: {
      primary: '#298ACF',
      primaryDeep: '#229AF0',
      primarySoft: 'rgba(41, 138, 207, 0.12)',
      onPrimarySoft: '#1E73B3',
    },
    dark: {
      primary: '#64B5EF',
      primaryDeep: '#79C4FC',
      primarySoft: 'rgba(100, 181, 239, 0.18)',
      onPrimarySoft: '#79C4FC',
      tgBg: '#151E27',
      tgSurface: '#1D2733',
      tgSurfaceAlt: '#242D39',
    },
  },
  {
    id: 'emerald',
    label: '松石绿',
    swatchLight: '#239853',
    swatchDark: '#59C36A',
    light: {
      primary: '#239853',
      primaryDeep: '#1A7D43',
      primarySoft: 'rgba(35, 152, 83, 0.12)',
      onPrimarySoft: '#1A7D43',
    },
    dark: {
      primary: '#59C36A',
      primaryDeep: '#74D884',
      primarySoft: 'rgba(89, 195, 106, 0.18)',
      onPrimarySoft: '#80DF8F',
      tgBg: '#121E18',
      tgSurface: '#1A2921',
      tgSurfaceAlt: '#22342B',
    },
  },
  {
    id: 'lavender',
    label: '丁香紫',
    swatchLight: '#7F63C3',
    swatchDark: '#927BD4',
    light: {
      primary: '#7F63C3',
      primaryDeep: '#674AA8',
      primarySoft: 'rgba(127, 99, 195, 0.12)',
      onPrimarySoft: '#674AA8',
    },
    dark: {
      primary: '#9C84E0',
      primaryDeep: '#B39DF0',
      primarySoft: 'rgba(156, 132, 224, 0.18)',
      onPrimarySoft: '#BEB0F5',
      tgBg: '#191624',
      tgSurface: '#221E30',
      tgSurfaceAlt: '#2B263C',
    },
  },
  {
    id: 'rose',
    label: '樱花粉',
    swatchLight: '#CE5E82',
    swatchDark: '#DE5E7E',
    light: {
      primary: '#CE5E82',
      primaryDeep: '#B24569',
      primarySoft: 'rgba(206, 94, 130, 0.12)',
      onPrimarySoft: '#B24569',
    },
    dark: {
      primary: '#E86E91',
      primaryDeep: '#F58AA9',
      primarySoft: 'rgba(232, 110, 145, 0.18)',
      onPrimarySoft: '#F69AB5',
      tgBg: '#20161B',
      tgSurface: '#2A1E24',
      tgSurfaceAlt: '#34262D',
    },
  },
  {
    id: 'amber',
    label: '琥珀金',
    swatchLight: '#D08E47',
    swatchDark: '#E8AE1C',
    light: {
      primary: '#C97E24',
      primaryDeep: '#A86414',
      primarySoft: 'rgba(201, 126, 36, 0.13)',
      onPrimarySoft: '#A86414',
    },
    dark: {
      primary: '#E8AE30',
      primaryDeep: '#F5C451',
      primarySoft: 'rgba(232, 174, 48, 0.18)',
      onPrimarySoft: '#F5CA66',
      tgBg: '#1F1B14',
      tgSurface: '#29241B',
      tgSurfaceAlt: '#332D22',
    },
  },
  {
    id: 'cyan',
    label: '湖水青',
    swatchLight: '#2491AD',
    swatchDark: '#4AB5D3',
    light: {
      primary: '#2491AD',
      primaryDeep: '#1A768E',
      primarySoft: 'rgba(36, 145, 173, 0.12)',
      onPrimarySoft: '#1A768E',
    },
    dark: {
      primary: '#4AB5D3',
      primaryDeep: '#6CCAE3',
      primarySoft: 'rgba(74, 181, 211, 0.18)',
      onPrimarySoft: '#7BD3EA',
      tgBg: '#121E23',
      tgSurface: '#1A2930',
      tgSurfaceAlt: '#22343D',
    },
  },
  {
    id: 'crimson',
    label: '绯红',
    swatchLight: '#CC5A58',
    swatchDark: '#E36D6B',
    light: {
      primary: '#CC5A58',
      primaryDeep: '#B04341',
      primarySoft: 'rgba(204, 90, 88, 0.12)',
      onPrimarySoft: '#B04341',
    },
    dark: {
      primary: '#E67370',
      primaryDeep: '#F3908E',
      primarySoft: 'rgba(230, 115, 112, 0.18)',
      onPrimarySoft: '#F59B99',
      tgBg: '#211616',
      tgSurface: '#2B1D1E',
      tgSurfaceAlt: '#362526',
    },
  },
  {
    id: 'graphite',
    label: '石墨灰',
    swatchLight: '#5A6B82',
    swatchDark: '#7F8FAB',
    light: {
      primary: '#5A6B82',
      primaryDeep: '#455469',
      primarySoft: 'rgba(90, 107, 130, 0.12)',
      onPrimarySoft: '#455469',
    },
    dark: {
      primary: '#899AB8',
      primaryDeep: '#A3B3CF',
      primarySoft: 'rgba(137, 154, 184, 0.18)',
      onPrimarySoft: '#B2C0D9',
      tgBg: '#16191F',
      tgSurface: '#1F232B',
      tgSurfaceAlt: '#282D36',
    },
  },
] as const;

export function isThemeAccentId(v: unknown): v is ThemeAccentId {
  return TELEGRAM_ACCENT_PRESETS.some((p) => p.id === v);
}

export function isThemeAccentSource(v: unknown): v is ThemeAccentSource {
  return v === 'preset' || v === 'auto24h' || v === 'custom' || v === 'wallpaper';
}

export function getAccentPreset(id: ThemeAccentId = 'blue'): ThemeAccentPreset {
  return TELEGRAM_ACCENT_PRESETS.find((p) => p.id === id) ?? TELEGRAM_ACCENT_PRESETS[0];
}

/** 从已有 8 套预设色中随机抽取下一套（保证不与当前色重复） */
export function pickNextRandomAccent(currentId: ThemeAccentId, rand: () => number = Math.random): ThemeAccentId {
  const pool = TELEGRAM_ACCENT_PRESETS.filter((p) => p.id !== currentId);
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rand())) * pool.length);
  return (pool[idx] ?? TELEGRAM_ACCENT_PRESETS[0]).id;
}

/** 规范化任意 #RGB / #RRGGBB（允许省略 #）为标准大写 #RRGGBB */
export function normalizeHexColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [r, g, b] = cleaned.split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`.toUpperCase();
  }
  return null;
}

function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHexColor(hex) ?? '#298ACF';
  const n = parseInt(norm.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = clampNum(alpha, 0, 1);
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(2))})`;
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const maxV = Math.max(r, g, b);
  const minV = Math.min(r, g, b);
  const l = (maxV + minV) / 2;
  const d = maxV - minV;
  if (d === 0) {
    return { h: 0, s: 0, l: Math.round(l * 100) };
  }
  const s = l > 0.5 ? d / (2 - maxV - minV) : d / (maxV + minV);
  let h = 0;
  if (maxV === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (maxV === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return {
    h: Math.round((h * 60 + 360) % 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToHex(hDeg: number, sPct: number, lPct: number): string {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = clampNum(sPct, 0, 100) / 100;
  const l = clampNum(lPct, 0, 100) / 100;
  const toByte = (v: number) =>
    clampNum(Math.round(v * 255), 0, 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  if (s === 0) {
    const c = toByte(l);
    return `#${c}${c}${c}`;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (tRaw: number) => {
    let t = tRaw;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return `#${toByte(hue2rgb(h + 1 / 3))}${toByte(hue2rgb(h))}${toByte(hue2rgb(h - 1 / 3))}`;
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * 由任意自定义色号或系统桌面壁纸主色（Material You / Monet）推导全套协调明暗主题令牌：
 *  - 浅色模式忠实保留色相并约束亮度可读区间，亮黄等高明度色自动将按钮文字切换为深墨色；
 *  - 深色模式自动提亮暗沉色相以确保 OLED 黑与深蓝石板底上高对比清晰度，并联动生成轻盈灵动深色底调。
 */
export function buildCustomAccentTone(seedHex: string, resolved: ResolvedTheme) {
  const norm = normalizeHexColor(seedHex) ?? '#298ACF';
  const { h, s, l } = hexToHsl(norm);
  const isGrayscale = s <= 6;

  if (resolved === 'dark') {
    const sat = isGrayscale ? s : clampNum(Math.max(s, 36), 30, 88);
    const lig = clampNum(l < 52 ? Math.max(l + 18, 58) : l, 56, 72);
    const primary = hslToHex(h, sat, lig);
    const primaryDeep = hslToHex(h, sat, clampNum(lig + 8, 62, 82));
    const onPrimarySoft = hslToHex(h, sat, clampNum(lig + 10, 66, 86));
    const onPrimary = relativeLuminance(primary) > 0.56 ? '#0F172A' : '#FFFFFF';
    const bgSat = isGrayscale ? 8 : clampNum(Math.round(sat * 0.34), 10, 28);
    return {
      primary,
      primaryDeep,
      primarySoft: hexToRgba(primary, 0.18),
      onPrimary,
      onPrimarySoft,
      tgBg: hslToHex(h, bgSat, 11),
      tgSurface: hslToHex(h, Math.max(6, bgSat - 2), 15),
      tgSurfaceAlt: hslToHex(h, Math.max(6, bgSat - 4), 19),
    };
  }

  const sat = isGrayscale ? s : clampNum(s, 22, 94);
  const lig = clampNum(l, 28, 56);
  const primary = hslToHex(h, sat, lig);
  const primaryDeep = hslToHex(h, sat, clampNum(lig - 9, 20, 48));
  const onPrimarySoft = hslToHex(h, sat, clampNum(Math.min(lig, 42), 24, 42));
  const onPrimary = relativeLuminance(primary) > 0.48 ? '#111827' : '#FFFFFF';
  return {
    primary,
    primaryDeep,
    primarySoft: hexToRgba(primary, 0.12),
    onPrimary,
    onPrimarySoft,
    tgBg: '#EFF1F5',
    tgSurface: '#FFFFFF',
    tgSurfaceAlt: '#E6ECF2',
  };
}

export interface ThemeColors {
  bg: string;
  surface: string;
  surfaceAlt: string;
  surfaceHigh: string;
  ink: string;
  inkSoft: string;
  muted: string;
  faint: string;
  line: string;
  lineStrong: string;

  primary: string;
  primaryDeep: string;
  primarySoft: string;
  onPrimary: string;
  onPrimarySoft: string;

  crimson: string;
  crimsonSoft: string;
  gold: string;
  goldSoft: string;
  teal: string;
  tealSoft: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warn: string;
  warnSoft: string;

  drawerBg: string;
  drawerSurface: string;
  drawerSurfaceHigh: string;
  drawerActive: string;
  drawerActiveText: string;
  drawerInk: string;
  drawerMuted: string;
  drawerLine: string;
}

export const LIGHT_COLORS: ThemeColors = {
  bg: '#F2F2F6',
  surface: '#FFFFFF',
  surfaceAlt: '#E5E5EA',
  surfaceHigh: '#D1D1D6',
  ink: '#000000',
  inkSoft: '#1C1C1E',
  muted: 'rgba(0, 0, 0, 0.56)',
  faint: 'rgba(0, 0, 0, 0.34)',
  line: 'rgba(0, 0, 0, 0.08)',
  lineStrong: 'rgba(0, 0, 0, 0.14)',

  primary: '#0088FF',
  primaryDeep: '#0066CC',
  primarySoft: 'rgba(0, 136, 255, 0.12)',
  onPrimary: '#FFFFFF',
  onPrimarySoft: '#0066CC',

  crimson: '#A81E2C',
  crimsonSoft: 'rgba(168, 30, 44, 0.10)',
  gold: '#D48000',
  goldSoft: 'rgba(212, 128, 0, 0.12)',
  teal: '#0B8A79',
  tealSoft: 'rgba(11, 138, 121, 0.11)',
  danger: '#FF3B30',
  dangerSoft: 'rgba(255, 59, 48, 0.11)',
  success: '#34C759',
  successSoft: 'rgba(52, 199, 89, 0.13)',
  warn: '#FF9500',
  warnSoft: 'rgba(255, 149, 0, 0.13)',

  drawerBg: '#F8F8FA',
  drawerSurface: 'rgba(0, 0, 0, 0.05)',
  drawerSurfaceHigh: 'rgba(0, 0, 0, 0.09)',
  drawerActive: 'rgba(0, 136, 255, 0.12)',
  drawerActiveText: '#0066CC',
  drawerInk: '#000000',
  drawerMuted: 'rgba(0, 0, 0, 0.56)',
  drawerLine: 'rgba(0, 0, 0, 0.08)',
};

export const DARK_COLORS: ThemeColors = {
  bg: '#000000',
  surface: '#1C1C1E',
  surfaceAlt: '#2C2C2E',
  surfaceHigh: '#3A3A3C',
  ink: '#FFFFFF',
  inkSoft: '#E5E5EA',
  muted: 'rgba(235, 235, 245, 0.62)',
  faint: 'rgba(235, 235, 245, 0.36)',
  line: 'rgba(255, 255, 255, 0.09)',
  lineStrong: 'rgba(255, 255, 255, 0.16)',

  primary: '#0091FF',
  primaryDeep: '#33A6FF',
  primarySoft: 'rgba(0, 145, 255, 0.18)',
  onPrimary: '#FFFFFF',
  onPrimarySoft: '#66BDFF',

  crimson: '#FF6B78',
  crimsonSoft: 'rgba(255, 107, 120, 0.16)',
  gold: '#FFBF3C',
  goldSoft: 'rgba(255, 191, 60, 0.16)',
  teal: '#32D7BE',
  tealSoft: 'rgba(50, 215, 190, 0.16)',
  danger: '#FF453A',
  dangerSoft: 'rgba(255, 69, 58, 0.18)',
  success: '#30D158',
  successSoft: 'rgba(48, 209, 88, 0.18)',
  warn: '#FF9F0A',
  warnSoft: 'rgba(255, 159, 10, 0.18)',

  drawerBg: '#161618',
  drawerSurface: 'rgba(255, 255, 255, 0.07)',
  drawerSurfaceHigh: 'rgba(255, 255, 255, 0.12)',
  drawerActive: 'rgba(0, 145, 255, 0.20)',
  drawerActiveText: '#66BDFF',
  drawerInk: '#FFFFFF',
  drawerMuted: 'rgba(235, 235, 245, 0.62)',
  drawerLine: 'rgba(255, 255, 255, 0.09)',
};

/**
 * 纯正 Apple iOS 26 原生风格色彩（干净 `#F2F2F7` / 纯 OLED 黑 `#000000` 画布 + 清爽纯色内容卡片，
 * 仅由悬浮导航坞、顶栏圆钮、抽屉与弹窗呈现高透无色水晶液态玻璃，杜绝花哨紫蓝背景与廉价色散）。
 */
export const LIQUID_LIGHT_COLORS: ThemeColors = {
  ...LIGHT_COLORS,
  bg: '#F2F2F7',
  surface: '#FFFFFF',
  surfaceAlt: 'rgba(120, 120, 128, 0.10)',
  surfaceHigh: 'rgba(120, 120, 128, 0.16)',
  ink: '#000000',
  inkSoft: '#1C1C1E',
  muted: 'rgba(60, 60, 67, 0.60)',
  faint: 'rgba(60, 60, 67, 0.34)',
  line: 'rgba(60, 60, 67, 0.10)',
  lineStrong: 'rgba(60, 60, 67, 0.18)',
  drawerBg: 'rgba(252, 252, 254, 0.72)',
  drawerSurface: 'rgba(120, 120, 128, 0.08)',
  drawerSurfaceHigh: 'rgba(120, 120, 128, 0.14)',
  drawerLine: 'rgba(60, 60, 67, 0.10)',
};

export const LIQUID_DARK_COLORS: ThemeColors = {
  ...DARK_COLORS,
  bg: '#000000',
  surface: '#1C1C1E',
  surfaceAlt: 'rgba(255, 255, 255, 0.08)',
  surfaceHigh: 'rgba(255, 255, 255, 0.14)',
  ink: '#FFFFFF',
  inkSoft: '#F2F2F7',
  muted: 'rgba(235, 235, 245, 0.60)',
  faint: 'rgba(235, 235, 245, 0.34)',
  line: 'rgba(255, 255, 255, 0.10)',
  lineStrong: 'rgba(255, 255, 255, 0.18)',
  drawerBg: 'rgba(24, 24, 28, 0.72)',
  drawerSurface: 'rgba(255, 255, 255, 0.08)',
  drawerSurfaceHigh: 'rgba(255, 255, 255, 0.14)',
  drawerLine: 'rgba(255, 255, 255, 0.10)',
};

/**
 * Telegram Android 官方色彩系统（直接提取自 `Telegram-Android-master` 的 `day.attheme` 与 `darkblue.attheme`）：
 *  - 浅色（Day）：清爽浅蓝灰 `#EFF1F5` 画布 + `#FFFFFF` 分组白卡 + Telegram 标志天蓝 `#298ACF` / `#229AF0`；
 *  - 深色（Dark Blue）：Telegram 标志深海石板蓝 `#151E27` 画布 + `#1D2733` 卡片 + `#242D39` 顶栏 + `#64B5EF` 亮蓝强调。
 */
export const TELEGRAM_LIGHT_COLORS: ThemeColors = {
  ...LIGHT_COLORS,
  bg: '#EFF1F5',
  surface: '#FFFFFF',
  surfaceAlt: '#E6ECF2',
  surfaceHigh: '#D8E3EE',
  ink: '#222222',
  inkSoft: '#333333',
  muted: '#777C7F',
  faint: '#9DA3A8',
  line: '#E6E6E6',
  lineStrong: '#D3D9E0',

  primary: '#298ACF',
  primaryDeep: '#229AF0',
  primarySoft: 'rgba(41, 138, 207, 0.12)',
  onPrimary: '#FFFFFF',
  onPrimarySoft: '#298ACF',

  drawerBg: '#FFFFFF',
  drawerSurface: 'rgba(41, 138, 207, 0.06)',
  drawerSurfaceHigh: 'rgba(41, 138, 207, 0.11)',
  drawerActive: 'rgba(34, 154, 240, 0.13)',
  drawerActiveText: '#298ACF',
  drawerInk: '#222222',
  drawerMuted: '#777C7F',
  drawerLine: '#E6E6E6',
};

export const TELEGRAM_DARK_COLORS: ThemeColors = {
  ...DARK_COLORS,
  bg: '#151E27',
  surface: '#1D2733',
  surfaceAlt: '#242D39',
  surfaceHigh: '#2D3948',
  ink: '#FFFFFF',
  inkSoft: '#EBF2FA',
  muted: '#7D8B99',
  faint: '#596978',
  line: 'rgba(0, 0, 0, 0.36)',
  lineStrong: 'rgba(121, 196, 252, 0.16)',

  primary: '#64B5EF',
  primaryDeep: '#79C4FC',
  primarySoft: 'rgba(100, 181, 239, 0.16)',
  onPrimary: '#FFFFFF',
  onPrimarySoft: '#79C4FC',

  drawerBg: '#1D2733',
  drawerSurface: 'rgba(121, 196, 252, 0.07)',
  drawerSurfaceHigh: 'rgba(121, 196, 252, 0.13)',
  drawerActive: 'rgba(100, 181, 239, 0.18)',
  drawerActiveText: '#79C4FC',
  drawerInk: '#FFFFFF',
  drawerMuted: '#8B97A2',
  drawerLine: 'rgba(0, 0, 0, 0.38)',
};

export const colors: ThemeColors = LIGHT_COLORS;

export function paletteForTheme(
  resolved: ResolvedTheme,
  uiStyle: UiStyle = 'classic',
  accent: ThemeAccentId = 'blue',
  customHex?: string | null,
): ThemeColors {
  const base =
    uiStyle === 'liquidGlass'
      ? resolved === 'dark'
        ? LIQUID_DARK_COLORS
        : LIQUID_LIGHT_COLORS
      : uiStyle === 'telegram'
        ? resolved === 'dark'
          ? TELEGRAM_DARK_COLORS
          : TELEGRAM_LIGHT_COLORS
        : resolved === 'dark'
          ? DARK_COLORS
          : LIGHT_COLORS;

  const normalizedCustom = normalizeHexColor(customHex);
  if (normalizedCustom) {
    const tone = buildCustomAccentTone(normalizedCustom, resolved);
    const darkSurfacePatch =
      uiStyle === 'telegram' && resolved === 'dark'
        ? {
            bg: tone.tgBg,
            surface: tone.tgSurface,
            surfaceAlt: tone.tgSurfaceAlt,
            drawerBg: tone.tgSurface,
          }
        : {};
    return {
      ...base,
      ...darkSurfacePatch,
      primary: tone.primary,
      primaryDeep: tone.primaryDeep,
      primarySoft: tone.primarySoft,
      onPrimary: tone.onPrimary,
      onPrimarySoft: tone.onPrimarySoft,
      drawerActive: tone.primarySoft,
      drawerActiveText: tone.onPrimarySoft,
    };
  }

  if (accent === 'blue') return base;

  const preset = getAccentPreset(accent);
  const tone = resolved === 'dark' ? preset.dark : preset.light;
  const darkSurfacePatch =
    uiStyle === 'telegram' && resolved === 'dark'
      ? {
          bg: preset.dark.tgBg,
          surface: preset.dark.tgSurface,
          surfaceAlt: preset.dark.tgSurfaceAlt,
          drawerBg: preset.dark.tgSurface,
        }
      : {};

  return {
    ...base,
    ...darkSurfacePatch,
    primary: tone.primary,
    primaryDeep: tone.primaryDeep,
    primarySoft: tone.primarySoft,
    onPrimarySoft: tone.onPrimarySoft,
    drawerActive: tone.primarySoft,
    drawerActiveText: tone.onPrimarySoft,
  };
}

export interface CourseSwatch {
  /** 柔和莫兰迪课程块常规底色（对齐参考图二） */
  bg: string;
  /** 正在上课（进行中）区块的舒适高亮底色 */
  liveBg: string;
  /** 课程标题深色同色系文字 */
  fg: string;
  /** 教室副标题柔和同色系文字 */
  roomFg: string;
  /** 强调色（进行中描边 / 详情色带 / 徽标） */
  bar: string;
}

export const LIGHT_COURSE_PALETTE: readonly CourseSwatch[] = [
  { bg: '#E7F4F1', liveBg: '#C8ECE3', fg: '#145850', roomFg: '#2F7A70', bar: '#1D9A8A' },
  { bg: '#E9F5EB', liveBg: '#CBEBD0', fg: '#1E5C2E', roomFg: '#3B7D4B', bar: '#2E9448' },
  { bg: '#F4EDE4', liveBg: '#EAD9C3', fg: '#5E3F21', roomFg: '#855E39', bar: '#B87A3D' },
  { bg: '#F6EAE8', liveBg: '#F0D1CC', fg: '#6D2B25', roomFg: '#944841', bar: '#C9564C' },
  { bg: '#EFEAF7', liveBg: '#DDD1F3', fg: '#452A70', roomFg: '#674A96', bar: '#7E57C2' },
  { bg: '#EAEFF6', liveBg: '#CEDEEE', fg: '#1F4369', roomFg: '#426891', bar: '#3B76B4' },
  { bg: '#ECF4E5', liveBg: '#D3E9C2', fg: '#2D5921', roomFg: '#4C7C3E', bar: '#5A9A47' },
  { bg: '#F5E9ED', liveBg: '#ECCDD7', fg: '#6B263B', roomFg: '#91435A', bar: '#C24B6E' },
  { bg: '#F4EFE3', liveBg: '#EAE0C3', fg: '#58491E', roomFg: '#7D6A36', bar: '#AD903E' },
  { bg: '#E7F1FA', liveBg: '#C9E1F7', fg: '#184A78', roomFg: '#376D9E', bar: '#2678C4' },
  { bg: '#ECEEF9', liveBg: '#D3D9F3', fg: '#2B3775', roomFg: '#4D5B9C', bar: '#5364B8' },
  { bg: '#E6F4F5', liveBg: '#C6E7EB', fg: '#15545E', roomFg: '#327782', bar: '#1F8E9E' },
  { bg: '#F7ECE5', liveBg: '#F0D5C4', fg: '#6E381D', roomFg: '#945739', bar: '#CC6B3D' },
  { bg: '#F3E9F5', liveBg: '#E5CEEC', fg: '#5B266B', roomFg: '#804591', bar: '#A24BB8' },
  { bg: '#E8F2EE', liveBg: '#CAE3DA', fg: '#1C5242', roomFg: '#3B7564', bar: '#2E856B' },
  { bg: '#F6E8EB', liveBg: '#EECCD3', fg: '#6B2430', roomFg: '#91424F', bar: '#C4475B' },
] as const;

export const DARK_COURSE_PALETTE: readonly CourseSwatch[] = [
  { bg: '#183431', liveBg: '#204A45', fg: '#B8EFE7', roomFg: '#80CFC3', bar: '#35C9B6' },
  { bg: '#1A3522', liveBg: '#234C2F', fg: '#C2F0CC', roomFg: '#8BD19B', bar: '#4CD06D' },
  { bg: '#352A1D', liveBg: '#4B3A26', fg: '#F5DFC4', roomFg: '#D4B38C', bar: '#E5A45C' },
  { bg: '#3A2220', liveBg: '#522E2B', fg: '#F7CCC7', roomFg: '#DA9B95', bar: '#EE776D' },
  { bg: '#2C243D', liveBg: '#3E3257', fg: '#E3D7FA', roomFg: '#B9A6DE', bar: '#A984F5' },
  { bg: '#1E2C3D', liveBg: '#293F58', fg: '#CFE1F7', roomFg: '#9AB7DB', bar: '#5FA2EB' },
  { bg: '#23341D', liveBg: '#314B28', fg: '#D4F0C5', roomFg: '#A3CF8C', bar: '#79C763' },
  { bg: '#3A202A', liveBg: '#522C3B', fg: '#F7CCD9', roomFg: '#DA98AD', bar: '#EC7196' },
  { bg: '#342E1C', liveBg: '#4A4125', fg: '#F2E6C2', roomFg: '#CFC08E', bar: '#D9BA5B' },
  { bg: '#1B2E42', liveBg: '#24415E', fg: '#C8E2FA', roomFg: '#92BCE3', bar: '#4B9FEA' },
  { bg: '#232842', liveBg: '#313960', fg: '#D4DAFA', roomFg: '#A2ACE0', bar: '#7889E8' },
  { bg: '#183337', liveBg: '#21484E', fg: '#BCECF0', roomFg: '#85CBD1', bar: '#3CC0D1' },
  { bg: '#3B271D', liveBg: '#543627', fg: '#F7D5C4', roomFg: '#DAA68C', bar: '#EE8B5A' },
  { bg: '#35213B', liveBg: '#4B2E54', fg: '#EECDF5', roomFg: '#CA9AD6', bar: '#CC74E3' },
  { bg: '#1B332C', liveBg: '#25493E', fg: '#C0ECE0', roomFg: '#8AC9B7', bar: '#4AB898' },
  { bg: '#3B2026', liveBg: '#542C35', fg: '#F7C9D2', roomFg: '#DA96A3', bar: '#EC6E84' },
] as const;

/** 保持 0–15 旧色号的含义，新增浅色只追加到末尾。 */
export const LIGHT_COURSE_SOFT_PALETTE: readonly CourseSwatch[] = [
  { bg: '#F1F6FB', liveBg: '#DDEBF7', fg: '#244C70', roomFg: '#456783', bar: '#6B9BC3' },
  { bg: '#F1F0F8', liveBg: '#E3E0F2', fg: '#4A4570', roomFg: '#615B86', bar: '#8A84BE' },
  { bg: '#F7F1F1', liveBg: '#F0DFE0', fg: '#6E4248', roomFg: '#85545D', bar: '#C2858F' },
  { bg: '#EEF5F2', liveBg: '#D9EBE3', fg: '#315D4C', roomFg: '#466B5C', bar: '#6AA88B' },
  { bg: '#ECF7F9', liveBg: '#D4ECF0', fg: '#24515D', roomFg: '#3E6872', bar: '#59A5B4' },
  { bg: '#F2F5FA', liveBg: '#DFE8F4', fg: '#364C68', roomFg: '#53647C', bar: '#8198B7' },
  { bg: '#F9F3E9', liveBg: '#F3E4CE', fg: '#664729', roomFg: '#7D5C37', bar: '#BF9259' },
  { bg: '#F2F6EC', liveBg: '#E0EBD3', fg: '#3D5931', roomFg: '#526940', bar: '#8EA975' },
] as const;

export const DARK_COURSE_SOFT_PALETTE: readonly CourseSwatch[] = [
  { bg: '#1E2D3B', liveBg: '#29435A', fg: '#D3E7F8', roomFg: '#9CBAD2', bar: '#79B1D9' },
  { bg: '#2A293D', liveBg: '#3B3A58', fg: '#E3E0F7', roomFg: '#B8B4D6', bar: '#AAA4E2' },
  { bg: '#3B292C', liveBg: '#53393D', fg: '#F6DDE0', roomFg: '#D9AEB5', bar: '#D996A2' },
  { bg: '#20342E', liveBg: '#2F4A40', fg: '#D7EFE4', roomFg: '#A8CDBB', bar: '#80C3A2' },
  { bg: '#20353B', liveBg: '#294852', fg: '#D5F0F4', roomFg: '#A1CCD4', bar: '#78BFCF' },
  { bg: '#252F3E', liveBg: '#37465D', fg: '#DCE7F7', roomFg: '#ADBFDD', bar: '#92AED5' },
  { bg: '#383024', liveBg: '#4B3F2E', fg: '#F9E7CE', roomFg: '#DCC29D', bar: '#D7AB73' },
  { bg: '#293426', liveBg: '#394832', fg: '#E1F0D7', roomFg: '#B6CEA6', bar: '#A0C288' },
] as const;

/** Full palette used by the editor and renderer. The original 16 swatches
 * remain exported as `coursePalette` for compatibility with integrations. */
export const LIGHT_COURSE_PALETTE_ALL: readonly CourseSwatch[] = [
  ...LIGHT_COURSE_PALETTE,
  ...LIGHT_COURSE_SOFT_PALETTE,
] as const;

export const DARK_COURSE_PALETTE_ALL: readonly CourseSwatch[] = [
  ...DARK_COURSE_PALETTE,
  ...DARK_COURSE_SOFT_PALETTE,
] as const;

export const coursePalette = LIGHT_COURSE_PALETTE;

export function coursePaletteForTheme(resolved: ResolvedTheme): readonly CourseSwatch[] {
  return resolved === 'dark' ? DARK_COURSE_PALETTE_ALL : LIGHT_COURSE_PALETTE_ALL;
}

export const COURSE_COLOR_NAMES = [
  '青碧', '春绿', '奶茶', '珊瑚', '藤紫', '海蓝', '青芽', '莓红',
  '麦黄', '晴蓝', '靛蓝', '湖青', '橙杏', '兰紫', '松绿', '绯红',
  '雾蓝', '丁香', '蔷薇', '薄荷', '冰川', '云灰', '杏仁', '嫩叶',
] as const;

// 继续使用 SQLite 的整数 color_index。第 25 位标记自选色，低 24 位保存原始 RGB。
const CUSTOM_RGB = 0x1000000;

export function encodeCourseColor(raw: string): number | null {
  const hex = normalizeHexColor(raw);
  return hex ? CUSTOM_RGB + parseInt(hex.slice(1), 16) : null;
}

export function customCourseHex(index: number): string | null {
  if (!Number.isInteger(index) || index < CUSTOM_RGB || index >= CUSTOM_RGB * 2) return null;
  return '#' + (index - CUSTOM_RGB).toString(16).padStart(6, '0').toUpperCase();
}

export function normalizeCourseColorIndex(index: number): number {
  if (customCourseHex(index)) return index;
  const n = Number.isFinite(index) ? Math.trunc(index) : 0;
  const size = LIGHT_COURSE_PALETTE_ALL.length;
  return ((n % size) + size) % size;
}

const customSwatches = new Map<number, CourseSwatch>();

/** 保留自定义底色并为常规态和进行中态匹配有足够对比度的文字。 */
export function courseSwatchForIndex(index: number, palette: readonly CourseSwatch[]): CourseSwatch {
  if (palette[index]) return palette[index];
  const cached = customSwatches.get(index);
  if (cached) return cached;
  const bg = customCourseHex(index);
  if (!bg) return palette[normalizeCourseColorIndex(index)] ?? palette[0];
  const { h, s, l } = hexToHsl(bg);
  const luminance = relativeLuminance(bg);
  const darkInk = luminance > 0.179;
  const ink = (lightness: number) => {
    const color = hslToHex(h, Math.min(54, s), darkInk ? lightness : 100 - lightness);
    const ratio = (luminance + 0.05) / (relativeLuminance(color) + 0.05);
    return Math.max(ratio, 1 / ratio) >= 4.5 ? color : darkInk ? '#000000' : '#FFFFFF';
  };
  const fg = ink(16);
  const secondary = ink(27);
  const roomFg = secondary === '#000000' || secondary === '#FFFFFF' ? fg : secondary;
  const candidate = hslToHex(h, s, l + (darkInk ? -7 : 7));
  const liveContrast = (relativeLuminance(candidate) + 0.05) / (relativeLuminance(roomFg) + 0.05);
  const liveBg = Math.max(liveContrast, 1 / liveContrast) >= 4.5
    ? candidate : hslToHex(h, s, l + (darkInk ? 7 : -7));
  const swatch = { bg, liveBg, fg, roomFg, bar: hslToHex(h, Math.min(s, 72), darkInk ? 36 : 76) };
  // 取色时可连续经过上百个色号。限制驻留量，保留周视图 React.memo 的引用稳定性。
  if (customSwatches.size >= 96) customSwatches.clear();
  customSwatches.set(index, swatch);
  return swatch;
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 12,
  md: 18,
  lg: 26,
  xl: 32,
  pill: 999,
} as const;

export const font = {
  display: 33,
  title: 23,
  heading: 17,
  body: 15,
  label: 13,
  caption: 12,
} as const;

export const shadow = {
  card: {
    shadowColor: '#000000',
    shadowOpacity: 0.04,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    // Android RN 0.85 Fabric 在圆角卡片上使用 elevation 会导致背景叠出方角灰框，平铺卡片改用超细克制描边
    elevation: 0,
  },
  floating: {
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  none: {
    shadowOpacity: 0,
    elevation: 0,
  },
} as const;

export function colorIndexOf(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i += 1) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % LIGHT_COURSE_PALETTE.length;
}

export function weekColorOverrides(courses: { name: string; colorIndex: number }[]): Record<string, number> {
  const names = [...new Set(courses.map((c) => c.name))].sort();
  const used = new Set<number>();
  const out: Record<string, number> = {};
  const size = LIGHT_COURSE_PALETTE.length;
  for (const name of names) {
    let idx = colorIndexOf(name);
    if (used.has(idx) && used.size < size) {
      for (let step = 1; step < size; step += 1) {
        const cand = (idx + step) % size;
        if (!used.has(cand)) {
          idx = cand;
          break;
        }
      }
    }
    used.add(idx);
    out[name] = idx;
  }
  return out;
}
