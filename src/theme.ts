/**
 * 严格对齐 Glasmio-0.1.7 (`GlassTokens.kt` / `GlasmioTheme.kt`) 的纯色高质感视觉令牌：
 *  - 深色：纯正 OLED 黑 `#000000` 画布 + `#1C1C1E` 哑光卡片 + `#0091FF` 苹果蓝；
 *  - 浅色：纯净分组灰 `#F2F2F6` 画布 + `#FFFFFF` 纯白卡片 + `#0088FF` 苹果蓝。
 */

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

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

export const colors: ThemeColors = LIGHT_COLORS;

export function paletteForTheme(resolved: ResolvedTheme): ThemeColors {
  return resolved === 'dark' ? DARK_COLORS : LIGHT_COLORS;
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

export const coursePalette = LIGHT_COURSE_PALETTE;

export function coursePaletteForTheme(resolved: ResolvedTheme): readonly CourseSwatch[] {
  return resolved === 'dark' ? DARK_COURSE_PALETTE : LIGHT_COURSE_PALETTE;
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
    elevation: 2,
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
