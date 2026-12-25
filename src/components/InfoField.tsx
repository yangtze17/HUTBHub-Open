import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { Icon } from './Icon';

/** 带校验提示的文本设置项，用于校历日期等短字段 */
export function InfoField({
  label,
  value,
  placeholder,
  onChangeText,
  error,
  keyboardType,
  maxLength,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChangeText: (t: string) => void;
  error?: string;
  keyboardType?: 'default' | 'numeric';
  maxLength?: number;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.box, !!error && styles.boxError]}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.faint}
          keyboardType={keyboardType ?? 'default'}
          maxLength={maxLength ?? 20}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

/** 数值步进器，用于总周数 */
export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  suffix,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  suffix?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.stepperRow}>
        <StepBtn icon="chevronLeft" disabled={value <= min} onPress={() => onChange(Math.max(min, value - 1))} />
        <View style={styles.stepValue}>
          <Text style={styles.stepNum}>{value}</Text>
          {!!suffix && <Text style={styles.stepSuffix}>{suffix}</Text>}
        </View>
        <StepBtn icon="chevronRight" disabled={value >= max} onPress={() => onChange(Math.min(max, value + 1))} />
      </View>
    </View>
  );
}

function StepBtn({ icon, disabled, onPress }: { icon: string; disabled?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [styles.stepBtn, disabled && styles.stepDisabled, pressed && styles.pressed]}
    >
      <Icon name={icon} size={18} color={disabled ? colors.faint : colors.primary} />
    </Pressable>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: { marginBottom: spacing.lg },
    label: { fontSize: font.caption, color: colors.muted, fontWeight: '600', marginBottom: spacing.sm },
    box: {
      height: 46,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceAlt,
      paddingHorizontal: spacing.md,
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: 'transparent',
    },
    boxError: { borderColor: colors.danger },
    input: { fontSize: font.body, color: colors.ink, padding: 0 },
    error: { fontSize: font.caption, color: colors.danger, marginTop: spacing.xs },
    stepperRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    stepBtn: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepDisabled: { opacity: 0.4 },
    pressed: { opacity: 0.65 },
    stepValue: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4 },
    stepNum: { fontSize: font.heading + 1, fontWeight: '700', color: colors.ink },
    stepSuffix: { fontSize: font.caption, color: colors.muted },
  });
