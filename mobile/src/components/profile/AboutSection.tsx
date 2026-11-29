import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowRight, BadgeCheck, Building2, CalendarCheck, ChevronDown, Clock3, Search, ShieldCheck, Smartphone,
} from 'lucide-react-native';
import { FadeIn, SectionHeader } from '../ui';
import { colors, fonts, radius, SLANT, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

const features = [
  { icon: BadgeCheck, label: 'Verified venues', text: 'Courts listed with what you need before you book.' },
  { icon: Clock3, label: 'Fast slots', text: 'Find an open court and lock it in seconds.' },
  { icon: ShieldCheck, label: 'Clear records', text: 'Every booking and entry pass in one place.' },
  { icon: Building2, label: 'Owner tools', text: 'Courts, slots and walk-in bookings for owners.' },
];

const steps = [
  { icon: Search, title: 'Find a turf', text: 'Search by venue or area and compare courts.' },
  { icon: CalendarCheck, title: 'Pick your slot', text: 'Choose court, date, time and full or half court.' },
  { icon: Smartphone, title: 'Show up and play', text: 'Show your entry pass at the venue. Game on.' },
];

const faqs = [
  { q: 'How do I book a turf?', a: 'Open a venue, tap the times you want (your court and the first open date are picked for you), then tap Book to pay.' },
  { q: 'Where do I see my bookings?', a: 'Logged-in players see upcoming and past bookings, with entry passes, in the Bookings tab.' },
  { q: 'Are the turf details verified?', a: 'Venue details, courts, pricing and availability are managed by the turf owners so you can choose with confidence.' },
  { q: 'Can I book half court?', a: 'Where a venue supports it, you can switch between full and half court before adding a slot.' },
  { q: 'Who sets the price?', a: 'Turf owners set their own weekday, weekend and half-court prices. You see the total before you pay.' },
  { q: 'How do owners manage bookings?', a: 'Owners use the owner console to add courts, generate slots, block days and record walk-in bookings.' },
  { q: 'Issue at the venue?', a: 'Keep your entry pass handy and contact the venue or platform support with the booking details.' },
];

/**
 * About TurfArena, at the end of the Profile tab: what it is, how booking works, the owner
 * invite and an FAQ (one answer open at a time).
 */
export const AboutSection: React.FC = () => {
  useTheme();
  const router = useRouter();
  const [openFaq, setOpenFaq] = useState(-1);

  return (
    <View>
      <SectionHeader eyebrow="About TurfArena" title="Book better games, faster." />
      <Text style={type.body}>Discover turfs, compare courts, grab open slots and keep every booking in one place.</Text>

      {/* Why */}
      <View style={[styles.grid, { marginTop: space.lg }]}>
        {features.map(({ icon: Icon, label, text }) => (
          <View key={label} style={styles.feature}>
            <View style={styles.featureHead}>
              <View style={styles.iconBadge}><Icon size={16} color={colors.accent} /></View>
              <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>{label}</Text>
            </View>
            <Text style={type.small}>{text}</Text>
          </View>
        ))}
      </View>

      {/* How it works: one card, steps on a rail */}
      <SectionHeader eyebrow="How it works" title="Three steps to kick-off" style={styles.section} />
      <View style={styles.card}>
        {steps.map(({ icon: Icon, title, text }, i) => (
          <View key={title} style={styles.step}>
            <View style={styles.stepRail}>
              <Text style={styles.stepNumber}>{i + 1}</Text>
              {i < steps.length - 1 ? <View style={styles.stepLine} /> : null}
            </View>
            <View style={[styles.stepBody, i < steps.length - 1 && { paddingBottom: space.lg }]}>
              <View style={styles.stepTitle}>
                <Icon size={15} color={colors.accent} />
                <Text style={type.h3}>{title}</Text>
              </View>
              <Text style={type.small}>{text}</Text>
            </View>
          </View>
        ))}
      </View>

      {/* Owners */}
      <Pressable
        onPress={() => router.push('/owner-apply')}
        style={({ pressed }) => [styles.owner, pressed && { opacity: 0.9 }]}
        accessibilityRole="button"
        accessibilityLabel="Own a turf? List your venue"
      >
        <View style={styles.ownerIcon}><Building2 size={20} color={colors.accent} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.eyebrow}>For turf owners</Text>
          <Text style={type.h3}>Run your venue from your phone</Text>
          <Text style={type.small}>Courts, slots, holidays and walk-in bookings in one console.</Text>
        </View>
        <ArrowRight size={18} color={colors.accent} />
      </Pressable>

      {/* FAQ: one card, one answer open at a time */}
      <SectionHeader eyebrow="FAQ" title="Answers before you book" style={styles.section} />
      <View style={styles.card}>
        {faqs.map((faq, index) => {
          const open = openFaq === index;
          return (
            <View key={faq.q} style={index > 0 && styles.faqDivider}>
              <Pressable
                onPress={() => setOpenFaq(open ? -1 : index)}
                style={styles.faqQ}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
              >
                <Text style={[styles.faqQText, open && { color: colors.accent }]}>{faq.q}</Text>
                <ChevronDown size={18} color={open ? colors.accent : colors.muted} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
              </Pressable>
              {open ? <FadeIn distance={4}><Text style={styles.faqA}>{faq.a}</Text></FadeIn> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
};

const styles = createStyles(() => ({
  section: { marginTop: space.xl },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  feature: { width: '48.5%', backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md, borderWidth: 1, borderColor: colors.border, gap: 6 },
  featureHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  iconBadge: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },

  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md },
  step: { flexDirection: 'row', gap: space.md },
  stepRail: { width: 28, alignItems: 'center' },
  stepNumber: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, color: colors.accent, transform: [{ skewX: SLANT }] },
  stepLine: { flex: 1, width: 2, marginTop: 4, borderRadius: 1, backgroundColor: colors.border },
  stepBody: { flex: 1, gap: 2, paddingTop: 4 },
  stepTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  owner: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xl, padding: space.md,
    backgroundColor: colors.deep, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.primaryLine,
  },
  ownerIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },

  faqDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  faqQ: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md },
  faqQText: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  faqA: { ...type.body, paddingBottom: space.md },
}));
