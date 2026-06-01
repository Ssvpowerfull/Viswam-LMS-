import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { useAuth } from '@/src/lib/auth';
import { apiFetch, API_BASE_URL } from '@/src/lib/api';
import { fetchAdminPeriods } from '@/src/lib/periods';
import { colors, radius, spacing } from '@/src/theme';

export default function AdminHome() {
  const router = useRouter();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [ottCount, setOttCount] = useState(0);
  const [periodCount, setPeriodCount] = useState(0);

  useEffect(() => {
    Promise.all([
      apiFetch<{ data?: unknown[] }>('/api/admin/curriculum/channel-content?channel=ott'),
      fetchAdminPeriods(),
    ]).then(([ottRes, periods]) => {
      const list = Array.isArray(ottRes.data?.data) ? ottRes.data.data : [];
      setOttCount(list.length);
      setPeriodCount(periods.length);
      setLoading(false);
    });
  }, []);

  if (loading) return <LoadingView />;

  return (
    <ScrollView style={styles.root}>
      <PremiumHeader
        title={user?.schoolName || user?.fullName || 'School Admin'}
        subtitle="Manage your school workspace"
        badge="Admin"
      />
      <View style={styles.grid}>
        <View style={styles.card}>
          <Text style={styles.stat}>{periodCount}</Text>
          <Text style={styles.label}>Learning periods</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.stat}>{ottCount}</Text>
          <Text style={styles.label}>OTT videos</Text>
        </View>
      </View>
      <Pressable style={styles.tile} onPress={() => router.push('/admin/periods')}>
        <Text style={styles.tileTitle}>Open timetable</Text>
        <Text style={styles.tileSub}>Periods, materials, mark done & re-study</Text>
      </Pressable>
      <Text style={styles.note}>API: {API_BASE_URL.replace(/^https?:\/\//, '')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  grid: { flexDirection: 'row', gap: 10, paddingHorizontal: spacing.md, marginTop: spacing.sm },
  card: {
    flex: 1,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  stat: { fontSize: 32, fontWeight: '800', color: colors.emerald },
  label: { color: colors.textMuted, marginTop: 6, fontSize: 12, textAlign: 'center' },
  tile: {
    margin: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderMint,
  },
  tileTitle: { fontWeight: '700', color: colors.navy, fontSize: 16 },
  tileSub: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  note: { color: colors.textMuted, paddingHorizontal: spacing.md, fontSize: 11 },
});
