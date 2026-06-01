import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { apiFetch } from '@/src/lib/api';
import { colors, radius, spacing } from '@/src/theme';

type Row = { id: string; title: string; classLabel: string };

export default function AdminOtt() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ data?: Record<string, unknown>[]; message?: string }>(
      '/api/admin/curriculum/channel-content?channel=ott',
    ).then((res) => {
      if (!res.ok) {
        setError(res.message || 'Could not load OTT catalog');
        setLoading(false);
        return;
      }
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      setRows(
        list.map((c) => ({
          id: String(c._id),
          title: String(c.title || 'Untitled'),
          classLabel: c.classNumber ? `Class ${c.classNumber}` : '',
        })),
      );
      setLoading(false);
    });
  }, []);

  if (loading) return <LoadingView />;

  return (
    <ScrollView style={styles.root}>
      <PremiumHeader title="Viswam OTT" subtitle="School catalog (read-only)" badge="Admin" />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {rows.map((r) => (
        <Pressable
          key={r.id}
          style={styles.row}
          onPress={() => router.push(`/student/watch/${r.id}` as '/student/watch/1')}
        >
          <Text style={styles.title}>{r.title}</Text>
          <Text style={styles.sub}>{r.classLabel}</Text>
        </Pressable>
      ))}
      {!rows.length && !error ? (
        <Text style={styles.empty}>No OTT videos for your licensed products.</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  error: { color: colors.danger, padding: spacing.md },
  row: {
    marginHorizontal: spacing.md,
    marginBottom: 8,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { color: colors.text, fontWeight: '600' },
  sub: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
  empty: { color: colors.textMuted, textAlign: 'center', padding: spacing.xl },
});
