import React, { useMemo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { ServiceIssue } from '@/types';
import { font, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { Icon } from './Icon';
import { ISSUE_ICON } from '@/services/issue';

/**
 * 统一的失败提示卡片：一句结论 + 一句「下一步该做什么」+ 折叠的原始提示。
 */
export function IssueCard({ issue, style }: { issue: ServiceIssue; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={[styles.card, style]}>
      <View style={styles.head}>
        <Icon name={ISSUE_ICON[issue.category]} size={16} color={colors.warn} />
        <Text style={styles.title} numberOfLines={2}>
          {issue.title}
        </Text>
      </View>
      <Text style={styles.hint}>{issue.hint}</Text>
      {!!issue.raw && (
        <Text style={styles.raw} numberOfLines={3}>
          {issue.raw}
        </Text>
      )}
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      gap: spacing.xs,
      backgroundColor: colors.warnSoft,
      borderRadius: radius.md,
      padding: spacing.md + 2,
    },
    head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    title: { flex: 1, fontSize: font.label, fontWeight: '600', color: colors.ink, lineHeight: 19 },
    hint: { fontSize: font.caption, color: colors.inkSoft, lineHeight: 20 },
    raw: { fontSize: 10.5, color: colors.faint, lineHeight: 15 },
  });
