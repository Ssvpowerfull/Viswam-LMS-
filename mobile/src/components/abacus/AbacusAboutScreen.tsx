import { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AbacusPortalHeader } from '@/src/components/abacus/AbacusPortalHeader';
import type { AbacusPortalRole } from '@/src/components/abacus/AbacusModeTopNav';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import {
  ABACUS_ABOUT_IMAGES,
  ABACUS_INDEX_FINGER_DIAGRAMS,
  ABACUS_PART_MARKERS,
  ABACUS_THUMB_CAPTION,
} from '@/src/lib/abacus-about-assets';
import {
  ABACUS_ABOUT_CHAPTERS,
  type AbacusAboutChapterId,
} from '@/src/lib/abacus-about-chapters';
import { colors, radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

type Props = {
  badge: string;
  portalRole?: AbacusPortalRole;
  onBack?: () => void;
};

const MASTERY = [
  { step: '01', title: 'Visualization', text: 'Move beads in your mind without the frame.' },
  { step: '02', title: 'Instant Arithmetic', text: 'See answers almost instantly.' },
] as const;

function ChapterAccordion({
  chapter,
  title,
  subtitle,
  expanded,
  onToggle,
  children,
}: {
  chapter: string;
  title: string;
  subtitle?: string;
  expanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={({ pressed }) => [sectionStyles.header, pressed && sectionStyles.headerPressed]}
      >
        <View style={sectionStyles.headerRow}>
          <View style={sectionStyles.headerText}>
            <Text style={sectionStyles.chapter}>{chapter}</Text>
            <Text style={sectionStyles.title}>{title}</Text>
            {subtitle ? <Text style={sectionStyles.subtitle}>{subtitle}</Text> : null}
          </View>
          <Ionicons
            name="chevron-down"
            size={20}
            color={colors.textMuted}
            style={[sectionStyles.chevron, expanded && sectionStyles.chevronExpanded]}
          />
        </View>
      </Pressable>
      {expanded ? <View style={styles.sectionBody}>{children}</View> : null}
    </View>
  );
}

const sectionStyles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.surfaceMint,
  },
  headerPressed: { opacity: 0.85 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  headerText: { flex: 1 },
  chevron: { marginTop: 4 },
  chevronExpanded: { transform: [{ rotate: '180deg' }] },
  chapter: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: colors.emeraldDark,
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.navy, marginTop: 4 },
  subtitle: { fontSize: 13, color: colors.textMuted, marginTop: 6, lineHeight: 18 },
});

export function AbacusAboutScreen({ badge, portalRole, onBack }: Props) {
  const { profile } = useAbacusPortal();
  const { colors: appearanceColors } = useAppAppearance();
  const [expandedChapter, setExpandedChapter] = useState<AbacusAboutChapterId | null>(null);
  const [info, setInfo] = useState({
    title: 'Explore the soroban',
    text: 'Tap a marker on the diagram to learn each part.',
  });
  const [activePart, setActivePart] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const imageWidth = Math.min(width - spacing.md * 4, 400);

  const selectPart = (title: string, text: string) => {
    setActivePart(title);
    setInfo({ title, text });
  };

  const toggleChapter = (id: AbacusAboutChapterId) => {
    setExpandedChapter((current) => (current === id ? null : id));
  };

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: appearanceColors.bg }]}
      contentContainerStyle={styles.content}
    >
      {portalRole ? (
        <AbacusPortalHeader
          portalRole={portalRole}
          showModeNav={false}
          title="About Abacus"
          subtitle={profile?.school?.name || 'Study guide'}
          badge={badge}
          onBack={onBack}
        />
      ) : (
        <AbacusPortalHeader
          portalRole="student"
          showModeNav={false}
          title="About Abacus"
          subtitle={profile?.school?.name || 'Study guide'}
          badge={badge}
          onBack={onBack}
        />
      )}

      {/* Hero */}
      <View style={styles.hero}>
        <View style={styles.heroBadge}>
          <Ionicons name="book-outline" size={14} color="#fff" />
          <Text style={styles.heroBadgeText}>Study guide</Text>
        </View>
        <Text style={styles.heroTitle}>Master the Soroban</Text>
        <Text style={styles.heroSub}>
          Learn parts, finger technique, and mental math - all in one place.
        </Text>
        <Text style={styles.heroHint}>Tap a chapter arrow to open its content.</Text>
        <View style={styles.heroTags}>
          {['Parts', 'Technique', 'Mental math'].map((t) => (
            <View key={t} style={styles.heroTag}>
              <Text style={styles.heroTagText}>{t}</Text>
            </View>
          ))}
        </View>
      </View>

      <ChapterAccordion
        chapter={ABACUS_ABOUT_CHAPTERS[0].label}
        title={ABACUS_ABOUT_CHAPTERS[0].title}
        subtitle="Speed, focus, and confidence through structured practice."
        expanded={expandedChapter === 'intro'}
        onToggle={() => toggleChapter('intro')}
      >
          <View style={styles.featureRow}>
            <View style={styles.iconCircle}>
              <Ionicons name="sparkles" size={18} color="#fff" />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>Evolution</Text>
              <Text style={styles.p}>Greek Abax → Japanese Soroban → millions trained in India.</Text>
            </View>
          </View>
          <View style={styles.featureRow}>
            <View style={styles.iconCircle}>
              <Ionicons name="flag" size={18} color="#fff" />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>How it works</Text>
              <Text style={styles.p}>Builds speed and accuracy - mental math without pen or paper.</Text>
            </View>
          </View>

          <Text style={styles.label}>Two stages of mastery</Text>
          {MASTERY.map((m) => (
            <View key={m.step} style={styles.stepCard}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepNum}>{m.step}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.stepTitle}>{m.title}</Text>
                <Text style={styles.p}>{m.text}</Text>
              </View>
            </View>
          ))}

          <View style={styles.callout}>
            <Ionicons name="bulb-outline" size={22} color={colors.emeraldDark} />
            <View style={{ flex: 1 }}>
              <Text style={styles.calloutTitle}>Why not calculators?</Text>
              <Text style={styles.p}>The abacus teaches you how to find the answer - not just read it.</Text>
            </View>
          </View>
      </ChapterAccordion>

      <ChapterAccordion
        chapter={ABACUS_ABOUT_CHAPTERS[1].label}
        title={ABACUS_ABOUT_CHAPTERS[1].title}
        subtitle="Tap a marker on the diagram."
        expanded={expandedChapter === 'parts'}
        onToggle={() => toggleChapter('parts')}
      >
          <View style={[styles.diagramCard, { width: imageWidth }]}>
            <View
              style={{
                position: 'relative',
                width: imageWidth - 24,
                aspectRatio: 882 / 510,
                alignSelf: 'center',
              }}
            >
              <Image
                source={ABACUS_ABOUT_IMAGES.parts}
                style={{ width: '100%', height: '100%' }}
                resizeMode="contain"
              />
              {ABACUS_PART_MARKERS.map((pt) => (
                <Pressable
                  key={pt.title}
                  style={[
                    styles.marker,
                    { top: pt.top, left: pt.left },
                    activePart === pt.title && styles.markerActive,
                  ]}
                  onPress={() => selectPart(pt.title, pt.text)}
                />
              ))}
            </View>
          </View>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>SELECTED PART</Text>
            <Text style={styles.infoTitle}>{info.title}</Text>
            <Text style={styles.infoText}>{info.text}</Text>
          </View>
      </ChapterAccordion>

      <ChapterAccordion
        chapter={ABACUS_ABOUT_CHAPTERS[2].label}
        title="Finger Movements"
        subtitle="Thumb and index only - the pincer grip."
        expanded={expandedChapter === 'fingers'}
        onToggle={() => toggleChapter('fingers')}
      >
          <View style={styles.fingerCardOrange}>
            <View style={styles.fingerHeader}>
              <View style={[styles.fingerIcon, { backgroundColor: colors.emerald }]}>
                <Ionicons name="hand-left" size={20} color="#fff" />
              </View>
              <View>
                <Text style={styles.fingerTitle}>The Thumb</Text>
                <Text style={styles.fingerRole}>The &quot;Adder&quot;</Text>
              </View>
            </View>
            <View style={styles.diagramFrame}>
              <Image source={ABACUS_ABOUT_IMAGES.thumb} style={styles.diagramImage} resizeMode="contain" />
            </View>
            <Text style={styles.diagramCaption}>{ABACUS_THUMB_CAPTION}</Text>
          </View>

          <View style={styles.fingerCardBlue}>
            <View style={styles.fingerHeader}>
              <View style={[styles.fingerIcon, { backgroundColor: colors.navy }]}>
                <Ionicons name="hand-right" size={20} color="#fff" />
              </View>
              <View>
                <Text style={styles.fingerTitle}>The Index Finger</Text>
                <Text style={[styles.fingerRole, { color: colors.navyLight }]}>The &quot;Manager&quot;</Text>
              </View>
            </View>
            {ABACUS_INDEX_FINGER_DIAGRAMS.map((diagram, i) => (
              <View key={diagram.caption} style={styles.diagramCardSmall}>
                <View style={styles.diagramCardHeader}>
                  <Text style={styles.diagramNum}>{i + 1}</Text>
                  <Text style={styles.diagramCaptionBlue}>{diagram.caption}</Text>
                </View>
                <Image source={diagram.source} style={styles.diagramImageSm} resizeMode="contain" />
              </View>
            ))}
          </View>

          <View style={styles.goldenRule}>
            <Text style={styles.goldenTitle}>⚠️ The Golden Rule</Text>
            <Text style={styles.p}>
              Never use middle, ring, or pinky fingers. Tuck them in - often holding a pencil ready to write.
            </Text>
          </View>
      </ChapterAccordion>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 48 },
  hero: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.navy,
    borderWidth: 1,
    borderColor: colors.borderMint,
    overflow: 'hidden',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  heroBadgeText: { color: '#fff', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  heroTitle: { fontSize: 26, fontWeight: '800', color: '#fff', marginTop: spacing.md },
  heroSub: { fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.88)', marginTop: spacing.sm },
  heroHint: { fontSize: 12, color: 'rgba(255,255,255,0.65)', marginTop: spacing.sm },
  heroTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.md },
  heroTag: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  heroTagText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  section: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderMint,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  sectionBody: { padding: spacing.md, gap: spacing.md },
  featureRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.emerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: { flex: 1 },
  featureTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: colors.textMuted,
    textTransform: 'uppercase',
    marginTop: spacing.sm,
  },
  stepCard: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
  },
  stepBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.emeraldDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: { color: '#fff', fontWeight: '800', fontSize: 12 },
  stepTitle: { fontWeight: '700', color: colors.navy, fontSize: 15 },
  p: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: 2 },
  callout: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
  },
  calloutTitle: { fontWeight: '700', color: colors.navy, fontSize: 15 },
  diagramCard: {
    alignSelf: 'center',
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
    position: 'relative',
  },
  marker: {
    position: 'absolute',
    width: 14,
    height: 14,
    marginLeft: -7,
    marginTop: -7,
    borderRadius: 7,
    backgroundColor: colors.emerald,
    borderWidth: 2,
    borderColor: colors.white,
  },
  markerActive: {
    backgroundColor: colors.emeraldDark,
    transform: [{ scale: 1.2 }],
  },
  infoBox: {
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.borderMint,
    backgroundColor: colors.surface,
  },
  infoLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 1.2, color: colors.textMuted },
  infoTitle: { fontSize: 17, fontWeight: '800', color: colors.emeraldDark, marginTop: 4 },
  infoText: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: 6 },
  fingerCardOrange: {
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
  },
  fingerCardBlue: {
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  fingerHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm },
  fingerIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fingerTitle: { fontSize: 17, fontWeight: '800', color: colors.navy },
  fingerRole: { fontSize: 13, fontWeight: '600', color: colors.emeraldDark },
  diagramFrame: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderMint,
    padding: spacing.sm,
  },
  diagramImage: { width: '100%', height: 200 },
  diagramCaption: {
    marginTop: spacing.xs,
    fontSize: 11,
    fontStyle: 'italic',
    textAlign: 'center',
    color: colors.emeraldDark,
  },
  diagramCardSmall: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderMint,
    overflow: 'hidden',
  },
  diagramCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surfaceMint,
  },
  diagramNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.emeraldDark,
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 22,
    overflow: 'hidden',
  },
  diagramCaptionBlue: { flex: 1, fontSize: 10, fontWeight: '600', color: colors.navy, lineHeight: 14 },
  diagramImageSm: { width: '100%', height: 150, marginVertical: spacing.sm },
  goldenRule: {
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.borderMint,
    backgroundColor: colors.surfaceMint,
  },
  goldenTitle: { fontWeight: '800', color: colors.emeraldDark, fontSize: 14 },
});
