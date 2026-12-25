import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { getSetting, setSetting } from '@/services/store';
import {
  PRESET_BRAND_STYLE,
  SHORTCUT_MAX_COUNT,
  defaultShortcuts,
  moveShortcut,
  newCustomShortcutId,
  normalizeShortcuts,
  resetShortcutPreset,
  shortcutTargetSummary,
  validateShortcut,
  type ShortcutItem,
} from '@/config/shortcuts';
import {
  CAINIAO_PKG,
  buildCainiaoBatchLink,
  cainiaoEntryCount,
  cainiaoEntryOf,
  parseCainiaoInput,
  pushCainiaoHistory,
} from '@/config/cainiao';
import {
  deleteNativeSmsPickup,
  launchNativeShortcut,
  loadNativeSmsPickups,
  markNativeSmsPickupDone,
  pinNativeShortcut,
  requestNativeReadSmsPermission,
  scanNativeSmsPickups,
  type SmsPickupItem,
} from '@/services/nativeBridge';
import { hapticSuccess, hapticTap, hapticTick } from '@/services/haptics';
import { Badge, Card, EmptyState, PrimaryButton, Section } from '@/components/ui';
import { SlidingSegment, SpringModal, SpringPressable, TelegramHeader, TelegramSubPage } from '@/components/Motion';
import { Icon } from '@/components/Icon';

type ExpressTab = 'shortcuts' | 'sms';

const TAB_OPTIONS = [
  { value: 'shortcuts' as const, label: '快捷直达' },
  { value: 'sms' as const, label: '短信取件码' },
];

function formatSmsTime(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const mo = d.getMonth() + 1;
  const da = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${mo}月${da}日 ${hh}:${mm}`;
}

/**
 * 开源纯净版「取快递」页：
 *  - 快捷直达：仅通过系统 Intent / URL Scheme 拉起用户已安装的官方 App（拼多多 / 淘宝 / 菜鸟及自定义快捷方式），
 *    支持菜鸟多单号本地清洗后跳转批量查、以及固定快捷方式到桌面；
 *  - 短信取件码：仅在用户主动授权并点击扫描时，纯本地离线从收件箱提取近 7 天取件码（严滤验证码、零网络请求）。
 */
export default function ExpressScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);

  const [tab, setTab] = useState<ExpressTab>('shortcuts');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // 快捷直达状态
  const [shortcuts, setShortcuts] = useState<ShortcutItem[]>(() => defaultShortcuts());
  const [editing, setEditing] = useState<ShortcutItem | null>(null);
  const [editErr, setEditErr] = useState<string | null>(null);

  // 菜鸟批量查状态
  const [batchInput, setBatchInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);

  // 本地短信取件码状态
  const [smsLoading, setSmsLoading] = useState(false);
  const [smsHasPerm, setSmsHasPerm] = useState(false);
  const [smsItems, setSmsItems] = useState<SmsPickupItem[]>([]);
  const [pickedIds, setPickedIds] = useState<string[]>([]);

  const showNotice = useCallback((tone: 'ok' | 'err', text: string) => {
    setNotice({ tone, text });
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [savedShortcuts, savedHist] = await Promise.all([
          getSetting('shortcuts'),
          getSetting('cainiaoHistory'),
        ]);
        if (!alive) return;
        setShortcuts(normalizeShortcuts(savedShortcuts));
        if (Array.isArray(savedHist)) setHistory(savedHist);
      } catch {
        // 使用默认值
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const refreshSms = useCallback(async () => {
    try {
      const state = await loadNativeSmsPickups();
      setSmsHasPerm(state.hasPermission);
      setSmsItems(state.items);
      setPickedIds(state.pickedIds);
    } catch {
      // 非 Android 原生环境保持空态
    }
  }, []);

  useEffect(() => {
    if (tab === 'sms') {
      void refreshSms();
    }
  }, [refreshSms, tab]);

  const persistShortcuts = async (next: ShortcutItem[]) => {
    setShortcuts(next);
    await setSetting('shortcuts', next);
  };

  const handleLaunchShortcut = async (item: ShortcutItem) => {
    hapticTap();
    const err = await launchNativeShortcut(item);
    if (err) {
      showNotice('err', `${item.name}：${err}`);
    } else {
      showNotice('ok', `已拉起「${item.name}」`);
    }
  };

  const handlePinShortcut = async (item: ShortcutItem) => {
    hapticTap();
    const ok = await pinNativeShortcut(item);
    showNotice(
      ok ? 'ok' : 'err',
      ok ? `已发起将「${item.name}」固定到桌面` : '当前系统桌面不支持或拦截了快捷方式权限',
    );
  };

  const openNewShortcut = () => {
    if (shortcuts.length >= SHORTCUT_MAX_COUNT) {
      showNotice('err', `最多保存 ${SHORTCUT_MAX_COUNT} 个快捷方式`);
      return;
    }
    setEditErr(null);
    setEditing({
      id: newCustomShortcutId(),
      name: '',
      uri: '',
      pkg: '',
      activity: '',
      presetIndex: -1,
      icon: 'package',
    });
  };

  const handleSaveShortcut = async () => {
    if (!editing) return;
    const err = validateShortcut(editing);
    if (err) {
      setEditErr(err);
      return;
    }
    const clean: ShortcutItem = {
      ...editing,
      name: editing.name.trim(),
      uri: editing.uri.trim(),
      pkg: editing.pkg.trim(),
      activity: editing.activity.trim(),
    };
    const exists = shortcuts.some((s) => s.id === clean.id);
    const next = exists ? shortcuts.map((s) => (s.id === clean.id ? clean : s)) : [...shortcuts, clean];
    await persistShortcuts(next);
    hapticSuccess();
    setEditing(null);
    showNotice('ok', `已保存「${clean.name}」`);
  };

  const handleDeleteShortcut = async (item: ShortcutItem) => {
    const next = shortcuts.filter((s) => s.id !== item.id);
    await persistShortcuts(next.length > 0 ? next : defaultShortcuts());
    hapticSuccess();
    setEditing(null);
    showNotice('ok', `已删除「${item.name}」`);
  };

  const handlePasteBatch = async () => {
    hapticTap();
    try {
      const txt = await Clipboard.getStringAsync();
      if (!txt?.trim()) {
        showNotice('err', '剪贴板里没有文本');
        return;
      }
      setBatchInput(txt);
    } catch {
      showNotice('err', '读取剪贴板失败');
    }
  };

  const parsedBatch = useMemo(() => parseCainiaoInput(batchInput), [batchInput]);

  const handleBatchLookup = async (numbers?: string[]) => {
    const targetNums = numbers ?? parsedBatch.numbers;
    if (targetNums.length === 0) {
      showNotice('err', '未识别到有效运单号（8–40 位且含数字）');
      return;
    }
    hapticTap();
    const link = buildCainiaoBatchLink(targetNums);
    const err = await launchNativeShortcut({
      name: '菜鸟批量查',
      uri: link,
      pkg: CAINIAO_PKG,
      activity: '',
    });
    if (err) {
      showNotice('err', `拉起菜鸟失败：${err}`);
      return;
    }
    const nextHist = pushCainiaoHistory(history, cainiaoEntryOf(targetNums));
    setHistory(nextHist);
    await setSetting('cainiaoHistory', nextHist);
    showNotice('ok', `已提交 ${targetNums.length} 个运单号至菜鸟 App`);
  };

  const handleScanSms = async () => {
    if (smsLoading) return;
    hapticTap();
    setSmsLoading(true);
    try {
      const granted = await requestNativeReadSmsPermission();
      if (!granted) {
        setSmsHasPerm(false);
        showNotice('err', '未授予短信读取权限，无法在本地提取取件码');
        return;
      }
      const res = await scanNativeSmsPickups();
      setSmsHasPerm(res.hasPermission);
      setSmsItems(res.items);
      setPickedIds(res.pickedIds);
      hapticSuccess();
      showNotice(
        'ok',
        res.added && res.added > 0
          ? `本地扫描完成，新发现 ${res.added} 条取件码`
          : `本地扫描完成，共 ${res.items.length} 条记录`,
      );
    } catch (e) {
      showNotice('err', e instanceof Error ? e.message : '扫描本地短信失败');
    } finally {
      setSmsLoading(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    hapticTap();
    await Clipboard.setStringAsync(code);
    showNotice('ok', `已复制取件码：${code}`);
  };

  const handleMarkPicked = async (id: string) => {
    hapticSuccess();
    await markNativeSmsPickupDone(id);
    setPickedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleDeleteSms = async (id: string) => {
    hapticTap();
    await deleteNativeSmsPickup(id);
    setSmsItems((prev) => prev.filter((item) => item.id !== id));
  };

  const pendingSms = useMemo(() => smsItems.filter((i) => !pickedIds.includes(i.id)), [pickedIds, smsItems]);
  const doneSms = useMemo(() => smsItems.filter((i) => pickedIds.includes(i.id)), [pickedIds, smsItems]);

  return (
    <TelegramSubPage>
      <SafeAreaView style={styles.root} edges={['top']}>
        <TelegramHeader title="取快递" onBack={() => router.back()} />

        <View style={styles.tabWrap}>
          <SlidingSegment
            options={TAB_OPTIONS}
            value={tab}
            onChange={(next) => {
              hapticTick();
              setTab(next);
            }}
          />
        </View>

        {notice && (
          <View style={styles.toastWrap}>
            <Pressable
              onPress={() => setNotice(null)}
              style={[styles.noticeBar, notice.tone === 'err' && styles.noticeErr]}
            >
              <Icon
                name={notice.tone === 'ok' ? 'check' : 'alert'}
                size={15}
                color={notice.tone === 'ok' ? colors.success : colors.warn}
              />
              <Text style={styles.noticeText}>{notice.text}</Text>
            </Pressable>
          </View>
        )}

        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 18) + spacing.xxl }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {tab === 'shortcuts' ? (
            <>
              <Section
                title="官方 App 一键直达"
                right={
                  <Pressable onPress={openNewShortcut} style={styles.headPillBtn}>
                    <Icon name="plus" size={14} color={colors.primary} strokeWidth={2.2} />
                    <Text style={styles.headPillText}>自定义</Text>
                  </Pressable>
                }
              >
                <Card style={styles.tightCard}>
                  {shortcuts.map((item, idx) => {
                    const presetStyle = item.presetIndex >= 0 ? PRESET_BRAND_STYLE[item.presetIndex] : null;
                    const badgeBg = presetStyle
                      ? isDark
                        ? presetStyle.darkBg
                        : presetStyle.lightBg
                      : colors.primarySoft;
                    const badgeFg = presetStyle
                      ? isDark
                        ? presetStyle.darkFg
                        : presetStyle.lightFg
                      : colors.primary;
                    return (
                      <View
                        key={item.id}
                        style={[styles.scRow, idx === shortcuts.length - 1 && styles.noBorder]}
                      >
                        <SpringPressable
                          onPress={() => void handleLaunchShortcut(item)}
                          scaleTo={0.97}
                          style={styles.scMain}
                        >
                          <View style={[styles.scBadge, { backgroundColor: badgeBg }]}>
                            {presetStyle ? (
                              <Text style={[styles.scBadgeText, { color: badgeFg }]}>{presetStyle.short}</Text>
                            ) : (
                              <Icon name="package" size={18} color={badgeFg} />
                            )}
                          </View>
                          <View style={styles.flex1}>
                            <Text style={styles.scName} numberOfLines={1}>
                              {item.name}
                            </Text>
                            <Text style={styles.scSub} numberOfLines={1}>
                              {shortcutTargetSummary(item)}
                            </Text>
                          </View>
                        </SpringPressable>

                        <View style={styles.scActions}>
                          <Pressable
                            onPress={() => void handlePinShortcut(item)}
                            hitSlop={6}
                            accessibilityLabel={`固定 ${item.name} 到桌面`}
                            style={styles.smallIconBtn}
                          >
                            <Icon name="widgets" size={15} color={colors.muted} />
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              hapticTap();
                              setEditErr(null);
                              setEditing({ ...item });
                            }}
                            hitSlop={6}
                            accessibilityLabel={`编辑 ${item.name}`}
                            style={styles.smallIconBtn}
                          >
                            <Icon name="edit" size={15} color={colors.muted} />
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </Card>
                <Text style={styles.helperHint}>
                  纯系统 URL Scheme / Intent 直达已安装的官方客户端，不保存第三方账号凭证，不发送任何私有协议请求。
                </Text>
              </Section>

              <Section title="菜鸟多单号批量查">
                <Card style={styles.batchCard}>
                  <TextInput
                    value={batchInput}
                    onChangeText={setBatchInput}
                    placeholder="粘贴包含一个或多个运单号的文本，自动清洗去重…"
                    placeholderTextColor={colors.faint}
                    multiline
                    textAlignVertical="top"
                    style={styles.batchInput}
                  />
                  {batchInput.trim().length > 0 && (
                    <Text style={styles.batchMeta}>
                      已识别 {parsedBatch.numbers.length} 个运单号
                      {parsedBatch.duplicates > 0 ? ` · 去重 ${parsedBatch.duplicates}` : ''}
                      {parsedBatch.overflow > 0 ? ` · 超出截断 ${parsedBatch.overflow}` : ''}
                    </Text>
                  )}
                  <View style={styles.batchBtnRow}>
                    <Pressable onPress={() => void handlePasteBatch()} style={styles.ghostPillBtn}>
                      <Icon name="clipboard" size={15} color={colors.inkSoft} />
                      <Text style={styles.ghostPillText}>粘贴</Text>
                    </Pressable>
                    <View style={styles.flex1}>
                      <PrimaryButton
                        label={
                          parsedBatch.numbers.length > 0
                            ? `跳转菜鸟查 ${parsedBatch.numbers.length} 单`
                            : '拉起菜鸟批量查'
                        }
                        icon="search"
                        onPress={() => void handleBatchLookup()}
                      />
                    </View>
                  </View>

                  {history.length > 0 && (
                    <View style={styles.historyWrap}>
                      <Text style={styles.historyTitle}>最近查询</Text>
                      {history.map((entry, idx) => (
                        <Pressable
                          key={`${entry}-${idx}`}
                          onPress={() => void handleBatchLookup(entry.split(',').filter(Boolean))}
                          style={styles.historyItem}
                        >
                          <Text style={styles.historyText} numberOfLines={1}>
                            {entry}
                          </Text>
                          <Badge label={`${cainiaoEntryCount(entry)} 单`} tone="primary" />
                        </Pressable>
                      ))}
                    </View>
                  )}
                </Card>
              </Section>
            </>
          ) : (
            <>
              <Card style={styles.smsHeroCard}>
                <View style={styles.smsHeroRow}>
                  <View style={[styles.scBadge, { backgroundColor: colors.primarySoft }]}>
                    <Icon name="message" size={20} color={colors.primary} />
                  </View>
                  <View style={styles.flex1}>
                    <Text style={styles.smsHeroTitle}>纯本地离线短信提取</Text>
                    <Text style={styles.smsHeroSub}>
                      仅在你点击下方扫描并授权时读取近 7 天收件箱，自动过滤登录验证码，数据永不离机。
                    </Text>
                  </View>
                </View>
                <PrimaryButton
                  label={smsLoading ? '正在本机扫描…' : smsHasPerm ? '重新扫描近 7 天短信' : '授权并扫描取件码短信'}
                  icon="refresh"
                  disabled={smsLoading}
                  onPress={() => void handleScanSms()}
                />
              </Card>

              <Section
                title="待取快递"
                right={pendingSms.length > 0 ? <Badge label={`${pendingSms.length} 件`} tone="primary" /> : undefined}
              >
                {pendingSms.length === 0 ? (
                  <Card>
                    <EmptyState
                      icon="package"
                      title="暂无待取件短信"
                      desc="点击上方按钮扫描本机近 7 天快递到达短信"
                    />
                  </Card>
                ) : (
                  <View style={styles.smsList}>
                    {pendingSms.map((item) => (
                      <Card key={item.id} style={styles.smsCard}>
                        <View style={styles.smsTopRow}>
                          <Pressable onPress={() => void handleCopyCode(item.code)} style={styles.codeBox}>
                            <Text style={styles.smsCode}>{item.code}</Text>
                            <Icon name="copy" size={14} color={colors.primary} />
                          </Pressable>
                          <Text style={styles.smsTime}>{formatSmsTime(item.receivedAt)}</Text>
                        </View>
                        <Text style={styles.smsStation} numberOfLines={1}>
                          {[item.station, item.carrier].filter(Boolean).join(' · ') || '快递取件通知'}
                        </Text>
                        <Text style={styles.smsSnippet} numberOfLines={2}>
                          {item.content}
                        </Text>
                        <View style={styles.smsActions}>
                          <Pressable onPress={() => void handleMarkPicked(item.id)} style={styles.smsDoneBtn}>
                            <Icon name="check" size={14} color={colors.success} />
                            <Text style={styles.smsDoneText}>标记已取</Text>
                          </Pressable>
                          <Pressable onPress={() => void handleDeleteSms(item.id)} style={styles.smsDelBtn}>
                            <Icon name="trash" size={14} color={colors.danger} />
                            <Text style={styles.smsDelText}>删除</Text>
                          </Pressable>
                        </View>
                      </Card>
                    ))}
                  </View>
                )}
              </Section>

              {doneSms.length > 0 && (
                <Section title={`已取记录（${doneSms.length}）`}>
                  <Card style={styles.tightCard}>
                    {doneSms.map((item, idx) => (
                      <View
                        key={item.id}
                        style={[styles.doneRow, idx === doneSms.length - 1 && styles.noBorder]}
                      >
                        <View style={styles.flex1}>
                          <Text style={styles.doneCode}>{item.code}</Text>
                          <Text style={styles.doneMeta} numberOfLines={1}>
                            {[item.station, item.carrier, formatSmsTime(item.receivedAt)].filter(Boolean).join(' · ')}
                          </Text>
                        </View>
                        <Pressable onPress={() => void handleDeleteSms(item.id)} hitSlop={8}>
                          <Icon name="trash" size={15} color={colors.faint} />
                        </Pressable>
                      </View>
                    ))}
                  </Card>
                </Section>
              )}
            </>
          )}
        </ScrollView>

        <SpringModal visible={editing !== null} onClose={() => setEditing(null)}>
          {editing && (
            <View style={styles.modalBody}>
              <Text style={styles.modalTitle}>
                {shortcuts.some((s) => s.id === editing.id) ? '编辑快捷方式' : '新增快捷方式'}
              </Text>
              <TextInput
                value={editing.name}
                onChangeText={(name) => setEditing({ ...editing, name })}
                placeholder="名称（如：京东取件）"
                placeholderTextColor={colors.faint}
                style={styles.input}
              />
              <TextInput
                value={editing.uri}
                onChangeText={(uri) => setEditing({ ...editing, uri })}
                placeholder="跳转链接 URI（可选，如 cainiao://...）"
                placeholderTextColor={colors.faint}
                autoCapitalize="none"
                style={styles.input}
              />
              <TextInput
                value={editing.pkg}
                onChangeText={(pkg) => setEditing({ ...editing, pkg })}
                placeholder="目标应用包名（可选，如 com.cainiao.wireless）"
                placeholderTextColor={colors.faint}
                autoCapitalize="none"
                style={styles.input}
              />
              <TextInput
                value={editing.activity}
                onChangeText={(activity) => setEditing({ ...editing, activity })}
                placeholder="指定 Activity 类名（选填）"
                placeholderTextColor={colors.faint}
                autoCapitalize="none"
                style={styles.input}
              />
              {!!editErr && <Text style={styles.errText}>{editErr}</Text>}

              {shortcuts.some((s) => s.id === editing.id) && (
                <View style={styles.orderRow}>
                  <Pressable
                    onPress={() => void persistShortcuts(moveShortcut(shortcuts, editing.id, -1))}
                    style={styles.smallPillBtn}
                  >
                    <Text style={styles.smallPillText}>上移</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void persistShortcuts(moveShortcut(shortcuts, editing.id, 1))}
                    style={styles.smallPillBtn}
                  >
                    <Text style={styles.smallPillText}>下移</Text>
                  </Pressable>
                  {editing.presetIndex >= 0 && (
                    <Pressable
                      onPress={async () => {
                        const next = resetShortcutPreset(shortcuts, editing.presetIndex);
                        await persistShortcuts(next);
                        setEditing(null);
                        showNotice('ok', '已恢复该预设默认配置');
                      }}
                      style={styles.smallPillBtn}
                    >
                      <Text style={styles.smallPillText}>恢复默认</Text>
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => void handleDeleteShortcut(editing)}
                    style={[styles.smallPillBtn, { backgroundColor: colors.dangerSoft }]}
                  >
                    <Text style={[styles.smallPillText, { color: colors.danger }]}>删除</Text>
                  </Pressable>
                </View>
              )}

              <View style={styles.modalFooter}>
                <Pressable onPress={() => setEditing(null)} style={styles.modalCancelBtn}>
                  <Text style={styles.ghostPillText}>取消</Text>
                </Pressable>
                <Pressable onPress={() => void handleSaveShortcut()} style={styles.modalSaveBtn}>
                  <Text style={styles.modalSaveText}>保存</Text>
                </Pressable>
              </View>
            </View>
          )}
        </SpringModal>
      </SafeAreaView>
    </TelegramSubPage>
  );
}

const makeStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    flex1: { flex: 1 },
    tabWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
    toastWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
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
    scroll: { padding: spacing.lg, paddingTop: spacing.xs, gap: spacing.lg },
    headPillBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    headPillText: { fontSize: 12.5, fontWeight: '700', color: colors.primary },
    tightCard: { paddingVertical: spacing.xs },
    scRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.sm + 3,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    noBorder: { borderBottomWidth: 0 },
    scMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    scBadge: {
      width: 40,
      height: 40,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scBadgeText: { fontSize: 16, fontWeight: '800' },
    scName: { fontSize: 15, fontWeight: '700', color: colors.ink },
    scSub: { fontSize: 11.5, color: colors.muted, marginTop: 2 },
    scActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    smallIconBtn: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    helperHint: {
      fontSize: 11.5,
      color: colors.muted,
      lineHeight: 17,
      marginTop: spacing.sm,
      paddingHorizontal: 2,
    },
    batchCard: { gap: spacing.sm + 2 },
    batchInput: {
      minHeight: 84,
      borderRadius: 14,
      backgroundColor: colors.surfaceAlt,
      padding: spacing.md,
      fontSize: 13.5,
      color: colors.ink,
      lineHeight: 20,
    },
    batchMeta: { fontSize: 12, color: colors.primary, fontWeight: '600' },
    batchBtnRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    ghostPillBtn: {
      height: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: spacing.md + 2,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
    },
    ghostPillText: { fontSize: 14, fontWeight: '600', color: colors.inkSoft },
    historyWrap: { marginTop: spacing.xs, gap: 6 },
    historyTitle: { fontSize: 12, fontWeight: '700', color: colors.muted },
    historyItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: 9,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
    },
    historyText: { flex: 1, fontSize: 12.5, color: colors.inkSoft },
    smsHeroCard: { gap: spacing.md },
    smsHeroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    smsHeroTitle: { fontSize: 15.5, fontWeight: '700', color: colors.ink },
    smsHeroSub: { fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
    smsList: { gap: spacing.sm + 2 },
    smsCard: { gap: 6 },
    smsTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    codeBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 10,
      backgroundColor: colors.primarySoft,
    },
    smsCode: { fontSize: 18, fontWeight: '800', color: colors.primary, letterSpacing: 0.4 },
    smsTime: { fontSize: 11.5, color: colors.muted },
    smsStation: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
    smsSnippet: { fontSize: 12, color: colors.muted, lineHeight: 17 },
    smsActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: 4 },
    smsDoneBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.successSoft,
    },
    smsDoneText: { fontSize: 12.5, fontWeight: '700', color: colors.success },
    smsDelBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.dangerSoft,
    },
    smsDelText: { fontSize: 12.5, fontWeight: '700', color: colors.danger },
    doneRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.sm + 2,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
      opacity: 0.65,
    },
    doneCode: { fontSize: 15, fontWeight: '700', color: colors.ink, textDecorationLine: 'line-through' },
    doneMeta: { fontSize: 11.5, color: colors.muted, marginTop: 2 },
    modalBody: { gap: spacing.sm + 2 },
    modalTitle: { fontSize: 17, fontWeight: '700', color: colors.ink, marginBottom: 4 },
    input: {
      height: 44,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
      paddingHorizontal: 12,
      fontSize: 14,
      color: colors.ink,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    errText: { fontSize: 12.5, color: colors.danger },
    orderRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
    smallPillBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
    },
    smallPillText: { fontSize: 12.5, fontWeight: '600', color: colors.inkSoft },
    modalFooter: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
    modalCancelBtn: {
      flex: 1,
      height: 46,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalSaveBtn: {
      flex: 1.2,
      height: 46,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modalSaveText: { fontSize: font.body, fontWeight: '700', color: colors.onPrimary },
  });
