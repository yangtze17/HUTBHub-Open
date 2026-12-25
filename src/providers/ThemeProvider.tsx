import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import {
  coursePaletteForTheme,
  paletteForTheme,
  type CourseSwatch,
  type ResolvedTheme,
  type ThemeColors,
  type ThemeMode,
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
  colors: ThemeColors;
  coursePalette: readonly CourseSwatch[];
  glassEnabled: boolean;
  supportsLiquidGlass: boolean;
  isTransitioning: boolean;
  setMode: (next: ThemeMode, origin?: ThemeRevealOrigin) => void;
  toggleLightDark: (origin?: ThemeRevealOrigin) => void;
  setGlassEnabled: (enabled: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const REVEAL_DURATION_MS = 680;

export const THEME_MODE_OPTIONS: readonly { mode: ThemeMode; label: string; icon: string }[] = [
  { mode: 'light', label: '浅色', icon: 'sun' },
  { mode: 'dark', label: '深色', icon: 'moon' },
  { mode: 'system', label: '随系统', icon: 'smartphone' },
];

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const boot = useMemo(() => getBootCache(), []);
  const [mode, setModeState] = useState<ThemeMode>(boot.themeMode);
  const [glassEnabled, setGlassEnabledState] = useState<boolean>(boot.glassEnabled);
  const [isTransitioning, setIsTransitioning] = useState<boolean>(false);

  const revealActiveRef = useRef(false);
  const revealLockUntilRef = useRef(0);
  const awaitingPlayRef = useRef(false);
  const deferredSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (deferredSyncTimerRef.current) clearTimeout(deferredSyncTimerRef.current);
      if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
    },
    [],
  );

  // 后台与 SQLite 对齐
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [savedMode, savedGlass] = await Promise.all([
          getSetting('themeMode'),
          getSetting('glassEnabled'),
        ]);
        if (!alive) return;
        if (savedMode === 'light' || savedMode === 'dark' || savedMode === 'system') {
          setModeState((prev) => {
            if (prev !== savedMode) setBootPref('themeMode', savedMode);
            return savedMode;
          });
        }
        if (typeof savedGlass === 'boolean') {
          setGlassEnabledState((prev) => {
            if (prev !== savedGlass) setBootPref('glassEnabled', savedGlass ? '1' : '0');
            return savedGlass;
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
  const colors = useMemo(() => paletteForTheme(resolved), [resolved]);
  const coursePalette = useMemo(() => coursePaletteForTheme(resolved), [resolved]);

  const applySystemChrome = useCallback((targetMode: ThemeMode, targetBg: string) => {
    try {
      Appearance.setColorScheme?.(targetMode === 'system' ? 'unspecified' : targetMode);
    } catch {
      // ignore unsupported environments
    }
    syncNativeNightMode(targetMode);
    void SystemUI.setBackgroundColorAsync(targetBg).catch(() => {});
  }, []);

  // 若正处于 Telegram 圆形过渡动画中：先让 React 完成两帧绘制再发 playNativeThemeReveal()，
  // 并把会触发 Android 配置重绘的 Appearance/SystemUI 延后到动画彻底结束之后，消灭点击瞬间卡顿！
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
        requestAnimationFrame(() => {
          if (cancelled) return;
          playNativeThemeReveal();
        });
      });
      deferredSyncTimerRef.current = setTimeout(() => {
        applySystemChrome(mode, colors.bg);
      }, REVEAL_DURATION_MS + 60);
      return () => {
        cancelled = true;
      };
    }

    if (!revealActiveRef.current) {
      applySystemChrome(mode, colors.bg);
    }
  }, [applySystemChrome, colors.bg, mode]);

  const setMode = useCallback(
    (next: ThemeMode, origin?: ThemeRevealOrigin) => {
      const now = Date.now();
      // 主题转换过渡期内严格静默一切点击与重复切换，避免光圈半途翻转底层主题导致显示错乱
      if (revealActiveRef.current || now < revealLockUntilRef.current) {
        return;
      }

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

      revealActiveRef.current = true;
      revealLockUntilRef.current = now + REVEAL_DURATION_MS + 260;
      const x = typeof origin?.x === 'number' && Number.isFinite(origin.x) ? origin.x : -1;
      const y = typeof origin?.y === 'number' && Number.isFinite(origin.y) ? origin.y : -1;
      const anchorTag =
        typeof origin?.anchorTag === 'number' && Number.isFinite(origin.anchorTag) && origin.anchorTag > 0
          ? origin.anchorTag
          : -1;

      void startNativeThemeReveal(x, y, nextResolved === 'dark', REVEAL_DURATION_MS, anchorTag)
        .catch(() => false)
        .then((prepared) => {
          if (prepared) {
            awaitingPlayRef.current = true;
          }
          // 与 setModeState 同批次置位 isTransitioning，确保 PixelCopy 截帧前零额外重绘且转换期全面禁点
          setIsTransitioning(true);
          setModeState(next);
          persistOnly();
          const holdMs = prepared ? REVEAL_DURATION_MS + 200 : 220;
          revealLockUntilRef.current = Date.now() + holdMs;
          if (unlockTimerRef.current) clearTimeout(unlockTimerRef.current);
          unlockTimerRef.current = setTimeout(() => {
            revealActiveRef.current = false;
            revealLockUntilRef.current = 0;
            setIsTransitioning(false);
          }, holdMs);
        });
    },
    [resolved, systemScheme],
  );

  const toggleLightDark = useCallback(
    (origin?: ThemeRevealOrigin) => {
      setMode(isDark ? 'light' : 'dark', origin);
    },
    [isDark, setMode],
  );

  const setGlassEnabled = useCallback((enabled: boolean) => {
    setGlassEnabledState(enabled);
    setBootPref('glassEnabled', enabled ? '1' : '0');
    void setSetting('glassEnabled', enabled).catch(() => {});
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      resolved,
      isDark,
      colors,
      coursePalette,
      glassEnabled,
      supportsLiquidGlass: boot.supportsLiquidGlass,
      isTransitioning,
      setMode,
      toggleLightDark,
      setGlassEnabled,
    }),
    [boot.supportsLiquidGlass, colors, coursePalette, glassEnabled, isDark, isTransitioning, mode, resolved, setGlassEnabled, setMode, toggleLightDark],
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
      colors: paletteForTheme('light'),
      coursePalette: coursePaletteForTheme('light'),
      glassEnabled: true,
      supportsLiquidGlass: false,
      isTransitioning: false,
      setMode: () => {},
      toggleLightDark: () => {},
      setGlassEnabled: () => {},
    };
  }
  return ctx;
}
