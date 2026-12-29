import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/providers/ThemeProvider';
import { hapticSuccess, hapticTick } from '@/services/haptics';
import {
  COURSE_COLOR_NAMES,
  LIGHT_COURSE_PALETTE,
  colorIndexOf,
  courseSwatchForIndex,
  customCourseHex,
  encodeCourseColor,
  hexToHsl,
  hexToRgba,
  hslToHex,
  spacing,
} from '@/theme';
import { Icon } from './Icon';
import { SlidingSegment, SpringModal, SpringPressable } from './Motion';
import { ColorChannelSlider } from './ThemeModeControl';

const MODES = [
  { value: 'soft', label: '浅色' },
  { value: 'classic', label: '经典' },
  { value: 'custom', label: '自定义' },
] as const;
type Mode = typeof MODES[number]['value'];

const classicCount = LIGHT_COURSE_PALETTE.length;
const modeFor = (index: number): Mode =>
  customCourseHex(index) ? 'custom' : index >= classicCount ? 'soft' : 'classic';

const hueStops = Array.from({ length: 7 }, (_, i) => ({
  offset: `${i * 100 / 6}%`,
  color: hslToHex(i * 60, 78, 55),
}));

/** 色相在黑白灰处也要保留，避免调节明度时滑块跳回红色。 */
function CustomColor({
  initialHex, onChange,
}: {
  initialHex: string;
  onChange: (index: number | null) => void;
}) {
  const { colors } = useTheme();
  const [hex, setHex] = useState(initialHex);
  const [hsl, setHsl] = useState(() => hexToHsl(initialHex));
  const { h, s, l } = hsl;
  const changeChannel = (key: keyof typeof hsl, value: number) => {
    const next = { ...hsl, [key]: Math.round(value) };
    if (next[key] === hsl[key] && encodeCourseColor(hex) != null) return;
    const nextHex = hslToHex(next.h, next.s, next.l);
    setHsl(next);
    setHex(nextHex);
    onChange(encodeCourseColor(nextHex));
  };
  const invalid = encodeCourseColor(hex) == null;
  return (
    <View style={styles.channels}>
      <View style={styles.row}>
        <Text style={[styles.hexLabel, { color: invalid ? colors.danger : colors.muted }]}>
          {invalid ? '请输入 3 或 6 位色号' : 'HEX 色号'}
        </Text>
        <TextInput
          value={hex}
          accessibilityLabel="自定义色号"
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          selectTextOnFocus
          placeholder="#A7C7E7"
          placeholderTextColor={colors.faint}
          style={[styles.input, { color: colors.ink, backgroundColor: colors.surfaceAlt }]}
          onChangeText={raw => {
            const text = raw.trim().toUpperCase();
            const index = encodeCourseColor(text);
            setHex(text);
            if (index != null) setHsl(hexToHsl(text));
            onChange(index);
          }}
        />
      </View>
      <ColorChannelSlider
        label="色相" valueText={`${h}°`} ratio={h / 360}
        stops={hueStops} thumbColor={hslToHex(h, 78, 55)}
        onChangeRatio={r => changeChannel('h', 360 * r)}
      />
      <ColorChannelSlider
        label="饱和度" valueText={`${s}%`} ratio={s / 100}
        stops={[{ offset: '0%', color: hslToHex(h, 0, l) }, { offset: '100%', color: hslToHex(h, 100, l) }]}
        thumbColor={hslToHex(h, s, l)} onChangeRatio={r => changeChannel('s', 100 * r)}
      />
      <ColorChannelSlider
        label="明度" valueText={`${l}%`} ratio={l / 100}
        stops={[
          { offset: '0%', color: '#000000' },
          { offset: '50%', color: hslToHex(h, s, 50) },
          { offset: '100%', color: '#FFFFFF' },
        ]}
        thumbColor={hslToHex(h, s, l)} onChangeRatio={r => changeChannel('l', 100 * r)}
      />
    </View>
  );
}

/** 只在保存时提交。课程编辑器复用同一取色器，在本地草稿里暂存常规色。 */
export function CourseColorModal({
  visible, name, meta, colorIndex, week, weekColor, hasOverrides, onClose, onSave,
}: {
  visible: boolean;
  name: string;
  meta: string;
  colorIndex: number;
  week?: number;
  weekColor?: number;
  hasOverrides?: boolean;
  onClose: () => void;
  onSave: (index: number, week?: number) => Promise<void> | void;
}) {
  const { colors, coursePalette } = useTheme();
  const [scope, setScope] = useState<'once' | 'all'>(week == null ? 'all' : 'once');
  const [draft, setDraft] = useState<number | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const initial = scope === 'once' ? weekColor ?? colorIndex : colorIndex;
  const selected = draft ?? initial;
  const [mode, setMode] = useState<Mode>(() => modeFor(initial));
  const swatch = courseSwatchForIndex(selected, coursePalette);
  const resetColor = scope === 'once' ? colorIndex : colorIndexOf(name.trim() || '课程');
  const canSave = !saving && !invalid && (selected !== initial || (scope === 'all' && hasOverrides));
  const soft = mode === 'soft';

  const choose = (index: number | null) => {
    setInvalid(index == null);
    if (index != null) setDraft(index);
    setError('');
  };

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave(selected, scope === 'once' ? week : undefined);
      hapticSuccess();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存颜色失败，请重试');
      setSaving(false);
    }
  };

  return (
    <SpringModal visible={visible} onClose={saving ? () => {} : onClose} cardStyle={styles.card}>
      <View style={styles.row}>
        <Text style={[styles.title, { color: colors.ink }]}>课块颜色</Text>
        <SpringPressable
          disabled={saving} onPress={onClose} hitSlop={6} accessibilityLabel="取消换色"
          style={[styles.close, { backgroundColor: colors.surfaceAlt }]}
        >
          <Icon name="close" size={17} color={colors.muted} />
        </SpringPressable>
      </View>
      <ScrollView
        style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false} pointerEvents={saving ? 'none' : 'auto'}
      >
        <View style={[styles.preview, { backgroundColor: swatch.bg, borderColor: hexToRgba(swatch.bar, 0.28) }]}>
          <View style={styles.flex}>
            <Text numberOfLines={1} style={[styles.name, { color: swatch.fg }]}>{name || '课程预览'}</Text>
            <Text numberOfLines={1} style={[styles.meta, { color: swatch.roomFg }]}>{meta}</Text>
          </View>
          <Text style={[styles.value, { color: swatch.fg }]}>
            {customCourseHex(selected) ?? COURSE_COLOR_NAMES[selected]}
          </Text>
        </View>
        {week != null && (
          <SlidingSegment<'once' | 'all'>
            compact value={scope}
            options={[{ value: 'once', label: `仅第 ${week} 周` }, { value: 'all', label: '全部周次' }]}
            onChange={next => {
              if (next === scope) return;
              setScope(next);
              if (draft == null && mode !== 'custom') setMode(modeFor(next === 'once' ? weekColor ?? colorIndex : colorIndex));
            }}
          />
        )}
        {scope === 'all' && hasOverrides && (
          <Text style={[styles.hint, { color: colors.muted }]}>将替换这节课各周单独设置的颜色。</Text>
        )}
        <SlidingSegment<Mode>
          compact options={MODES} value={mode}
          onChange={next => {
            if (mode === next) return;
            setMode(next);
            setInvalid(false);
          }}
        />
        {mode === 'custom' ? (
          <CustomColor initialHex={swatch.bg} onChange={choose} />
        ) : (
          <View style={styles.grid}>
            {Array.from({ length: soft ? 2 : 4 }, (_, row) => (
              <View style={styles.row} key={row}>
                {Array.from({ length: 4 }, (_, column) => {
                  const index = (soft ? classicCount : 0) + row * 4 + column;
                  const sw = coursePalette[index];
                  const active = selected === index;
                  const label = COURSE_COLOR_NAMES[index];
                  return (
                    <SpringPressable
                      key={index}
                      accessibilityRole="radio" accessibilityLabel={label}
                      accessibilityState={{ selected: active, checked: active }}
                      onPress={() => {
                        if (active) return;
                        hapticTick();
                        choose(index);
                      }}
                      style={[
                        styles.tile, soft && styles.softTile,
                        { backgroundColor: sw.bg, borderColor: active ? sw.fg : hexToRgba(sw.bar, 0.32) },
                        active && styles.active,
                      ]}
                    >
                      {active
                        ? <Icon name="check" size={soft ? 19 : 14} color={sw.fg} strokeWidth={2.5} />
                        : soft && <View style={[styles.mark, { backgroundColor: sw.bar }]} />}
                      <Text numberOfLines={1} style={[styles.label, { color: sw.fg }]}>{label}</Text>
                    </SpringPressable>
                  );
                })}
              </View>
            ))}
          </View>
        )}
      </ScrollView>
      {!!error && <Text accessibilityRole="alert" style={[styles.hint, { color: colors.danger }]}>{error}</Text>}
      <View style={styles.row}>
        <SpringPressable
          disabled={saving} accessibilityLabel="恢复默认"
          style={[styles.button, { backgroundColor: colors.surfaceAlt }]}
          onPress={() => {
            hapticTick();
            choose(resetColor);
            setMode(modeFor(resetColor));
          }}
        >
          <Text style={[styles.buttonText, { color: colors.inkSoft }]}>恢复默认</Text>
        </SpringPressable>
        <SpringPressable
          style={[styles.button, styles.flex, { backgroundColor: colors.primary, opacity: canSave ? 1 : 0.46 }]}
          onPress={() => void save()} disabled={!canSave} accessibilityLabel="保存颜色"
        >
          <Text style={[styles.buttonText, { color: colors.onPrimary }]}>{saving ? '保存中…' : '保存颜色'}</Text>
        </SpringPressable>
      </View>
    </SpringModal>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, fontSize: 18, fontWeight: '700' },
  close: { width: 34, height: 34, borderRadius: 17, justifyContent: 'center', alignItems: 'center' },
  scroll: { flexShrink: 1 },
  body: { gap: spacing.md, paddingBottom: 2 },
  flex: { flex: 1, minWidth: 0 },
  preview: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    padding: 15, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth,
  },
  name: { fontSize: 16, fontWeight: '700' },
  meta: { marginTop: 4, fontSize: 12, fontWeight: '500' },
  value: { fontSize: 12.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  hint: { fontSize: 12, lineHeight: 17 },
  grid: { gap: spacing.sm },
  tile: {
    flex: 1, minHeight: 44, borderRadius: 13, borderWidth: StyleSheet.hairlineWidth, gap: 2,
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
  },
  softTile: { minHeight: 96, flexDirection: 'column', gap: 9 },
  active: { borderWidth: 1.5 },
  mark: { width: 18, height: 18, borderRadius: 9 },
  label: { fontSize: 12.5, fontWeight: '600', flexShrink: 1 },
  button: { minHeight: 46, paddingHorizontal: 18, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 14.5, fontWeight: '700' },
  channels: { minHeight: 200, justifyContent: 'space-between', gap: 5 },
  hexLabel: { flex: 1, fontSize: 12.5, fontWeight: '600' },
  input: { width: 124, height: 42, borderRadius: 12, textAlign: 'center', fontSize: 14, fontWeight: '600' },
});
