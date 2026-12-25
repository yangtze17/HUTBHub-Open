import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAcademicData } from '@/hooks/useAcademicData';
import { buildWidgetSnapshot } from '@/services/widgetSync';
import {
  getNativeWidgetCapabilities,
  openNativeAutoStartSettings,
  openNativeBatteryOptSettings,
  openNativeShortcutPermSettings,
  requestPinNativeWidget,
  syncNativeWidgetSnapshot,
  type WidgetCapabilities,
  type WidgetKind,
} from '@/services/nativeBridge';
import { Badge, Card } from '@/components/ui';
import { SpringModal, SpringPressable, TelegramHeader, TelegramSubPage } from '@/components/Motion';
import { Icon } from '@/components/Icon';

export default function WidgetsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const data = useAcademicData();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);

  const [caps, setCaps] = useState<WidgetCapabilities>({
    supported: false,
    canPinWidget: false,
    ignoringBatteryOpt: true,
    counts: { schedule: 0 },
  });
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [guide, setGuide] = useState<{ label: string; reason: 'permission' | 'manual' } | null>(null);

  const appStateRef = useRef(AppState.currentState);
  const leftActiveRef = useRef(false);
  const silentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reloadCaps = useCallback(async () => {
    const next = await getNativeWidgetCapabilities();
    setCaps(next);
    return next;
  }, []);

  useEffect(() => {
    void reloadCaps();
    const sub = AppState.addEventListener('change', (s) => {
      if (appStateRef.current === 'active' && s !== 'active') {
        leftActiveRef.current = true;
      }
      appStateRef.current = s;
      if (s === 'active') void reloadCaps();
    });
    return () => {
      sub.remove();
      if (silentTimerRef.current) clearTimeout(silentTimerRef.current);
    };
  }, [reloadCaps]);

  const preview = useMemo(
    () =>
      buildWidgetSnapshot({
        courses: data.courses,
        periods: data.periods,
        campus: data.campus,
        termStart: data.termStart,
        totalWeeks: data.totalWeeks,
        showLabCourses: data.showLabCourses,
      }),
    [data.courses, data.periods, data.campus, data.termStart, data.totalWeeks, data.showLabCourses],
  );

  const handlePinWidget = async (kind: WidgetKind, label: string) => {
    if (silentTimerRef.current) {
      clearTimeout(silentTimerRef.current);
      silentTimerRef.current = null;
    }
    const beforeCount = caps.counts[kind];
    leftActiveRef.current = false;

    void syncNativeWidgetSnapshot(preview);
    void data.refresh();

    const res = await requestPinNativeWidget(kind);
    if (!res.ok) {
      setNotice({ tone: 'err', text: res.message });
      if (res.reason === 'permission_denied') {
        setGuide({ label, reason: 'permission' });
      } else if (res.reason === 'unsupported') {
        setGuide({ label, reason: 'manual' });
      }
      return;
    }

    setNotice({ tone: 'ok', text: `已发起添加「${label}」，请在系统弹框中确认` });

    silentTimerRef.current = setTimeout(() => {
      void (async () => {
        const latest = await reloadCaps();
        if (latest.counts[kind] > beforeCount) {
          setNotice({ tone: 'ok', text: `已添加「${label}」到桌面` });
          return;
        }
        if (!leftActiveRef.current && appStateRef.current === 'active') {
          setGuide({ label, reason: 'permission' });
        }
      })();
    }, 1100);
  };

  return (
    <TelegramSubPage>
      <SafeAreaView style={styles.root} edges={['top']}>
        <TelegramHeader title="桌面小组件" onBack={() => router.back()} />

        {notice && (
          <View style={styles.toastWrap}>
            <View style={[styles.noticeBar, notice.tone === 'err' && styles.noticeErr]}>
              <Icon
                name={notice.tone === 'ok' ? 'check' : 'alert'}
                size={16}
                color={notice.tone === 'ok' ? colors.success : colors.warn}
              />
              <Text style={styles.noticeText}>{notice.text}</Text>
            </View>
          </View>
        )}

        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 18) + spacing.xxl }]}
          showsVerticalScrollIndicator={false}
        >
          <Card style={styles.groupCard}>
            <Text style={styles.groupTitle}>添加到桌面</Text>
            <View style={[styles.entryRow, styles.noBorder]}>
              <View style={[styles.iconBox, { backgroundColor: colors.tealSoft }]}>
                <Icon name="calendar" size={20} color={colors.teal} />
              </View>
              <View style={[styles.titleLine, styles.flex1]}>
                <Text style={styles.itemTitle}>今日课表小组件</Text>
                {caps.counts.schedule > 0 && <Badge label={`已添 ${caps.counts.schedule}`} tone="success" />}
              </View>
              <SpringPressable
                onPress={() => void handlePinWidget('schedule', '今日课表')}
                scaleTo={0.9}
                hitSlop={8}
                style={styles.addBtn}
              >
                <Text style={styles.actionText}>添加</Text>
              </SpringPressable>
            </View>
          </Card>

          <Card style={styles.groupCard}>
            <Text style={styles.groupTitle}>课表形态预览</Text>
            <View style={styles.previewRow}>
              <View style={styles.previewBox}>
                <View style={styles.previewTopLine}>
                  <Text style={styles.previewHead} numberOfLines={1}>
                    {preview.dateWeekShort}
                  </Text>
                  <Text style={[styles.previewHead, { color: colors.primary }]}>{preview.weekdayLabel}</Text>
                </View>
                {preview.remainingCount > 0 ? (
                  <>
                    <View style={styles.previewPill}>
                      <Text style={styles.previewPillText}>{preview.focusStatus}</Text>
                    </View>
                    <Text style={styles.previewCourse} numberOfLines={2}>
                      {preview.focusTitle}
                    </Text>
                  </>
                ) : (
                  <View style={styles.previewMoodBox}>
                    <Text style={styles.previewKaomoji}>{preview.emptyKaomoji}</Text>
                    <Text style={styles.previewEmpty} numberOfLines={2}>
                      {preview.emptyMessage}
                    </Text>
                  </View>
                )}
                <Text style={styles.sizeTag}>2×2</Text>
              </View>

              <View style={styles.previewBox}>
                <View style={styles.previewTopLine}>
                  <Text style={styles.previewHead} numberOfLines={1}>
                    {preview.remainingCount > 0 ? `余 ${preview.remainingCount} 节` : '湖工商Hub Open'}
                  </Text>
                  <Text style={[styles.previewHead, { color: colors.primary }]}>{preview.weekdayLabel}</Text>
                </View>
                {preview.todayCourses.length > 0 ? (
                  <View style={styles.previewList}>
                    {preview.todayCourses.slice(0, 3).map((c, idx) => (
                      <View key={`${c.name}-${idx}`} style={styles.previewLine}>
                        <View style={[styles.previewBar, c.ongoing && { backgroundColor: colors.primary }]} />
                        <Text style={styles.previewLineTitle} numberOfLines={1}>
                          {c.name}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.previewMoodBox}>
                    <Text style={styles.previewKaomoji}>{preview.emptyKaomoji}</Text>
                    <Text style={styles.previewEmpty} numberOfLines={2}>
                      {preview.emptyMessage}
                    </Text>
                  </View>
                )}
                <Text style={styles.sizeTag}>4×2 / 4×4</Text>
              </View>
            </View>
          </Card>

          <Card style={styles.groupCard}>
            <Text style={styles.groupTitle}>系统权限</Text>
            <SpringPressable onPress={() => void openNativeShortcutPermSettings()} scaleTo={0.975} style={styles.permRow}>
              <View style={[styles.iconBox, { backgroundColor: colors.surfaceAlt }]}>
                <Icon name="widgets" size={19} color={colors.primary} />
              </View>
              <Text style={[styles.itemTitle, styles.flex1]}>桌面快捷方式权限</Text>
              <Text style={styles.actionText}>去开启</Text>
            </SpringPressable>

            <SpringPressable onPress={() => void openNativeBatteryOptSettings()} scaleTo={0.975} style={styles.permRow}>
              <View style={[styles.iconBox, { backgroundColor: colors.surfaceAlt }]}>
                <Icon name="battery" size={19} color={colors.primary} />
              </View>
              <Text style={[styles.itemTitle, styles.flex1]}>忽略电池优化</Text>
              <Badge
                label={caps.ignoringBatteryOpt ? '已放行' : '去开启'}
                tone={caps.ignoringBatteryOpt ? 'success' : 'primary'}
              />
            </SpringPressable>

            <SpringPressable
              onPress={() => void openNativeAutoStartSettings()}
              scaleTo={0.975}
              style={[styles.permRow, styles.noBorder]}
            >
              <View style={[styles.iconBox, { backgroundColor: colors.surfaceAlt }]}>
                <Icon name="zap" size={19} color={colors.primary} />
              </View>
              <Text style={[styles.itemTitle, styles.flex1]}>自启动管理</Text>
              <Text style={styles.actionText}>去设置</Text>
            </SpringPressable>
          </Card>
        </ScrollView>

        <SpringModal visible={guide !== null} onClose={() => setGuide(null)}>
          <View style={styles.guideHead}>
            <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
              <Icon name="widgets" size={20} color={colors.primary} />
            </View>
            <Text style={styles.guideTitle}>
              {guide?.reason === 'permission' ? '系统未弹出添加框' : '请从桌面手动添加'}
            </Text>
          </View>
          <Text style={styles.guideBody}>
            {guide?.reason === 'permission'
              ? `若未看到「${guide.label}」的系统确认框，通常是手机系统默认拦截了「桌面快捷方式」权限。开启权限后可一键添加，也可直接长按桌面空白处 → 小组件 → 湖工商Hub Open 添加。`
              : `当前系统桌面不支持应用内一键固定「${guide?.label ?? '小组件'}」，请返回桌面后长按空白处 → 添加小组件 → 找到「湖工商Hub Open」拖到桌面。`}
          </Text>
          <View style={styles.guideActions}>
            {guide?.reason === 'permission' && (
              <SpringPressable
                onPress={() => {
                  setGuide(null);
                  void openNativeShortcutPermSettings();
                }}
                scaleTo={0.95}
                style={styles.guidePrimaryBtn}
              >
                <Text style={styles.guidePrimaryText}>去开启桌面权限</Text>
              </SpringPressable>
            )}
            <SpringPressable
              onPress={() => setGuide(null)}
              scaleTo={0.95}
              style={guide?.reason === 'permission' ? styles.guideGhostBtn : styles.guidePrimaryBtn}
            >
              <Text style={guide?.reason === 'permission' ? styles.guideGhostText : styles.guidePrimaryText}>
                知道了
              </Text>
            </SpringPressable>
          </View>
        </SpringModal>
      </SafeAreaView>
    </TelegramSubPage>
  );
}

const makeStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    flex1: { flex: 1 },
    toastWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
    scroll: { padding: spacing.lg, paddingTop: spacing.xs, gap: spacing.lg },
    noticeBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.md,
      backgroundColor: colors.successSoft,
    },
    noticeErr: { backgroundColor: colors.warnSoft },
    noticeText: { flex: 1, fontSize: 13, color: colors.ink, lineHeight: 18 },
    groupCard: { padding: spacing.lg, gap: 4 },
    groupTitle: { fontSize: 13.5, fontWeight: '600', color: colors.muted, marginBottom: spacing.xs },
    entryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.sm + 4,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    permRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.sm + 4,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    noBorder: { borderBottomWidth: 0 },
    iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
    itemTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },
    addBtn: {
      paddingHorizontal: spacing.md + 2,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    actionText: { fontSize: 13, fontWeight: '600', color: colors.onPrimarySoft },
    previewRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
    previewBox: {
      flex: 1,
      minHeight: 138,
      padding: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceAlt,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
      borderColor: colors.line,
      justifyContent: 'space-between',
      gap: 6,
    },
    previewTopLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
    previewHead: { fontSize: 11, color: colors.muted, fontWeight: '600' },
    previewMoodBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 6 },
    previewKaomoji: { fontSize: 14, color: colors.muted },
    previewPill: {
      alignSelf: 'flex-start',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    previewPillText: { fontSize: 10.5, fontWeight: '700', color: colors.onPrimarySoft },
    previewCourse: { fontSize: 14, fontWeight: '700', color: colors.ink, lineHeight: 19 },
    previewList: { gap: 6, marginVertical: 2 },
    previewLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    previewBar: { width: 3, height: 18, borderRadius: 2, backgroundColor: colors.teal },
    previewLineTitle: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.ink },
    previewEmpty: { fontSize: 11.5, color: colors.muted, textAlign: 'center', lineHeight: 16 },
    sizeTag: { fontSize: 10.5, color: colors.faint, textAlign: 'right' },
    guideHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
    guideTitle: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.ink },
    guideBody: { fontSize: 14, color: colors.inkSoft, lineHeight: 22, marginBottom: spacing.lg },
    guideActions: { gap: spacing.sm },
    guidePrimaryBtn: {
      minHeight: 46,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    guidePrimaryText: { color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
    guideGhostBtn: {
      minHeight: 44,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
    },
    guideGhostText: { color: colors.ink, fontSize: 14.5, fontWeight: '600' },
  });
