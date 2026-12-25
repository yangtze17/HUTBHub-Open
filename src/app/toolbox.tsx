import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import {
  STITCH_SPACING_PRESETS,
  WATERMARK_COLOR_PRESETS,
  WATERMARK_DENSITY_OPTIONS,
  WATERMARK_TEXT_PRESETS,
  type WatermarkDensity,
} from '@/config/toolbox';
import {
  pickNativeImages,
  renderNativeStitch,
  renderNativeWatermark,
  saveNativeImageToGallery,
  shareNativeImage,
  type PickedImage,
} from '@/services/nativeBridge';
import { Card, Chip, PrimaryButton, Section } from '@/components/ui';
import { SpringPressable, TelegramHeader, TelegramSubPage } from '@/components/Motion';
import { Icon } from '@/components/Icon';

type ToolTab = 'home' | 'watermark' | 'stitch';

/**
 * 百宝箱（移植自 JUWPHub-3.6.0 ToolboxScreen + WatermarkScreen + StitchScreen）：
 *  - 首页整宽竖排工具卡（图片水印 / 图片拼接 / 菜鸟批量查直达）；
 *  - 图片水印：原生 Android Canvas + BitmapShader 旋转扩边平铺（预览与原图一致）；
 *  - 图片拼接：原生流式等宽竖拼（自动控像素上限与 RGB_565 降档，九张长截图不 OOM）。
 */
export default function ToolboxScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);

  const [tab, setTab] = useState<ToolTab>('home');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // 水印状态
  const [wmSource, setWmSource] = useState<PickedImage | null>(null);
  const [wmText, setWmText] = useState<string>(WATERMARK_TEXT_PRESETS[0]);
  const [wmColor, setWmColor] = useState<string>(WATERMARK_COLOR_PRESETS[0].hex);
  const [wmAlpha, setWmAlpha] = useState<number>(38);
  const [wmRotation, setWmRotation] = useState<number>(-30);
  const [wmScale, setWmScale] = useState<number>(1.0);
  const [wmDensity, setWmDensity] = useState<WatermarkDensity>('normal');
  const [wmPreviewUri, setWmPreviewUri] = useState<string>('');
  const [wmBusy, setWmBusy] = useState(false);

  // 拼图状态
  const [stSources, setStSources] = useState<PickedImage[]>([]);
  const [stSpacing, setStSpacing] = useState<number>(0);
  const [stPreviewUri, setStPreviewUri] = useState<string>('');
  const [stBusy, setStBusy] = useState(false);

  const flash = (tone: 'ok' | 'err', text: string) => setNotice({ tone, text });

  // 水印参数变动后自动刷新预览
  useEffect(() => {
    if (tab !== 'watermark' || !wmSource || !wmText.trim()) return;
    let alive = true;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          setWmBusy(true);
          const res = await renderNativeWatermark({
            uri: wmSource.uri,
            text: wmText.trim(),
            color: wmColor,
            alphaPercent: wmAlpha,
            rotationDeg: wmRotation,
            scale: wmScale,
            density: wmDensity,
            preview: true,
          });
          if (alive) setWmPreviewUri(`${res.uri}?t=${Date.now()}`);
        } catch (e) {
          if (alive) flash('err', e instanceof Error ? e.message : '水印预览生成失败');
        } finally {
          if (alive) setWmBusy(false);
        }
      })();
    }, 180);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [tab, wmSource, wmText, wmColor, wmAlpha, wmRotation, wmScale, wmDensity]);

  // 拼图源图或间距变动后自动刷新预览
  useEffect(() => {
    if (tab !== 'stitch' || stSources.length === 0) {
      setStPreviewUri('');
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          setStBusy(true);
          const res = await renderNativeStitch({
            uris: stSources.map((s) => s.uri),
            spacingPx: stSpacing,
            preview: true,
          });
          if (alive) setStPreviewUri(`${res.uri}?t=${Date.now()}`);
        } catch (e) {
          if (alive) flash('err', e instanceof Error ? e.message : '长图预览生成失败');
        } finally {
          if (alive) setStBusy(false);
        }
      })();
    }, 160);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [tab, stSources, stSpacing]);

  const pickForWatermark = async () => {
    try {
      const list = await pickNativeImages(false);
      if (list.length > 0) {
        setWmSource(list[0]);
        setNotice(null);
      }
    } catch (e) {
      flash('err', e instanceof Error ? e.message : '打开相册失败');
    }
  };

  const exportWatermark = async (mode: 'save' | 'share') => {
    if (!wmSource || !wmText.trim()) return;
    try {
      setWmBusy(true);
      const full = await renderNativeWatermark({
        uri: wmSource.uri,
        text: wmText.trim(),
        color: wmColor,
        alphaPercent: wmAlpha,
        rotationDeg: wmRotation,
        scale: wmScale,
        density: wmDensity,
        preview: false,
      });
      if (mode === 'save') {
        const savedName = await saveNativeImageToGallery(full.uri, '水印');
        flash('ok', `已保存到相册：${savedName}`);
      } else {
        await shareNativeImage(full.uri, '分享水印图片');
      }
    } catch (e) {
      flash('err', e instanceof Error ? e.message : '导出失败');
    } finally {
      setWmBusy(false);
    }
  };

  const pickForStitch = async (append: boolean) => {
    try {
      const list = await pickNativeImages(true);
      if (list.length > 0) {
        setStSources((prev) => (append ? [...prev, ...list].slice(0, 12) : list.slice(0, 12)));
        setNotice(null);
      }
    } catch (e) {
      flash('err', e instanceof Error ? e.message : '打开相册失败');
    }
  };

  const moveStitchItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= stSources.length) return;
    const copy = stSources.slice();
    const [m] = copy.splice(index, 1);
    copy.splice(target, 0, m);
    setStSources(copy);
  };

  const exportStitch = async (mode: 'save' | 'share') => {
    if (stSources.length === 0) return;
    try {
      setStBusy(true);
      const full = await renderNativeStitch({
        uris: stSources.map((s) => s.uri),
        spacingPx: stSpacing,
        preview: false,
      });
      if (mode === 'save') {
        const savedName = await saveNativeImageToGallery(full.uri, '拼接');
        flash('ok', `长图已保存到相册：${savedName}`);
      } else {
        await shareNativeImage(full.uri, '分享拼接长图');
      }
    } catch (e) {
      flash('err', e instanceof Error ? e.message : '长图导出失败');
    } finally {
      setStBusy(false);
    }
  };

  const headerTitle = tab === 'watermark' ? '图片水印' : tab === 'stitch' ? '图片拼接' : '百宝箱';
  const handleBack = () => {
    setNotice(null);
    if (tab !== 'home') {
      setTab('home');
    } else {
      router.back();
    }
  };

  return (
    <TelegramSubPage>
      <SafeAreaView style={styles.root} edges={['top']}>
        <TelegramHeader title={headerTitle} onBack={handleBack} />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing.xxl }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {notice && (
          <View style={[styles.noticeBar, notice.tone === 'err' && styles.noticeErr]}>
            <Icon
              name={notice.tone === 'ok' ? 'check' : 'alert'}
              size={16}
              color={notice.tone === 'ok' ? colors.success : colors.danger}
            />
            <Text style={styles.noticeText}>{notice.text}</Text>
          </View>
        )}

        {tab === 'home' && (
          <View style={styles.homeList}>
            <ToolCard
              icon="stamp"
              title="图片水印"
              tintBg={colors.primarySoft}
              tintFg={colors.primary}
              onPress={() => setTab('watermark')}
            />
            <ToolCard
              icon="layers"
              title="图片拼接"
              tintBg={colors.tealSoft}
              tintFg={colors.teal}
              onPress={() => setTab('stitch')}
            />
            <ToolCard
              icon="package"
              title="菜鸟批量查"
              tintBg={colors.goldSoft}
              tintFg={colors.gold}
              onPress={() => router.push('/express')}
            />
          </View>
        )}

        {tab === 'watermark' && (
          <View style={styles.toolBody}>
            <Card style={styles.previewCard}>
              {wmSource ? (
                <View style={styles.previewWrap}>
                  <Image
                    source={{ uri: wmPreviewUri || wmSource.uri }}
                    style={styles.previewImg}
                    resizeMode="contain"
                  />
                  {wmBusy && (
                    <View style={styles.busyBadge}>
                      <ActivityIndicator size="small" color={colors.primary} />
                    </View>
                  )}
                </View>
              ) : (
                <Pressable onPress={() => void pickForWatermark()} style={styles.emptyPick}>
                  <View style={[styles.pickIcon, { backgroundColor: colors.primarySoft }]}>
                    <Icon name="image" size={26} color={colors.primary} />
                  </View>
                  <Text style={styles.pickTitle}>选择一张图片</Text>
                  <Text style={styles.pickSub}>仅在本机内存处理，不上传任何图片</Text>
                </Pressable>
              )}
              {wmSource && (
                <Pressable onPress={() => void pickForWatermark()} style={styles.repickBtn}>
                  <Icon name="image" size={15} color={colors.primary} />
                  <Text style={styles.repickText}>更换图片</Text>
                </Pressable>
              )}
            </Card>

            <Section title="水印文字">
              <Card style={styles.controlCard}>
                <TextInput
                  value={wmText}
                  onChangeText={setWmText}
                  placeholder="输入水印文字"
                  placeholderTextColor={colors.faint}
                  style={styles.textInput}
                />
                <View style={styles.chipRow}>
                  {WATERMARK_TEXT_PRESETS.map((preset) => (
                    <Chip
                      key={preset}
                      label={preset.slice(0, 10) + (preset.length > 10 ? '…' : '')}
                      active={wmText === preset}
                      onPress={() => setWmText(preset)}
                    />
                  ))}
                </View>
              </Card>
            </Section>

            <Section title="样式微调">
              <Card style={styles.controlCard}>
                <Text style={styles.ctrlLabel}>颜色</Text>
                <View style={styles.swatchRow}>
                  {WATERMARK_COLOR_PRESETS.map((c) => {
                    const active = wmColor === c.hex;
                    return (
                      <Pressable
                        key={c.hex}
                        onPress={() => setWmColor(c.hex)}
                        style={[styles.swatchBtn, active && { borderColor: colors.primary, borderWidth: 2 }]}
                      >
                        <View style={[styles.swatchDot, { backgroundColor: c.hex }]} />
                        <Text style={styles.swatchText}>{c.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <StepControl
                  label="不透明度"
                  valueLabel={`${wmAlpha}%`}
                  onMinus={() => setWmAlpha((v) => Math.max(10, v - 8))}
                  onPlus={() => setWmAlpha((v) => Math.min(100, v + 8))}
                />
                <StepControl
                  label="旋转角度"
                  valueLabel={`${wmRotation}°`}
                  onMinus={() => setWmRotation((v) => Math.max(-60, v - 15))}
                  onPlus={() => setWmRotation((v) => Math.min(60, v + 15))}
                />
                <StepControl
                  label="字号比例"
                  valueLabel={`${wmScale.toFixed(1)}×`}
                  onMinus={() => setWmScale((v) => Math.max(0.6, Math.round((v - 0.2) * 10) / 10))}
                  onPlus={() => setWmScale((v) => Math.min(2.0, Math.round((v + 0.2) * 10) / 10))}
                />

                <Text style={styles.ctrlLabel}>平铺密度</Text>
                <View style={styles.chipRow}>
                  {WATERMARK_DENSITY_OPTIONS.map((opt) => (
                    <Chip
                      key={opt.key}
                      label={opt.label}
                      active={wmDensity === opt.key}
                      onPress={() => setWmDensity(opt.key)}
                    />
                  ))}
                </View>
              </Card>
            </Section>

            <View style={styles.exportRow}>
              <View style={styles.flex1}>
                <PrimaryButton
                  label={wmBusy ? '处理中…' : '保存到相册'}
                  icon="download"
                  disabled={!wmSource || !wmText.trim() || wmBusy}
                  onPress={() => void exportWatermark('save')}
                />
              </View>
              <Pressable
                disabled={!wmSource || !wmText.trim() || wmBusy}
                onPress={() => void exportWatermark('share')}
                style={({ pressed }) => [
                  styles.shareBtn,
                  (!wmSource || !wmText.trim() || wmBusy) && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="share" size={18} color={colors.onPrimarySoft} />
                <Text style={styles.shareText}>分享</Text>
              </Pressable>
            </View>
          </View>
        )}

        {tab === 'stitch' && (
          <View style={styles.toolBody}>
            <Card style={styles.previewCard}>
              {stPreviewUri ? (
                <View style={styles.previewWrap}>
                  <Image source={{ uri: stPreviewUri }} style={styles.previewTall} resizeMode="contain" />
                  {stBusy && (
                    <View style={styles.busyBadge}>
                      <ActivityIndicator size="small" color={colors.primary} />
                    </View>
                  )}
                </View>
              ) : (
                <Pressable onPress={() => void pickForStitch(false)} style={styles.emptyPick}>
                  <View style={[styles.pickIcon, { backgroundColor: colors.tealSoft }]}>
                    <Icon name="layers" size={26} color={colors.teal} />
                  </View>
                  <Text style={styles.pickTitle}>选择多张图片</Text>
                  <Text style={styles.pickSub}>最多 12 张，自动等宽归一竖拼为长图</Text>
                </Pressable>
              )}
              <View style={styles.stitchPickBar}>
                <Pressable onPress={() => void pickForStitch(false)} style={styles.repickBtn}>
                  <Icon name="image" size={15} color={colors.primary} />
                  <Text style={styles.repickText}>{stSources.length > 0 ? '重新选图' : '从相册选图'}</Text>
                </Pressable>
                {stSources.length > 0 && stSources.length < 12 && (
                  <Pressable onPress={() => void pickForStitch(true)} style={styles.repickBtn}>
                    <Icon name="plus" size={15} color={colors.primary} />
                    <Text style={styles.repickText}>继续追加</Text>
                  </Pressable>
                )}
              </View>
            </Card>

            {stSources.length > 0 && (
              <Section title={`已选 ${stSources.length} 张 · 调整顺序`}>
                <Card style={styles.controlCard}>
                  {stSources.map((img, idx) => (
                    <View key={`${img.uri}-${idx}`} style={styles.orderRow}>
                      <Image source={{ uri: img.uri }} style={styles.thumb} resizeMode="cover" />
                      <View style={styles.flex1}>
                        <Text style={styles.orderName} numberOfLines={1}>
                          第 {idx + 1} 张{img.name ? ` · ${img.name}` : ''}
                        </Text>
                        <Text style={styles.orderMeta}>
                          {img.width} × {img.height}
                        </Text>
                      </View>
                      <Pressable
                        disabled={idx === 0}
                        onPress={() => moveStitchItem(idx, -1)}
                        style={[styles.orderIconBtn, idx === 0 && styles.disabled]}
                      >
                        <Icon name="chevronUp" size={16} color={colors.ink} />
                      </Pressable>
                      <Pressable
                        disabled={idx === stSources.length - 1}
                        onPress={() => moveStitchItem(idx, 1)}
                        style={[styles.orderIconBtn, idx === stSources.length - 1 && styles.disabled]}
                      >
                        <Icon name="chevronDown" size={16} color={colors.ink} />
                      </Pressable>
                      <Pressable
                        onPress={() => setStSources((prev) => prev.filter((_, i) => i !== idx))}
                        style={styles.orderIconBtn}
                      >
                        <Icon name="close" size={16} color={colors.danger} />
                      </Pressable>
                    </View>
                  ))}

                  <Text style={styles.ctrlLabel}>图间间距</Text>
                  <View style={styles.chipRow}>
                    {STITCH_SPACING_PRESETS.map((sp) => (
                      <Chip
                        key={sp}
                        label={sp === 0 ? '无缝' : `${sp}px`}
                        active={stSpacing === sp}
                        onPress={() => setStSpacing(sp)}
                      />
                    ))}
                  </View>
                </Card>
              </Section>
            )}

            <View style={styles.exportRow}>
              <View style={styles.flex1}>
                <PrimaryButton
                  label={stBusy ? '拼接中…' : '保存长图到相册'}
                  icon="download"
                  disabled={stSources.length === 0 || stBusy}
                  onPress={() => void exportStitch('save')}
                />
              </View>
              <Pressable
                disabled={stSources.length === 0 || stBusy}
                onPress={() => void exportStitch('share')}
                style={({ pressed }) => [
                  styles.shareBtn,
                  (stSources.length === 0 || stBusy) && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                <Icon name="share" size={18} color={colors.onPrimarySoft} />
                <Text style={styles.shareText}>分享</Text>
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>
      </SafeAreaView>
    </TelegramSubPage>
  );
}

function ToolCard({
  icon,
  title,
  tintBg,
  tintFg,
  onPress,
}: {
  icon: string;
  title: string;
  tintBg: string;
  tintFg: string;
  onPress: () => void;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  return (
    <SpringPressable onPress={onPress} scaleTo={0.96} style={styles.toolCard}>
      <View style={[styles.toolIcon, { backgroundColor: tintBg }]}>
        <Icon name={icon} size={23} color={tintFg} strokeWidth={1.9} />
      </View>
      <Text style={[styles.toolTitle, styles.flex1]}>{title}</Text>
    </SpringPressable>
  );
}

function StepControl({
  label,
  valueLabel,
  onMinus,
  onPlus,
}: {
  label: string;
  valueLabel: string;
  onMinus: () => void;
  onPlus: () => void;
}) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);
  return (
    <View style={styles.stepRow}>
      <Text style={styles.stepLabel}>{label}</Text>
      <View style={styles.stepRight}>
        <Pressable onPress={onMinus} style={styles.stepBtn}>
          <Icon name="chevronLeft" size={16} color={colors.ink} />
        </Pressable>
        <Text style={styles.stepVal}>{valueLabel}</Text>
        <Pressable onPress={onPlus} style={styles.stepBtn}>
          <Icon name="chevronRight" size={16} color={colors.ink} />
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    pressed: { opacity: 0.72 },
    disabled: { opacity: 0.42 },
    flex1: { flex: 1 },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm + 2,
    },
    backBtn: {
      width: 42,
      height: 42,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    topTitle: { fontSize: font.title, fontWeight: '700', color: colors.ink },
    scroll: { padding: spacing.lg, paddingTop: spacing.xs },
    noticeBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.md,
      backgroundColor: colors.successSoft,
      marginBottom: spacing.lg,
    },
    noticeErr: { backgroundColor: colors.dangerSoft },
    noticeText: { flex: 1, fontSize: 13, color: colors.ink, lineHeight: 18 },
    lead: { fontSize: 13.5, color: colors.muted, lineHeight: 20, marginBottom: spacing.xs },
    homeList: { gap: spacing.md },
    toolCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md + 4,
      minHeight: 72,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    toolIcon: {
      width: 46,
      height: 46,
      borderRadius: radius.md - 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    toolTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
    toolSub: { fontSize: 12.5, color: colors.muted, marginTop: 3, lineHeight: 18 },
    toolBody: { gap: spacing.lg },
    previewCard: { alignItems: 'center', gap: spacing.md },
    previewWrap: { width: '100%', position: 'relative', alignItems: 'center' },
    previewImg: { width: '100%', height: 240, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
    previewTall: { width: '100%', height: 300, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
    busyBadge: {
      position: 'absolute',
      right: 10,
      top: 10,
      padding: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    emptyPick: { width: '100%', alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.sm },
    pickIcon: { width: 54, height: 54, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
    pickTitle: { fontSize: 16, fontWeight: '600', color: colors.ink },
    pickSub: { fontSize: 12.5, color: colors.muted },
    stitchPickBar: { flexDirection: 'row', gap: spacing.sm },
    repickBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.md + 2,
      paddingVertical: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    repickText: { fontSize: 13, fontWeight: '600', color: colors.onPrimarySoft },
    controlCard: { gap: spacing.md },
    textInput: {
      height: 46,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceAlt,
      paddingHorizontal: spacing.md,
      fontSize: 14.5,
      color: colors.ink,
    },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm },
    ctrlLabel: { fontSize: 12.5, fontWeight: '600', color: colors.muted },
    swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    swatchBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    swatchDot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.lineStrong,
    },
    swatchText: { fontSize: 12, fontWeight: '600', color: colors.inkSoft },
    stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    stepLabel: { fontSize: 14, fontWeight: '500', color: colors.ink },
    stepRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    stepBtn: {
      width: 36,
      height: 36,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepVal: { minWidth: 52, textAlign: 'center', fontSize: 14, fontWeight: '700', color: colors.ink },
    orderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: 6,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.line,
    },
    thumb: { width: 42, height: 42, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
    orderName: { fontSize: 13.5, fontWeight: '600', color: colors.ink },
    orderMeta: { fontSize: 11.5, color: colors.muted, marginTop: 2 },
    orderIconBtn: {
      width: 34,
      height: 34,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    exportRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
    shareBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 52,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    shareText: { fontSize: 15, fontWeight: '600', color: colors.onPrimarySoft },
  });
