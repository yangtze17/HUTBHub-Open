import React, { useCallback, useMemo } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { DrawerMenuButton } from '@/providers/DrawerProvider';
import { FLOATING_TAB_CLEARANCE } from '@/components/BouncyTabBar';
import { BackdropSource } from '@/components/LiquidGlass';
import { Icon } from '@/components/Icon';
import { Card, PrimaryButton } from '@/components/ui';
import { SpringPressable } from '@/components/Motion';
import { openNativeAgora } from '@/services/nativeBridge';
import { hapticTick } from '@/services/haptics';

export const AGORA_UPSTREAM_URL = 'https://github.com/newo-ether/Agora';

/**
 * 原版嵌入式 Agora AI 入口跳板页（https://github.com/newo-ether/Agora，GPL-3.0）：
 * 正常在底部导航栏 / 侧边栏点击「AI」会直接拉起内置的原版原生 Agora Activity；
 * 若通过路由直接落入此页（或处于 Web 预览环境），自动尝试跳转并提供手动入口与开源归属声明。
 */
export default function AiTabFallbackScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const launchAgora = useCallback(() => {
    hapticTick();
    void openNativeAgora();
  }, []);

  useFocusEffect(
    useCallback(() => {
      void openNativeAgora();
    }, []),
  );

  return (
    <BackdropSource sourceId="tabContent" style={styles.root}>
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.head}>
          <DrawerMenuButton />
          <Text style={styles.title}>HUTB AI 对话</Text>
        </View>

        <View style={[styles.body, { paddingBottom: insets.bottom + FLOATING_TAB_CLEARANCE }]}>
          <Card style={styles.card}>
            <View style={styles.badge}>
              <Icon name="spark" size={28} color={colors.primary} strokeWidth={2} />
            </View>
            <Text style={styles.cardTitle}>HUTB AI 助手</Text>
            <Text style={styles.cardDesc}>
              内置原生多模型 AI 对话客户端，支持多服务商、深度思考、公式渲染与本地记忆。点击下方按钮立即进入。
            </Text>
            <View style={styles.fullBtn}>
              <PrimaryButton label="进入 HUTB AI" icon="spark" onPress={launchAgora} />
            </View>
            <SpringPressable
              onPress={() => router.replace('/')}
              scaleTo={0.96}
              style={styles.backBtn}
            >
              <Text style={styles.backBtnText}>返回今日主页</Text>
            </SpringPressable>
          </Card>

          <SpringPressable
            onPress={() => void Linking.openURL(AGORA_UPSTREAM_URL).catch(() => {})}
            scaleTo={0.97}
            style={styles.creditPill}
          >
            <Icon name="external" size={14} color={colors.primary} />
            <Text style={styles.creditText}>
              开源致谢：基于 newo-ether/Agora（GNU GPL v3.0）
            </Text>
          </SpringPressable>
        </View>
      </SafeAreaView>
    </BackdropSource>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm + 2,
    },
    title: {
      fontSize: font.heading + 2,
      fontWeight: '800',
      color: colors.ink,
    },
    body: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      gap: spacing.md,
    },
    card: {
      alignItems: 'center',
      padding: spacing.xl,
      gap: spacing.md,
    },
    badge: {
      width: 58,
      height: 58,
      borderRadius: 29,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.ink,
      textAlign: 'center',
    },
    cardDesc: {
      fontSize: 13.5,
      color: colors.muted,
      textAlign: 'center',
      lineHeight: 20,
    },
    fullBtn: { alignSelf: 'stretch' },
    backBtn: {
      paddingVertical: 8,
      paddingHorizontal: 18,
    },
    backBtnText: {
      fontSize: 13.5,
      fontWeight: '600',
      color: colors.muted,
    },
    creditPill: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    creditText: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.primary,
    },
  });
