/**
 * 百宝箱图片工具排版与参数口径 —— 完整对齐 JUWPHub-3.6.0（domain/ToolboxImage.kt）。
 * 原生 Kotlin 侧 `ToolboxRenderer` 采用完全一致的公式，保证预览与成品一致且可离线单测。
 */

export type WatermarkDensity = 'none' | 'normal' | 'big';

export const WATERMARK_TEXT_RATIO = 0.045;
export const WATERMARK_MIN_TEXT_PX = 14;
export const STITCH_MAX_PIXELS = 24_000_000;
export const STITCH_RGB565_THRESHOLD_PIXELS = 8_000_000;

export const WATERMARK_DENSITY_OPTIONS: readonly {
  key: WatermarkDensity;
  label: string;
  blankLines: number;
}[] = [
  { key: 'none', label: '紧凑', blankLines: 0 },
  { key: 'normal', label: '适中', blankLines: 1 },
  { key: 'big', label: '稀疏', blankLines: 2 },
];

export const WATERMARK_COLOR_PRESETS: readonly { label: string; hex: string }[] = [
  { label: '纯白', hex: '#FFFFFF' },
  { label: '浅灰', hex: '#C4C7C5' },
  { label: '深灰', hex: '#444746' },
  { label: '纯黑', hex: '#111318' },
  { label: '校徽红', hex: '#831A1F' },
  { label: '谷歌蓝', hex: '#1A73E8' },
];

export const WATERMARK_TEXT_PRESETS = [
  '仅供办理校园业务使用，他用无效',
  '仅限本人身份核验使用',
  '湖南工商大学 · 仅作资料留存',
] as const;

export const STITCH_SPACING_PRESETS = [0, 8, 16, 24] as const;

export function watermarkPattern(text: string, density: WatermarkDensity): string {
  const blank = density === 'big' ? 2 : density === 'normal' ? 1 : 0;
  return text + '\n'.repeat(blank);
}

export function watermarkTextSizePx(imageWidthPx: number, scale: number): number {
  return Math.max(imageWidthPx * WATERMARK_TEXT_RATIO * scale, WATERMARK_MIN_TEXT_PX);
}

export function watermarkAlphaOf(percent: number): number {
  const clamped = Math.max(0, Math.min(100, percent));
  return Math.round((clamped * 255) / 100);
}

export function stitchTargetWidth(sourceWidths: number[]): number {
  const maxW = sourceWidths.reduce((m, w) => (w > m ? w : m), 1);
  return Math.max(maxW, 1);
}

export function stitchScaledHeight(srcWidthPx: number, srcHeightPx: number, targetWidthPx: number): number {
  if (srcWidthPx <= 0 || srcHeightPx <= 0 || targetWidthPx <= 0) return 1;
  return Math.max(Math.round((srcHeightPx * targetWidthPx) / srcWidthPx), 1);
}

export function stitchFitTargetWidth(
  sourceSizes: readonly { width: number; height: number }[],
  maxPixels: number = STITCH_MAX_PIXELS,
): number {
  const width = stitchTargetWidth(sourceSizes.map((s) => s.width));
  if (sourceSizes.length === 0 || maxPixels <= 0) return width;
  const totalHeight = sourceSizes.reduce(
    (sum, s) => sum + stitchScaledHeight(s.width, s.height, width),
    0,
  );
  const pixels = width * totalHeight;
  if (pixels <= maxPixels) return width;
  const scale = Math.sqrt(maxPixels / pixels);
  return Math.max(Math.floor(width * scale), 1);
}

export function stitchTotalHeight(scaledHeights: readonly number[], spacingPx: number): number {
  if (scaledHeights.length === 0) return 0;
  const spacing = Math.max(spacingPx, 0);
  const sum = scaledHeights.reduce((a, b) => a + b, 0);
  return sum + spacing * (scaledHeights.length - 1);
}
