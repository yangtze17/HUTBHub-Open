import React, { useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useScrollToTop } from 'expo-router';
import { font, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { LIFE_LINKS, SCHOOL } from '@/config/school';
import { DrawerMenuButton } from '@/providers/DrawerProvider';
import { EmptyState, Section, TileGrid } from '@/components/ui';
import { SpringPressable } from '@/components/Motion';
import { BackdropSource, SilkShowcaseBanner } from '@/components/LiquidGlass';
import { QuickThemeOrb } from '@/components/ThemeModeControl';
import { FLOATING_TAB_CLEARANCE } from '@/components/BouncyTabBar';
import { Icon } from '@/components/Icon';

const BRAND_MARK = require('../../../assets/brand-mark.png');

export default function LifeScreen() {
  const router = useRouter();
  const scrollRef = useRef<ScrollView>(null);
  useScrollToTop(scrollRef);
  const insets = useSafeAreaInsets();
  const { colors, isDark, isTelegram } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark, isTelegram), [colors, isDark, isTelegram]);
  const [query, setQuery] = useState('');
  const input = useRef<TextInput>(null);
  const keyword = query.trim().toLowerCase();

  const catalog = [
    { icon: 'package', title: '取快递', subtitle: '官方直达与本地短信码', tint: 'crimson', keywords: '包裹 取件码 菜鸟 短信',
      onPress: () => router.push('/express') },
    { icon: 'toolbox', title: '百宝箱', subtitle: '本地水印与拼长图', tint: 'primary', keywords: '图片 拼图 工具 水印',
      onPress: () => router.push('/toolbox') },
    { icon: 'widgets', title: '桌面小组件', subtitle: '实时动态课表卡片', tint: 'teal', keywords: '桌面组件 课表小组件',
      onPress: () => router.push('/widgets') },
    { icon: 'calendar', title: '周课表', subtitle: '莫兰迪网格与调课', tint: 'primary', keywords: '课程 调课 配色',
      onPress: () => router.push('/schedule') },
  ] as const;

  const services = catalog.filter((s) =>
    `${s.title} ${s.subtitle} ${s.keywords}`.toLowerCase().includes(keyword),
  );
  const clearSearch = () => {
    setQuery('');
    input.current?.focus();
  };

  const groups = useMemo(() => {
    const map = new Map<string, typeof LIFE_LINKS>();
    for (const l of LIFE_LINKS) {
      if (!`${l.title} ${l.group}`.toLowerCase().includes(keyword)) continue;
      if (!map.has(l.group)) map.set(l.group, []);
      map.get(l.group)!.push(l);
    }
    return [...map.entries()];
  }, [keyword]);

  const open = (url: string, title: string) =>
    router.push({ pathname: '/web-link', params: { url, title } });

  return (
    <BackdropSource sourceId="tabContent" style={styles.root}>
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.head}>
          <DrawerMenuButton />
          <View style={styles.flex1} />
          <QuickThemeOrb size={48} />
        </View>

        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: insets.bottom + FLOATING_TAB_CLEARANCE },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <Text accessibilityRole="header" style={styles.largeTitle}>校园生活</Text>
          <View style={styles.searchBar}>
            <Icon name="search" color={colors.muted} size={20} />
            <TextInput
              ref={input}
              accessibilityLabel="搜索校园服务和学校网站"
              value={query}
              onChangeText={setQuery}
              placeholder="搜索工具、教务或学校网站"
              placeholderTextColor={colors.muted}
              selectionColor={colors.primary}
              returnKeyType="search"
              autoCorrect={false}
              style={styles.searchInput}
            />
            {!!query && (
              <SpringPressable accessibilityLabel="清空搜索" style={styles.clearSearch} onPress={clearSearch}>
                <Icon name="close" color={colors.muted} size={18} />
              </SpringPressable>
            )}
          </View>
          {!keyword && (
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
          )}

          {services.length > 0 && (
            <Section title="本地工具">
              <TileGrid>
                {services.map(({ onPress, icon, title, subtitle, tint }) => (
                  <BentoTile
                    key={icon}
                    icon={icon}
                    title={title}
                    subtitle={subtitle}
                    tintBg={colors[`${tint}Soft`]}
                    tintFg={colors[tint]}
                    onPress={onPress}
                  />
                ))}
              </TileGrid>
            </Section>
          )}
          {!services.length && !groups.length && (
            <EmptyState
              icon="search"
              title="没有找到相关服务"
              desc="试试「快递」「水印」或「图书馆」"
              actionLabel="显示全部"
              onAction={clearSearch}
            />
          )}

          {groups.map(([group, links]) => (
            <Section key={group} title={group}>
              <TileGrid>
                {links.map((l) => (
                  <View key={l.key} style={styles.linkCell}>
                    <SpringPressable
                      onPress={() => open(l.url, l.title)}
                      scaleTo={0.95}
                      accessibilityLabel={l.title}
                      style={styles.linkCard}
                    >
                      <Icon name={l.icon} size={19} color={colors.primary} strokeWidth={1.9} />
                      <Text style={styles.linkTitle}>{l.title}</Text>
                    </SpringPressable>
                  </View>
                ))}
              </TileGrid>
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
        <View style={styles.tileTop}>
          <View style={[styles.bentoIconBadge, { backgroundColor: tintBg ?? colors.primarySoft }]}>
            <Icon name={icon} size={21} color={tintFg} strokeWidth={2} />
          </View>
          <Icon name="chevronRight" size={17} color={colors.muted} />
        </View>
        <View style={styles.tileTextWrap}>
          <Text style={styles.tileTitle}>{title}</Text>
          <Text style={styles.tileSub}>{subtitle}</Text>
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
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginVertical: spacing.md,
      paddingLeft: spacing.lg,
      borderRadius: isTelegram ? 14 : 24,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    searchInput: { flex: 1, minHeight: 48, color: colors.ink, fontSize: font.body, paddingVertical: spacing.sm },
    clearSearch: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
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
    bentoCell: { flex: 1 },
    tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    bentoCard: {
      flexGrow: 1,
      minHeight: 116,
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
    tileTextWrap: { marginTop: spacing.md },
    tileTitle: { fontSize: 17, fontWeight: '700', color: colors.ink, letterSpacing: -0.2 },
    tileSub: { fontSize: 12.5, color: colors.muted, marginTop: 3 },
    linkCell: { flex: 1 },
    linkCard: {
      flexGrow: 1,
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
