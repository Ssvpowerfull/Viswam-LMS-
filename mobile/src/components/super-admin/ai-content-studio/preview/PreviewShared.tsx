import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { DsText } from '@/src/design-system';
import { Colors } from '@/constants/Colors';
import { spacing } from '@/src/theme';

export type PreviewMeta = {
  classNumber?: string;
  subject?: string;
  topic?: string;
  subtopic?: string;
};

export type HeroStat = { label: string; value: number | string };

type PreviewHeroProps = {
  eyebrow: string;
  title?: string;
  meta?: PreviewMeta;
  gradient: [string, string, ...string[]];
  stats?: HeroStat[];
  progress?: { filled: number; total: number; label: string };
};

export function PreviewHero({ eyebrow, title, meta, gradient, stats, progress }: PreviewHeroProps) {
  return (
    <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
      <DsText variant="caption" style={styles.heroEyebrow}>
        {eyebrow}
      </DsText>
      {title ? (
        <DsText variant="h2" style={styles.heroTitle}>
          {title}
        </DsText>
      ) : null}
      <MetaChips meta={meta} light />
      {stats && stats.length > 0 ? (
        <View style={styles.statsRow}>
          {stats.map((s) => (
            <View key={s.label} style={styles.statTile}>
              <DsText variant="caption" style={styles.statLabel}>
                {s.label}
              </DsText>
              <DsText variant="h3" style={styles.statValue}>
                {s.value}
              </DsText>
            </View>
          ))}
        </View>
      ) : null}
      {progress ? (
        <View style={styles.progressWrap}>
          <View style={styles.progressHeader}>
            <DsText variant="caption" style={styles.progressLabel}>
              {progress.label}
            </DsText>
            <DsText variant="caption" style={styles.progressLabel}>
              {progress.filled} / {progress.total}
            </DsText>
          </View>
          <View style={styles.progressBar}>
            {Array.from({ length: progress.total }).map((_, i) => (
              <View
                key={i}
                style={[styles.progressSeg, i < progress.filled ? styles.progressSegFilled : styles.progressSegEmpty]}
              />
            ))}
          </View>
        </View>
      ) : null}
    </LinearGradient>
  );
}

export function MetaChips({ meta, light }: { meta?: PreviewMeta; light?: boolean }) {
  if (!meta) return null;
  const chips = [
    meta.classNumber ? `Class ${meta.classNumber}` : '',
    meta.subject || '',
    meta.topic || '',
    meta.subtopic || '',
  ].filter(Boolean);
  if (!chips.length) return null;
  return (
    <View style={styles.chipRow}>
      {chips.map((c) => (
        <View key={c} style={[styles.chip, light && styles.chipLight]}>
          <DsText variant="caption" style={[styles.chipText, light && styles.chipTextLight]}>
            {c}
          </DsText>
        </View>
      ))}
    </View>
  );
}

export type FilterChip = { id: string; label: string; count?: number };

export function FilterChipRow({
  chips,
  active,
  onSelect,
}: {
  chips: FilterChip[];
  active: string;
  onSelect: (id: string) => void;
}) {
  return (
    <View style={styles.filterRow}>
      {chips.map((chip) => {
        const selected = active === chip.id;
        return (
          <Pressable
            key={chip.id}
            onPress={() => onSelect(chip.id)}
            style={[styles.filterChip, selected && styles.filterChipActive]}
          >
            <DsText variant="caption" style={[styles.filterChipText, selected && styles.filterChipTextActive]}>
              {chip.label}
              {chip.count != null ? ` (${chip.count})` : ''}
            </DsText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionStripeCard({
  step,
  stepLabel,
  heading,
  body,
  accent,
  icon,
  extraBadge,
}: {
  step?: number;
  stepLabel?: string;
  heading: string;
  body?: string;
  accent: string;
  icon?: keyof typeof Ionicons.glyphMap;
  extraBadge?: string;
}) {
  return (
    <View style={styles.sectionCard}>
      <View style={[styles.sectionStripe, { backgroundColor: accent }]} />
      <View style={styles.sectionBody}>
        <View style={styles.sectionHeader}>
          {icon ? (
            <View style={[styles.sectionIcon, { backgroundColor: `${accent}22` }]}>
              <Ionicons name={icon} size={20} color={accent} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <View style={styles.badgeRow}>
              {step != null ? (
                <View style={[styles.stepBadge, { backgroundColor: `${accent}18` }]}>
                  <DsText variant="caption" style={{ color: accent, fontWeight: '800', fontSize: 10 }}>
                    {stepLabel || `Step ${step}`}
                  </DsText>
                </View>
              ) : null}
              {extraBadge ? (
                <View style={styles.extraBadge}>
                  <DsText variant="caption" style={{ color: '#fff', fontWeight: '800', fontSize: 10 }}>
                    {extraBadge}
                  </DsText>
                </View>
              ) : null}
            </View>
            <DsText variant="label" style={styles.sectionHeading}>
              {heading}
            </DsText>
          </View>
        </View>
        {body ? <BodyText text={body} /> : null}
      </View>
    </View>
  );
}

export function BodyText({ text }: { text: string }) {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const isBulletList = lines.length > 1 && lines.every((l) => /^[-•*]\s/.test(l) || /^\d+[.)]\s/.test(l));

  if (isBulletList) {
    return (
      <View style={styles.bulletList}>
        {lines.map((line, i) => (
          <View key={i} style={styles.bulletRow}>
            <DsText variant="body" style={styles.bulletDot}>
              •
            </DsText>
            <DsText variant="body" style={styles.bulletText}>
              {line.replace(/^[-•*]\s*/, '').replace(/^\d+[.)]\s*/, '')}
            </DsText>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.paragraphs}>
      {lines.map((line, i) => (
        <DsText key={i} variant="body" style={styles.paragraph}>
          {line}
        </DsText>
      ))}
    </View>
  );
}

export function InfoPanel({
  label,
  children,
  tone = 'default',
}: {
  label: string;
  children: ReactNode;
  tone?: 'default' | 'tip' | 'example' | 'answer' | 'warning';
}) {
  const toneStyle = toneStyles[tone];
  return (
    <View style={[styles.infoPanel, { backgroundColor: toneStyle.bg, borderColor: toneStyle.border }]}>
      <DsText variant="caption" style={{ color: toneStyle.label, fontWeight: '800', marginBottom: 4 }}>
        {label}
      </DsText>
      {typeof children === 'string' ? (
        <DsText variant="body" style={{ color: toneStyle.text, lineHeight: 22 }}>
          {children}
        </DsText>
      ) : (
        children
      )}
    </View>
  );
}

const toneStyles = {
  default: { bg: '#f8fafc', border: '#e2e8f0', label: '#475569', text: '#0f172a' },
  tip: { bg: '#fdf4ff', border: '#f5d0fe', label: '#a21caf', text: '#701a75' },
  example: { bg: '#ecfdf5', border: '#a7f3d0', label: '#047857', text: '#064e3b' },
  answer: { bg: '#eff6ff', border: '#bfdbfe', label: '#1d4ed8', text: '#1e3a8a' },
  warning: { bg: '#fff7ed', border: '#fed7aa', label: '#c2410c', text: '#7c2d12' },
};

const styles = StyleSheet.create({
  hero: {
    borderRadius: 20,
    padding: spacing['5'],
    marginBottom: spacing['4'],
  },
  heroEyebrow: {
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    fontSize: 11,
  },
  heroTitle: { color: '#fff', marginTop: 8, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: Colors.surfaceSubtle,
  },
  chipLight: { backgroundColor: 'rgba(255,255,255,0.18)' },
  chipText: { color: Colors.textSecondary, fontWeight: '600' },
  chipTextLight: { color: '#fff' },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  statTile: {
    flexGrow: 1,
    minWidth: '45%',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(0,0,0,0.12)',
    padding: 10,
  },
  statLabel: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', textTransform: 'uppercase', fontSize: 10 },
  statValue: { color: '#fff', fontWeight: '800', marginTop: 2 },
  progressWrap: { marginTop: 16 },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  progressLabel: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', textTransform: 'uppercase', fontSize: 10 },
  progressBar: { flexDirection: 'row', gap: 3 },
  progressSeg: { flex: 1, height: 5, borderRadius: 999 },
  progressSegFilled: { backgroundColor: 'rgba(255,255,255,0.9)' },
  progressSegEmpty: { backgroundColor: 'rgba(255,255,255,0.2)' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing['4'] },
  filterChip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  filterChipText: { color: Colors.textSecondary, fontWeight: '700' },
  filterChipTextActive: { color: '#fff' },
  sectionCard: {
    borderRadius: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    marginBottom: spacing['3'],
  },
  sectionStripe: { height: 4, width: '100%' },
  sectionBody: { padding: spacing['4'] },
  sectionHeader: { flexDirection: 'row', gap: 12 },
  sectionIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  stepBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  extraBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: '#1e293b' },
  sectionHeading: { fontWeight: '800', fontSize: 17 },
  bulletList: { marginTop: 10, gap: 8 },
  bulletRow: { flexDirection: 'row', gap: 8 },
  bulletDot: { color: Colors.primary, fontWeight: '800', lineHeight: 22 },
  bulletText: { flex: 1, lineHeight: 22, color: Colors.text },
  paragraphs: { marginTop: 10, gap: 8 },
  paragraph: { lineHeight: 22, color: Colors.text },
  infoPanel: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginTop: 10,
  },
});
