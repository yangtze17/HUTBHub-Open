import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAcademicData } from '@/hooks/useAcademicData';
import { useNow } from '@/hooks/useNow';
import { useImport } from '@/services/importContext';
import {
  creditByTerm,
  effectiveScores,
  scoreAverage,
  scoreGpa,
  scoreTotalCredit,
  termLabel,
} from '@/services/parsers';
import { countdownDays } from '@/services/academic';
import { Badge, Card, Chip, EmptyState, PrimaryButton, Section, Stat } from '@/components/ui';
import { Icon } from '@/components/Icon';

export default function StudyScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const data = useAcademicData();
  const { start, progress } = useImport();
  const [tab, setTab] = useState<'scores' | 'exams'>('scores');
  const [termFilter, setTermFilter] = useState('');
  /**
   * 考试倒计时的基准时间。
   * 学业页是常驻 tab，不会随日期变化卸载重挂：旧实现每次 `useMemo` 里现取 new Date()，
   * 依赖只有 data.exams，于是「关闭 App 隔天再打开」倒计时还停在昨天算出来的天数。
   * 倒计时按自然日走，传 0 表示只做聚焦校准、不额外挂分钟定时器。
   */
  const now = useNow(0);

  const terms = useMemo(() => {
    const set = new Set<string>();
    for (const s of data.scores) if (s.term) set.add(s.term);
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [data.scores]);

  /**
   * 学期筛选只认「当前数据里真的存在的学期」。
   * 重新导入成绩是全表覆盖，若教务换了学期号或用户先清空再导入，
   * 旧的 termFilter 会指向一个已经不存在的学期：筛选条上没有任何 chip 处于选中态、
   * 统计全是 0/—、列表空着，看起来像「成绩全丢了」，用户也不知道该点「全部」。
   */
  const activeTerm = termFilter && terms.includes(termFilter) ? termFilter : '';

  const scores = useMemo(
    () => (activeTerm ? data.scores.filter((s) => s.term === activeTerm) : data.scores),
    [data.scores, activeTerm],
  );

  // 统计一律走「同一门课取最好一次」的有效成绩，列表本身仍显示全部记录（含重修/补考）
  const effective = useMemo(() => effectiveScores(scores), [scores]);
  const mergedCount = scores.length - effective.length;

  const gpa = useMemo(() => scoreGpa(effective), [effective]);
  const totalCredit = useMemo(() => scoreTotalCredit(effective), [effective]);
  const avg = useMemo(() => scoreAverage(effective), [effective]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof scores>();
    for (const s of scores) {
      const key = s.term || '未标注学期';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [scores]);

  const exams = useMemo(() => {
    return [...data.exams]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((e) => ({ ...e, days: countdownDays(e.date, now) }))
      // 过期场次不再留在「考试安排」里：旧实现留了 -1，界面上会显示成「-1天」
      .filter((e) => e.days == null || e.days >= 0);
  }, [data.exams, now]);

  const distribution = useMemo(() => {
    const buckets = [
      { label: '90+', tone: colors.success, test: (s: number) => s >= 90 },
      { label: '80–89', tone: colors.teal, test: (s: number) => s >= 80 && s < 90 },
      { label: '70–79', tone: colors.primary, test: (s: number) => s >= 70 && s < 80 },
      { label: '60–69', tone: colors.warn, test: (s: number) => s >= 60 && s < 70 },
      { label: '不及格', tone: colors.danger, test: (s: number) => s < 60 },
    ];
    const total = effective.filter((s) => s.score != null).length || 1;
    return buckets.map((b) => {
      const n = effective.filter((s) => s.score != null && b.test(s.score!)).length;
      return { ...b, n, pct: Math.round((n / total) * 100) };
    });
  }, [effective]);

  const levelOnlyCount = useMemo(
    () => effective.filter((s) => s.score == null && s.scoreStr.trim() !== '').length,
    [effective],
  );

  /**
   * 库里到底有没有导入过考试。
   * `exams` 已经把过期场次滤掉了，全部过期时它同样为空 —— 若只按它判空态，
   * 用户会看到「暂无考试安排 · 导入后…」并再去点一次导入，导入完还是同一句话。
   */
  const hasImportedExams = data.exams.length > 0;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.head}>
        <Text style={styles.title}>学业</Text>
        <View style={styles.toggle}>
          <TabBtn label="成绩" active={tab === 'scores'} onPress={() => setTab('scores')} />
          <TabBtn label="考试" active={tab === 'exams'} onPress={() => setTab('exams')} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {tab === 'scores' ? (
          <>
            {data.scores.length === 0 ? (
              <Card>
                <EmptyState
                  icon="chart"
                  title="还没有成绩数据"
                  desc="成绩来自教务「成绩查询」接口，一次导入全部学期"
                  actionLabel={progress.active ? '导入中…' : '导入成绩'}
                  onAction={progress.active ? undefined : () => start('scores')}
                />
              </Card>
            ) : (
              <>
                <Card style={styles.statsCard}>
                  <Stat value={gpa != null ? gpa.toFixed(2) : '—'} label="加权绩点" />
                  <View style={styles.statDiv} />
                  <Stat value={totalCredit.toFixed(1)} label="已获学分" tone={colors.teal} />
                  <View style={styles.statDiv} />
                  <Stat value={avg != null ? avg.toFixed(1) : '—'} label="平均分" tone={colors.gold} />
                </Card>

                {mergedCount > 0 && (
                  <Text style={styles.statNote}>
                    已合并 {mergedCount} 条重修/补考记录，统计取该课最好一次成绩
                  </Text>
                )}

                <Section title="分数分布">
                  <Card>
                    {distribution.map((d) => (
                      <View key={d.label} style={styles.distRow}>
                        <Text style={styles.distLabel}>{d.label}</Text>
                        <View style={styles.distTrack}>
                          <View style={[styles.distFill, { width: `${d.n === 0 ? 0 : Math.max(d.pct, 2)}%`, backgroundColor: d.tone }]} />
                        </View>
                        <Text style={styles.distNum}>{d.n}</Text>
                      </View>
                    ))}
                    {levelOnlyCount > 0 && (
                      <Text style={styles.distNote}>
                        另有 {levelOnlyCount} 门等级制课程（优秀/良好/合格）计入学分，不计入分数分布与平均分
                      </Text>
                    )}
                  </Card>
                </Section>

                <Section title="学期">
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <Chip label="全部" active={activeTerm === ''} onPress={() => setTermFilter('')} />
                    {terms.map((t) => (
                      <Chip key={t} label={termLabel(t)} active={activeTerm === t} onPress={() => setTermFilter(t)} />
                    ))}
                  </ScrollView>
                </Section>

                {grouped.map(([term, list]) => (
                  <Section
                    key={term}
                    title={termLabel(term)}
                    right={<Badge label={`${list.length} 门`} tone="neutral" />}
                  >
                    <Card style={styles.tight}>
                      {list.map((s, i) => (
                        <View key={`${s.name}-${i}`} style={styles.scoreRow}>
                          <View style={styles.scoreBody}>
                            <Text style={styles.scoreName} numberOfLines={1}>
                              {s.name}
                            </Text>
                            <Text style={styles.scoreMeta} numberOfLines={1}>
                              {s.credit} 学分 · {s.examForm || '考查'}
                              {s.status ? ` · ${s.status}` : ''}
                              {s.pendingReview ? ' · 待复核' : ''}
                            </Text>
                          </View>
                          <View style={styles.scoreRight}>
                            <Text
                              style={[
                                styles.scoreValue,
                                s.score != null && s.score < 60 && styles.scoreFail,
                                s.score != null && s.score >= 90 && styles.scoreHigh,
                              ]}
                            >
                              {s.scoreStr || (s.score != null ? String(s.score) : '—')}
                            </Text>
                            <Text style={styles.scoreGpa}>{s.gradePoint != null ? s.gradePoint.toFixed(1) : '—'}</Text>
                          </View>
                        </View>
                      ))}
                    </Card>
                  </Section>
                ))}

                {activeTerm === '' && (
                  <Section title="学分构成">
                    <Card>
                      {creditByTerm(effective).map((c) => (
                        <View key={c.term} style={styles.creditRow}>
                          <Text style={styles.creditTerm}>{termLabel(c.term)}</Text>
                          <Text style={styles.creditValue}>{c.credit} 分</Text>
                        </View>
                      ))}
                    </Card>
                  </Section>
                )}

                <PrimaryButton
                  label={progress.active ? '正在导入…' : '重新导入成绩'}
                  icon="refresh"
                  disabled={progress.active}
                  onPress={() => start('scores')}
                />
              </>
            )}
          </>
        ) : (
          <>
            {exams.length === 0 ? (
              <Card>
                <EmptyState
                  icon="clock"
                  title={hasImportedExams ? '导入的考试都已结束' : '暂无考试安排'}
                  desc={
                    hasImportedExams
                      ? `已导入的 ${data.exams.length} 场考试都在今天之前；过期场次不再列出，新学期安排发布后再导入一次即可`
                      : '考试数据来自教务「考试安排」接口，导入后按日期排序并显示倒计时'
                  }
                  actionLabel={progress.active ? '导入中…' : hasImportedExams ? '重新导入考试' : '导入考试'}
                  onAction={progress.active ? undefined : () => start('exams')}
                />
              </Card>
            ) : (
              <Section title="考试安排" right={<Badge label={`${exams.length} 场`} tone="danger" />}>
                <Card style={styles.tight}>
                  {exams.map((e, i) => (
                    <View key={`${e.date}-${e.name}-${i}`} style={styles.examRow}>
                      <View style={[styles.examMark, (e.days ?? 0) <= 3 && styles.examMarkSoon]}>
                        <Text style={[styles.examDays, (e.days ?? 0) <= 3 && styles.examDaysSoon]}>
                          {e.days == null ? '—' : e.days === 0 ? '今天' : `${e.days}天`}
                        </Text>
                      </View>
                      <View style={styles.examBody}>
                        <Text style={styles.examName} numberOfLines={1}>
                          {e.name}
                        </Text>
                        <Text style={styles.examMeta} numberOfLines={2}>
                          {e.date} {e.startTime}–{e.endTime}
                          {e.sessionNo ? ` (${e.sessionNo})` : ''}
                          {'\n'}
                          {[e.campus, e.room, e.seatNo && `座位 ${e.seatNo}`].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                    </View>
                  ))}
                </Card>
                <PrimaryButton
                  label={progress.active ? '正在导入…' : '重新导入考试'}
                  icon="refresh"
                  disabled={progress.active}
                  onPress={() => start('exams')}
                />
              </Section>
            )}
          </>
        )}

        <Text style={styles.disclaimer}>
          统计按「同一门课取最好一次」计算，等级制成绩计学分不计平均分；最终以教务系统为准
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * 分段开关。
 * 旧实现用 `<Text onPress>` 包一层 `<View>`：RN 不允许在 Text 里嵌 View（Android 上会
 * 触发非法嵌套告警、布局与点击热区都不可控），这里改成 Pressable + 完整的按钮语义。
 */
function TabBtn({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.tabBtn, active && styles.tabActive, pressed && styles.tabPressed]}
    >
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxl * 2 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: { fontSize: font.title, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  toggle: { flexDirection: 'row', backgroundColor: colors.primarySoft, borderRadius: radius.pill, padding: 3 },
  tabBtn: {
    paddingHorizontal: spacing.md,
    // 32dp 高度 + 外层 3dp 内边距，触控目标接近 38dp，落在整条分段开关里不会点偏
    minHeight: 32,
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  tabPressed: { opacity: 0.7 },
  tabActive: { backgroundColor: colors.primary },
  tabText: { fontSize: font.caption, color: colors.primary, fontWeight: '700' },
  tabTextActive: { color: '#FFFFFF' },
  statsCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.lg },
  statNote: { fontSize: 12, color: colors.muted, marginTop: spacing.sm, lineHeight: 18 },
  distNote: { fontSize: 12, color: colors.faint, marginTop: spacing.sm, lineHeight: 18 },
  statDiv: { width: StyleSheet.hairlineWidth, height: 34, backgroundColor: colors.line },
  distRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 6 },
  distLabel: { width: 52, fontSize: font.caption, color: colors.inkSoft, fontWeight: '600' },
  distTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.primarySoft, overflow: 'hidden' },
  distFill: { height: 8, borderRadius: 4 },
  distNum: { width: 30, textAlign: 'right', fontSize: font.caption, color: colors.muted, fontWeight: '700' },
  tight: { paddingVertical: spacing.xs },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  scoreBody: { flex: 1, paddingRight: spacing.md },
  scoreName: { fontSize: font.body, fontWeight: '600', color: colors.ink },
  scoreMeta: { fontSize: font.caption, color: colors.muted, marginTop: 3 },
  scoreRight: { alignItems: 'flex-end' },
  scoreValue: { fontSize: font.heading, fontWeight: '800', color: colors.ink },
  scoreHigh: { color: colors.success },
  scoreFail: { color: colors.danger },
  scoreGpa: { fontSize: 10, color: colors.faint, marginTop: 1 },
  creditRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  creditTerm: { fontSize: font.label, color: colors.inkSoft },
  creditValue: { fontSize: font.label, color: colors.ink, fontWeight: '700' },
  examRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  examMark: {
    width: 48,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  examMarkSoon: { backgroundColor: colors.dangerSoft },
  examDays: { fontSize: font.caption, fontWeight: '800', color: colors.primary },
  examDaysSoon: { color: colors.danger },
  examBody: { flex: 1 },
  examName: { fontSize: font.body, fontWeight: '600', color: colors.ink },
  examMeta: { fontSize: font.caption, color: colors.muted, marginTop: 3, lineHeight: 17 },
  disclaimer: { textAlign: 'center', fontSize: 10, color: colors.faint, marginTop: spacing.lg },
});
