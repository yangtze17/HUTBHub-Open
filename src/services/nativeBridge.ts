import { Linking, NativeModules, Platform, Vibration } from 'react-native';
import {
  isThemeAccentId,
  isThemeAccentSource,
  normalizeHexColor,
  type ThemeAccentId,
  type ThemeAccentSource,
  type ThemeMode,
  type UiStyle,
} from '@/theme';

export type HapticKind = 'tap' | 'tick' | 'longPress' | 'success' | 'warning';

export type WidgetKind = 'schedule';

export type WallpaperAccentKind = 'monet' | 'wallpaper' | 'none';

export interface WallpaperAccentInfo {
  supported: boolean;
  hex: string | null;
  kind: WallpaperAccentKind;
}

export interface BootCache {
  disclaimerAccepted: string;
  themeMode: ThemeMode;
  uiStyle: UiStyle;
  themeAccent: ThemeAccentId;
  themeAccentSource: ThemeAccentSource;
  themeAccentCustomHex: string;
  themeAccentRandomId: ThemeAccentId;
  themeAccentRandomAt: number;
  wallpaperAccentHex: string | null;
  wallpaperAccentKind: WallpaperAccentKind;
  supportsWallpaperColor: boolean;
  glassEnabled: boolean;
  glassTranslucency: number;
  glassFrost: number;
  supportsLiquidGlass: boolean;
}

export interface NativeCourseDetailItem {
  name: string;
  timeText: string;
  roomText: string;
  teacherText: string;
  weeksText: string;
  isOngoing: boolean;
  isLab: boolean;
  isCustom: boolean;
  barColor: string;
  tintBgColor: string;
}

export interface NativeCourseDetailPayload {
  headerTitle: string;
  footerHint: string;
  doneLabel: string;
  cornerRadius: number;
  colors: {
    cardBg: string;
    cardBorder: string;
    backdrop: string;
    handle: string;
    surfaceAlt: string;
    line: string;
    ink: string;
    muted: string;
    faint: string;
    primary: string;
    primarySoft: string;
    onPrimary: string;
    teal: string;
    tealSoft: string;
  };
  items: NativeCourseDetailItem[];
}

export interface PickedImage {
  uri: string;
  width: number;
  height: number;
  name?: string;
}

export interface WatermarkParams {
  uri: string;
  text: string;
  color: string;
  alphaPercent: number;
  rotationDeg: number;
  scale: number;
  density: 'none' | 'normal' | 'big';
  preview: boolean;
}

export interface StitchParams {
  uris: string[];
  spacingPx: number;
  preview: boolean;
}

export interface SmsPickupItem {
  id: string;
  code: string;
  carrier: string;
  station: string;
  content: string;
  receivedAt: number;
}

export interface SmsPickupState {
  hasPermission: boolean;
  items: SmsPickupItem[];
  pickedIds: string[];
  added?: number;
}

export interface PinActionResult {
  ok: boolean;
  reason: 'requested' | 'added' | 'already_added' | 'unsupported' | 'permission_denied' | 'denied' | 'unavailable' | 'error';
  message: string;
}

export interface WidgetCapabilities {
  supported: boolean;
  canPinWidget: boolean;
  ignoringBatteryOpt: boolean;
  counts: Record<WidgetKind, number>;
}

export interface ScheduleWidgetCourseItem {
  name: string;
  room: string;
  time: string;
  section: string;
  startMin: number;
  endMin: number;
  ongoing?: boolean;
}

export interface WidgetScheduleData {
  termStart: string;
  totalWeeks: number;
  campusLabel: string;
  showLabCourses: boolean;
  periods: { index: number; start: string; end: string }[];
  courses: {
    name: string;
    room: string;
    teacher: string;
    day: number;
    startSection: number;
    endSection: number;
    weeks: number[];
    kind?: 'theory' | 'lab';
  }[];
}

export interface WidgetSnapshotPayload {
  updatedAt: number;
  dateLabel: string;
  dateWeekShort: string;
  weekdayLabel: string;
  weekLabel: string;
  campusLabel: string;
  focusStatus: string;
  focusTitle: string;
  focusMeta: string;
  emptyKaomoji: string;
  emptyMessage: string;
  todayCount: number;
  remainingCount: number;
  todayCourses: ScheduleWidgetCourseItem[];
  scheduleData: WidgetScheduleData;
}

interface RawNativeBridge {
  getConstants?: () => Partial<{
    disclaimerAccepted: string;
    themeMode: string;
    uiStyle: string;
    themeAccent: string;
    themeAccentSource: string;
    themeAccentCustomHex: string;
    themeAccentRandomId: string;
    themeAccentRandomAt: string;
    wallpaperAccentHex: string;
    wallpaperAccentKind: string;
    supportsWallpaperColor: boolean;
    glassEnabled: string;
    glassTranslucency: string | number;
    glassFrost: string | number;
    supportsLiquidGlass: boolean;
  }>;
  setBootPref?: (key: string, value: string) => void;
  getWallpaperAccentColor?: () => Promise<{ supported?: boolean; hex?: string; kind?: string }>;
  setNightMode?: (mode: string) => void;
  startThemeReveal?: (
    xDp: number,
    yDp: number,
    toDark: boolean,
    durationMs: number,
    anchorTag: number,
  ) => Promise<boolean>;
  playThemeReveal?: () => void;
  showCourseDetail?: (payloadJson: string) => Promise<boolean>;
  dismissCourseDetail?: () => void;
  openAgoraActivity?: () => Promise<boolean>;
  triggerHaptic?: (kind: string) => void;
  launchShortcut?: (uri: string, pkg: string, activity: string) => Promise<string | null>;
  pinShortcut?: (id: string, name: string, uri: string, pkg: string, activity: string) => Promise<boolean>;
  isPackageInstalled?: (pkg: string) => Promise<boolean>;
  requestReadSmsPermission?: () => Promise<boolean>;
  loadSmsPickups?: () => Promise<string>;
  scanSmsPickups?: () => Promise<string>;
  markSmsPickupDone?: (id: string) => Promise<boolean>;
  deleteSmsPickup?: (id: string) => Promise<boolean>;
  pickImages?: (allowMultiple: boolean) => Promise<PickedImage[]>;
  renderWatermark?: (params: WatermarkParams) => Promise<{ uri: string; width: number; height: number }>;
  renderStitch?: (params: StitchParams) => Promise<{ uri: string; width: number; height: number }>;
  saveImageToGallery?: (fileUri: string, toolLabel: string) => Promise<string>;
  shareImage?: (fileUri: string, title: string) => Promise<boolean>;
  syncWidgetSnapshot?: (json: string) => Promise<boolean>;
  getWidgetCapabilities?: () => Promise<WidgetCapabilities>;
  requestPinWidget?: (kind: WidgetKind) => Promise<boolean | PinActionResult>;
  openShortcutPermissionSettings?: () => Promise<boolean>;
  consumePendingRoute?: () => Promise<string | null>;
  openBatteryOptSettings?: () => Promise<boolean>;
  openAutoStartSettings?: () => Promise<boolean>;
}

function getNative(): RawNativeBridge | null {
  if (Platform.OS !== 'android') return null;
  const mod = (NativeModules as Record<string, RawNativeBridge | undefined>).HUTBNative;
  return mod ?? null;
}

export function hasNativeBridge(): boolean {
  return getNative() !== null;
}

function parseGlassPercent(raw: unknown, fallback = 50): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function getBootCache(): BootCache {
  try {
    const raw = getNative()?.getConstants?.();
    const tm = raw?.themeMode;
    const themeMode: ThemeMode = tm === 'light' || tm === 'dark' || tm === 'system' ? tm : 'system';
    const uiStyle: UiStyle =
      raw?.uiStyle === 'liquidGlass'
        ? 'liquidGlass'
        : raw?.uiStyle === 'telegram'
          ? 'telegram'
          : 'classic';
    const themeAccent: ThemeAccentId = isThemeAccentId(raw?.themeAccent) ? raw.themeAccent : 'blue';
    const themeAccentSource: ThemeAccentSource = isThemeAccentSource(raw?.themeAccentSource)
      ? raw.themeAccentSource
      : 'preset';
    const themeAccentCustomHex = normalizeHexColor(raw?.themeAccentCustomHex) ?? '#298ACF';
    const themeAccentRandomId: ThemeAccentId = isThemeAccentId(raw?.themeAccentRandomId)
      ? raw.themeAccentRandomId
      : 'blue';
    const randomAtNum = Number(raw?.themeAccentRandomAt);
    const themeAccentRandomAt = Number.isFinite(randomAtNum) && randomAtNum > 0 ? randomAtNum : 0;
    const wallpaperAccentHex = normalizeHexColor(raw?.wallpaperAccentHex);
    const wallpaperAccentKind: WallpaperAccentKind =
      raw?.wallpaperAccentKind === 'monet' || raw?.wallpaperAccentKind === 'wallpaper'
        ? raw.wallpaperAccentKind
        : 'none';
    const supportsWallpaperColor = Boolean(raw?.supportsWallpaperColor);
    const glassEnabled = raw?.glassEnabled !== '0';
    const glassTranslucency = parseGlassPercent(raw?.glassTranslucency, 50);
    const glassFrost = parseGlassPercent(raw?.glassFrost, 50);
    const supportsLiquidGlass = Boolean(raw?.supportsLiquidGlass);
    return {
      disclaimerAccepted: typeof raw?.disclaimerAccepted === 'string' ? raw.disclaimerAccepted : '',
      themeMode,
      uiStyle,
      themeAccent,
      themeAccentSource,
      themeAccentCustomHex,
      themeAccentRandomId,
      themeAccentRandomAt,
      wallpaperAccentHex,
      wallpaperAccentKind,
      supportsWallpaperColor,
      glassEnabled,
      glassTranslucency,
      glassFrost,
      supportsLiquidGlass,
    };
  } catch {
    return {
      disclaimerAccepted: '',
      themeMode: 'system',
      uiStyle: 'classic',
      themeAccent: 'blue',
      themeAccentSource: 'preset',
      themeAccentCustomHex: '#298ACF',
      themeAccentRandomId: 'blue',
      themeAccentRandomAt: 0,
      wallpaperAccentHex: null,
      wallpaperAccentKind: 'none',
      supportsWallpaperColor: false,
      glassEnabled: true,
      glassTranslucency: 50,
      glassFrost: 50,
      supportsLiquidGlass: false,
    };
  }
}

export function setBootPref(
  key:
    | 'disclaimerAccepted'
    | 'themeMode'
    | 'uiStyle'
    | 'themeAccent'
    | 'themeAccentSource'
    | 'themeAccentCustomHex'
    | 'themeAccentRandomId'
    | 'themeAccentRandomAt'
    | 'glassEnabled'
    | 'glassTranslucency'
    | 'glassFrost',
  value: string,
): void {
  try {
    getNative()?.setBootPref?.(key, value);
  } catch {
    // 忽略
  }
}

/** 免权限实时读取系统桌面壁纸动态取色（Android 12+ Material You Monet / Android 8.1+ WallpaperColors） */
export async function getNativeWallpaperAccentColor(): Promise<WallpaperAccentInfo> {
  const native = getNative();
  if (!native?.getWallpaperAccentColor) {
    return { supported: false, hex: null, kind: 'none' };
  }
  try {
    const res = await native.getWallpaperAccentColor();
    const kind: WallpaperAccentKind =
      res?.kind === 'monet' || res?.kind === 'wallpaper' ? res.kind : 'none';
    return {
      supported: Boolean(res?.supported),
      hex: normalizeHexColor(res?.hex),
      kind,
    };
  } catch {
    return { supported: false, hex: null, kind: 'none' };
  }
}

export function syncNativeNightMode(mode: ThemeMode): void {
  try {
    getNative()?.setNightMode?.(mode);
  } catch {
    // 忽略
  }
}

export async function startNativeThemeReveal(
  xDp: number,
  yDp: number,
  toDark: boolean,
  durationMs = 450,
  anchorTag = -1,
): Promise<boolean> {
  const native = getNative();
  if (!native?.startThemeReveal) return false;
  try {
    return Boolean(await native.startThemeReveal(xDp, yDp, toDark, durationMs, anchorTag));
  } catch {
    return false;
  }
}

export function playNativeThemeReveal(): void {
  try {
    getNative()?.playThemeReveal?.();
  } catch {
    // 忽略
  }
}

export function hasNativeCourseDetailBridge(): boolean {
  return typeof getNative()?.showCourseDetail === 'function';
}

export async function showNativeCourseDetail(payload: NativeCourseDetailPayload): Promise<boolean> {
  const native = getNative();
  if (!native?.showCourseDetail) return false;
  try {
    return Boolean(await native.showCourseDetail(JSON.stringify(payload)));
  } catch {
    return false;
  }
}

export function dismissNativeCourseDetail(): void {
  try {
    getNative()?.dismissCourseDetail?.();
  } catch {
    // 忽略
  }
}

/** 一键直接跳转至内置的原版开源 Agora AI 界面（https://github.com/newo-ether/Agora，GPL-3.0） */
export async function openNativeAgora(): Promise<boolean> {
  const native = getNative();
  if (!native?.openAgoraActivity) return false;
  try {
    return Boolean(await native.openAgoraActivity());
  } catch {
    return false;
  }
}

export function triggerNativeHaptic(kind: HapticKind = 'tap'): void {
  try {
    const native = getNative();
    if (native?.triggerHaptic) {
      native.triggerHaptic(kind);
      return;
    }
    if (Platform.OS === 'android' && kind === 'longPress') {
      Vibration.vibrate(16);
    }
  } catch {
    // 忽略
  }
}

export async function launchNativeShortcut(item: {
  name: string;
  uri: string;
  pkg: string;
  activity: string;
}): Promise<string | null> {
  const native = getNative();
  if (native?.launchShortcut) {
    try {
      const err = await native.launchShortcut(item.uri.trim(), item.pkg.trim(), item.activity.trim());
      return err && err.length > 0 ? err : null;
    } catch (e) {
      return e instanceof Error ? e.message : `无法拉起「${item.name}」`;
    }
  }
  if (item.uri.trim()) {
    try {
      await Linking.openURL(item.uri.trim());
      return null;
    } catch {
      return `没有应用可以打开「${item.name}」的链接`;
    }
  }
  return `当前环境不支持按包名拉起「${item.name}」，请安装独立 Android APK`;
}

export async function pinNativeShortcut(item: {
  id: string;
  name: string;
  uri: string;
  pkg: string;
  activity: string;
}): Promise<boolean> {
  const native = getNative();
  if (!native?.pinShortcut) return false;
  try {
    return await native.pinShortcut(item.id, item.name, item.uri.trim(), item.pkg.trim(), item.activity.trim());
  } catch {
    return false;
  }
}

export async function isNativePackageInstalled(pkg: string): Promise<boolean> {
  const native = getNative();
  if (!native?.isPackageInstalled) return true;
  try {
    return await native.isPackageInstalled(pkg);
  } catch {
    return false;
  }
}

export async function requestNativeReadSmsPermission(): Promise<boolean> {
  const native = getNative();
  if (!native?.requestReadSmsPermission) return false;
  try {
    return Boolean(await native.requestReadSmsPermission());
  } catch {
    return false;
  }
}

export async function loadNativeSmsPickups(): Promise<SmsPickupState> {
  const native = getNative();
  if (!native?.loadSmsPickups) {
    return { hasPermission: false, items: [], pickedIds: [] };
  }
  const raw = await native.loadSmsPickups();
  return JSON.parse(raw) as SmsPickupState;
}

export async function scanNativeSmsPickups(): Promise<SmsPickupState> {
  const native = getNative();
  if (!native?.scanSmsPickups) {
    throw new Error('短信取件码提取仅支持 Android 原生安装包');
  }
  const raw = await native.scanSmsPickups();
  return JSON.parse(raw) as SmsPickupState;
}

export async function markNativeSmsPickupDone(id: string): Promise<boolean> {
  const native = getNative();
  if (!native?.markSmsPickupDone) return false;
  return Boolean(await native.markSmsPickupDone(id));
}

export async function deleteNativeSmsPickup(id: string): Promise<boolean> {
  const native = getNative();
  if (!native?.deleteSmsPickup) return false;
  return Boolean(await native.deleteSmsPickup(id));
}

export async function pickNativeImages(allowMultiple: boolean): Promise<PickedImage[]> {
  const native = getNative();
  if (!native?.pickImages) {
    throw new Error('原生图片引擎仅在独立 Android APK 中可用');
  }
  return native.pickImages(allowMultiple);
}

export async function renderNativeWatermark(
  params: WatermarkParams,
): Promise<{ uri: string; width: number; height: number }> {
  const native = getNative();
  if (!native?.renderWatermark) {
    throw new Error('原生水印引擎仅在独立 Android APK 中可用');
  }
  return native.renderWatermark(params);
}

export async function renderNativeStitch(
  params: StitchParams,
): Promise<{ uri: string; width: number; height: number }> {
  const native = getNative();
  if (!native?.renderStitch) {
    throw new Error('原生拼图引擎仅在独立 Android APK 中可用');
  }
  return native.renderStitch(params);
}

export async function saveNativeImageToGallery(fileUri: string, toolLabel: string): Promise<string> {
  const native = getNative();
  if (!native?.saveImageToGallery) {
    throw new Error('保存相册仅在独立 Android APK 中可用');
  }
  return native.saveImageToGallery(fileUri, toolLabel);
}

export async function shareNativeImage(fileUri: string, title: string): Promise<boolean> {
  const native = getNative();
  if (!native?.shareImage) {
    throw new Error('系统分享仅在独立 Android APK 中可用');
  }
  return native.shareImage(fileUri, title);
}

export async function syncNativeWidgetSnapshot(payload: WidgetSnapshotPayload): Promise<boolean> {
  const native = getNative();
  if (!native?.syncWidgetSnapshot) return false;
  try {
    return await native.syncWidgetSnapshot(JSON.stringify(payload));
  } catch {
    return false;
  }
}

export async function getNativeWidgetCapabilities(): Promise<WidgetCapabilities> {
  const native = getNative();
  const empty: WidgetCapabilities = {
    supported: false,
    canPinWidget: false,
    ignoringBatteryOpt: true,
    counts: { schedule: 0 },
  };
  if (!native?.getWidgetCapabilities) return empty;
  try {
    const res = await native.getWidgetCapabilities();
    return { ...empty, ...res, counts: { ...empty.counts, ...(res?.counts ?? {}) } };
  } catch {
    return empty;
  }
}

export async function requestPinNativeWidget(kind: WidgetKind): Promise<PinActionResult> {
  const native = getNative();
  if (!native?.requestPinWidget) {
    return { ok: false, reason: 'unavailable', message: '请安装独立 Android APK 后添加桌面小组件' };
  }
  try {
    const raw = await native.requestPinWidget(kind);
    if (typeof raw === 'boolean') {
      return raw
        ? { ok: true, reason: 'requested', message: '已发起添加请求，请在系统弹框中确认' }
        : { ok: false, reason: 'unsupported', message: '当前桌面不支持一键添加，请长按桌面手动添加' };
    }
    if (raw && typeof raw === 'object') {
      return {
        ok: Boolean(raw.ok),
        reason: raw.reason ?? (raw.ok ? 'requested' : 'error'),
        message: raw.message || (raw.ok ? '已发起添加请求' : '添加失败'),
      };
    }
    return { ok: false, reason: 'error', message: '小组件添加返回异常' };
  } catch (e) {
    return { ok: false, reason: 'error', message: e instanceof Error ? e.message : '拉起系统添加框失败' };
  }
}

export async function openNativeShortcutPermSettings(): Promise<boolean> {
  const native = getNative();
  if (!native?.openShortcutPermissionSettings) return false;
  try {
    return await native.openShortcutPermissionSettings();
  } catch {
    return false;
  }
}

export async function consumeNativePendingRoute(): Promise<string | null> {
  const native = getNative();
  if (!native?.consumePendingRoute) return null;
  try {
    const route = await native.consumePendingRoute();
    return typeof route === 'string' && route.trim().length > 0 ? route.trim() : null;
  } catch {
    return null;
  }
}

export async function openNativeBatteryOptSettings(): Promise<boolean> {
  const native = getNative();
  if (!native?.openBatteryOptSettings) return false;
  try {
    return await native.openBatteryOptSettings();
  } catch {
    return false;
  }
}

export async function openNativeAutoStartSettings(): Promise<boolean> {
  const native = getNative();
  if (!native?.openAutoStartSettings) return false;
  try {
    return await native.openAutoStartSettings();
  } catch {
    return false;
  }
}
