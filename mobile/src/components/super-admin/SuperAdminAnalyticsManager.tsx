import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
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
  buildSchoolDetailReportPdfHtml,
  buildSchoolsBreakdownPdfHtml,
} from '@/src/lib/super-admin/analytics-report-pdf';
import { slugifyReportName } from '@/src/lib/super-admin/analytics-report-csv';
import { savePdfToDevice } from '@/src/lib/save-pdf-download';
import {
  buildSchoolDetailReportWorkbook,
  buildSchoolsBreakdownWorkbook,
  workbookToBase64,
} from '@/src/lib/super-admin/analytics-report-xlsx';
import { saveXlsxToDevice } from '@/src/lib/save-xlsx-download';
import {
  fetchSchoolOttUsageDetail,
  fetchSchoolOttWatchLog,
  fetchSchoolsOttUsageAnalytics,
  formatDataSize,
  formatMonthKey,
  formatQuotaUsage,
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
  onDownload,
  downloading,
  onDownloadXlsx,
  downloadingXlsx,
}: {
  row: SchoolOttUsageRow;
  rank: number;
  maxMonthBytes: number;
  onPress: () => void;
  onDownload: () => void;
  downloading?: boolean;
  onDownloadXlsx: () => void;
  downloadingXlsx?: boolean;
}) {
  const { theme } = useTheme();
  const share = maxMonthBytes > 0 ? Math.min(1, row.monthBytes / maxMonthBytes) : 0;
  const hasActivity = row.monthBytes > 0 || row.totalStreams > 0 || row.totalDownloads > 0;
  const quotaHint =
    row.downloadQuotaGB && row.downloadQuotaGB > 0
      ? formatQuotaUsage(row.monthBytes, row.downloadQuotaGB, {
          mode: 'schoolTotal',
          peakPercent: row.quotaUsedPercent,
        }).label
      : null;

  return (
    <View
      style={[
        styles.schoolCard,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
        },
      ]}
    >
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [{ opacity: pressed ? 0.92 : 1 }]}
      >
        <View style={styles.schoolHeader}>
          <View style={styles.rankBadge}>
            <DsText variant="caption" style={styles.rankText}>
              #{rank}
            </DsText>
          </View>
          <View style={styles.schoolTitleBlock}>
            <DsText variant="body" numberOfLines={2} style={styles.schoolName}>
              {row.schoolName}
            </DsText>
            <DsText variant="body" color="muted" style={styles.schoolStatus}>
              {hasActivity ? 'Active this month' : 'No activity this month'}
            </DsText>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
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
            <DsText variant="body" color="muted" style={styles.metricLabel}>
              Downloaded
            </DsText>
            <DsText variant="h3" style={styles.metricValue}>
              {formatDataSize(row.monthBytes)}
            </DsText>
            <DsText variant="body" color="muted" style={styles.metricSub}>
              {row.monthDownloads} this month
              {quotaHint ? ` · ${quotaHint}` : ''}
            </DsText>
          </View>
          <View style={[styles.metricDivider, { backgroundColor: theme.colors.border }]} />
          <View style={styles.metricCell}>
            <DsText variant="body" color="muted" style={styles.metricLabel}>
              Streamed
            </DsText>
            <DsText variant="h3" style={styles.metricValue}>
              {(row.videosStreamed ?? row.totalStreams).toLocaleString()}{row.streamHistoryIncomplete ? "+" : ""}
            </DsText>
            <DsText variant="body" color="muted" style={styles.metricSub}>
              videos / views
            </DsText>
          </View>
          <View style={[styles.metricDivider, { backgroundColor: theme.colors.border }]} />
          <View style={styles.metricCell}>
            <DsText variant="body" color="muted" style={styles.metricLabel}>
              MAU / WAU / DAU
            </DsText>
            <DsText variant="h3" style={styles.metricValue}>
              {row.mau ?? 0} / {row.wau ?? 0} / {row.dau ?? 0}
            </DsText>
            <DsText variant="body" color="muted" style={styles.metricSub}>
              {row.daysActiveOver10Min ?? 0} active days
            </DsText>
          </View>
        </View>
      </Pressable>

      <View style={[styles.footerRow, { borderTopColor: theme.colors.border }]}>
        <Ionicons name="cloud-download-outline" size={14} color={theme.colors.textMuted} />
        <DsText variant="body" color="muted" style={styles.footerText}>
          All-time downloads: {formatDataSize(row.totalBytes)} · {row.totalDownloads} files
        </DsText>
        <Pressable
          onPress={onDownload}
          disabled={downloading}
          hitSlop={8}
          style={styles.downloadBtn}
          accessibilityRole="button"
          accessibilityLabel={`Download PDF report for ${row.schoolName}`}
        >
          {downloading ? (
            <ActivityIndicator size="small" color={Colors.primary} />
          ) : (
            <Ionicons name="download-outline" size={18} color={Colors.primary} />
          )}
        </Pressable>
        <Pressable
          onPress={onDownloadXlsx}
          disabled={downloadingXlsx}
          hitSlop={8}
          style={styles.downloadBtn}
          accessibilityRole="button"
          accessibilityLabel={`Download Excel report for ${row.schoolName}`}
        >
          {downloadingXlsx ? (
            <ActivityIndicator size="small" color={Colors.primary} />
          ) : (
            <Ionicons name="grid-outline" size={18} color={Colors.primary} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

export function SuperAdminAnalyticsManager() {
  const router = useRouter();
  const { theme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SchoolsOttUsageAnalytics | null>(null);
  const [query, setQuery] = useState('');
  const [downloadingSchoolId, setDownloadingSchoolId] = useState<string | null>(null);
  const [downloadingSchoolIdXlsx, setDownloadingSchoolIdXlsx] = useState<string | null>(null);
  const [exportingAll, setExportingAll] = useState(false);
  const [exportingAllXlsx, setExportingAllXlsx] = useState(false);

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

  const downloadSchoolReport = async (row: SchoolOttUsageRow) => {
    setDownloadingSchoolId(row.schoolId);
    try {
      const [detail, watchLog] = await Promise.all([
        fetchSchoolOttUsageDetail(row.schoolId),
        fetchSchoolOttWatchLog(row.schoolId),
      ]);
      if (!detail) {
        Alert.alert('Download failed', 'Could not load school report data.');
        return;
      }
      const html = buildSchoolDetailReportPdfHtml(detail, {
        users: detail.users || [],
        watchLog: watchLog?.rows || [],
      });
      const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.pdf`;
      await savePdfToDevice(filename, html, `Save ${detail.schoolName} report`);
    } catch (err) {
      Alert.alert(
        'Download failed',
        err instanceof Error ? err.message : 'Could not save the report.',
      );
    } finally {
      setDownloadingSchoolId(null);
    }
  };

  const downloadSchoolReportXlsx = async (row: SchoolOttUsageRow) => {
    setDownloadingSchoolIdXlsx(row.schoolId);
    try {
      const [detail, watchLog] = await Promise.all([
        fetchSchoolOttUsageDetail(row.schoolId),
        fetchSchoolOttWatchLog(row.schoolId),
      ]);
      if (!detail) {
        Alert.alert('Download failed', 'Could not load school report data.');
        return;
      }
      const wb = buildSchoolDetailReportWorkbook(detail, {
        users: detail.users || [],
        watchLog: watchLog?.rows || [],
      });
      const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.xlsx`;
      await saveXlsxToDevice(filename, workbookToBase64(wb), `Save ${detail.schoolName} report`);
    } catch (err) {
      Alert.alert(
        'Download failed',
        err instanceof Error ? err.message : 'Could not save the report.',
      );
    } finally {
      setDownloadingSchoolIdXlsx(null);
    }
  };

  const downloadAllSchoolsReport = async () => {
    if (!data || !filteredSchools.length) return;
    setExportingAll(true);
    try {
      const html = buildSchoolsBreakdownPdfHtml(data, filteredSchools);
      const filename = `ott-schools-${data.monthKey}.pdf`;
      await savePdfToDevice(filename, html, 'Save schools analytics report');
    } catch (err) {
      Alert.alert(
        'Download failed',
        err instanceof Error ? err.message : 'Could not save the report.',
      );
    } finally {
      setExportingAll(false);
    }
  };

  const downloadAllSchoolsReportXlsx = async () => {
    if (!data || !filteredSchools.length) return;
    setExportingAllXlsx(true);
    try {
      const wb = buildSchoolsBreakdownWorkbook(data, filteredSchools);
      const filename = `ott-schools-${data.monthKey}.xlsx`;
      await saveXlsxToDevice(filename, workbookToBase64(wb), 'Save schools analytics report');
    } catch (err) {
      Alert.alert(
        'Download failed',
        err instanceof Error ? err.message : 'Could not save the report.',
      );
    } finally {
      setExportingAllXlsx(false);
    }
  };

  if (loading) {
    return <LoadingView label="Loading analytics…" variant="light" />;
  }

  const platform = data?.platform;

  return (
    <SuperAdminPageShell
      title="Analytics"
      subtitle="Per-school OTT data - downloads, quota & watch time"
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
              value={`${platform.totalStreams.toLocaleString()}${platform.streamHistoryIncomplete ? "+" : ""}`}
              hint={platform.streamHistoryIncomplete ? "Recorded views · partial history" : "Stream views in report month"}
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
            <SaStatCard
              label="MAU"
              value={(platform.mau ?? 0).toLocaleString()}
              hint="Active users · 30 days"
              icon="people-outline"
              accent="navy"
              valueSingleLine
            />
            <SaStatCard
              label="WAU"
              value={(platform.wau ?? 0).toLocaleString()}
              hint="Active users · 7 days"
              icon="people-outline"
              accent="sky"
              valueSingleLine
            />
            <SaStatCard
              label="DAU"
              value={(platform.dau ?? 0).toLocaleString()}
              hint="Active users · today"
              icon="people-outline"
              accent="emerald"
              valueSingleLine
            />
            <SaStatCard
              label="Days active (>10 min)"
              value={(platform.daysActiveOver10Min ?? 0).toLocaleString()}
              hint="Platform calendar days"
              icon="calendar-outline"
              accent="gold"
              valueSingleLine
            />
          </View>
        </>
      ) : null}

      <View style={styles.sectionHeader}>
        <View style={styles.sectionHeaderLeft}>
          <DsText variant="h3">School breakdown</DsText>
          <DsText variant="body" color="muted" style={styles.schoolCount}>
            {filteredSchools.length} school{filteredSchools.length === 1 ? '' : 's'}
          </DsText>
        </View>
        {filteredSchools.length > 0 ? (
          <View style={styles.exportAllRow}>
            <Pressable
              onPress={() => void downloadAllSchoolsReport()}
              disabled={exportingAll}
              style={styles.exportAllBtn}
              accessibilityRole="button"
              accessibilityLabel="Download all schools PDF report"
            >
              {exportingAll ? (
                <ActivityIndicator size="small" color={Colors.primary} />
              ) : (
                <Ionicons name="download-outline" size={16} color={Colors.primary} />
              )}
              <DsText variant="body" color="primary" style={styles.exportAllText}>
                Export PDF
              </DsText>
            </Pressable>
            <Pressable
              onPress={() => void downloadAllSchoolsReportXlsx()}
              disabled={exportingAllXlsx}
              style={styles.exportAllBtn}
              accessibilityRole="button"
              accessibilityLabel="Download all schools Excel report"
            >
              {exportingAllXlsx ? (
                <ActivityIndicator size="small" color={Colors.primary} />
              ) : (
                <Ionicons name="grid-outline" size={16} color={Colors.primary} />
              )}
              <DsText variant="body" color="primary" style={styles.exportAllText}>
                Export Excel
              </DsText>
            </Pressable>
          </View>
        ) : null}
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
            Could not load analytics. Pull to refresh or try again.
          </DsText>
          <Pressable
            onPress={() => void load()}
            style={[styles.retryBtn, { borderColor: theme.colors.border }]}
          >
            <DsText variant="label" color="primary">
              Retry
            </DsText>
          </Pressable>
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
            onDownload={() => void downloadSchoolReport(row)}
            downloading={downloadingSchoolId === row.schoolId}
            onDownloadXlsx={() => void downloadSchoolReportXlsx(row)}
            downloadingXlsx={downloadingSchoolIdXlsx === row.schoolId}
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding,
    marginTop: spacing['5'],
    marginBottom: spacing['3'],
    gap: 12,
  },
  sectionHeaderLeft: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  schoolCount: {
    fontSize: 14,
    lineHeight: 18,
  },
  exportAllRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  exportAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(26, 53, 87, 0.08)',
    flexShrink: 0,
  },
  exportAllText: { fontWeight: '700', fontSize: 14 },
  search: {
    marginHorizontal: layout.screenPadding,
    marginBottom: spacing['4'],
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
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
  rankText: { fontWeight: '800', color: Colors.primary, fontSize: 13 },
  schoolTitleBlock: { flex: 1, gap: 4 },
  schoolName: { fontWeight: '800', fontSize: 17, lineHeight: 22 },
  schoolStatus: { fontSize: 14, lineHeight: 18 },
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
  metricCell: { flex: 1, gap: 4 },
  metricDivider: { width: 1, alignSelf: 'stretch', marginHorizontal: 8 },
  metricLabel: { fontSize: 13, fontWeight: '600', lineHeight: 17 },
  metricValue: { fontWeight: '800', fontSize: 20, lineHeight: 24 },
  metricSub: { fontSize: 13, lineHeight: 17 },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  footerText: { flex: 1, fontSize: 14, lineHeight: 18 },
  downloadBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(26, 53, 87, 0.08)',
  },
  emptyWrap: {
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
    paddingVertical: spacing['8'],
    gap: 10,
  },
  emptyText: { textAlign: 'center', lineHeight: 22 },
  retryBtn: {
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
});
