import React, { useMemo } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { font, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { LIFE_LINKS, SCHOOL } from '@/config/school';
import { DrawerMenuButton } from '@/providers/DrawerProvider';
import { Section } from '@/components/ui';
import { SpringPressable } from '@/components/Motion';
import { BackdropSource, SilkShowcaseBanner } from '@/components/LiquidGlass';
import { QuickThemeOrb } from '@/components/ThemeModeControl';
import { FLOATING_TAB_CLEARANCE } from '@/components/BouncyTabBar';
import { Icon } from '@/components/Icon';

const BRAND_MARK = require('../../../assets/brand-mark.png');

export default function LifeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark, isTelegram } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark, isTelegram), [colors, isDark, isTelegram]);

  const groups = useMemo(() => {
    const map = new Map<string, typeof LIFE_LINKS>();
    for (const l of LIFE_LINKS) {
      if (!map.has(l.group)) map.set(l.group, []);
      map.get(l.group)!.push(l);
    }
    return [...map.entries()];
  }, []);

  const open = (url: string, title: string) =>
    router.push({ pathname: '/web-link', params: { url, title } });

  return (
    <BackdropSource sourceId="tabContent" style={styles.root}>
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.head}>
          <DrawerMenuButton />
          <View style={styles.flex1} />
          <QuickThemeOrb size={44} />
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: insets.bottom + FLOATING_TAB_CLEARANCE },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.largeTitle}>校园生活</Text>
          <Text style={styles.largeSub}>纯本地校园效率工具与公开官网直达</Text>

          <SilkShowcaseBanner style={styles.brandBanner}>
            <View style={styles.brandRow}>
              <View style={styles.brandBadgeWrap}>
                <Image source={BRAND_MARK} style={styles.brandBadge} resizeMode="contain" />
              </View>
              <View style={styles.brandLeft}>
                <Text style={styles.brandTitle}>{SCHOOL.motto}</Text>
                <Text style={styles.brandSub}>{SCHOOL.name}</Text>
              </View>
            </View>
          </SilkShowcaseBanner>

          <Section title="本地工具">
            <View style={styles.bentoGrid}>
              <BentoTile
                icon="package"
                title="取快递"
                subtitle="官方直达与本地短信码"
                tintBg={colors.crimsonSoft}
                tintFg={colors.crimson}
                onPress={() => router.push('/express')}
              />
              <BentoTile
                icon="toolbox"
                title="百宝箱"
                subtitle="本地水印与拼长图"
                tintBg={colors.primarySoft}
                tintFg={colors.primary}
                onPress={() => router.push('/toolbox')}
              />
              <BentoTile
                icon="widgets"
                title="桌面小组件"
                subtitle="实时动态课表卡片"
                tintBg={colors.tealSoft}
                tintFg={colors.teal}
                onPress={() => router.push('/widgets')}
              />
              <BentoTile
                icon="calendar"
                title="周课表"
                subtitle="莫兰迪网格与调课"
                tintBg={colors.primarySoft}
                tintFg={colors.primary}
                onPress={() => router.push('/schedule')}
              />
            </View>
          </Section>

          {groups.map(([group, links]) => (
            <Section key={group} title={group}>
              <View style={styles.linkGrid}>
                {links.map((l) => (
                  <View key={l.key} style={styles.linkCell}>
                    <SpringPressable
                      onPress={() => open(l.url, l.title)}
                      scaleTo={0.95}
                      accessibilityLabel={l.title}
                      style={styles.linkCard}
                    >
                      <Icon name={l.icon} size={19} color={colors.primary} strokeWidth={1.9} />
                      <Text style={styles.linkTitle} numberOfLines={1}>
                        {l.title}
                      </Text>
                    </SpringPressable>
                  </View>
                ))}
              </View>
            </Section>
          ))}
        </ScrollView>
      </SafeAreaView>
    </BackdropSource>
  );
}

function BentoTile({
  icon,
  title,
  subtitle,
  tintBg,
  tintFg,
  onPress,
}: {
  icon: string;
  title: string;
  subtitle: string;
  tintBg?: string;
  tintFg: string;
  onPress: () => void;
}) {
  const { colors, isDark, isTelegram } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark, isTelegram), [colors, isDark, isTelegram]);
  return (
    <View style={styles.bentoCell}>
      <SpringPressable
        onPress={onPress}
        scaleTo={0.95}
        accessibilityLabel={title}
        style={styles.bentoCard}
      >
        <View style={[styles.bentoIconBadge, { backgroundColor: tintBg ?? colors.primarySoft }]}>
          <Icon name={icon} size={21} color={tintFg} strokeWidth={2} />
        </View>
        <View style={styles.tileTextWrap}>
          <Text style={styles.tileTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.tileSub} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
      </SpringPressable>
    </View>
  );
}

const makeStyles = (colors: ThemeColors, isDark: boolean, isTelegram = false) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    flex1: { flex: 1 },
    scroll: { padding: spacing.lg, paddingTop: spacing.xs },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm + 2,
    },
    largeTitle: {
      fontSize: font.display,
      fontWeight: '800',
      color: colors.ink,
      letterSpacing: -0.6,
      paddingHorizontal: spacing.xs,
    },
    largeSub: {
      fontSize: 14,
      color: colors.muted,
      marginTop: 4,
      marginBottom: spacing.lg,
      paddingHorizontal: spacing.xs,
    },
    brandBanner: {
      marginBottom: spacing.xl,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    brandBadgeWrap: {
      width: 46,
      height: 46,
      borderRadius: 14,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    brandBadge: { width: 46, height: 46 },
    brandLeft: { flex: 1 },
    brandTitle: { fontSize: 18, fontWeight: '800', color: colors.ink, letterSpacing: -0.2 },
    brandSub: { fontSize: 13, color: colors.muted, marginTop: 3 },
    bentoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    bentoCell: { width: '48%' },
    bentoCard: {
      minHeight: 120,
      justifyContent: 'space-between',
      padding: spacing.lg,
      borderRadius: isTelegram ? 16 : 24,
      backgroundColor: colors.surface,
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: isTelegram
        ? colors.line
        : isDark
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(15, 23, 42, 0.06)',
    },
    bentoIconBadge: {
      width: 38,
      height: 38,
      borderRadius: isTelegram ? 11 : 13,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tileTextWrap: { marginTop: spacing.md + 4 },
    tileTitle: { fontSize: 17, fontWeight: '700', color: colors.ink, letterSpacing: -0.2 },
    tileSub: { fontSize: 12.5, color: colors.muted, marginTop: 3 },
    linkGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm + 2,
    },
    linkCell: {
      width: '48.2%',
    },
    linkCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 4,
      minHeight: 56,
      paddingHorizontal: spacing.md + 2,
      paddingVertical: spacing.sm + 2,
      borderRadius: isTelegram ? 14 : 18,
      backgroundColor: colors.surface,
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: isTelegram
        ? colors.line
        : isDark
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(15, 23, 42, 0.06)',
    },
    linkTitle: { flex: 1, fontSize: 14.5, fontWeight: '600', color: colors.ink },
  });
