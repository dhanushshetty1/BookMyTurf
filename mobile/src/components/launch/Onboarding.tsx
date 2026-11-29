import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CalendarCheck, Search, Trophy, type LucideIcon } from 'lucide-react-native';
import { colors, fonts, radius, SLANT, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { brandMark } from '../ui/brand';
import { Button, Display, GlowBackground, Slash } from '../ui';

const cards: { eyebrow: string; title: string[]; body: string; icon: LucideIcon; slots: string[] }[] = [
  { eyebrow: 'Discover', title: ['Find your', 'turf fast.'], body: 'Browse sports venues with live availability, location and prices that are easy to compare.', icon: Search, slots: ['5 PM', '6 PM', '7 PM'] },
  { eyebrow: 'Reserve', title: ['Lock the', 'slot.'], body: 'Pick a time, add more slots, pay once. No calls, no back-and-forth.', icon: CalendarCheck, slots: ['7 PM', '8 PM', '9 PM'] },
  { eyebrow: 'Play', title: ['Show up.', 'Dominate.'], body: 'Your entry code, venue and directions are ready on match day.', icon: Trophy, slots: ['GAME', 'ON', '▶'] },
];

export const Onboarding: React.FC<{ onComplete: () => void }> = ({ onComplete }) => {
  useTheme();
  const [active, setActive] = useState(0);
  const [anim] = useState(() => new Animated.Value(1));
  const card = cards[active];
  const isLast = active === cards.length - 1;

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, { toValue: 1, duration: 420, useNativeDriver: true, easing: Easing.bezier(0.2, 0.9, 0.25, 1) }).start();
  }, [active, anim]);

  const enter = {
    opacity: anim,
    transform: [{ translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }],
  };

  return (
    <SafeAreaView style={styles.container}>
      <GlowBackground height={700} />
      <View style={styles.header}>
        <Image source={brandMark()} style={{ width: 52, height: 30 }} resizeMode="contain" accessibilityLabel="TurfArena" />
        <Pressable onPress={onComplete} accessibilityRole="button" hitSlop={12}>
          <Text style={[type.label, { color: colors.inkSoft }]}>Skip</Text>
        </Pressable>
      </View>

      {/* Visual card */}
      <View style={styles.visual}>
        <Animated.View style={[styles.visualCard, enter]}>
          <View style={styles.visualTop}>
            <View style={styles.iconWrap}><card.icon size={24} color={colors.onAccent} strokeWidth={2.4} /></View>
            <Text style={styles.stepCount}>{String(active + 1).padStart(2, '0')}<Text style={{ color: colors.muted }}>/{String(cards.length).padStart(2, '0')}</Text></Text>
          </View>
          <View style={styles.slotPreview}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={type.label}>Turf slots</Text>
              <View style={styles.live}><Text style={styles.liveText}>LIVE</Text></View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              {card.slots.map((slot, i) => (
                <View key={slot} style={[styles.slot, i === 1 && styles.slotActive]}>
                  <Text style={[styles.slotText, i === 1 && { color: colors.onAccent }]}>{slot}</Text>
                </View>
              ))}
            </View>
          </View>
        </Animated.View>
      </View>

      <Animated.View style={enter}>
        <Text style={type.eyebrow}>{card.eyebrow}</Text>
        <Display size={46} style={{ marginTop: 6, marginLeft: 3 }}>{card.title[0]}</Display>
        <Display size={46} color={colors.accent} style={{ marginLeft: 3 }}>{card.title[1]}</Display>
        <Slash style={{ marginTop: 10, marginLeft: 4 }} />
        <Text style={[type.body, { marginTop: space.md }]}>{card.body}</Text>
      </Animated.View>

      <View style={styles.dots}>
        {cards.map((c, i) => <View key={c.eyebrow} style={[styles.dot, i === active && styles.dotActive]} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: space.md, marginTop: space.lg }}>
        {active > 0 ? <Button title="Back" variant="secondary" onPress={() => setActive((v) => Math.max(0, v - 1))} style={{ flex: 1 }} /> : null}
        <Button title={isLast ? "Let's play" : 'Next'} onPress={() => (isLast ? onComplete() : setActive((v) => v + 1))} style={{ flex: 2 }} />
      </View>
    </SafeAreaView>
  );
};

const styles = createStyles(() => ({
  container: { flex: 1, backgroundColor: colors.bg, padding: space.xl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  visual: { flex: 1, justifyContent: 'center', marginVertical: space.lg },
  visualCard: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.xl, borderWidth: 1, borderColor: colors.border },
  visualTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconWrap: { width: 52, height: 52, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', transform: [{ skewX: SLANT }] },
  stepCount: { fontFamily: fonts.display, fontSize: 30, color: colors.ink },
  slotPreview: { marginTop: space.xl, backgroundColor: colors.bg, borderRadius: radius.md, padding: space.md, borderWidth: 1, borderColor: colors.border },
  live: { backgroundColor: colors.blaze, paddingHorizontal: 8, paddingVertical: 2, transform: [{ skewX: SLANT }] },
  liveText: { fontFamily: fonts.condensedBlack, fontSize: 12, letterSpacing: 1.2, color: colors.onAccent },
  slot: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.border },
  slotActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  slotText: { fontFamily: fonts.condensedBlack, fontSize: 15, letterSpacing: 1, color: colors.ink },
  dots: { flexDirection: 'row', gap: 8, marginTop: space.xl },
  dot: { width: 14, height: 4, backgroundColor: colors.border, transform: [{ skewX: SLANT }] },
  dotActive: { width: 36, backgroundColor: colors.accent },
}));
