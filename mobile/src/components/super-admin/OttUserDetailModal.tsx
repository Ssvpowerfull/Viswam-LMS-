import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DsText, useTheme } from '@/src/design-system';
import { fetchSchoolOttUserDetail, type SchoolOttUserDetail } from '@/src/lib/super-admin/ott-user-detail';

const when = (value: string | null) => value ? new Date(value).toLocaleString() : '—';
const pct = (value: number | null) => value === null ? '—' : `${value}%`;
type Filter = 'all' | 'downloaded' | 'streamed' | 'not-started';

export function OttUserDetailModal({ schoolId, userId, login, onClose }: {
  schoolId: string; userId: string; login: string; onClose: () => void;
}) {
  const { theme } = useTheme();
  const [detail, setDetail] = useState<SchoolOttUserDetail | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setError('');
    fetchSchoolOttUserDetail(schoolId, userId).then((result) => {
      if (!cancelled) setDetail(result);
    }).catch((reason) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : 'Could not load login details.');
    });
    return () => { cancelled = true; };
  }, [schoolId, userId, attempt]);
  const videos = useMemo(() => (detail?.videos || []).filter((video) => {
    if (filter === 'downloaded' && !video.downloaded && video.downloadProgressPercent === null) return false;
    if (filter === 'streamed' && video.streamViews === 0 && video.streamProgressPercent === null) return false;
    if (filter === 'not-started' && (!video.hasAccess || video.watched)) return false;
    return video.title.toLowerCase().includes(query.trim().toLowerCase());
  }), [detail, query, filter]);
  const summary = detail?.summary;
  const border = { borderColor: theme.colors.border };

  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.header, border]}>
        <View style={{ flex: 1 }}>
          <DsText variant="h2">{detail?.user.username || login}</DsText>
          <DsText variant="caption" color="muted">Login video details · All-time</DsText>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close login details" onPress={onClose} style={[styles.button, border]}>
          <DsText variant="label">Close</DsText>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <View style={styles.card}>
          <DsText variant="body" accessibilityRole="alert">{error}</DsText>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)} style={[styles.button, border]}><DsText variant="label">Retry</DsText></Pressable>
        </View> : !detail || !summary ? <DsText variant="body">Loading login details…</DsText> : <>
          <DsText variant="body">{detail.user.name} · {detail.user.role === 'admin' ? 'School login' : detail.user.role === 'teacher' ? 'Teacher' : 'Student'}</DsText>
          <DsText variant="caption" color="muted">Last login: {when(detail.user.lastLoginAt)}</DsText>
          <View style={[styles.card, border, { backgroundColor: theme.colors.surface }]}>
            <DsText variant="label">Videos downloaded: {summary.downloadedVideos}</DsText>
            <DsText variant="caption" color="muted">Distinct videos · all-time</DsText>
            <DsText variant="h2">Watched {summary.watchedVideos} / {summary.accessibleVideos}</DsText>
            <DsText variant="caption" color="muted">{summary.progressPercent}% of currently accessible videos · includes partially watched</DsText>
            <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel="Accessible videos watched" accessibilityValue={{ min: 0, max: 100, now: summary.progressPercent }}>
              <View style={[styles.fill, { width: `${summary.progressPercent}%` }]} />
            </View>
            <DsText variant="body">Completed {summary.completedVideos} / {summary.accessibleVideos} ({summary.completionPercent}%) · {summary.notStartedVideos} not started</DsText>
          </View>
          {!summary.accessibleVideos && <DsText variant="body" color="muted">This login currently has no accessible videos. Any recorded activity is shown below.</DsText>}
          <TextInput accessibilityLabel="Search videos" placeholder="Search videos…" value={query} onChangeText={setQuery} placeholderTextColor={theme.colors.textMuted}
            style={[styles.search, border, { color: theme.colors.text, backgroundColor: theme.colors.surface }]} />
          <View style={styles.filters}>
            {([['all', 'All videos'], ['downloaded', 'Downloaded'], ['streamed', 'Streamed'], ['not-started', 'Not started']] as const).map(([key, label]) => <Pressable
              key={key} accessibilityRole="button" accessibilityState={{ selected: filter === key }} onPress={() => setFilter(key)}
              style={[styles.button, border, filter === key && styles.selected]}
            ><DsText variant="caption">{label}</DsText></Pressable>)}
          </View>
          <DsText variant="caption" color="muted">Showing {videos.length} videos. Older viewing records may have only an overall percentage; — means a separate percentage was not recorded.</DsText>
          {videos.map((video) => <View key={video.contentId} style={[styles.card, border, { backgroundColor: theme.colors.surface }]}>
            <DsText variant="label">{video.title}</DsText>
            {!video.hasAccess && <DsText variant="caption" color="muted">No longer in current access</DsText>}
            <DsText variant="body">{video.completed ? 'Completed' : video.watched ? 'In progress' : 'Not started'} · {video.progressPercent}% overall</DsText>
            <DsText variant="body">Streaming watched: {pct(video.streamProgressPercent)}</DsText>
            <DsText variant="body">Downloaded watched: {pct(video.downloadProgressPercent)}</DsText>
            <DsText variant="caption" color="muted">{video.streamViews} stream views · {video.downloaded ? 'Downloaded' : 'No download recorded'}</DsText>
            {video.downloadedAt && <DsText variant="caption" color="muted">Downloaded: {when(video.downloadedAt)}</DsText>}
            {video.lastWatchedAt && <DsText variant="caption" color="muted">Last watched: {when(video.lastWatchedAt)}</DsText>}
          </View>)}
          {!videos.length && <DsText variant="body" color="muted">No videos match this view.</DsText>}
        </>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 8 },
  button: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10 },
  selected: { backgroundColor: '#e0f2fe', borderColor: '#0284c7' },
  search: { borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  track: { height: 8, borderRadius: 4, backgroundColor: '#e2e8f0', overflow: 'hidden' },
  fill: { height: 8, backgroundColor: '#0ea5e9' },
});
