import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { fetchTeacherLearningPaths } from '@/src/lib/teacher-api';
import { colors, radius, spacing } from '@/src/theme';

export default function TeacherSubjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('Subject');
  const [items, setItems] = useState<Array<{ _id: string; title?: string; contentType?: string }>>([]);

  const load = useCallback(async () => {
    setLoading(true);
    const rows = await fetchTeacherLearningPaths(String(id));
    const match = rows.find((r) => String(r._id) === String(id));
    if (match) {
      setTitle(match.name || 'Subject');
      setItems(match.asliPrepContent || []);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <LoadingView label="Loading subject…" />;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back}>
          <Ionicons name="arrow-back" size={22} color={colors.navy} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
      </View>
      <FlatList
        data={items}
        keyExtractor={(item) => item._id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>No content items for this subject.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Ionicons name="document-text-outline" size={20} color={colors.emerald} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{item.title || 'Untitled'}</Text>
              <Text style={styles.cardMeta}>{item.contentType || 'Content'}</Text>
            </View>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.white,
  },
  back: { padding: 4 },
  title: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.navy },
  list: { padding: spacing.lg, paddingBottom: 48 },
  empty: { textAlign: 'center', color: colors.textMuted, marginTop: 24 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    marginBottom: spacing.sm,
  },
  cardTitle: { fontSize: 14, fontWeight: '600', color: colors.navy },
  cardMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
