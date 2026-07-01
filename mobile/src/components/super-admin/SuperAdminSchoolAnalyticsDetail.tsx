import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { SaButton } from '@/src/components/super-admin/form-ui';
import { SaStatCard } from '@/src/components/super-admin/premium-ui';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { DsText, useTheme } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { Colors } from '@/constants/Colors';
import {
  buildSchoolDetailReportCsv,
  slugifyReportName,
} from '@/src/lib/super-admin/analytics-report-csv';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';
import {
  fetchSchoolOttUsageDetail,
  formatDataSize,
  formatMonthKey,
  resetSchoolOttQuota,
  type SchoolOttUsageDetail,
  type SchoolOttVideoDownload,
  type SchoolOttVideoStream,
} from '@/src/lib/super-admin/school-ott-analytics';

type Props = {
  schoolId: string;
  initialSchoolName?: string;
};

function formatWhen(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatWatch(minutes: number): string {
  const m = Number(minutes) || 0;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

function VideoListSection({
  title,
  subtitle,
  icon,
  emptyLabel,
  count,
  children,
}: {
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  emptyLabel: string;
  count: number;
  children: React.ReactNode;
}) {
  const { theme } = useTheme();

  return (
    <View style={styles.section}>
      <View style={styles.sectionTitleRow}>
        <View style={styles.sectionIcon}>
          <Ionicons name={icon} size={18} color={Colors.primary} />
        </View>
        <View style={styles.sectionTitleText}>
          <DsText variant="label" style={styles.sectionTitle}>
            {title}
          </DsText>
          <DsText variant="caption" color="muted">
            {subtitle}
          </DsText>
        </View>
      </View>
      {count > 0 ? (
        children
      ) : (
        <View style={[styles.emptySection, { borderColor: theme.colors.border }]}>
          <DsText variant="body" color="muted">
            {emptyLabel}
          </DsText>
        </View>
      )}
    </View>
  );
}

function DownloadVideoRow({ row }: { row: SchoolOttVideoDownload }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.videoRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
      <View style={styles.videoIcon}>
        <Ionicons name="cloud-download-outline" size={18} color={Colors.primary} />
      </View>
      <View style={styles.videoBody}>
        <DsText variant="label" numberOfLines={2} style={styles.videoTitle}>
          {row.title}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          {formatDataSize(row.monthBytes)} this month · {row.monthDownloadCount} download
          {row.monthDownloadCount === 1 ? '' : 's'}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          All-time: {formatDataSize(row.totalBytes)} · {row.downloadCount} download
          {row.downloadCount === 1 ? '' : 's'}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          Last: {formatWhen(row.lastDownloadedAt)}
        </DsText>
      </View>
    </View>
  );
}

function StreamVideoRow({ row }: { row: SchoolOttVideoStream }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.videoRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
      <View style={[styles.videoIcon, styles.videoIconStream]}>
        <Ionicons name="play-circle-outline" size={18} color="#0369a1" />
      </View>
      <View style={styles.videoBody}>
        <DsText variant="label" numberOfLines={2} style={styles.videoTitle}>
          {row.title}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          {row.streamViews.toLocaleString()} stream view{row.streamViews === 1 ? '' : 's'}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          Last streamed: {formatWhen(row.lastStreamedAt)}
        </DsText>
      </View>
    </View>
  );
}

export function SuperAdminSchoolAnalyticsDetail({ schoolId, initialSchoolName }: Props) {
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [detail, setDetail] = useState<SchoolOttUsageDetail | null>(null);

  const load = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      setDetail(await fetchSchoolOttUsageDetail(schoolId));
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleResetQuota = () => {
    const name = detail?.schoolName || initialSchoolName || 'this school';
    const month = formatMonthKey(detail?.monthKey || '');
    Alert.alert(
      'Reset download quota?',
      `Clear counted OTT downloads for ${name} for ${month}? This removes download records for the current month only.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset quota',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setResetting(true);
              const res = await resetSchoolOttQuota(schoolId);
              setResetting(false);
              if (res.ok) {
                Alert.alert('Quota reset', res.message || 'Download quota reset for this month.');
                void load();
              } else {
                Alert.alert('Reset failed', res.message || 'Could not reset quota.');
              }
            })();
          },
        },
      ],
    );
  };

  const handleDownloadReport = async () => {
    if (!detail) return;
    setDownloading(true);
    try {
      const csv = buildSchoolDetailReportCsv(detail);
      const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.csv`;
      await saveCsvToDevice(filename, csv, `Save ${detail.schoolName} report`);
    } catch (err) {
      Alert.alert(
        'Download failed',
        err instanceof Error ? err.message : 'Could not save the report.',
      );
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return <LoadingView label="Loading school analytics…" variant="light" />;
  }

  if (!detail) {
    return (
      <SuperAdminPageShell title="School analytics" showBack subtitle="Could not load school data.">
        <View style={styles.emptyWrap}>
          <DsText variant="body" color="muted">
            School usage details are unavailable right now.
          </DsText>
        </View>
      </SuperAdminPageShell>
    );
  }

  const { summary } = detail;

  return (
    <SuperAdminPageShell
      title={detail.schoolName || initialSchoolName || 'School'}
      subtitle={`OTT usage · ${formatMonthKey(detail.monthKey)}`}
      badge="School analytics"
      showBack
    >
      <View style={styles.topBar}>
        <View style={styles.monthPill}>
          <Ionicons name="calendar-outline" size={14} color={Colors.primary} />
          <DsText variant="caption" color="primary" style={styles.monthPillText}>
            {formatMonthKey(detail.monthKey)} quota period
          </DsText>
        </View>
        <View style={styles.topActions}>
          <SaButton
            label="Download report"
            onPress={() => void handleDownloadReport()}
            variant="outline"
            loading={downloading}
            disabled={downloading || resetting}
          />
          <SaButton
            label="Reset quota"
            onPress={handleResetQuota}
            variant="danger"
            loading={resetting}
            disabled={resetting || downloading}
          />
        </View>
      </View>
      <DsText variant="caption" color="muted" style={styles.resetHint}>
        Clears counted downloads for {formatMonthKey(detail.monthKey)} only — streams are not affected.
      </DsText>

      <View style={styles.statsGrid}>
        <SaStatCard
          label="Downloaded this month"
          value={formatDataSize(summary.monthBytes)}
          hint={`${summary.monthDownloads} files · ${summary.uniqueDownloadedVideos} videos`}
          icon="cloud-download-outline"
          accent="navy"
          valueSingleLine
        />
        <SaStatCard
          label="Stream views"
          value={summary.totalStreams.toLocaleString()}
          hint={`${summary.uniqueStreamedVideos} unique videos`}
          icon="play-circle-outline"
          accent="sky"
          valueSingleLine
        />
        <SaStatCard
          label="All-time downloads"
          value={formatDataSize(summary.totalBytes)}
          hint={`${summary.totalDownloads} files total`}
          icon="archive-outline"
          accent="gold"
          valueSingleLine
        />
        <SaStatCard
          label="Watch time"
          value={formatWatch(summary.watchMinutes)}
          hint="Combined streaming"
          icon="time-outline"
          accent="emerald"
          valueSingleLine
        />
      </View>

      <VideoListSection
        title="Downloaded videos"
        subtitle={`${detail.downloadedVideos.length} video${detail.downloadedVideos.length === 1 ? '' : 's'} saved offline`}
        icon="cloud-download-outline"
        emptyLabel="No videos downloaded yet."
        count={detail.downloadedVideos.length}
      >
        {detail.downloadedVideos.map((row) => (
          <DownloadVideoRow key={row.contentId} row={row} />
        ))}
      </VideoListSection>

      <VideoListSection
        title="Streamed videos"
        subtitle={`${detail.streamedVideos.length} video${detail.streamedVideos.length === 1 ? '' : 's'} watched online`}
        icon="play-circle-outline"
        emptyLabel="No videos streamed yet."
        count={detail.streamedVideos.length}
      >
        {detail.streamedVideos.map((row) => (
          <StreamVideoRow key={row.contentId} row={row} />
        ))}
      </VideoListSection>
    </SuperAdminPageShell>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'column',
    gap: 10,
    marginHorizontal: layout.screenPadding,
    marginBottom: spacing['2'],
  },
  topActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  monthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(26, 53, 87, 0.08)',
  },
  monthPillText: { fontWeight: '700' },
  resetHint: {
    lineHeight: 17,
    marginHorizontal: layout.screenPadding,
    marginBottom: spacing['3'],
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: layout.screenPadding - 4,
    gap: 10,
    marginBottom: spacing['2'],
  },
  section: {
    marginTop: spacing['5'],
    paddingHorizontal: layout.screenPadding,
    gap: 10,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 4,
  },
  sectionIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(26, 53, 87, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionIconStream: {
    backgroundColor: 'rgba(14, 165, 233, 0.12)',
  },
  sectionTitleText: { flex: 1, gap: 2 },
  sectionTitle: { fontWeight: '800', fontSize: 17 },
  videoRow: {
    flexDirection: 'row',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
  },
  videoIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(26, 53, 87, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoBody: { flex: 1, gap: 4 },
  videoTitle: { fontWeight: '700', lineHeight: 22, fontSize: 16 },
  videoMeta: { fontSize: 14, lineHeight: 19 },
  emptySection: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
  },
  emptyWrap: {
    paddingHorizontal: layout.screenPadding,
    paddingVertical: spacing['8'],
    alignItems: 'center',
  },
});
