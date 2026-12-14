import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatBytes } from '@/src/lib/ott-offline';
import type { OttUsageReport } from '@/src/lib/ott-api';
import { Colors } from '@/constants/Colors';
import { Typography } from '@/constants/Styles';
import {
  STREAMING_BORDER,
  STREAMING_GOLD,
  STREAMING_SURFACE,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

type Props = {
  usage: OttUsageReport | null;
  loading?: boolean;
  perUserGb?: number;
  variant?: 'light' | 'dark';
};

function formatDate(iso: string | null | undefined) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  } catch {
    return '-';
  }
}

export function OttUsageSectionNative({
  usage,
  loading,
  perUserGb,
  variant = 'light',
}: Props) {
  const isDark = variant === 'dark';
  if (loading) {
    return (
      <View style={[styles.box, isDark && styles.boxDark]}>
        <ActivityIndicator color={isDark ? STREAMING_GOLD : Colors.primary} />
        <Text style={[styles.muted, isDark && styles.mutedDark]}>Loading usage…</Text>
      </View>
    );
  }

  if (!usage) {
    return (
      <View style={[styles.box, isDark && styles.boxDark]}>
        <Text style={[styles.muted, isDark && styles.mutedDark]}>Usage data unavailable.</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={[styles.heading, isDark && styles.headingDark]}>Your data usage</Text>
      <Text style={[styles.sub, isDark && styles.subDark]}>
        {`Month ${usage.downloads.monthKey}${
          perUserGb != null && perUserGb > 0 ? ` · ${perUserGb} GB/month limit` : ''
        }`}
      </Text>

      <View style={styles.statRow}>
        <View style={[styles.stat, isDark && styles.statDark]}>
          <Text style={[styles.statLabel, isDark && styles.statLabelDark]}>This month</Text>
          <Text style={[styles.statValue, isDark && styles.statValueDark]}>
            {formatBytes(usage.downloads.monthBytes)}
          </Text>
          <Text style={[styles.statHint, isDark && styles.statHintDark]}>
            {`${usage.downloads.monthCount} download(s)`}
          </Text>
        </View>
        <View style={[styles.stat, isDark && styles.statDark]}>
          <Text style={[styles.statLabel, isDark && styles.statLabelDark]}>All-time DL</Text>
          <Text style={[styles.statValue, isDark && styles.statValueDark]}>
            {formatBytes(usage.downloads.allTimeBytes)}
          </Text>
          <Text style={[styles.statHint, isDark && styles.statHintDark]}>
            {`${usage.downloads.count} video(s)`}
          </Text>
        </View>
        <View style={[styles.stat, styles.statSky, isDark && styles.statDark]}>
          <Text style={[styles.statLabel, isDark && styles.statLabelDark]}>Stream views</Text>
          <Text style={[styles.statValue, isDark && styles.statValueDark]}>{usage.streams.totalViews}</Text>
          <Text style={[styles.statHint, isDark && styles.statHintDark]}>
            {usage.streams.maxViewsPerVideo != null
              ? `Limit ${usage.streams.maxViewsPerVideo}/video`
              : 'Unlimited/video'}
          </Text>
        </View>
      </View>

      {(usage.downloads.items?.length ?? 0) > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Ionicons name="download-outline" size={16} color={isDark ? STREAMING_GOLD : Colors.primary} />
            <Text style={[styles.sectionTitle, isDark && styles.sectionTitleDark]}>Downloads by video</Text>
          </View>
          {(usage.downloads.items ?? []).map((row) => (
            <View key={`dl-${row.contentId}`} style={[styles.row, isDark && styles.rowDark]}>
              <Text style={[styles.rowTitle, isDark && styles.rowTitleDark]} numberOfLines={2}>
                {row.title}
              </Text>
              <Text style={[styles.rowMeta, isDark && styles.rowMetaDark]}>
                {`${formatBytes(row.bytes)} · ${row.monthKey} · ${formatDate(row.downloadedAt)}`}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {(usage.streams.items?.length ?? 0) > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Ionicons name="eye-outline" size={16} color={isDark ? '#7dd3fc' : '#0369a1'} />
            <Text style={[styles.sectionTitle, isDark && styles.sectionTitleDark]}>Streams by video</Text>
          </View>
          {(usage.streams.items ?? []).map((row) => (
            <View key={`st-${row.contentId}`} style={[styles.row, isDark && styles.rowDark]}>
              <Text style={[styles.rowTitle, isDark && styles.rowTitleDark]} numberOfLines={2}>
                {row.title}
              </Text>
              <Text style={[styles.rowMeta, isDark && styles.rowMetaDark]}>
                {`${
                  row.maxViews != null
                    ? `${row.viewsUsed} / ${row.maxViews} views`
                    : `${row.viewsUsed} views (unlimited)`
                }${row.viewsRemaining === 0 ? ' · Limit reached' : ''} · ${formatDate(row.lastViewedAt)}`}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {(usage.downloads.items?.length ?? 0) === 0 && (usage.streams.items?.length ?? 0) === 0 ? (
        <Text style={[styles.muted, isDark && styles.mutedDark]}>No downloads or streams recorded yet.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, paddingBottom: 8 },
  box: { padding: 16, alignItems: 'center', gap: 8 },
  boxDark: { backgroundColor: STREAMING_SURFACE, borderRadius: 12, borderWidth: 1, borderColor: STREAMING_BORDER },
  heading: { fontSize: 16, fontWeight: '800', color: Colors.primary },
  headingDark: { color: '#fff' },
  sub: { ...Typography.meta, color: Colors.muted },
  subDark: { color: STREAMING_TEXT_MUTED },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: {
    flex: 1,
    minWidth: 100,
    backgroundColor: '#f8f6f1',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e0d9ce',
  },
  statDark: {
    backgroundColor: STREAMING_SURFACE,
    borderColor: STREAMING_BORDER,
  },
  statSky: { backgroundColor: '#f0f9ff', borderColor: '#bae6fd' },
  statLabel: { fontSize: 10, fontWeight: '700', color: Colors.muted, textTransform: 'uppercase' },
  statLabelDark: { color: STREAMING_TEXT_MUTED },
  statValue: { fontSize: 15, fontWeight: '800', color: Colors.primary, marginTop: 4 },
  statValueDark: { color: STREAMING_GOLD },
  statHint: { fontSize: 10, color: Colors.muted, marginTop: 2 },
  statHintDark: { color: STREAMING_TEXT_MUTED },
  section: { marginTop: 4, gap: 6 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: Colors.text },
  sectionTitleDark: { color: '#fff' },
  row: {
    backgroundColor: Colors.surface,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rowDark: {
    backgroundColor: STREAMING_SURFACE,
    borderColor: STREAMING_BORDER,
  },
  rowTitle: { fontSize: 13, fontWeight: '600', color: Colors.text },
  rowTitleDark: { color: '#fff' },
  rowMeta: { fontSize: 11, color: Colors.muted, marginTop: 4 },
  rowMetaDark: { color: STREAMING_TEXT_MUTED },
  muted: { fontSize: 13, color: Colors.muted, textAlign: 'center' },
  mutedDark: { color: STREAMING_TEXT_MUTED },
});