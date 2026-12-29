import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { SCHOOL } from '@/config/school';
import { useTheme } from '@/providers/ThemeProvider';
import { courseState, minutesOfDay, parseDateKey } from '@/services/academic';
import { hapticLongPress, hapticTick } from '@/services/haptics';
import type { DaySummary } from '@/types';
import { Icon } from './Icon';
import { SpringModal, SpringPressable, useReducedMotion } from './Motion';

const BRAND_MARK = require('../../assets/brand-mark.png');

function todaysLetter({ date, courses, nextCourse, exams }: DaySummary) {
  if (exams.length) return ['考场外的好运', '把会的都写下来，剩下的交给写满的草稿纸。'];
  if (nextCourse && courseState(nextCourse, minutesOfDay(date)) === 'live') {
    return ['下课铃在路上', '等铃响了，带眼睛去窗外散个步。'];
  }
  if (nextCourse) return ['下一站，教室', '路上捡到的一片树影，夹进今天的笔记里。'];
  if (courses.length) return ['给今天夹张书签', '合上书，去看看教学楼外的天空翻到了哪一页。'];
  return ['风替你点了名', '今天的隐藏选修课是看云，教室在每一扇窗外。'];
}

const skies = [
  { top: '#84CDE2', bottom: '#FFF0BC', sun: '#FFF7D4', hills: '#79AFAC', ink: '#205566', water: '#72B7BB' },
  { top: '#9C93CF', bottom: '#FFC189', sun: '#FFF0B6', hills: '#B87572', ink: '#533D62', water: '#C58784' },
  { top: '#182141', bottom: '#656BA5', sun: '#FFECC0', hills: '#495388', ink: '#1B284C', water: '#374978' },
];

/** 校园剪影和湖面共用地平线。邮戳单独合成，落印时不重绘插画。 */
function CampusSky({ scene, date }: { scene: number; date: Date }) {
  const sky = skies[scene];
  const hand = (turn: number, length: number) =>
    `M195 87l${Math.sin(turn * Math.PI * 2) * length} ${-Math.cos(turn * Math.PI * 2) * length}`;
  return (
    <Svg width="100%" height="100%" viewBox="0 0 360 180" accessible={false}>
      <Defs>
        <LinearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor={sky.top} />
          <Stop offset="1" stopColor={sky.bottom} />
        </LinearGradient>
      </Defs>
      <Rect width={360} height={180} fill="url(#sky)" />
      <Circle cx={74} cy={scene === 1 ? 95 : 61} r={scene === 2 ? 17 : 26} fill={sky.sun} />
      {scene === 2 ? (
        <Path d="M32 30h1m78 10h1m52 16h1m42-30h1m-84 47h1M29 92h1M144 20h1M245 63h1" stroke={sky.sun} strokeWidth={2} strokeLinecap="round" />
      ) : (
        <Path d="M-10 82h98m-42 6h63M158 41h65m-13 6h47" stroke="#FFF" opacity={0.55} strokeWidth={3} strokeLinecap="round" />
      )}
      <Path d="M0 103Q24 90 56 105T127 101Q173 73 235 102T317 92L360 78V148H0Z" fill={sky.hills} />
      <Path d="M111 57q6-1 9 5q1-6 8-8m7-12q5 0 7 4q2-5 7-6" fill="none" stroke={sky.ink} strokeWidth={2} strokeLinecap="round" />
      <Path d="M0 120Q10 107 22 116Q39 90 55 116Q70 106 84 121H290Q307 95 323 110Q344 85 360 107V146H0Z" fill={sky.ink} />
      <Path d="M95 140V99H88V94H160V82H155V77H184V70H206V77H235V82H230V94H302V99H295V140Z" fill={sky.ink} />
      <Path d="M97 100h63m70 0h63m-196 9h63m70 0h63m-196 9h63m70 0h63" stroke={sky.bottom} strokeWidth={3} strokeDasharray="5 4" />
      <Path d="M168 83v47m10-47v47m34-47v47m10-47v47" stroke={sky.hills} strokeWidth={3} />
      <Path d="M184 132V111a11 11 0 0 1 22 0v21Z" fill={sky.bottom} />
      <Circle cx={195} cy={87} r={7} fill={sky.sun} />
      <Path d={hand(minutesOfDay(date) / 720, 3.4) + hand(date.getMinutes() / 60, 5.2)}
        fill="none" stroke={sky.ink} strokeWidth={1.5} strokeLinecap="round" />
      <Path d="M0 136H360V180H0Z" fill={sky.water} />
      <Path d="M0 136H360V141H318L298 146H252L235 153H148L132 146H35L0 150Z" fill={sky.ink} opacity={0.48} />
      <Path d="M41 144h64m-53 6h22m7 0h10m-54 7h22m6 0h22m-22 8h41m54-20h22m21 14h42m13-7h58m-25 17h28" stroke={sky.sun} strokeWidth={2} strokeLinecap="round" opacity={0.76} />
    </Svg>
  );
}

function PostcardScene({ scene, date, active }: { scene: number; date: Date; active: boolean }) {
  const reduced = useReducedMotion();
  const [stamp] = useState(() => new Animated.Value(reduced ? 1.08 : 0));
  const [crossing] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  const [outbound, setOutbound] = useState(false);

  useLayoutEffect(() => {
    if (!active) return;
    if (reduced) {
      stamp.setValue(1.08);
      return;
    }
    stamp.setValue(0);
    const fall = Animated.timing(stamp, {
      toValue: 1, duration: 205, delay: 100, easing: Easing.in(Easing.quad), useNativeDriver: true,
    });
    const settle = Animated.spring(stamp, {
      toValue: 1.08, stiffness: 700, damping: 19, mass: 0.5, useNativeDriver: true,
    });
    fall.start(({ finished }) => {
      if (!finished) return;
      hapticTick();
      settle.start();
    });
    return () => { fall.stop(); settle.stop(); };
  }, [active, reduced, scene, stamp]);

  useEffect(() => {
    const end = outbound ? 1 : 0;
    if (!active) {
      crossing.stopAnimation();
      return;
    }
    if (reduced) {
      crossing.setValue(end);
      return;
    }
    const glide = Animated.spring(crossing, {
      toValue: end, stiffness: 28, damping: 10.6, mass: 1, useNativeDriver: true,
    });
    glide.start();
  }, [active, crossing, outbound, reduced]);

  return (
    <Pressable
      style={styles.scene}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="button"
      accessibilityLabel={outbound ? '让纸船返航' : '让纸船过湖'}
      onPress={() => { hapticTick(); setOutbound((value) => !value); }}
    >
      <CampusSky scene={scene} date={date} />
      <Animated.View pointerEvents="none" style={[styles.boat, {
        transform: [
          { translateX: Animated.multiply(crossing, width * 0.61) },
          { translateY: crossing.interpolate({ inputRange: [0, 0.28, 0.56, 0.78, 1], outputRange: [0, -3, 1, -2, 0] }) },
          { rotate: crossing.interpolate({ inputRange: [0, 0.18, 0.5, 0.8, 1], outputRange: ['0deg', '-6deg', '3deg', '-3deg', '0deg'] }) },
        ],
      }]}>
        <Svg width="100%" height="100%" viewBox="0 0 58 36" accessible={false}>
          <Path d="M5 30h48m-38 4h25" stroke={skies[scene].sun} strokeWidth={1.6} strokeLinecap="round" opacity={0.8} />
          <Path d="M2 12 29 1 56 12 42 26H16Z" fill="#FFBE67" />
          <Path d="M12 18 29 1 46 18Z" fill="#FFF3CF" />
          <Path d="M29 1V20L46 18Z" fill="#FFD797" />
          <Path d="M2 12 42 26H16Z" fill="#F1784D" />
          <Path d="M56 12 16 26H42Z" fill="#FFF8E5" />
        </Svg>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.seal, {
        opacity: stamp.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.85, 1], extrapolate: 'clamp' }),
        transform: [
          { rotate: scene === 1 ? '9deg' : '-11deg' },
          { scale: stamp.interpolate({ inputRange: [0, 1, 1.08], outputRange: [1.54, 0.94, 1] }) },
        ],
      }]}>
        <Image source={BRAND_MARK} style={styles.print} resizeMode="contain" />
      </Animated.View>
    </Pressable>
  );
}

function Postcard({ summary, campus, active, onClose }: {
  summary: DaySummary; campus: string; active: boolean; onClose: () => void;
}) {
  const { colors } = useTheme();
  const [index, setIndex] = useState(0);
  const [startScene] = useState(() => {
    const hour = summary.date.getHours();
    return hour < 6 || hour >= 20 ? 2 : hour >= 16 ? 1 : 0;
  });
  const scene = (startScene + index) % skies.length;
  const letters = [
    ['早八的云', '有朵云赶在上课铃前翻过了屋顶。它也没迟到。'],
    ['食堂气象台', '局部地区有饭香，预计一双筷子就能抵达。'],
    ['借你一小段月光', '没有归还期限。下次晚归，就用它照亮回去的路。'],
  ];
  const [title, note] = index === 0 ? todaysLetter(summary) : letters[scene];

  return (
    <ScrollView bounces={false} showsVerticalScrollIndicator={false} style={styles.letter}>
      <PostcardScene scene={scene} date={summary.date} active={active} />
      <View style={styles.paper}>
        <View style={styles.caption}>
          <Text style={[styles.meta, { color: colors.inkSoft }]}>课间邮局 · {campus}</Text>
          <Text style={[styles.meta, { color: colors.inkSoft }]}>{parseDateKey(summary.date).replace(/-/g, '.')}</Text>
        </View>
        <View accessibilityLiveRegion="polite" accessible>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{title}</Text>
          <Text style={[styles.note, { color: colors.inkSoft }]}>{note}</Text>
        </View>
        <View style={[styles.actions, { borderColor: colors.line }]}>
          <SpringPressable style={styles.action} onPress={() => setIndex((current) => (current + 1) % letters.length)}>
            <Icon name="refresh" size={16} color={colors.inkSoft} />
            <Text style={[styles.button, { color: colors.inkSoft }]}>再拆一封</Text>
          </SpringPressable>
          <SpringPressable onPress={onClose} style={[styles.action, styles.close, { backgroundColor: colors.primary }]}>
            <Text style={[styles.button, { color: colors.onPrimary }]}>读完了</Text>
          </SpringPressable>
        </View>
      </View>
    </ScrollView>
  );
}

export function CampusPostmark({ summary, campus }: { summary: DaySummary; campus: string }) {
  const [open, setOpen] = useState(false);
  const taps = useRef({ count: 0, last: 0 });
  const reduced = useReducedMotion();
  const [tilt] = useState(() => new Animated.Value(0));
  const [halo] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) {
      tilt.setValue(0);
      halo.setValue(0);
    }
    return () => { tilt.stopAnimation(); halo.stopAnimation(); };
  }, [reduced, tilt, halo]);
  const pulse = () => {
    if (reduced) return;
    halo.stopAnimation();
    halo.setValue(0);
    Animated.timing(halo, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) halo.setValue(0);
    });
  };
  const reveal = () => {
    taps.current.count = 0;
    pulse();
    hapticLongPress();
    setOpen(true);
  };
  const tap = () => {
    const now = Date.now();
    const count = now - taps.current.last < 550 ? taps.current.count + 1 : 1;
    taps.current = { count, last: now };
    if (count === 3) return reveal();
    if (reduced) return;
    pulse();
    tilt.stopAnimation();
    Animated.spring(tilt, {
      toValue: 0, velocity: count === 1 ? -12 : 18, stiffness: 290,
      damping: 13, mass: 0.6, useNativeDriver: true,
    }).start();
  };
  return (
    <>
      <SpringPressable onPress={tap} onLongPress={reveal} scaleTo={0.9} style={styles.badgeTarget}
        accessibilityLabel={`${SCHOOL.appDisplayName}徽章`} accessibilityHint="长按或连续点按三次，拆开一封校园来信">
        <Animated.View pointerEvents="none" style={[styles.badgeHalo, {
          opacity: halo.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 0.32, 0] }),
          transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1.75] }) }],
        }]} />
        <Animated.View style={[styles.badge, {
          transform: [{ rotate: tilt.interpolate({ inputRange: [-1, 1], outputRange: ['-28deg', '28deg'] }) }],
        }]}>
          <Image source={BRAND_MARK} style={styles.tiny} resizeMode="contain" />
        </Animated.View>
      </SpringPressable>
      <SpringModal visible={open} onClose={() => setOpen(false)} cardStyle={styles.card}>
        <Postcard summary={summary} campus={campus} active={open} onClose={() => setOpen(false)} />
      </SpringModal>
    </>
  );
}

const styles = StyleSheet.create({
  badgeTarget: { width: 44, height: 44, marginHorizontal: -10, alignItems: 'center', justifyContent: 'center' },
  badgeHalo: { position: 'absolute', width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: '#298ACF' },
  badge: { width: 24, height: 24, borderRadius: 7, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  tiny: { width: 24, height: 24 },
  card: { padding: 0 },
  letter: { flexShrink: 1 },
  scene: { width: '100%', aspectRatio: 2, overflow: 'hidden' },
  boat: { position: 'absolute', left: '11%', bottom: '2%', width: '17%', aspectRatio: 58 / 36 },
  seal: {
    position: 'absolute', right: '6%', top: '10%', width: '19%', aspectRatio: 1, padding: 5,
    borderRadius: 100, backgroundColor: '#FFF9EA', borderColor: '#298ACF', borderWidth: 1.5, overflow: 'hidden',
  },
  print: { width: '100%', height: '100%', borderRadius: 100 },
  paper: { paddingHorizontal: 20, paddingVertical: 16 },
  caption: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 },
  meta: { fontSize: 12, letterSpacing: 0.45, fontWeight: '600', fontVariant: ['tabular-nums'] },
  title: { fontSize: 22, fontWeight: '800', marginTop: 18 },
  note: { fontSize: 15, lineHeight: 24, minHeight: 48, marginTop: 7 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 18, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  action: { flexDirection: 'row', flexGrow: 1, gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 48, paddingHorizontal: 8 },
  button: { fontSize: 15, fontWeight: '600' },
  close: { borderRadius: 24 },
});
