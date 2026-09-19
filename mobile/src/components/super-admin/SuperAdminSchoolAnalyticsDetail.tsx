import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { OttUserDetailModal } from './OttUserDetailModal';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { LoadingView } from '@/src/components/LoadingView';
import { SaButton } from '@/src/components/super-admin/form-ui';
import { SaStatCard } from '@/src/components/super-admin/premium-ui';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { DsText, useTheme } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { Colors } from '@/constants/Colors';
import { buildSchoolDetailReportPdfHtml } from '@/src/lib/super-admin/analytics-report-pdf';
import { slugifyReportName } from '@/src/lib/super-admin/analytics-report-csv';
import { savePdfToDevice } from '@/src/lib/save-pdf-download';
import { buildSchoolDetailReportWorkbook, workbookToBase64 } from '@/src/lib/super-admin/analytics-report-xlsx';
import { saveXlsxToDevice } from '@/src/lib/save-xlsx-download';
import {
  fetchSchoolOttUsageDetail,
  fetchSchoolOttWatchLog,
  formatDataSize,
  formatMonthKey,
  formatQuotaUsage,
  resetSchoolOttQuota,
  type SchoolOttUsageDetail,
  type SchoolOttUserUsageRow,
  type SchoolOttVideoDownload,
  type SchoolOttVideoStream,
  type SchoolOttWatchLogRow,
} from '@/src/lib/super-admin/school-ott-analytics';

type Props = {
  schoolId: string;
  initialSchoolName?: string;
};

function formatWhen(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '-';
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

function QuotaUsageCard({ detail }: { detail: SchoolOttUsageDetail }) {
  const { theme } = useTheme();
  const quota = detail.quota;
  const usedBytes = quota?.schoolBytesUsed ?? detail.summary.monthBytes;
  const quotaGB = quota?.perUserMonthlyDownloadGB ?? quota?.schoolMonthlyDownloadGB;
  const { label, percent } = formatQuotaUsage(usedBytes, quotaGB, {
    mode: 'schoolTotal',
    peakPercent: quota?.peakQuotaUsedPercent ?? 0,
  });
  const downloadsEnabled = quota?.downloadsEnabled !== false;

  return (
    <View style={[styles.quotaCard, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}>
      <View style={styles.quotaHeader}>
        <Ionicons name="speedometer-outline" size={18} color={Colors.primary} />
        <DsText variant="label" style={styles.quotaTitle}>
          Download quota usage
        </DsText>
        <View style={[styles.quotaBadge, downloadsEnabled ? styles.quotaBadgeOn : styles.quotaBadgeOff]}>
          <DsText variant="caption" style={styles.quotaBadgeText}>
            {downloadsEnabled ? 'Downloads on' : 'Downloads off'}
          </DsText>
        </View>
      </View>
      <DsText variant="h3" style={styles.quotaValue}>
        {label}
      </DsText>
      {quotaGB && quotaGB > 0 ? (
        <>
          <View style={styles.quotaBarTrack}>
            <LinearGradient
              colors={percent >= 90 ? ['#dc2626', '#b91c1c'] : [Colors.primary, '#254A73']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[styles.quotaBarFill, { width: `${Math.max(percent, percent > 0 ? 4 : 0)}%` }]}
            />
          </View>
          <DsText variant="caption" color="muted">
            {percent}% peak per-user quota used
            {quota?.activeDownloadUsers
              ? ` · ${quota.activeDownloadUsers} user${quota.activeDownloadUsers === 1 ? '' : 's'} downloading`
              : ''}
            {quota?.canDownloadMore === false ? ' · downloads off' : ''}
          </DsText>
        </>
      ) : (
        <DsText variant="caption" color="muted">
          No monthly download cap configured for this school
        </DsText>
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
          Last: {formatWhen(row.lastDownloadedAt)}
        </DsText>
      </View>
    </View>
  );
}

function UserUsageRow({ row, onPress }: { row: SchoolOttUserUsageRow; onPress: () => void }) {
  const { theme } = useTheme();
  const isTeacher = row.role === 'teacher';
  const identity = row.role === 'admin'
    ? 'School login'
    : isTeacher
    ? (row.subjects || []).join(', ') || '—'
    : row.classAndSection ||
      row.assignedClass?.name ||
      [row.assignedClass?.classNumber, row.assignedClass?.section].filter(Boolean).join('-') ||
      '—';

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`View video details for ${row.username || row.email || row.name}`} onPress={onPress}
      style={[styles.videoRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
      <View style={[styles.videoIcon, isTeacher ? styles.videoIconTeacher : null]}>
        <Ionicons
          name={isTeacher ? 'school-outline' : 'person-outline'}
          size={18}
          color={isTeacher ? '#0369a1' : Colors.primary}
        />
      </View>
      <View style={styles.videoBody}>
        <DsText variant="label" numberOfLines={1} style={styles.videoTitle}>
          {row.name}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          {row.username || row.email || '—'}
          {` · ${isTeacher ? 'Subjects' : 'Class'}: ${identity}`}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          Last login: {formatWhen(row.lastLoginAt)}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          {(row.daysActiveOver10Min ?? 0).toLocaleString()} active days (≥10 min) · Watch{' '}
          {formatWatch(row.totalWatchMinutes ?? 0)} · {row.videosStarted ?? 0} started ·{' '}
          {row.videosCompleted ?? 0} completed ({row.completionRate ?? 0}%)
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          Last watched: {row.lastWatchedTitle || '—'}
          {row.lastWatchedAt ? ` · ${formatWhen(row.lastWatchedAt)}` : ''}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          Streams: {(row.totalStreamViews ?? 0).toLocaleString()} views · Downloads:{" "}
          {row.monthDownloadCount ?? 0} videos this month ·{" "}
          {formatDataSize(row.monthBytes)} this month · {formatDataSize(row.allTimeBytes)} all-time
        </DsText>
      </View>
      <Ionicons name="chevron-forward" size={18} color={Colors.primary} />
    </Pressable>
  );
}

function WatchLogRow({ row }: { row: SchoolOttWatchLogRow }) {
  const { theme } = useTheme();
  return (
    <View style={[styles.videoRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
      <View style={[styles.videoIcon, styles.videoIconStream]}>
        <Ionicons name="play-outline" size={18} color="#0369a1" />
      </View>
      <View style={styles.videoBody}>
        <DsText variant="label" numberOfLines={2} style={styles.videoTitle}>
          {row.videoTitle}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          {row.name} · {row.role === 'admin' ? 'School login' : row.role === 'teacher' ? 'Teacher' : 'Student'}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          {formatWatch(row.watchMinutes)} · {row.progressPercent ?? 0}% ·{' '}
          {row.completed ? 'Completed' : 'In progress'}
        </DsText>
        <DsText variant="body" color="muted" style={styles.videoMeta}>
          Last watched: {formatWhen(row.lastWatchedAt)}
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
  const { theme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadingXlsx, setDownloadingXlsx] = useState(false);
  const [detail, setDetail] = useState<SchoolOttUsageDetail | null>(null);
  const [watchLog, setWatchLog] = useState<SchoolOttWatchLogRow[]>([]);
  const [selectedUser, setSelectedUser] = useState<SchoolOttUserUsageRow | null>(null);

  const load = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [usage, log] = await Promise.all([
        fetchSchoolOttUsageDetail(schoolId),
        fetchSchoolOttWatchLog(schoolId),
      ]);
      setDetail(usage);
      setWatchLog(log?.rows || []);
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
      const html = buildSchoolDetailReportPdfHtml(detail, {
        users: detail.users || [],
        watchLog,
      });
      const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.pdf`;
      await savePdfToDevice(filename, html, `Save ${detail.schoolName} report`);
    } catch (err) {
      Alert.alert(
        'Download failed',
        err instanceof Error ? err.message : 'Could not save the report.',
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadReportXlsx = async () => {
    if (!detail) return;
    setDownloadingXlsx(true);
    try {
      const wb = buildSchoolDetailReportWorkbook(detail, {
        users: detail.users || [],
        watchLog,
      });
      const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.xlsx`;
      await saveXlsxToDevice(filename, workbookToBase64(wb), `Save ${detail.schoolName} report`);
    } catch (err) {
      Alert.alert(
        'Download failed',
        err instanceof Error ? err.message : 'Could not save the report.',
      );
    } finally {
      setDownloadingXlsx(false);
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
  const allUsers = detail.users || [];
  const schoolLogins = allUsers.filter((u) => u.role === 'admin');
  const students = allUsers.filter((u) => u.role === 'student');
  const teachers = allUsers.filter((u) => u.role === 'teacher');

  return (
    <SuperAdminPageShell
      title={detail.schoolName || initialSchoolName || 'School'}
      subtitle={`OTT usage · ${formatMonthKey(detail.monthKey)}`}
      badge="School analytics"
      showBack
    >
      {selectedUser && <OttUserDetailModal
        key={`${schoolId}-${selectedUser.userId}`}
        schoolId={schoolId}
        userId={selectedUser.userId}
        login={selectedUser.username || selectedUser.email || selectedUser.name}
        onClose={() => setSelectedUser(null)}
      />}
      <View style={styles.topBar}>
        <View style={styles.monthPill}>
          <Ionicons name="calendar-outline" size={14} color={Colors.primary} />
          <DsText variant="caption" color="primary" style={styles.monthPillText}>
            {formatMonthKey(detail.monthKey)} quota period
          </DsText>
        </View>
        <View style={styles.topActions}>
          <SaButton
            label="Download PDF"
            onPress={() => void handleDownloadReport()}
            variant="outline"
            loading={downloading}
            disabled={downloading || downloadingXlsx || resetting}
          />
          <SaButton
            label="Download Excel"
            onPress={() => void handleDownloadReportXlsx()}
            variant="outline"
            loading={downloadingXlsx}
            disabled={downloading || downloadingXlsx || resetting}
          />
          <SaButton
            label="Reset quota"
            onPress={handleResetQuota}
            variant="danger"
            loading={resetting}
            disabled={resetting || downloading || downloadingXlsx}
          />
        </View>
      </View>
      <DsText variant="caption" color="muted" style={styles.resetHint}>
        Clears counted downloads for {formatMonthKey(detail.monthKey)} only - streams are not affected.
        Excel includes every student, teacher, and per-video watch log.
      </DsText>

      <View style={styles.quotaWrap}>
        <QuotaUsageCard detail={detail} />
      </View>

      <View style={styles.statsGrid}>
        <SaStatCard
          label="Downloaded GB"
          value={`${summary.monthGB ?? Number((summary.monthBytes / 1024 ** 3).toFixed(2))} GB`}
          hint={`${summary.monthDownloads} files this month`}
          icon="cloud-download-outline"
          accent="navy"
          valueSingleLine
        />
        <SaStatCard
          label="Days active (>10 min)"
          value={(summary.daysActiveOver10Min ?? 0).toLocaleString()}
          hint="Calendar days with ≥10 min watch"
          icon="calendar-outline"
          accent="emerald"
          valueSingleLine
        />
        <SaStatCard
          label="Videos downloaded"
          value={summary.uniqueDownloadedVideos.toLocaleString()}
          hint={`${summary.monthDownloads} downloads in report month`}
          icon="archive-outline"
          accent="gold"
          valueSingleLine
        />
        <SaStatCard
          label="Videos streamed"
          value={`${summary.uniqueStreamedVideos.toLocaleString()}${summary.streamHistoryIncomplete ? "+" : ""}`}
          hint={`${summary.totalStreams} stream views`}
          icon="play-circle-outline"
          accent="sky"
          valueSingleLine
        />
        <SaStatCard
          label="MAU"
          value={(summary.mau ?? 0).toLocaleString()}
          hint="Active users · 30 days"
          icon="people-outline"
          accent="navy"
          valueSingleLine
        />
        <SaStatCard
          label="WAU"
          value={(summary.wau ?? 0).toLocaleString()}
          hint="Active users · 7 days"
          icon="people-outline"
          accent="sky"
          valueSingleLine
        />
        <SaStatCard
          label="DAU"
          value={(summary.dau ?? 0).toLocaleString()}
          hint="Active users · today"
          icon="people-outline"
          accent="emerald"
          valueSingleLine
        />
        <SaStatCard
          label="Watch time"
          value={formatWatch(summary.watchMinutes)}
          hint="Combined streaming"
          icon="time-outline"
          accent="gold"
          valueSingleLine
        />
      </View>

      {(summary.lastVideoStreamed || summary.lastVideoDownloaded) ? (
        <View style={[styles.lastVideosCard, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}>
          <DsText variant="label" style={styles.lastVideosTitle}>
            Last activity
          </DsText>
          <DsText variant="caption" color="muted">
            Last streamed: {summary.lastVideoStreamed?.title || '—'}
            {summary.lastVideoStreamed?.at ? ` · ${formatWhen(summary.lastVideoStreamed.at)}` : ''}
          </DsText>
          <DsText variant="caption" color="muted" style={styles.lastVideosGap}>
            Last downloaded: {summary.lastVideoDownloaded?.title || '—'}
            {summary.lastVideoDownloaded?.at ? ` · ${formatWhen(summary.lastVideoDownloaded.at)}` : ''}
          </DsText>
        </View>
      ) : null}

      <VideoListSection
        title="School login"
        subtitle="The school's own admin login — watch & download detail"
        icon="business-outline"
        emptyLabel="No school login found for this school."
        count={schoolLogins.length}
      >
        {schoolLogins.map((row) => (
          <UserUsageRow key={row.userId} row={row} onPress={() => setSelectedUser(row)} />
        ))}
      </VideoListSection>

      <VideoListSection
        title="Students"
        subtitle={`${students.length} student${students.length === 1 ? '' : 's'} — login, watch & download detail`}
        icon="people-outline"
        emptyLabel="No students in this school yet."
        count={students.length}
      >
        {students.map((row) => (
          <UserUsageRow key={row.userId} row={row} onPress={() => setSelectedUser(row)} />
        ))}
      </VideoListSection>

      <VideoListSection
        title="Teachers"
        subtitle={`${teachers.length} teacher${teachers.length === 1 ? '' : 's'} — login, watch & download detail`}
        icon="school-outline"
        emptyLabel="No teachers in this school yet."
        count={teachers.length}
      >
        {teachers.map((row) => (
          <UserUsageRow key={row.userId} row={row} onPress={() => setSelectedUser(row)} />
        ))}
      </VideoListSection>

      <VideoListSection
        title="Watch log"
        subtitle={`${watchLog.length} video${watchLog.length === 1 ? '' : 's'} — who watched what`}
        icon="list-outline"
        emptyLabel="No watch progress recorded yet."
        count={watchLog.length}
      >
        {watchLog.map((row) => (
          <WatchLogRow key={`${row.userId}-${row.contentId}`} row={row} />
        ))}
      </VideoListSection>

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

      {summary.streamHistoryNote && <DsText variant="body" color="muted">{summary.streamHistoryNote}</DsText>}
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
  quotaWrap: {
    marginHorizontal: layout.screenPadding,
    marginBottom: spacing['3'],
  },
  quotaCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  quotaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quotaTitle: { flex: 1, fontWeight: '800', fontSize: 15 },
  quotaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  quotaBadgeOn: { backgroundColor: 'rgba(16, 185, 129, 0.15)' },
  quotaBadgeOff: { backgroundColor: 'rgba(239, 68, 68, 0.12)' },
  quotaBadgeText: { fontWeight: '700', fontSize: 11 },
  quotaValue: { fontWeight: '800', fontSize: 20 },
  quotaBarTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(26, 53, 87, 0.08)',
    overflow: 'hidden',
  },
  quotaBarFill: {
    height: '100%',
    borderRadius: 999,
    minWidth: 0,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: layout.screenPadding - 4,
    gap: 10,
    marginBottom: spacing['2'],
  },
  lastVideosCard: {
    marginHorizontal: layout.screenPadding,
    marginBottom: spacing['3'],
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 6,
  },
  lastVideosTitle: { fontWeight: '800', marginBottom: 2 },
  lastVideosGap: { marginTop: 4 },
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
  videoIconStream: {
    backgroundColor: 'rgba(14, 165, 233, 0.12)',
  },
  videoIconTeacher: {
    backgroundColor: 'rgba(14, 165, 233, 0.12)',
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
