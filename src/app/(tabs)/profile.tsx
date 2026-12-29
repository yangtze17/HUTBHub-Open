import React, { useMemo } from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { font, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { CAMPUS_LABEL, SCHOOL, SEASON_LABEL, resolveSeason } from '@/config/school';
import { JwUrls } from '@/config/jw';
import { useAcademicData } from '@/hooks/useAcademicData';
import { useNow } from '@/hooks/useNow';
import { TASK_LABEL, useImport } from '@/services/importContext';
import { DrawerMenuButton } from '@/providers/DrawerProvider';
import { IssueCard } from '@/components/IssueCard';
import { countdownDays, visibleCourses, weekOf } from '@/services/academic';
import { termLabel } from '@/services/parsers';
import { Badge, Card, Row, Section, Stat } from '@/components/ui';
import { BackdropSource, SilkShowcaseBanner } from '@/components/LiquidGlass';
import { QuickThemeOrb } from '@/components/ThemeModeControl';
import { FLOATING_TAB_CLEARANCE } from '@/components/BouncyTabBar';
import type { ImportTaskKind } from '@/types';

const BRAND_MARK = require('../../../assets/brand-mark.png');
const PROFILE_IMPORT_TASKS: ImportTaskKind[] = ['schedule', 'lab', 'exams'];

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const data = useAcademicData();
  const { start, progress, lastIssue } = useImport();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const now = useNow(0);
  const week = useMemo(
    () => (data.termStart ? weekOf(now, data.termStart, data.totalWeeks || 20) : 0),
    [now, data.termStart, data.totalWeeks],
  );

  const courseCount = useMemo(
    () => visibleCourses(data.courses, data.showLabCourses).length,
    [data.courses, data.showLabCourses],
  );

  const examCount = useMemo(
    () =>
      data.exams.filter((e) => {
        const d = countdownDays(e.date, now);
        return d == null || d >= 0;
      }).length,
    [data.exams, now],
  );

  return (
    <BackdropSource sourceId="tabContent" style={styles.root}>
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.head}>
          <DrawerMenuButton />
          <View style={{ flex: 1 }} />
          <QuickThemeOrb size={42} />
        </View>

        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + FLOATING_TAB_CLEARANCE }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.largeTitle}>我的与校历</Text>

          <SilkShowcaseBanner style={styles.identityBanner}>
            <View style={styles.identityRow}>
              <View style={styles.avatar}>
                <Image source={BRAND_MARK} style={styles.avatarEmblem} resizeMode="contain" />
              </View>
              <View style={styles.identityBody}>
                <Text style={styles.name}>{data.profile?.name || SCHOOL.appDisplayName}</Text>
                <Text style={styles.meta}>
                  {data.profile?.studentId || SCHOOL.name}
                  {data.profile?.className ? ` · ${data.profile.className}` : ''}
                </Text>
              </View>
            </View>
          </SilkShowcaseBanner>

          <Card style={styles.statsCard}>
            <Stat value={String(courseCount)} label="课程" />
            <View style={styles.divider} />
            <Stat value={String(examCount)} label="考试" tone={colors.gold} />
            <View style={styles.divider} />
            <Stat value={week > 0 ? `第${week}周` : '—'} label="周次" tone={colors.primary} />
          </Card>

          {lastIssue && !progress.active && <IssueCard issue={lastIssue} style={styles.issue} />}

          <Section title="设置与偏好">
            <Card style={styles.tight}>
              <Row
                icon="settings"
                title="应用设置"
                desc="色彩模式 · 界面风格 · 8 套主题配色 · 玻璃调节 · 校历与作息"
                onPress={() => router.push('/settings')}
              />
              <Row
                icon="widgets"
                title="桌面小组件"
                desc="自适应深浅色动态课表小组件"
                onPress={() => router.push('/widgets')}
                noBorder
              />
            </Card>
          </Section>

          <Section
            title="教务数据"
            right={progress.active ? <Badge label="导入中" tone="warn" /> : undefined}
          >
            <Card style={styles.tight}>
              {PROFILE_IMPORT_TASKS.map((kind, idx) => (
                <Row
                  key={kind}
                  icon={kind === 'schedule' ? 'calendar' : kind === 'lab' ? 'book' : 'clock'}
                  title={`导入${TASK_LABEL[kind]}`}
                  noBorder={idx === PROFILE_IMPORT_TASKS.length - 1}
                  onPress={progress.active ? undefined : () => start(kind)}
                />
              ))}
            </Card>
          </Section>

          <Section title="当前校历与作息">
            <Card style={styles.tight}>
              <Row
                icon="calendar"
                title={data.currentTerm ? termLabel(data.currentTerm) : '尚未设置学期'}
                desc={data.termStart ? `第 1 周周一：${data.termStart} · 共 ${data.totalWeeks || 20} 周` : '点击前往设置校历'}
                onPress={() => router.push('/settings')}
              />
              <Row
                icon="clock"
                title={`${CAMPUS_LABEL[data.campus]} · ${SEASON_LABEL[resolveSeason(data.seasonMode, now)]}`}
                desc="点击前往修改校区、作息季节或自定义节次时间"
                noBorder
                onPress={() => router.push('/settings')}
              />
            </Card>
          </Section>

          <Section title="关于">
            <Card style={styles.tight}>
              <Row
                icon="globe"
                title="教务一体化平台"
                onPress={() => void Linking.openURL(JwUrls.JW_ENTRY)}
              />
              <Row
                icon="file"
                title="上游开源 JUWPHub"
                onPress={() => void Linking.openURL(SCHOOL.upstream)}
              />
              <Row
                icon="spark"
                title="AI 对话模块开源致谢（基于 Agora · GPL-3.0）"
                desc="https://github.com/newo-ether/Agora"
                noBorder
                onPress={() => void Linking.openURL('https://github.com/newo-ether/Agora')}
              />
            </Card>
          </Section>

          <Text style={styles.footer}>
            {SCHOOL.appDisplayName} · {SCHOOL.motto}
          </Text>
        </ScrollView>
      </SafeAreaView>
    </BackdropSource>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    scroll: { padding: spacing.lg, paddingTop: spacing.xs },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm + 2,
    },
    largeTitle: {
      fontSize: font.display,
      fontWeight: '800',
      color: colors.ink,
      letterSpacing: -0.6,
      marginBottom: spacing.md + 2,
      paddingHorizontal: spacing.xs,
    },
    identityBanner: { marginBottom: spacing.md },
    identityRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md + 2 },
    avatar: {
      width: 50,
      height: 50,
      borderRadius: 15,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarEmblem: { width: 50, height: 50 },
    identityBody: { flex: 1 },
    name: { fontSize: font.heading + 1, fontWeight: '700', color: colors.ink },
    meta: { fontSize: font.caption, color: colors.muted, marginTop: 2 },
    statsCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, marginBottom: spacing.xl },
    divider: { width: StyleSheet.hairlineWidth, height: 26, backgroundColor: colors.line },
    issue: { marginBottom: spacing.lg },
    tight: { paddingVertical: spacing.xs },
    footer: { textAlign: 'center', fontSize: font.caption, color: colors.faint, marginTop: spacing.sm },
  });
