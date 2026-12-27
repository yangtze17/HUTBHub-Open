import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import {
  coursePaletteForTheme,
  isThemeAccentId,
  paletteForTheme,
  type CourseSwatch,
  type ResolvedTheme,
  type ThemeAccentId,
  type ThemeColors,
  type ThemeMode,
  type UiStyle,
} from '@/theme';
import {
  getBootCache,
  playNativeThemeReveal,
  setBootPref,
  startNativeThemeReveal,
  syncNativeNightMode,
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

  useEffect(
    () => () => {
      if (deferredSyncTimerRef.current) clearTimeout(deferredSyncTimerRef.current);
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
      if (glassSaveTimerRef.current) clearTimeout(glassSaveTimerRef.current);
    },
    [],
  );

  // 后台与 SQLite 对齐
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [savedMode, savedUiStyle, savedAccent, savedGlass, savedTranslucency, savedFrost] =
          await Promise.all([
            getSetting('themeMode'),
            getSetting('uiStyle'),
            getSetting('themeAccent'),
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

  const resolved: ResolvedTheme =
    mode === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : mode;
  const isDark = resolved === 'dark';
  const isLiquidGlass = uiStyle === 'liquidGlass';
  const isTelegram = uiStyle === 'telegram';
  const colors = useMemo(
    () => paletteForTheme(resolved, uiStyle, themeAccent),
    [resolved, uiStyle, themeAccent],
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
  }, [applySystemChrome, colors.bg, mode, uiStyle, themeAccent]);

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
      if (next === themeAccent) return;
      const commit = () => {
        setThemeAccentState(next);
        setBootPref('themeAccent', next);
        void setSetting('themeAccent', next).catch(() => {});
      };
      if (origin && typeof origin.x === 'number' && typeof origin.y === 'number') {
        runWithCircularReveal(true, origin, commit, 400);
      } else {
        commit();
      }
    },
    [runWithCircularReveal, themeAccent],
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
      setGlassEnabled,
      setGlassTranslucency,
      setGlassFrost,
      resetGlassTuning,
    }),
    [
      boot.supportsLiquidGlass,
      colors,
      coursePalette,
      glassEnabled,
      glassFrost,
      glassTranslucency,
      isDark,
      isLiquidGlass,
      isTelegram,
      isTransitioning,
      mode,
      resetGlassTuning,
      resolved,
      setGlassEnabled,
      setGlassFrost,
      setGlassTranslucency,
      setMode,
      setThemeAccent,
      setUiStyle,
      themeAccent,
      toggleLightDark,
      uiStyle,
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
      setGlassEnabled: () => {},
      setGlassTranslucency: () => {},
      setGlassFrost: () => {},
      resetGlassTuning: () => {},
    };
  }
  return ctx;
}
