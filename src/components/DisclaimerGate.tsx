import React, { useEffect, useMemo, useState } from 'react';
import { BackHandler, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { SCHOOL } from '@/config/school';
import { getSetting, setSetting } from '@/services/store';
import { getBootCache, setBootPref } from '@/services/nativeBridge';

const BRAND_MARK = require('../../assets/brand-mark.png');
export const DISCLAIMER_VERSION = 'v1-open';

const CLAUSES = [
  {
    title: '非官方开源声明',
    body: `本应用「${SCHOOL.appDisplayName}」为学生个人开源学习交流项目（GPL-3.0），与${SCHOOL.name}及任何第三方商业平台均无官方隶属、授权或合作关系。`,
  },
  {
    title: '纯本地隐私存储',
    body: '你的课表、校历、成绩、考试安排、百宝箱处理图片及本地短信取件码均只保存在当前设备本机，不向任何自建或第三方服务器上传；卸载应用或清空数据即彻底删除。',
  },
  {
    title: '教务导入与系统权限说明',
    body: '教务导入采用内置浏览器由你本人手工登录学校官网，前端仅在本地解析你已打开的页面信息写入本机数据库；读取短信权限仅在你主动点击扫描本地取件码时使用，全程不联网。',
  },
  {
    title: '合规使用与责任自担',
    body: '本项目完全免费开源，严禁用于商业售卖、伪造官方身份或高频抓取攻击校内系统。继续使用即表示你已阅读并理解上述说明，使用后果由使用者自行承担。',
  },
] as const;

export function DisclaimerGate({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [state, setState] = useState<'loading' | 'pending' | 'accepted'>(() =>
    getBootCache().disclaimerAccepted === DISCLAIMER_VERSION ? 'accepted' : 'loading',
  );

  useEffect(() => {
    if (state === 'accepted') return;
    let alive = true;
    void (async () => {
      try {
        const val = await getSetting('disclaimerAccepted');
        if (!alive) return;
        if (val === DISCLAIMER_VERSION) {
          setBootPref('disclaimerAccepted', DISCLAIMER_VERSION);
          setState('accepted');
        } else {
          setState('pending');
        }
      } catch {
        if (alive) setState('pending');
      }
    })();
    return () => {
      alive = false;
    };
  }, [state]);

  useEffect(() => {
    if (state !== 'pending') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      BackHandler.exitApp();
      return true;
    });
    return () => sub.remove();
  }, [state]);

  const accept = async () => {
    setBootPref('disclaimerAccepted', DISCLAIMER_VERSION);
    setState('accepted');
    try {
      await setSetting('disclaimerAccepted', DISCLAIMER_VERSION);
    } catch {
      // 忽略
    }
  };

  if (state === 'accepted') return <>{children}</>;
  if (state === 'loading') return <View style={styles.loading} />;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <View style={styles.badgeCircle}>
          <Image source={BRAND_MARK} style={styles.badgeImg} resizeMode="contain" />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title}>{SCHOOL.appDisplayName} 免责声明</Text>
          <Text style={styles.motto}>{SCHOOL.motto}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollBody}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.lead}>
          首次使用前，请完整阅读以下说明。点击下方「同意并继续」后即可进入应用：
        </Text>
        {CLAUSES.map((c, idx) => (
          <View key={c.title} style={styles.clauseCard}>
            <View style={styles.clauseHead}>
              <View style={styles.clauseDot}>
                <Text style={styles.clauseNum}>{idx + 1}</Text>
              </View>
              <Text style={styles.clauseTitle}>{c.title}</Text>
            </View>
            <Text style={styles.clauseBody}>{c.body}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          onPress={() => BackHandler.exitApp()}
          accessibilityRole="button"
          style={({ pressed }) => [styles.declineBtn, pressed && styles.pressed]}
        >
          <Text style={styles.declineText}>不同意并退出</Text>
        </Pressable>
        <Pressable
          onPress={() => void accept()}
          accessibilityRole="button"
          style={({ pressed }) => [styles.acceptBtn, pressed && styles.pressed]}
        >
          <Text style={styles.acceptText}>同意并继续</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    loading: { flex: 1, backgroundColor: colors.bg },
    root: { flex: 1, backgroundColor: colors.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.md,
      backgroundColor: colors.bg,
    },
    badgeCircle: {
      width: 52,
      height: 52,
      borderRadius: 16,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeImg: { width: 52, height: 52 },
    headerText: { flex: 1 },
    title: { fontSize: 22, fontWeight: '700', color: colors.ink },
    motto: { fontSize: 13, color: colors.muted, marginTop: 2 },
    scroll: { flex: 1 },
    scrollBody: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, gap: spacing.md, paddingBottom: spacing.xl },
    lead: { fontSize: 14, color: colors.muted, lineHeight: 21 },
    clauseCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    clauseHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    clauseDot: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    clauseNum: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onPrimarySoft,
    },
    clauseTitle: { fontSize: font.heading, fontWeight: '700', color: colors.ink },
    clauseBody: { fontSize: 14, color: colors.inkSoft, lineHeight: 22 },
    footer: {
      flexDirection: 'row',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      backgroundColor: colors.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    declineBtn: {
      minHeight: 52,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    declineText: { fontSize: 14.5, fontWeight: '600', color: colors.inkSoft },
    acceptBtn: {
      flex: 1,
      minHeight: 52,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    acceptText: { fontSize: 15, fontWeight: '700', color: colors.onPrimary },
    pressed: { opacity: 0.78 },
  });
