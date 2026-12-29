import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import {
  THEME_ACCENT_ROTATE_INTERVAL_MS,
  coursePaletteForTheme,
  isThemeAccentId,
  isThemeAccentSource,
  normalizeHexColor,
  paletteForTheme,
  pickNextRandomAccent,
  type CourseSwatch,
  type ResolvedTheme,
  type ThemeAccentId,
  type ThemeAccentSource,
  type ThemeColors,
  type ThemeMode,
  type UiStyle,
} from '@/theme';
import {
  getBootCache,
  getNativeWallpaperAccentColor,
  playNativeThemeReveal,
  setBootPref,
  startNativeThemeReveal,
  syncNativeNightMode,
  type WallpaperAccentKind,
} from '@/services/nativeBridge';
import { getSetting, setSetting } from '@/services/store';

export interface ThemeRevealOrigin {
  x?: number;
  y?: number;
  anchorTag?: number;
}

export interface ThemeContextValue {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  isDark: boolean;
  uiStyle: UiStyle;
  themeAccent: ThemeAccentId;
  themeAccentSource: ThemeAccentSource;
  themeAccentCustomHex: string;
  themeAccentRandomId: ThemeAccentId;
  themeAccentRandomAt: number;
  wallpaperAccentHex: string | null;
  wallpaperAccentKind: WallpaperAccentKind;
  supportsWallpaperColor: boolean;
  /** 当前实际生效的预设色 ID（24h 随机模式下为当期随机命中的色块） */
  effectiveAccentId: ThemeAccentId;
  isLiquidGlass: boolean;
  isTelegram: boolean;
  colors: ThemeColors;
  coursePalette: readonly CourseSwatch[];
  glassEnabled: boolean;
  glassTranslucency: number;
  glassFrost: number;
  supportsLiquidGlass: boolean;
  isTransitioning: boolean;
  setMode: (next: ThemeMode, origin?: ThemeRevealOrigin) => void;
  toggleLightDark: (origin?: ThemeRevealOrigin) => void;
  setUiStyle: (next: UiStyle, origin?: ThemeRevealOrigin) => void;
  setThemeAccent: (next: ThemeAccentId, origin?: ThemeRevealOrigin) => void;
  setThemeAccentSource: (next: ThemeAccentSource, origin?: ThemeRevealOrigin) => void;
  setThemeAccentCustomHex: (hex: string, origin?: ThemeRevealOrigin) => void;
  rerollRandomAccent: (origin?: ThemeRevealOrigin) => ThemeAccentId;
  refreshWallpaperAccent: (origin?: ThemeRevealOrigin) => Promise<string | null>;
  setGlassEnabled: (enabled: boolean) => void;
  setGlassTranslucency: (value: number) => void;
  setGlassFrost: (value: number) => void;
  resetGlassTuning: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
/** 1:1 对齐 Telegram Android `LaunchActivity.java` 圆形揭示时长（450ms，极速跟手零拖沓） */
const REVEAL_DURATION_MS = 450;

export const THEME_MODE_OPTIONS: readonly { mode: ThemeMode; label: string; icon: string }[] = [
  { mode: 'light', label: '浅色', icon: 'sun' },
  { mode: 'dark', label: '深色', icon: 'moon' },
  { mode: 'system', label: '随系统', icon: 'smartphone' },
];

export const UI_STYLE_OPTIONS: readonly { style: UiStyle; label: string; icon: string }[] = [
  { style: 'classic', label: '原版简约', icon: 'grid' },
  { style: 'liquidGlass', label: '液态玻璃', icon: 'spark' },
  { style: 'telegram', label: '轻盈灵动', icon: 'layers' },
];

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const boot = useMemo(() => getBootCache(), []);
  const [mode, setModeState] = useState<ThemeMode>(boot.themeMode);
  const [uiStyle, setUiStyleState] = useState<UiStyle>(boot.uiStyle);
  const [themeAccent, setThemeAccentState] = useState<ThemeAccentId>(boot.themeAccent);
  const [themeAccentSource, setThemeAccentSourceState] = useState<ThemeAccentSource>(boot.themeAccentSource);
  const [themeAccentCustomHex, setThemeAccentCustomHexState] = useState<string>(boot.themeAccentCustomHex);
  const [themeAccentRandomId, setThemeAccentRandomIdState] = useState<ThemeAccentId>(boot.themeAccentRandomId);
  const [themeAccentRandomAt, setThemeAccentRandomAtState] = useState<number>(boot.themeAccentRandomAt);
  const [wallpaperAccentHex, setWallpaperAccentHexState] = useState<string | null>(boot.wallpaperAccentHex);
  const [wallpaperAccentKind, setWallpaperAccentKindState] = useState<WallpaperAccentKind>(boot.wallpaperAccentKind);
  const [supportsWallpaperColor, setSupportsWallpaperColor] = useState<boolean>(boot.supportsWallpaperColor);
  const [glassEnabled, setGlassEnabledState] = useState<boolean>(boot.glassEnabled);
  const [glassTranslucency, setGlassTranslucencyState] = useState<number>(boot.glassTranslucency);
  const [glassFrost, setGlassFrostState] = useState<number>(boot.glassFrost);
  const [isTransitioning, setIsTransitioning] = useState<boolean>(false);

  const revealActiveRef = useRef(false);
  const revealLockUntilRef = useRef(0);
  const awaitingPlayRef = useRef(false);
  const deferredSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const glassSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customHexSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const randomTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const accentSourceRef = useRef(themeAccentSource);
  accentSourceRef.current = themeAccentSource;
  const randomIdRef = useRef(themeAccentRandomId);
  randomIdRef.current = themeAccentRandomId;
  const randomAtRef = useRef(themeAccentRandomAt);
  randomAtRef.current = themeAccentRandomAt;

  useEffect(
    () => () => {
      if (deferredSyncTimerRef.current) clearTimeout(deferredSyncTimerRef.current);
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
      if (glassSaveTimerRef.current) clearTimeout(glassSaveTimerRef.current);
      if (customHexSaveTimerRef.current) clearTimeout(customHexSaveTimerRef.current);
      if (randomTimerRef.current) clearTimeout(randomTimerRef.current);
    },
    [],
  );

  const persistRandomState = useCallback((nextId: ThemeAccentId, ts: number) => {
    setThemeAccentRandomIdState(nextId);
    setThemeAccentRandomAtState(ts);
    randomIdRef.current = nextId;
    randomAtRef.current = ts;
    setBootPref('themeAccentRandomId', nextId);
    setBootPref('themeAccentRandomAt', String(ts));
    void setSetting('themeAccentRandomId', nextId).catch(() => {});
    void setSetting('themeAccentRandomAt', ts).catch(() => {});
  }, []);

  const ensureAuto24hFresh = useCallback(
    (force = false): ThemeAccentId => {
      const now = Date.now();
      const curId = randomIdRef.current;
      const lastAt = randomAtRef.current;
      if (!force && lastAt > 0 && now - lastAt < THEME_ACCENT_ROTATE_INTERVAL_MS) {
        return curId;
      }
      const nextId = pickNextRandomAccent(curId);
      persistRandomState(nextId, now);
      return nextId;
    },
    [persistRandomState],
  );

  const syncWallpaperColorSilently = useCallback(async (): Promise<string | null> => {
    const info = await getNativeWallpaperAccentColor();
    setSupportsWallpaperColor(info.supported);
    setWallpaperAccentKindState(info.kind);
    if (info.hex) {
      setWallpaperAccentHexState(info.hex);
      return info.hex;
    }
    return null;
  }, []);

  // 后台与 SQLite 对齐
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [
          savedMode,
          savedUiStyle,
          savedAccent,
          savedAccentSource,
          savedCustomHex,
          savedRandomId,
          savedRandomAt,
          savedGlass,
          savedTranslucency,
          savedFrost,
        ] = await Promise.all([
          getSetting('themeMode'),
          getSetting('uiStyle'),
          getSetting('themeAccent'),
          getSetting('themeAccentSource'),
          getSetting('themeAccentCustomHex'),
          getSetting('themeAccentRandomId'),
          getSetting('themeAccentRandomAt'),
          getSetting('glassEnabled'),
          getSetting('glassTranslucency'),
          getSetting('glassFrost'),
        ]);
        if (!alive) return;
        if (savedMode === 'light' || savedMode === 'dark' || savedMode === 'system') {
          setModeState((prev) => {
            if (prev !== savedMode) setBootPref('themeMode', savedMode);
            return savedMode;
          });
        }
        if (savedUiStyle === 'classic' || savedUiStyle === 'liquidGlass' || savedUiStyle === 'telegram') {
          setUiStyleState((prev) => {
            if (prev !== savedUiStyle) setBootPref('uiStyle', savedUiStyle);
            return savedUiStyle;
          });
        }
        if (isThemeAccentId(savedAccent)) {
          setThemeAccentState((prev) => {
            if (prev !== savedAccent) setBootPref('themeAccent', savedAccent);
            return savedAccent;
          });
        }
        if (isThemeAccentSource(savedAccentSource)) {
          setThemeAccentSourceState((prev) => {
            if (prev !== savedAccentSource) setBootPref('themeAccentSource', savedAccentSource);
            return savedAccentSource;
          });
          accentSourceRef.current = savedAccentSource;
        }
        const normHex = normalizeHexColor(savedCustomHex);
        if (normHex) {
          setThemeAccentCustomHexState((prev) => {
            if (prev !== normHex) setBootPref('themeAccentCustomHex', normHex);
            return normHex;
          });
        }
        if (isThemeAccentId(savedRandomId)) {
          setThemeAccentRandomIdState((prev) => {
            if (prev !== savedRandomId) setBootPref('themeAccentRandomId', savedRandomId);
            return savedRandomId;
          });
          randomIdRef.current = savedRandomId;
        }
        if (typeof savedRandomAt === 'number' && Number.isFinite(savedRandomAt) && savedRandomAt > 0) {
          setThemeAccentRandomAtState((prev) => {
            if (prev !== savedRandomAt) setBootPref('themeAccentRandomAt', String(savedRandomAt));
            return savedRandomAt;
          });
          randomAtRef.current = savedRandomAt;
        }
        if (typeof savedGlass === 'boolean') {
          setGlassEnabledState((prev) => {
            if (prev !== savedGlass) setBootPref('glassEnabled', savedGlass ? '1' : '0');
            return savedGlass;
          });
        }
        if (typeof savedTranslucency === 'number' && Number.isFinite(savedTranslucency)) {
          const clamped = clampPercent(savedTranslucency);
          setGlassTranslucencyState((prev) => {
            if (prev !== clamped) setBootPref('glassTranslucency', String(clamped));
            return clamped;
          });
        }
        if (typeof savedFrost === 'number' && Number.isFinite(savedFrost)) {
          const clamped = clampPercent(savedFrost);
          setGlassFrostState((prev) => {
            if (prev !== clamped) setBootPref('glassFrost', String(clamped));
            return clamped;
          });
        }
      } catch {
        // 保持当前首帧主题
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 24 小时随机轮换定时调度（启动、定时到达与切回前台均自动校验，满 24h 无感换新色）
  useEffect(() => {
    if (randomTimerRef.current) {
      clearTimeout(randomTimerRef.current);
      randomTimerRef.current = null;
    }
    if (themeAccentSource !== 'auto24h') return;

    const now = Date.now();
    const lastAt = themeAccentRandomAt;
    if (lastAt <= 0 || now - lastAt >= THEME_ACCENT_ROTATE_INTERVAL_MS) {
      ensureAuto24hFresh(true);
      return;
    }
    const remaining = Math.max(5_000, THEME_ACCENT_ROTATE_INTERVAL_MS - (now - lastAt));
    randomTimerRef.current = setTimeout(() => {
      if (accentSourceRef.current === 'auto24h') {
        ensureAuto24hFresh(true);
      }
    }, remaining);
    return () => {
      if (randomTimerRef.current) {
        clearTimeout(randomTimerRef.current);
        randomTimerRef.current = null;
      }
    };
  }, [ensureAuto24hFresh, themeAccentRandomAt, themeAccentSource]);

  // 前台恢复时自动检查 24h 轮换到期 & 桌面壁纸主题色变更
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      if (accentSourceRef.current === 'auto24h') {
        ensureAuto24hFresh(false);
      } else if (accentSourceRef.current === 'wallpaper') {
        void syncWallpaperColorSilently();
      }
    });
    return () => sub.remove();
  }, [ensureAuto24hFresh, syncWallpaperColorSilently]);

  // 切换到跟随桌面取色时主动读取一次最新系统壁纸主色
  useEffect(() => {
    if (themeAccentSource === 'wallpaper') {
      void syncWallpaperColorSilently();
    }
  }, [syncWallpaperColorSilently, themeAccentSource]);

  const resolved: ResolvedTheme =
    mode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : mode;
  const isDark = resolved === 'dark';
  const isLiquidGlass = uiStyle === 'liquidGlass';
  const isTelegram = uiStyle === 'telegram';
  const effectiveAccentId: ThemeAccentId =
    themeAccentSource === 'auto24h' ? themeAccentRandomId : themeAccent;
  const effectiveCustomHex: string | null =
    themeAccentSource === 'custom'
      ? normalizeHexColor(themeAccentCustomHex) ?? '#298ACF'
      : themeAccentSource === 'wallpaper'
        ? normalizeHexColor(wallpaperAccentHex)
        : null;

  const colors = useMemo(
    () => paletteForTheme(resolved, uiStyle, effectiveAccentId, effectiveCustomHex),
    [resolved, uiStyle, effectiveAccentId, effectiveCustomHex],
  );
  const coursePalette = useMemo(() => coursePaletteForTheme(resolved), [resolved]);

  /**
   * 极速轻量系统栏同步（0.05ms，绝不调用 Appearance.setColorScheme / AppCompatDelegate.setDefaultNightMode）：
   * 彻底消灭切换完成后触发 Android Configuration Change 造成的 200–400ms 卡顿与点击失灵。
   */
  const applySystemChrome = useCallback((targetMode: ThemeMode, targetBg: string) => {
    syncNativeNightMode(targetMode);
    void SystemUI.setBackgroundColorAsync(targetBg).catch(() => {});
  }, []);

  // React 提交新主题后仅等 1 个 VSync 立即触发原生 450ms Telegram 圆形揭示，动画结束瞬间同步系统栏且零卡顿
  useEffect(() => {
    if (deferredSyncTimerRef.current) {
      clearTimeout(deferredSyncTimerRef.current);
      deferredSyncTimerRef.current = null;
    }

    if (awaitingPlayRef.current) {
      awaitingPlayRef.current = false;
      let cancelled = false;
      requestAnimationFrame(() => {
        if (cancelled) return;
        playNativeThemeReveal();
      });
      deferredSyncTimerRef.current = setTimeout(() => {
        applySystemChrome(mode, colors.bg);
      }, REVEAL_DURATION_MS + 10);
      return () => {
        cancelled = true;
      };
    }

    if (!revealActiveRef.current) {
      applySystemChrome(mode, colors.bg);
    }
  }, [
    applySystemChrome,
    colors.bg,
    effectiveAccentId,
    effectiveCustomHex,
    mode,
    themeAccentSource,
    uiStyle,
  ]);

  const runWithCircularReveal = useCallback(
    (expand: boolean, origin: ThemeRevealOrigin | undefined, commitState: () => void, durationMs = REVEAL_DURATION_MS) => {
      const now = Date.now();
      if (revealActiveRef.current && now < revealLockUntilRef.current) {
        return;
      }

      revealActiveRef.current = true;
      revealLockUntilRef.current = now + durationMs + 40;
      const x = typeof origin?.x === 'number' && Number.isFinite(origin.x) ? origin.x : -1;
      const y = typeof origin?.y === 'number' && Number.isFinite(origin.y) ? origin.y : -1;
      const anchorTag =
        typeof origin?.anchorTag === 'number' && Number.isFinite(origin.anchorTag) && origin.anchorTag > 0
          ? origin.anchorTag
          : -1;

      void startNativeThemeReveal(x, y, expand, durationMs, anchorTag)
        .catch(() => false)
        .then((prepared) => {
          if (prepared) {
            awaitingPlayRef.current = true;
          }
          setIsTransitioning(true);
          commitState();
          // 动画播完瞬间即刻解锁，零额外空转锁定（彻底解决切换后一小段时间无法点击）
          const holdMs = prepared ? durationMs + 16 : 60;
          revealLockUntilRef.current = Date.now() + holdMs;
          if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
          unlockTimerRef.current = setTimeout(() => {
            revealActiveRef.current = false;
            revealLockUntilRef.current = 0;
            setIsTransitioning(false);
          }, holdMs);
        });
    },
    [],
  );

  const setMode = useCallback(
    (next: ThemeMode, origin?: ThemeRevealOrigin) => {
      const nextResolved: ResolvedTheme =
        next === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : next;
      const visualChanged = nextResolved !== resolved;

      const persistOnly = () => {
        setBootPref('themeMode', next);
        void setSetting('themeMode', next).catch(() => {});
      };

      if (!visualChanged) {
        setModeState(next);
        persistOnly();
        return;
      }

      runWithCircularReveal(nextResolved === 'dark', origin, () => {
        setModeState(next);
        persistOnly();
      });
    },
    [resolved, runWithCircularReveal, systemScheme],
  );

  const toggleLightDark = useCallback(
    (origin?: ThemeRevealOrigin) => {
      setMode(isDark ? 'light' : 'dark', origin);
    },
    [isDark, setMode],
  );

  const setUiStyle = useCallback(
    (next: UiStyle, origin?: ThemeRevealOrigin) => {
      if (next === uiStyle) return;
      const commit = () => {
        setUiStyleState(next);
        setBootPref('uiStyle', next);
        void setSetting('uiStyle', next).catch(() => {});
        if (next === 'liquidGlass' || next === 'telegram') {
          setGlassEnabledState(true);
          setBootPref('glassEnabled', '1');
          void setSetting('glassEnabled', true).catch(() => {});
        }
      };
      if (origin && (typeof origin.x === 'number' || typeof origin.anchorTag === 'number')) {
        runWithCircularReveal(true, origin, commit, 420);
      } else {
        commit();
      }
    },
    [runWithCircularReveal, uiStyle],
  );

  const setThemeAccent = useCallback(
    (next: ThemeAccentId, origin?: ThemeRevealOrigin) => {
      if (next === themeAccent && themeAccentSource === 'preset') return;
      const commit = () => {
        setThemeAccentState(next);
        setThemeAccentSourceState('preset');
        accentSourceRef.current = 'preset';
        setBootPref('themeAccent', next);
        setBootPref('themeAccentSource', 'preset');
        void setSetting('themeAccent', next).catch(() => {});
        void setSetting('themeAccentSource', 'preset').catch(() => {});
      };
      if (origin && typeof origin.x === 'number' && typeof origin.y === 'number') {
        runWithCircularReveal(true, origin, commit, 400);
      } else {
        commit();
      }
    },
    [runWithCircularReveal, themeAccent, themeAccentSource],
  );

  const setThemeAccentSource = useCallback(
    (next: ThemeAccentSource, origin?: ThemeRevealOrigin) => {
      if (next === themeAccentSource) return;
      const commit = () => {
        setThemeAccentSourceState(next);
        accentSourceRef.current = next;
        setBootPref('themeAccentSource', next);
        void setSetting('themeAccentSource', next).catch(() => {});
        if (next === 'auto24h') {
          const now = Date.now();
          if (randomAtRef.current <= 0 || now - randomAtRef.current >= THEME_ACCENT_ROTATE_INTERVAL_MS) {
            const picked = pickNextRandomAccent(themeAccent);
            persistRandomState(picked, now);
          }
        } else if (next === 'wallpaper') {
          void syncWallpaperColorSilently();
        }
      };
      if (origin && typeof origin.x === 'number' && typeof origin.y === 'number') {
        runWithCircularReveal(true, origin, commit, 400);
      } else {
        commit();
      }
    },
    [persistRandomState, runWithCircularReveal, syncWallpaperColorSilently, themeAccent, themeAccentSource],
  );

  const setThemeAccentCustomHex = useCallback(
    (rawHex: string, origin?: ThemeRevealOrigin) => {
      const norm = normalizeHexColor(rawHex);
      if (!norm) return;
      const commit = () => {
        setThemeAccentCustomHexState(norm);
        setThemeAccentSourceState('custom');
        accentSourceRef.current = 'custom';
        setBootPref('themeAccentCustomHex', norm);
        setBootPref('themeAccentSource', 'custom');
        if (customHexSaveTimerRef.current) clearTimeout(customHexSaveTimerRef.current);
        customHexSaveTimerRef.current = setTimeout(() => {
          void setSetting('themeAccentCustomHex', norm).catch(() => {});
          void setSetting('themeAccentSource', 'custom').catch(() => {});
        }, 140);
      };
      if (origin && typeof origin.x === 'number' && typeof origin.y === 'number') {
        runWithCircularReveal(true, origin, commit, 400);
      } else {
        commit();
      }
    },
    [runWithCircularReveal],
  );

  const rerollRandomAccent = useCallback(
    (origin?: ThemeRevealOrigin): ThemeAccentId => {
      const nextId = pickNextRandomAccent(randomIdRef.current);
      const now = Date.now();
      const commit = () => {
        setThemeAccentSourceState('auto24h');
        accentSourceRef.current = 'auto24h';
        setBootPref('themeAccentSource', 'auto24h');
        void setSetting('themeAccentSource', 'auto24h').catch(() => {});
        persistRandomState(nextId, now);
      };
      if (origin && typeof origin.x === 'number' && typeof origin.y === 'number') {
        runWithCircularReveal(true, origin, commit, 400);
      } else {
        commit();
      }
      return nextId;
    },
    [persistRandomState, runWithCircularReveal],
  );

  const refreshWallpaperAccent = useCallback(
    async (origin?: ThemeRevealOrigin): Promise<string | null> => {
      const info = await getNativeWallpaperAccentColor();
      setSupportsWallpaperColor(info.supported);
      setWallpaperAccentKindState(info.kind);
      const commit = () => {
        if (info.hex) setWallpaperAccentHexState(info.hex);
        setThemeAccentSourceState('wallpaper');
        accentSourceRef.current = 'wallpaper';
        setBootPref('themeAccentSource', 'wallpaper');
        void setSetting('themeAccentSource', 'wallpaper').catch(() => {});
      };
      if (info.hex && origin && typeof origin.x === 'number' && typeof origin.y === 'number') {
        runWithCircularReveal(true, origin, commit, 400);
      } else {
        commit();
      }
      return info.hex;
    },
    [runWithCircularReveal],
  );

  const setGlassEnabled = useCallback((enabled: boolean) => {
    setGlassEnabledState(enabled);
    setBootPref('glassEnabled', enabled ? '1' : '0');
    void setSetting('glassEnabled', enabled).catch(() => {});
  }, []);

  const persistGlassTuningDebounced = useCallback((key: 'glassTranslucency' | 'glassFrost', value: number) => {
    setBootPref(key, String(value));
    if (glassSaveTimerRef.current) clearTimeout(glassSaveTimerRef.current);
    glassSaveTimerRef.current = setTimeout(() => {
      void setSetting(key, value).catch(() => {});
    }, 120);
  }, []);

  const setGlassTranslucency = useCallback(
    (value: number) => {
      const clamped = clampPercent(value);
      setGlassTranslucencyState(clamped);
      persistGlassTuningDebounced('glassTranslucency', clamped);
    },
    [persistGlassTuningDebounced],
  );

  const setGlassFrost = useCallback(
    (value: number) => {
      const clamped = clampPercent(value);
      setGlassFrostState(clamped);
      persistGlassTuningDebounced('glassFrost', clamped);
    },
    [persistGlassTuningDebounced],
  );

  const resetGlassTuning = useCallback(() => {
    setGlassTranslucencyState(50);
    setGlassFrostState(50);
    setBootPref('glassTranslucency', '50');
    setBootPref('glassFrost', '50');
    void setSetting('glassTranslucency', 50).catch(() => {});
    void setSetting('glassFrost', 50).catch(() => {});
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      resolved,
      isDark,
      uiStyle,
      themeAccent,
      themeAccentSource,
      themeAccentCustomHex,
      themeAccentRandomId,
      themeAccentRandomAt,
      wallpaperAccentHex,
      wallpaperAccentKind,
      supportsWallpaperColor,
      effectiveAccentId,
      isLiquidGlass,
      isTelegram,
      colors,
      coursePalette,
      glassEnabled,
      glassTranslucency,
      glassFrost,
      supportsLiquidGlass: boot.supportsLiquidGlass,
      isTransitioning,
      setMode,
      toggleLightDark,
      setUiStyle,
      setThemeAccent,
      setThemeAccentSource,
      setThemeAccentCustomHex,
      rerollRandomAccent,
      refreshWallpaperAccent,
      setGlassEnabled,
      setGlassTranslucency,
      setGlassFrost,
      resetGlassTuning,
    }),
    [
      boot.supportsLiquidGlass,
      colors,
      coursePalette,
      effectiveAccentId,
      glassEnabled,
      glassFrost,
      glassTranslucency,
      isDark,
      isLiquidGlass,
      isTelegram,
      isTransitioning,
      mode,
      refreshWallpaperAccent,
      rerollRandomAccent,
      resetGlassTuning,
      resolved,
      setGlassEnabled,
      setGlassFrost,
      setGlassTranslucency,
      setMode,
      setThemeAccent,
      setThemeAccentCustomHex,
      setThemeAccentSource,
      setUiStyle,
      supportsWallpaperColor,
      themeAccent,
      themeAccentCustomHex,
      themeAccentRandomAt,
      themeAccentRandomId,
      themeAccentSource,
      toggleLightDark,
      uiStyle,
      wallpaperAccentHex,
      wallpaperAccentKind,
    ],
  );

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      mode: 'light',
      resolved: 'light',
      isDark: false,
      uiStyle: 'classic',
      themeAccent: 'blue',
      themeAccentSource: 'preset',
      themeAccentCustomHex: '#298ACF',
      themeAccentRandomId: 'blue',
      themeAccentRandomAt: 0,
      wallpaperAccentHex: null,
      wallpaperAccentKind: 'none',
      supportsWallpaperColor: false,
      effectiveAccentId: 'blue',
      isLiquidGlass: false,
      isTelegram: false,
      colors: paletteForTheme('light'),
      coursePalette: coursePaletteForTheme('light'),
      glassEnabled: true,
      glassTranslucency: 50,
      glassFrost: 50,
      supportsLiquidGlass: false,
      isTransitioning: false,
      setMode: () => {},
      toggleLightDark: () => {},
      setUiStyle: () => {},
      setThemeAccent: () => {},
      setThemeAccentSource: () => {},
      setThemeAccentCustomHex: () => {},
      rerollRandomAccent: () => 'blue',
      refreshWallpaperAccent: async () => null,
      setGlassEnabled: () => {},
      setGlassTranslucency: () => {},
      setGlassFrost: () => {},
      resetGlassTuning: () => {},
    };
  }
  return ctx;
}
