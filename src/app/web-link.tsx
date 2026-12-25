import React, { useCallback, useRef, useState, useMemo } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import WebView from 'react-native-webview';
import { Icon } from '@/components/Icon';
import { SpringPressable, TelegramHeader, TelegramSubPage } from '@/components/Motion';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { SCHOOL } from '@/config/school';

/** 网页打不开时的兜底信息 */
interface Failure {
  title: string;
  desc: string;
  /** WebView 实例是否还有效；渲染进程被回收后只能重挂，reload 无效 */
  needRemount: boolean;
}

/** 校内主域名；站内跳转只跟随这个域，校外链接交给系统浏览器 */
const CAMPUS_DOMAIN = 'hutb.edu.cn';

/**
 * 把 WebView 的英文错误翻成用户能看懂、能行动的提示。
 * 校园站点常见的坑：只开 443 之外的端口、自签证书、仅校内网可解析域名。
 */
function describeLoadError(desc: string): Pick<Failure, 'title' | 'desc'> {
  const text = desc || '';
  if (/ERR_CERT|SSL|certificate/i.test(text)) {
    return {
      title: '站点证书没通过校验',
      desc: '校内站点常用自签或过期证书，内置浏览器会直接拦下。换系统浏览器或校园网 VPN 再试。',
    };
  }
  if (/ERR_NAME_NOT_RESOLVED|ERR_NAME|DNS/i.test(text)) {
    return {
      title: '域名解析不到',
      desc: '多数校内站点只在校内网可解析，请连上校园网或 VPN 后再打开。',
    };
  }
  if (/ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED/i.test(text)) {
    return { title: '设备当前没有网络', desc: '检查 Wi-Fi 或移动数据后重新加载。' };
  }
  if (/ERR_CLEARTEXT|cleartext/i.test(text)) {
    // 校内站点大量只有 http，且教务本身 443 不通：这条如果落到「网页没有打开」，
    // 用户只会看到一句无意义的英文，以为站点挂了。
    return {
      title: '明文 HTTP 被系统拦下了',
      desc: '这个站点只有 http 入口，当前系统策略不允许明文加载。可以先用系统浏览器打开，或连校园网后重试。',
    };
  }
  if (/ERR_CONNECTION|ERR_TIMED_OUT|TIMED_OUT|ERR_ADDRESS/i.test(text)) {
    return {
      title: '连不上这个站点',
      desc: '可能只允许校内网络访问，或站点临时维护。确认网络后重试，也可换系统浏览器打开。',
    };
  }
  return { title: '网页没有打开', desc: text || '加载过程中断，重新加载通常能恢复。' };
}

/** 内置浏览器：承载校内系统网页入口，站内跳转只跟随学校域名 */
export default function WebLinkScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const params = useLocalSearchParams<{ url?: string; title?: string }>();
  const webview = useRef<WebView | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [currentUrl, setCurrentUrl] = useState(params.url ?? '');
  /** 渲染进程回收后必须换 key 重挂 WebView，否则一直是白板 */
  const [instanceKey, setInstanceKey] = useState(0);

  const fail = useCallback((title: string, desc: string, needRemount = false) => {
    setLoading(false);
    setFailure({ title, desc, needRemount });
  }, []);

  const openExternal = useCallback(() => {
    const target = currentUrl || params.url;
    if (!target) return;
    Linking.openURL(target).catch(() => fail('系统浏览器也没能打开', '链接可能已失效，请回上一页换一个入口。'));
  }, [currentUrl, params.url, fail]);

  const retry = useCallback(() => {
    setFailure(null);
    setLoading(true);
    webview.current?.reload();
  }, []);

  const remount = useCallback(() => {
    setFailure(null);
    setLoading(true);
    setInstanceKey((k) => k + 1);
  }, []);

  if (Platform.OS === 'web') {
    return (
      <TelegramSubPage>
        <SafeAreaView style={styles.root}>
          <TelegramHeader title={params.title ?? '校内网页'} onBack={() => router.back()} />
          <View style={styles.notice}>
            <Text style={styles.noticeText}>网页预览环境不提供内置浏览器，请在 App 内打开：{params.url}</Text>
          </View>
        </SafeAreaView>
      </TelegramSubPage>
    );
  }

  return (
    <TelegramSubPage>
      <View style={styles.root}>
        <SafeAreaView edges={['top']}>
          <TelegramHeader title={params.title ?? '校内网页'} onBack={() => router.back()} />
        </SafeAreaView>
      <WebView
        key={instanceKey}
        ref={webview}
        source={{ uri: params.url ?? '' }}
        onLoadStart={() => {
          setLoading(true);
          setFailure(null);
        }}
        onLoadEnd={() => setLoading(false)}
        onNavigationStateChange={(nav) => {
          if (nav.url) setCurrentUrl(nav.url);
        }}
        onError={(e) => {
          const next = describeLoadError(e.nativeEvent?.description ?? '');
          fail(next.title, next.desc);
        }}
        onHttpError={(e) => {
          const code = e.nativeEvent?.statusCode ?? 0;
          if (code >= 400) {
            fail(`服务器返回 HTTP ${code}`, '站点可能已改版或只对校内网络开放，可换系统浏览器再试。');
          }
        }}
        onShouldStartLoadWithRequest={(req) => {
          // 非网页协议（tel: / mailto: / 校内 App 的 scheme）直接交给系统
          if (!/^(https?:|about:)/i.test(req.url)) {
            Linking.openURL(req.url).catch(() => void 0);
            return false;
          }
          if (req.url.includes(CAMPUS_DOMAIN)) return true;
          // 校外域名不静默拦下：给一张可操作卡片，避免用户对着空白页发呆
          let host = req.url;
          try {
            host = new URL(req.url).host;
          } catch {
            // 保留原始地址即可
          }
          fail(
            `链接跳到了校外站点`,
            `内置浏览器只跟随 ${CAMPUS_DOMAIN} 校内域名，${host} 需要系统浏览器打开。`,
          );
          return false;
        }}
        onRenderProcessGone={() => {
          console.warn('[web-link] 渲染进程被回收');
          fail('页面进程被系统回收', '内存紧张时 Android 会杀掉 WebView 进程，重新打开即可恢复。', true);
        }}
        onContentProcessDidTerminate={() => {
          console.warn('[web-link] WebContent 进程终止');
          fail('页面进程被系统回收', 'iOS 回收了网页进程，重新打开即可恢复。', true);
        }}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        startInLoadingState={false}
      />

      {!!failure && (
        <View style={styles.overlay}>
          <View style={styles.overlayCard}>
            <Icon name="alert" size={22} color={colors.warn} />
            <Text style={styles.overlayTitle}>{failure.title}</Text>
            <Text style={styles.overlayDesc}>{failure.desc}</Text>
            <View style={styles.overlayActions}>
              <Pressable
                onPress={failure.needRemount ? remount : retry}
                style={({ pressed }) => [styles.btn, styles.btnPrimary, pressed && styles.pressed]}
              >
                <Text style={[styles.btnText, styles.btnTextPrimary]}>重新加载</Text>
              </Pressable>
              <Pressable
                onPress={openExternal}
                style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
              >
                <Text style={styles.btnText}>用浏览器打开</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      <SafeAreaView edges={['bottom']}>
        <View style={styles.footer}>
          {loading ? (
            <View style={styles.footerLeft}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.footerText} numberOfLines={1}>
                加载中…
              </Text>
            </View>
          ) : (
            <Text style={styles.footerText} numberOfLines={1}>
              {SCHOOL.shortName} · 非官方入口
            </Text>
          )}
          <View style={styles.footerActions}>
            {/*
              渲染进程被回收后实例已经死了，`reload()` 只会继续白板 —— 底部这个刷新按钮
              必须和浮层里的「重新加载」走同一条路（重挂实例），否则用户点了完全没反应。
            */}
            <FootBtn icon="refresh" onPress={failure?.needRemount ? remount : retry} />
            <FootBtn icon="chevronLeft" onPress={() => webview.current?.goBack()} />
            <FootBtn icon="external" onPress={openExternal} />
          </View>
        </View>
      </SafeAreaView>
      </View>
    </TelegramSubPage>
  );
}

function FootBtn({ icon, onPress }: { icon: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <SpringPressable onPress={onPress} scaleTo={0.86} hitSlop={8} style={styles.footBtn}>
      <Icon name={icon} size={18} color={colors.inkSoft} />
    </SpringPressable>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    height: 48,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  iconBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: font.heading, fontWeight: '700', color: colors.ink },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  footerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  footerText: { fontSize: font.caption, color: colors.muted, flexShrink: 1 },
  footerActions: { flexDirection: 'row', gap: spacing.md },
  footBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  overlayCard: {
    width: '100%',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
    shadowColor: colors.ink,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  overlayTitle: { fontSize: font.body, fontWeight: '700', color: colors.ink },
  overlayDesc: { fontSize: font.caption, color: colors.muted, lineHeight: 18 },
  overlayActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  btn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lineStrong,
  },
  btnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  btnText: { fontSize: font.label, fontWeight: '700', color: colors.ink },
  btnTextPrimary: { color: '#FFFFFF' },
  notice: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  noticeText: { fontSize: font.label, color: colors.muted, lineHeight: 20, textAlign: 'center' },
});
