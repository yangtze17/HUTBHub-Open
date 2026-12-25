import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Period } from '@/types';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { Icon } from './Icon';

const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

/**
 * 作息表编辑器：按校区与夏/冬季官方时间表预填，也可逐节手工微调。
 */
export function PeriodEditor({
  periods,
  onSave,
  onReset,
}: {
  periods: Period[];
  onSave: (next: Period[]) => void;
  onReset: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [draft, setDraft] = useState<Period[]>(periods);
  const [error, setError] = useState('');

  const periodsKey = JSON.stringify(periods);
  React.useEffect(() => {
    setDraft(JSON.parse(periodsKey) as Period[]);
    setError('');
  }, [periodsKey]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(periods);

  const change = (index: number, key: 'start' | 'end', value: string) => {
    setError('');
    setDraft((prev) => prev.map((p, i) => (i === index ? { ...p, [key]: value.trim() } : p)));
  };

  const save = () => {
    const bad = draft.find((p) => !TIME_RE.test(p.start) || !TIME_RE.test(p.end));
    if (bad) {
      setError(`第 ${bad.index} 节时间格式应为 HH:MM，例如 08:00`);
      return;
    }
    const outOfOrder = draft.find((p) => toMin(p.start) >= toMin(p.end));
    if (outOfOrder) {
      setError(`第 ${outOfOrder.index} 节下课时间应晚于上课时间`);
      return;
    }
    onSave(draft);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.headRow}>
        <Text style={styles.headCell}>节次</Text>
        <Text style={styles.headCell}>上课</Text>
        <Text style={styles.headCell}>下课</Text>
        <Text style={styles.headCell}>时长</Text>
      </View>
      {draft.map((p, i) => (
        <View key={p.index} style={[styles.row, i % 2 === 1 && styles.rowAlt]}>
          <Text style={styles.index}>{p.index}</Text>
          <TextInput
            value={p.start}
            onChangeText={(t) => change(i, 'start', t)}
            style={styles.input}
            placeholder="08:00"
            placeholderTextColor={colors.faint}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            autoCorrect={false}
          />
          <TextInput
            value={p.end}
            onChangeText={(t) => change(i, 'end', t)}
            style={styles.input}
            placeholder="08:45"
            placeholderTextColor={colors.faint}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            autoCorrect={false}
          />
          <Text style={styles.duration}>{durationOf(p)}</Text>
        </View>
      ))}
      {!!error && (
        <View style={styles.errorBox}>
          <Icon name="alert" size={15} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}
      <View style={styles.actions}>
        <Pressable onPress={onReset} style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}>
          <Text style={styles.ghostText}>恢复默认</Text>
        </Pressable>
        <Pressable
          onPress={save}
          disabled={!dirty}
          style={({ pressed }) => [styles.solidBtn, !dirty && styles.solidDisabled, pressed && dirty && styles.pressed]}
        >
          <Text style={styles.solidText}>{dirty ? '保存作息' : '已保存'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function toMin(hhmm: string): number {
  const m = TIME_RE.exec(hhmm);
  if (!m) return -1;
  const [h, mm] = hhmm.split(':').map(Number);
  return h * 60 + mm;
}

function durationOf(p: Period): string {
  const a = toMin(p.start);
  const b = toMin(p.end);
  if (a < 0 || b < 0 || b <= a) return '—';
  return `${b - a}′`;
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md },
    headRow: { flexDirection: 'row', paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
    headCell: { flex: 1, textAlign: 'center', fontSize: font.caption, color: colors.muted, fontWeight: '600' },
    row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, borderRadius: radius.sm },
    rowAlt: { backgroundColor: colors.surface },
    index: { flex: 1, textAlign: 'center', fontSize: font.label, color: colors.inkSoft, fontWeight: '600' },
    input: {
      flex: 1,
      height: 34,
      borderRadius: radius.sm,
      textAlign: 'center',
      fontSize: font.label,
      color: colors.ink,
      backgroundColor: colors.surface,
      marginHorizontal: 3,
      paddingHorizontal: 2,
    },
    duration: { flex: 1, textAlign: 'center', fontSize: font.caption, color: colors.faint },
    errorBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
    errorText: { flex: 1, fontSize: font.caption, color: colors.danger },
    actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
    ghostBtn: {
      flex: 1,
      height: 44,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    ghostText: { fontSize: font.label, color: colors.inkSoft, fontWeight: '600' },
    solidBtn: {
      flex: 1,
      height: 44,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    solidDisabled: { opacity: 0.4 },
    solidText: { fontSize: font.label, color: colors.onPrimary, fontWeight: '600' },
    pressed: { opacity: 0.72 },
  });
