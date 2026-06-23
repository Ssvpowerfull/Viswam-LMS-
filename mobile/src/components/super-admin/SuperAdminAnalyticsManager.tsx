import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { LoadingView } from '@/src/components/LoadingView';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { SaStatCard } from '@/src/components/super-admin/premium-ui';
import { DsText, useTheme } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { Colors } from '@/constants/Colors';
import {
  fetchSchoolsOttUsageAnalytics,
  formatDataSize,
  formatMonthKey,
  type SchoolOttUsageRow,
  type SchoolsOttUsageAnalytics,
} from '@/src/lib/super-admin/school-ott-analytics';

function formatWatch(minutes: number): string {
  const m = Number(minutes) || 0;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

function SchoolUsageCard({
  row,
  rank,
  maxMonthBytes,
  onPress,
}: {
  row: SchoolOttUsageRow;
  rank: number;
  maxMonthBytes: number;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const share = maxMonthBytes > 0 ? Math.min(1, row.monthBytes / maxMonthBytes) : 0;
  const hasActivity = row.monthBytes > 0 || row.totalStreams > 0 || row.totalDownloads > 0;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.schoolCard,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          opacity: pressed ? 0.92 : 1,
        },
      ]}
    >
      <View style={styles.schoolHeader}>
        <View style={styles.rankBadge}>
          <DsText variant="caption" style={styles.rankText}>
            #{rank}
          </DsText>
        </View>
        <View style={styles.schoolTitleBlock}>
          <DsText variant="label" numberOfLines={2} style={styles.schoolName}>
            {row.schoolName}
          </DsText>
          <DsText variant="caption" color="muted">
            {hasActivity ? 'Active this month' : 'No activity this month'}
          </DsText>
        </View>
      </View>

      <View style={styles.usageBarTrack}>
        <LinearGradient
          colors={[Colors.primary, '#254A73']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.usageBarFill, { width: `${Math.max(share * 100, share > 0 ? 4 : 0)}%` }]}
        />
      </View>

      <View style={styles.metricRow}>
        <View style={styles.metricCell}>
          <DsText variant="caption" color="muted">
            Downloaded
          </DsText>
          <DsText variant="label" style={styles.metricValue}>
            {formatDataSize(row.monthBytes)}
          </DsText>
          <DsText variant="caption" color="muted">
            {row.monthDownloads} this month
          </DsText>
        </View>
        <View style={[styles.metricDivider, { backgroundColor: theme.colors.border }]} />
        <View style={styles.metricCell}>
          <DsText variant="caption" color="muted">
            Streamed
          </DsText>
          <DsText variant="label" style={styles.metricValue}>
            {row.totalStreams.toLocaleString()}
          </DsText>
          <DsText variant="caption" color="muted">
            total views
          </DsText>
        </View>
        <View style={[styles.metricDivider, { backgroundColor: theme.colors.border }]} />
        <View style={styles.metricCell}>
          <DsText variant="caption" color="muted">
            Watch time
          </DsText>
          <DsText variant="label" style={styles.metricValue}>
            {formatWatch(row.watchMinutes)}
          </DsText>
          <DsText variant="caption" color="muted">
            all time
          </DsText>
        </View>
      </View>

      <View style={[styles.footerRow, { borderTopColor: theme.colors.border }]}>
        <Ionicons name="cloud-download-outline" size={14} color={theme.colors.textMuted} />
        <DsText variant="caption" color="muted" style={styles.footerText}>
          All-time downloads: {formatDataSize(row.totalBytes)} · {row.totalDownloads} files
        </DsText>
        <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
      </View>
    </Pressable>
  );
}

export function SuperAdminAnalyticsManager() {
  const router = useRouter();
  const { theme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SchoolsOttUsageAnalytics | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fetchSchoolsOttUsageAnalytics());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredSchools = useMemo(() => {
    const rows = data?.schools ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((s) => s.schoolName.toLowerCase().includes(q));
  }, [data?.schools, query]);

  const maxMonthBytes = useMemo(() => {
    return Math.max(...(data?.schools.map((s) => s.monthBytes) ?? [0]), 0);
  }, [data?.schools]);

  if (loading) {
    return <LoadingView label="Loading analytics…" variant="light" />;
  }

  const platform = data?.platform;

  return (
    <SuperAdminPageShell
      title="Analytics"
      subtitle="Per-school OTT data — downloads, streams & watch time"
      badge="Super Admin"
      showBack
    >
      {platform ? (
        <>
          <View style={styles.monthPill}>
            <Ionicons name="calendar-outline" size={14} color={Colors.primary} />
            <DsText variant="caption" color="primary" style={styles.monthPillText}>
              {formatMonthKey(data?.monthKey || '')} · download quota period
            </DsText>
          </View>

          <View style={styles.statsGrid}>
            <SaStatCard
              label="Downloaded this month"
              value={`${platform.monthGB} GB`}
              hint={`${platform.monthDownloads} files across all schools`}
              icon="cloud-download-outline"
              accent="navy"
              valueSingleLine
            />
            <SaStatCard
              label="Total streams"
              value={platform.totalStreams.toLocaleString()}
              hint="Stream views platform-wide"
              icon="play-circle-outline"
              accent="sky"
              valueSingleLine
            />
            <SaStatCard
              label="All-time downloads"
              value={`${platform.totalGB} GB`}
              hint={`${platform.totalDownloads} files saved offline`}
              icon="archive-outline"
              accent="gold"
              valueSingleLine
            />
            <SaStatCard
              label="Watch time"
              value={formatWatch(platform.totalWatchMinutes)}
              hint="Combined streaming minutes"
              icon="time-outline"
              accent="emerald"
              valueSingleLine
            />
          </View>
        </>
      ) : null}

      <View style={styles.sectionHeader}>
        <DsText variant="h3">School breakdown</DsText>
        <DsText variant="caption" color="muted">
          {filteredSchools.length} school{filteredSchools.length === 1 ? '' : 's'}
        </DsText>
      </View>

      <TextInput
        style={[
          styles.search,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            color: theme.colors.text,
          },
        ]}
        value={query}
        onChangeText={setQuery}
        placeholder="Search schools"
        placeholderTextColor={theme.colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
      />

      {!data ? (
        <View style={styles.emptyWrap}>
          <Ionicons name="analytics-outline" size={40} color={theme.colors.textMuted} />
          <DsText variant="body" color="muted" style={styles.emptyText}>
            Could not load analytics. Try again later.
          </DsText>
        </View>
      ) : filteredSchools.length === 0 ? (
        <View style={styles.emptyWrap}>
          <DsText variant="body" color="muted">
            {query ? 'No schools match your search.' : 'No schools registered yet.'}
          </DsText>
        </View>
      ) : (
        filteredSchools.map((row, index) => (
          <SchoolUsageCard
            key={row.schoolId}
            row={row}
            rank={index + 1}
            maxMonthBytes={maxMonthBytes}
            onPress={() =>
              router.push({
                pathname: '/super-admin/analytics/[schoolId]',
                params: { schoolId: row.schoolId, schoolName: row.schoolName },
              })
            }
          />
        ))
      )}
    </SuperAdminPageShell>
  );
}

const styles = StyleSheet.create({
  monthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginHorizontal: layout.screenPadding,
    marginBottom: spacing['3'],
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(26, 53, 87, 0.08)',
  },
  monthPillText: { fontWeight: '700' },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: layout.screenPadding - 4,
    gap: 10,
    marginBottom: spacing['2'],
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding,
    marginTop: spacing['5'],
    marginBottom: spacing['3'],
  },
  search: {
    marginHorizontal: layout.screenPadding,
    marginBottom: spacing['4'],
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  schoolCard: {
    marginHorizontal: layout.screenPadding,
    marginBottom: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  schoolHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 14,
  },
  rankBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(26, 53, 87, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { fontWeight: '800', color: Colors.primary },
  schoolTitleBlock: { flex: 1, gap: 2 },
  schoolName: { fontWeight: '800', lineHeight: 20 },
  usageBarTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(26, 53, 87, 0.08)',
    overflow: 'hidden',
    marginBottom: 14,
  },
  usageBarFill: {
    height: '100%',
    borderRadius: 999,
    minWidth: 0,
  },
  metricRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  metricCell: { flex: 1, gap: 2 },
  metricDivider: { width: 1, alignSelf: 'stretch', marginHorizontal: 8 },
  metricValue: { fontWeight: '800', fontSize: 15 },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  footerText: { flex: 1 },
  emptyWrap: {
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
    paddingVertical: spacing['8'],
    gap: 10,
  },
  emptyText: { textAlign: 'center', lineHeight: 22 },
});
