import React, { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, type Href } from 'expo-router';
import { AppThemeProvider, useTheme } from '@/providers/ThemeProvider';
import { ImportProvider } from '@/providers/ImportProvider';
import { AcademicProvider } from '@/providers/AcademicProvider';
import { DisclaimerGate } from '@/components/DisclaimerGate';
import { OverlayPortalProvider } from '@/components/Motion';
import { consumeNativePendingRoute } from '@/services/nativeBridge';

function PendingRouteConsumer() {
  const router = useRouter();
  const lastHandledRef = useRef('');

  useEffect(() => {
    let active = true;
    const check = async () => {
      const route = await consumeNativePendingRoute();
      if (!active || !route || route === lastHandledRef.current) return;
      lastHandledRef.current = route;
      setTimeout(() => {
        if (active) router.push(route as Href);
      }, 60);
    };
    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [router]);

  return null;
}

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.bg,
        card: colors.surface,
        text: colors.ink,
        border: colors.line,
      },
    };
  }, [colors, isDark]);

  return (
    <ThemeProvider value={navTheme}>
      <DisclaimerGate>
        <ImportProvider>
          <AcademicProvider>
            <PendingRouteConsumer />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.bg },
                animation: 'ios_from_right',
                animationDuration: 235,
                freezeOnBlur: true,
                gestureEnabled: true,
                fullScreenGestureEnabled: true,
              }}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="import" />
              <Stack.Screen name="web-link" />
              <Stack.Screen name="express" />
              <Stack.Screen name="toolbox" />
              <Stack.Screen name="widgets" />
              <Stack.Screen name="settings" />
            </Stack>
          </AcademicProvider>
        </ImportProvider>
      </DisclaimerGate>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <OverlayPortalProvider>
        <RootNavigator />
      </OverlayPortalProvider>
    </AppThemeProvider>
  );
}
