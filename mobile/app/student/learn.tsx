import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { fetchDashboardBootstrap, fetchLearningPathVideos } from '@/src/lib/student';
import { resolveMediaUrl } from '@/src/lib/api';
import { colors, radius, spacing } from '@/src/theme';

type Row = { id: string; title: string; url?: string; subject?: string };

export default function StudentLearn() {
  const [loading, setLoading] = useState(true);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [videos, setVideos] = useState<Row[]>([]);

  useEffect(() => {
    Promise.all([fetchDashboardBootstrap(), fetchLearningPathVideos()]).then(([boot, list]) => {
      const names = (boot?.subjects || [])
        .map((s) => String(s.name || s.subjectName || '').replace(/_\d+$/, ''))
        .filter(Boolean);
      setSubjects([...new Set(names)]);
      setVideos(
        (list as Record<string, unknown>[]).slice(0, 30).map((c) => {
          const sub = c.subject as Record<string, unknown> | undefined;
          const fileUrl = String(c.fileUrl || '');
          return {
            id: String(c._id || c.id),
            title: String(c.title || 'Lesson'),
            url: fileUrl.includes('youtube') ? fileUrl : resolveMediaUrl(fileUrl),
            subject: String(sub?.name || '').replace(/_\d+$/, ''),
          };
        }),
      );
      setLoading(false);
    });
  }, []);

  if (loading) return <LoadingView label="Loading learning paths…" />;

  return (
    <ScrollView style={styles.root}>
      <PremiumHeader
        title="Learning paths"
        subtitle="YouTube lessons & subject content"
        badge="Learn"
      />

      {subjects.length > 0 ? (
        <View style={styles.chips}>
          {subjects.map((s) => (
            <View key={s} style={styles.chip}>
              <Text style={styles.chipText}>{s}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={styles.section}>Recent lessons</Text>
      {videos.map((v) => (
        <Pressable
          key={v.id}
          style={styles.row}
          onPress={() => v.url && Linking.openURL(v.url)}
        >
          <Text style={styles.rowTitle} numberOfLines={2}>
            {v.title}
          </Text>
          {v.subject ? <Text style={styles.rowSub}>{v.subject}</Text> : null}
        </Pressable>
      ))}
      {!videos.length ? (
        <Text style={styles.empty}>No learning path videos assigned yet.</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  chip: {
    backgroundColor: 'rgba(0,168,107,0.15)',
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(0,168,107,0.35)',
  },
  chipText: { color: colors.emerald, fontSize: 12, fontWeight: '600' },
  section: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    margin: spacing.md,
    marginBottom: spacing.sm,
  },
  row: {
    marginHorizontal: spacing.md,
    marginBottom: 8,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  rowSub: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
  empty: { color: colors.textMuted, textAlign: 'center', padding: spacing.xl },
});
