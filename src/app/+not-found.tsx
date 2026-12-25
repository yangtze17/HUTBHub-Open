import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { font, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { SCHOOL } from '@/config/school';

export default function NotFound() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.body}>
        <Text style={styles.code}>404</Text>
        <Text style={styles.title}>页面不存在</Text>
        <Text style={styles.desc}>{SCHOOL.appDisplayName} 没有找到这个入口</Text>
        <Link href="/" style={styles.link}>
          <Text style={styles.linkText}>回到今日</Text>
        </Link>
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  code: { fontSize: 52, fontWeight: '800', color: colors.lineStrong, letterSpacing: 2 },
  title: { fontSize: font.title, fontWeight: '700', color: colors.ink, marginTop: spacing.sm },
  desc: { fontSize: font.label, color: colors.muted, marginTop: spacing.xs },
  link: {
    marginTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: 999,
    backgroundColor: colors.primary,
  },
  linkText: { color: '#FFFFFF', fontSize: font.body, fontWeight: '700' },
});
