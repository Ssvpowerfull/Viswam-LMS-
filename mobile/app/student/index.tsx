import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { fetchDashboardBootstrap } from '@/src/lib/student';
import { colors, radius, spacing } from '@/src/theme';

export default function StudentHome() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('Student');
  const [stats, setStats] = useState({ subjects: 0, content: 0, quizzes: 0 });
  const [streak, setStreak] = useState(0);

  useEffect(() => {
    fetchDashboardBootstrap().then((data) => {
      if (data?.user) {
        setName(String(data.user.fullName || data.user.name || 'Student'));
      }
      setStats({
        subjects: data?.stats?.subjectCount ?? data?.subjects?.length ?? 0,
        content: data?.stats?.totalContent ?? 0,
        quizzes: data?.stats?.quizCount ?? 0,
      });
      setStreak(data?.studyStreak?.count ?? 0);
      setLoading(false);
    });
  }, []);

  if (loading) return <LoadingView />;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <PremiumHeader
        title={`Hello, ${name.split(' ')[0]}`}
        subtitle="Your learning command center"
        badge="Student"
      />

      <View style={styles.grid}>
        <StatCard label="Subjects" value={String(stats.subjects)} />
        <StatCard label="Content" value={String(stats.content)} />
        <StatCard label="Quizzes" value={String(stats.quizzes)} />
        <StatCard label="Streak" value={`${streak}d`} accent />
      </View>

      <Text style={styles.section}>Quick access</Text>
      <Pressable style={styles.tile} onPress={() => router.push('/student/ott')}>
        <Text style={styles.tileTitle}>Viswam OTT</Text>
        <Text style={styles.tileSub}>Stream class videos — premium catalog</Text>
      </Pressable>
      <Pressable style={styles.tile} onPress={() => router.push('/student/periods')}>
        <Text style={styles.tileTitle}>Learning periods</Text>
        <Text style={styles.tileSub}>Timetable — textbooks & videos per period</Text>
      </Pressable>
      <Pressable style={styles.tile} onPress={() => router.push('/student/learn')}>
        <Text style={styles.tileTitle}>Learning paths</Text>
        <Text style={styles.tileSub}>YouTube lessons & subject journeys</Text>
      </Pressable>
    </ScrollView>
  );
}

function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <View style={[styles.stat, accent && styles.statAccent]}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
  },
  stat: {
    width: '47%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statAccent: { borderColor: 'rgba(0,168,107,0.4)' },
  statValue: { fontSize: 24, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  section: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  tile: {
    marginHorizontal: spacing.md,
    marginBottom: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tileTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  tileSub: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
});
