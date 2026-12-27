import React, { useMemo, useState } from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import {
  CAMPUS_LABEL,
  SCHOOL,
  SEASON_LABEL,
  buildRollingTermAnchors,
  resolveSeason,
  type CampusKey,
  type SeasonMode,
  type TermAnchor,
} from '@/config/school';
import { JwUrls } from '@/config/jw';
import { useAcademicData } from '@/hooks/useAcademicData';
import { useNow } from '@/hooks/useNow';
import { TASK_LABEL, useImport } from '@/services/importContext';
import { DrawerMenuButton } from '@/providers/DrawerProvider';
import { IssueCard } from '@/components/IssueCard';
import { clearAllData, getCourseTerms, setSetting } from '@/services/store';
import { countdownDays, visibleCourses, weekOf } from '@/services/academic';
import { termLabel } from '@/services/parsers';
import { Badge, Card, Chip, GlassSwitch, PrimaryButton, Row, Section, Stat } from '@/components/ui';
import { BackdropSource, SilkShowcaseBanner } from '@/components/LiquidGlass';
import { InfoField, Stepper } from '@/components/InfoField';
import { PeriodEditor } from '@/components/PeriodEditor';
import {
  GlassTuningControl,
  QuickThemeOrb,
  ThemeAccentControl,
  ThemeModeControl,
  UiStyleControl,
} from '@/components/ThemeModeControl';
import { FLOATING_TAB_CLEARANCE } from '@/components/BouncyTabBar';
import { Icon } from '@/components/Icon';
import type { ImportTaskKind } from '@/types';

const BRAND_MARK = require('../../../assets/brand-mark.png');
const PROFILE_IMPORT_TASKS: ImportTaskKind[] = ['schedule', 'lab', 'exams'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const data = useAcademicData();
  const { start, progress, lastIssue } = useImport();
  const {
    colors,
    uiStyle,
    isLiquidGlass,
    isTelegram,
    glassEnabled,
    supportsLiquidGlass,
    setGlassEnabled,
  } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [termStartDraft, setTermStartDraft] = useState(data.termStart);
  const [totalWeeksDraft, setTotalWeeksDraft] = useState(data.totalWeeks);
  const [showPeriods, setShowPeriods] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState('');
  const [extraAnchors, setExtraAnchors] = useState<TermAnchor[]>([]);

  React.useEffect(() => {
    let alive = true;
    void getCourseTerms()
      .then((courseTerms) => {
        if (!alive) return;
        const list: TermAnchor[] = [];
        for (const ct of Array.isArray(courseTerms) ? courseTerms : []) {
          if (ct) list.push({ term: ct, start: '', weeks: 20 });
        }
        setExtraAnchors(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [data.lastImportAt, data.currentTerm]);

  const noticeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirmTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
    },
    [],
  );

  React.useEffect(() => {
    setTermStartDraft(data.termStart);
    setTotalWeeksDraft(data.totalWeeks || 20);
  }, [data.termStart, data.totalWeeks]);

  const now = useNow(0);
  const termAnchors = useMemo(
    () =>
      buildRollingTermAnchors(
        now,
        [...extraAnchors, ...(data.currentTerm ? [data.currentTerm] : [])],
        1,
        4,
      ),
    [data.currentTerm, extraAnchors, now],
  );

  const week = useMemo(
    () => (termStartDraft ? weekOf(now, termStartDraft, totalWeeksDraft) : 0),
    [now, termStartDraft, totalWeeksDraft],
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

  const flash = (msg: string) => {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 2600);
  };

  const saveCalendar = async () => {
    if (termStartDraft && !DATE_RE.test(termStartDraft)) {
      flash('日期格式应为 2026-09-07');
      return;
    }
    await setSetting('termStart', termStartDraft);
    if (data.currentTerm) await setSetting('termStartTerm', data.currentTerm);
    await setSetting('totalWeeks', totalWeeksDraft);
    await data.refresh();
    flash(termStartDraft ? '校历已保存' : '已取消学期起点');
  };

  const applyAnchor = async (term: string, start: string, weeks: number) => {
    await setSetting('currentTerm', term);
    await setSetting('termStart', start);
    await setSetting('termStartTerm', term);
    await setSetting('totalWeeks', weeks);
    await data.refresh();
    setTermStartDraft(start);
    setTotalWeeksDraft(weeks);
    const imported = await getCourseTerms();
    flash(
      imported.includes(term)
        ? `已切换到 ${termLabel(term)}`
        : `已切换到 ${termLabel(term)}，请导入课表`,
    );
  };

  const savePeriods = async (next: typeof data.periods) => {
    await setSetting('periods', next);
    await data.refresh();
    flash('作息已保存');
  };

  const resetPeriodsToCampus = async () => {
    await setSetting('periods', []);
    await data.refresh();
    flash(`已恢复${CAMPUS_LABEL[data.campus]}官方作息`);
  };

  const selectCampus = async (next: CampusKey) => {
    await setSetting('campus', next);
    await setSetting('periods', []);
    await data.refresh();
    flash(`已切换为${CAMPUS_LABEL[next]}`);
  };

  const selectSeasonMode = async (next: SeasonMode) => {
    await setSetting('seasonMode', next);
    await setSetting('periods', []);
    await data.refresh();
    flash(`作息季节：${next === 'auto' ? '自动' : SEASON_LABEL[next]}`);
  };

  const doClear = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      confirmTimer.current = setTimeout(() => setConfirmClear(false), 4000);
      return;
    }
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    await clearAllData();
    setConfirmClear(false);
    await data.refresh();
    flash('本机教务数据已清空');
  };

  const effTerm = data.currentTerm;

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

        {!!notice && (
          <View style={styles.notice}>
            <Icon name="check" size={15} color={colors.success} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        )}
        {lastIssue && !progress.active && <IssueCard issue={lastIssue} style={styles.issue} />}

        <Section title="外观与桌面">
          <Card style={styles.tight}>
            <View style={styles.themeBlock}>
              <Text style={styles.appearanceLabel}>明暗外观</Text>
              <ThemeModeControl />
            </View>
            <View style={styles.themeBlock}>
              <Text style={styles.appearanceLabel}>界面风格</Text>
              <UiStyleControl
                onChanged={(next) =>
                  flash(
                    next === 'liquidGlass'
                      ? '已切换为液态玻璃风格'
                      : next === 'telegram'
                        ? '已切换为轻盈灵动风格'
                        : '已切换回原版简约风格',
                  )
                }
              />
              <Text style={styles.appearanceHint}>
                {isLiquidGlass
                  ? 'iOS 26 原生液态玻璃 · 干净纯色画布与清爽卡片，悬浮底栏水滴透镜、顶栏圆钮、抽屉与弹窗采用高透无色水晶折射'
                  : isTelegram
                    ? '轻盈灵动 · 清爽分组卡片、斯涅尔光学折射与高帧率顺滑动效（浅色澄明浅灰 / 深色深海石板蓝，支持随心配色）'
                    : '原版简约 · 保留纯净画布与克制磨砂浮层风格'}
              </Text>
            </View>
            <View style={styles.themeBlock}>
              <Text style={styles.appearanceLabel}>主题配色（8 套精选色盘 · 点击圆点水波换色）</Text>
              <ThemeAccentControl onChanged={(label) => flash(`已切换主题配色：${label}`)} />
            </View>
            <Row
              icon="sun"
              title="GPU 实时折射材质"
              desc={
                glassEnabled
                  ? supportsLiquidGlass
                    ? uiStyle === 'liquidGlass'
                      ? '已开启 · Android 13+ AGSL 凸透镜折射与棱镜色散'
                      : uiStyle === 'telegram'
                        ? '已开启 · Android 13+ 斯涅尔光学折射与双月牙微光'
                        : '已开启 · Android 13+ AGSL 悬浮浮层折射高光'
                    : '已开启 · 通透磨砂高光材质'
                  : '已关闭 · 纯色省电模式'
              }
              onPress={() => {
                const next = !glassEnabled;
                setGlassEnabled(next);
                flash(next ? '已开启 GPU 实时折射材质' : '已关闭实时折射，切换为省电模式');
              }}
              right={
                <GlassSwitch
                  value={glassEnabled}
                  onValueChange={(next) => {
                    setGlassEnabled(next);
                    flash(next ? '已开启 GPU 实时折射材质' : '已关闭实时折射，切换为省电模式');
                  }}
                />
              }
            />
            {glassEnabled && (
              <View style={styles.glassTuningBlock}>
                <View style={styles.glassTuningHead}>
                  <Icon name="sliders" size={15} color={colors.primary} strokeWidth={2} />
                  <Text style={styles.appearanceLabel}>玻璃通透度与磨砂度（含侧边栏实时同步）</Text>
                </View>
                <GlassTuningControl />
              </View>
            )}
            <Row
              icon="widgets"
              title="桌面小组件"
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

        <Section title="校历与周次">
          <Card>
            {!!effTerm && <Text style={styles.hint}>{termLabel(effTerm)}</Text>}
            <InfoField
              label="第 1 周周一"
              value={termStartDraft}
              placeholder="2026-09-07"
              onChangeText={setTermStartDraft}
              maxLength={10}
            />
            <Stepper label="总周数" value={totalWeeksDraft} min={1} max={30} onChange={setTotalWeeksDraft} suffix="周" />
            <View style={styles.anchorRow}>
              {termAnchors.map((a) => (
                <Chip
                  key={a.term}
                  label={termLabel(a.term)}
                  active={data.currentTerm === a.term}
                  onPress={() => void applyAnchor(a.term, a.start, a.weeks)}
                />
              ))}
            </View>
            <PrimaryButton label="保存校历" icon="check" onPress={() => void saveCalendar()} />
          </Card>
        </Section>

        <Section title="作息时间">
          <Card style={styles.tight}>
            <View style={styles.campusSection}>
              <View style={styles.anchorRow}>
                {(['south', 'north'] as CampusKey[]).map((c) => (
                  <Chip
                    key={c}
                    label={CAMPUS_LABEL[c]}
                    active={data.campus === c}
                    onPress={() => void selectCampus(c)}
                  />
                ))}
              </View>
              <View style={styles.anchorRow}>
                <Chip
                  label="自动"
                  active={data.seasonMode === 'auto'}
                  onPress={() => void selectSeasonMode('auto')}
                />
                <Chip
                  label="夏季"
                  active={data.seasonMode === 'summer'}
                  onPress={() => void selectSeasonMode('summer')}
                />
                <Chip
                  label="冬季"
                  active={data.seasonMode === 'winter'}
                  onPress={() => void selectSeasonMode('winter')}
                />
              </View>
            </View>
            <Row
              icon="clock"
              title={showPeriods ? '收起节次时间' : '节次时间表'}
              desc={`${CAMPUS_LABEL[data.campus]} · ${SEASON_LABEL[resolveSeason(data.seasonMode, now)]}`}
              noBorder
              onPress={() => setShowPeriods((v) => !v)}
            />
            {showPeriods && (
              <View style={styles.periodWrap}>
                <PeriodEditor
                  periods={data.periods}
                  onSave={(next) => void savePeriods(next)}
                  onReset={() => void resetPeriodsToCampus()}
                />
              </View>
            )}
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
              onPress={() => void Linking.openURL('https://github.com/newo-ether/Agora')}
            />
            <Row
              icon="trash"
              title={confirmClear ? '再点一次确认清空' : '清空本机教务数据'}
              danger
              noBorder
              onPress={() => void doClear()}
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
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.successSoft,
      borderRadius: radius.md,
      padding: spacing.md,
      marginBottom: spacing.lg,
    },
    noticeText: { flex: 1, fontSize: font.caption, color: colors.inkSoft },
    issue: { marginBottom: spacing.lg },
    tight: { paddingVertical: spacing.xs },
    themeBlock: {
      paddingVertical: spacing.sm + 4,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      gap: spacing.sm,
    },
    appearanceLabel: {
      fontSize: 12.5,
      fontWeight: '700',
      color: colors.muted,
      paddingHorizontal: 2,
    },
    appearanceHint: {
      fontSize: 11.5,
      color: colors.muted,
      lineHeight: 16.5,
      paddingHorizontal: 2,
    },
    glassTuningBlock: {
      paddingVertical: spacing.sm + 4,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      gap: spacing.sm + 2,
    },
    glassTuningHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    glassToggle: {
      width: 48,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.surfaceHigh,
      padding: 3,
      justifyContent: 'center',
    },
    glassToggleOn: {
      backgroundColor: colors.primary,
    },
    glassKnob: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: '#FFFFFF',
      shadowColor: '#000',
      shadowOpacity: 0.16,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 1 },
      elevation: 2,
    },
    glassKnobOn: {
      alignSelf: 'flex-end',
    },
    hint: { fontSize: font.label, color: colors.muted, marginBottom: spacing.md },
    anchorRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm, marginBottom: spacing.md },
    campusSection: { paddingTop: spacing.sm },
    periodWrap: { paddingTop: spacing.sm },
    footer: { textAlign: 'center', fontSize: font.caption, color: colors.faint, marginTop: spacing.sm },
  });
