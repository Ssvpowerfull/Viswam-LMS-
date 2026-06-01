import { useEffect, useState } from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { LoadingView } from '@/src/components/LoadingView';
import { apiFetch } from '@/src/lib/api';
import { colors, radius, spacing } from '@/src/theme';

export default function SuperAdminSubscriptions() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<{ id: string; title: string; sub: string }[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ data?: unknown[]; subscriptions?: unknown[] }>('/api/super-admin/subscriptions').then(
      (res) => {
        if (!res.ok) {
          setError(res.message || 'Could not load subscriptions');
          setLoading(false);
          return;
        }
        const raw = res.data as Record<string, unknown>;
        const list = Array.isArray(raw?.data)
          ? raw.data
          : Array.isArray(raw?.subscriptions)
            ? raw.subscriptions
            : Array.isArray(raw)
              ? raw
              : [];
        setRows(
          list.map((item, i) => {
            const r = item as Record<string, unknown>;
            return {
              id: String(r._id || r.id || i),
              title: String(r.planName || r.name || r.schoolName || 'Subscription'),
              sub: String(r.status || r.schoolName || r.email || ''),
            };
          }),
        );
        setLoading(false);
      },
    );
  }, []);

  if (loading) return <LoadingView label="Loading subscriptions…" />;

  return (
    <SuperAdminScreenShell
      title="Subscriptions"
      subtitle={error ? 'Unavailable' : `${rows.length} records`}
    >
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {rows.map((r) => (
        <View key={r.id} style={styles.row}>
          <Text style={styles.title}>{r.title}</Text>
          <Text style={styles.sub}>{r.sub}</Text>
        </View>
      ))}
      {!error && !rows.length ? (
        <Text style={styles.empty}>No subscription records returned.</Text>
      ) : null}
    </SuperAdminScreenShell>
  );
}

const styles = StyleSheet.create({
  row: {
    marginHorizontal: spacing.md,
    marginBottom: 8,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { fontWeight: '700', color: colors.text },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  error: { color: colors.danger, padding: spacing.md },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
});
