import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DsText } from '@/src/design-system';
import { Colors } from '@/constants/Colors';
import { spacing } from '@/src/theme';
import {
  DIFFICULTY_COLORS,
  EXAM_FREQ_COLORS,
  IMPORTANCE_COLORS,
  labelDifficulty,
  labelExamFrequency,
  labelImportance,
  normalizeKeyPoint,
  sortKeyPoints,
  type KeyPoint,
  type KeyPointsContent,
} from '@/src/lib/key-points-types';
import { FilterChipRow, InfoPanel, PreviewHero, type PreviewMeta } from './PreviewShared';

function Badge({ label, colors }: { label: string; colors: { bg: string; text: string; border: string } }) {
  return (
    <View style={[styles.badge, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <DsText variant="caption" style={{ color: colors.text, fontWeight: '800', fontSize: 10 }}>
        {label}
      </DsText>
    </View>
  );
}

function PointCard({ point, index }: { point: KeyPoint; index: number }) {
  const imp = point.importance as keyof typeof IMPORTANCE_COLORS;
  const freq = point.examFrequency as keyof typeof EXAM_FREQ_COLORS;
  const diff = point.difficulty as keyof typeof DIFFICULTY_COLORS;

  return (
    <View style={styles.pointCard}>
      <View style={styles.pointStripe} />
      <View style={styles.pointBody}>
        <View style={styles.pointHeader}>
          <View style={styles.pointNum}>
            <DsText variant="label" style={{ color: '#fff', fontWeight: '800' }}>
              {point.pointNumber ?? index + 1}
            </DsText>
          </View>
          <View style={{ flex: 1 }}>
            <DsText variant="label" style={styles.pointTitle}>
              {point.title}
            </DsText>
            <View style={styles.badgeRow}>
              {point.importance ? <Badge label={labelImportance(point.importance)} colors={IMPORTANCE_COLORS[imp] || IMPORTANCE_COLORS.medium} /> : null}
              {point.examFrequency ? <Badge label={labelExamFrequency(point.examFrequency)} colors={EXAM_FREQ_COLORS[freq] || EXAM_FREQ_COLORS.important} /> : null}
              {point.difficulty ? <Badge label={labelDifficulty(point.difficulty)} colors={DIFFICULTY_COLORS[diff] || DIFFICULTY_COLORS.medium} /> : null}
            </View>
          </View>
          <Ionicons name="star" size={18} color="#fbbf24" />
        </View>
        <DsText variant="body" style={styles.pointDesc}>
          {point.description}
        </DsText>
        {point.rememberTip ? <InfoPanel label="Remember tip" tone="tip">{point.rememberTip}</InfoPanel> : null}
        {point.example ? <InfoPanel label="Example" tone="example">{point.example}</InfoPanel> : null}
        {point.relatedConcept ? (
          <View style={styles.relatedRow}>
            <Ionicons name="link-outline" size={16} color={Colors.textSecondary} />
            <DsText variant="body" style={styles.relatedText}>
              <DsText variant="body" style={{ fontWeight: '700' }}>Related: </DsText>
              {point.relatedConcept}
            </DsText>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function KeyPointsExtractorPreview({
  content,
  meta,
}: {
  content: KeyPointsContent;
  meta?: PreviewMeta;
}) {
  const [filter, setFilter] = useState('all');
  const points = useMemo(
    () => sortKeyPoints((content.points || []).map((p, i) => normalizeKeyPoint(p, i))),
    [content.points],
  );

  const stats = useMemo(() => {
    const byImp = { high: 0, medium: 0, low: 0 };
    const byFreq = { frequently_asked: 0, important: 0, revision: 0 };
    for (const p of points) {
      if (p.importance && p.importance in byImp) byImp[p.importance as keyof typeof byImp] += 1;
      if (p.examFrequency && p.examFrequency in byFreq) byFreq[p.examFrequency as keyof typeof byFreq] += 1;
    }
    return { byImp, byFreq, total: points.length };
  }, [points]);

  const filtered =
    filter === 'all'
      ? points
      : filter.startsWith('imp:')
        ? points.filter((p) => p.importance === filter.replace('imp:', ''))
        : filter.startsWith('freq:')
          ? points.filter((p) => p.examFrequency === filter.replace('freq:', ''))
          : points;

  const chips = [
    { id: 'all', label: 'All', count: stats.total },
    ...(['high', 'medium', 'low'] as const)
      .filter((imp) => stats.byImp[imp] > 0)
      .map((imp) => ({ id: `imp:${imp}`, label: labelImportance(imp), count: stats.byImp[imp] })),
    ...(['frequently_asked', 'important', 'revision'] as const)
      .filter((freq) => stats.byFreq[freq] > 0)
      .map((freq) => ({ id: `freq:${freq}`, label: labelExamFrequency(freq), count: stats.byFreq[freq] })),
  ];

  return (
    <View>
      <PreviewHero
        eyebrow="Key Points Extractor"
        title={content.title}
        meta={meta}
        gradient={['#0d9488', '#059669', '#0891b2']}
        stats={[
          { label: 'Key points', value: stats.total },
          { label: 'High priority', value: stats.byImp.high },
          { label: 'Frequently asked', value: stats.byFreq.frequently_asked },
          { label: 'Revision', value: stats.byFreq.revision },
        ]}
      />
      <FilterChipRow chips={chips} active={filter} onSelect={setFilter} />
      {filtered.map((p, i) => (
        <PointCard key={`${p.pointNumber}-${i}`} point={p} index={i} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pointCard: {
    borderRadius: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    marginBottom: spacing['3'],
  },
  pointStripe: { height: 4, backgroundColor: '#14b8a6' },
  pointBody: { padding: spacing['4'] },
  pointHeader: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  pointNum: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#0d9488',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointTitle: { fontWeight: '800', fontSize: 17 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  badge: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3 },
  pointDesc: { marginTop: 12, lineHeight: 22, color: Colors.text },
  relatedRow: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'flex-start' },
  relatedText: { flex: 1, lineHeight: 22, color: Colors.text },
});
