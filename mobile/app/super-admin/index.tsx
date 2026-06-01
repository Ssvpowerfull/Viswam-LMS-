import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { SuperAdminModuleGrid } from '@/src/components/SuperAdminModuleGrid';
import {
  SaActionTile,
  SaPageHeader,
  SaStatCard,
} from '@/src/components/super-admin/premium-ui';
import { useAuth } from '@/src/lib/auth';
import { saFetch } from '@/src/lib/super-admin/fetch';
import { colors, spacing } from '@/src/theme';

type DashboardStats = {
  totalStudents?: number;
  totalTeachers?: number;
  totalAdmins?: number;
  passRate?: number;
  activeStudents?: number;
  activeStudentsPercentage?: number;
  activeVideos?: number;
  contentEngagement?: number;
};

export default function SuperAdminHome() {
  const router = useRouter();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>({});

  useEffect(() => {
    void (async () => {
      const res = await saFetch<DashboardStats>('/api/super-admin/dashboard/stats');
      if (res.ok && res.data) setStats(res.data);
      setLoading(false);
    })();
  }, []);

  if (loading) return <LoadingView label="Loading command center…" />;

  const firstName = (user?.fullName || 'Super Admin').split(' ')[0];

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <SaPageHeader
        eyebrow="Command center"
        title={`Welcome back, ${firstName}`}
        subtitle="Manage products, schools, content, and analytics from one place."
        badge="Live"
      />

      <View style={styles.statsGrid}>
        <SaStatCard
          label="Total students"
          value={(stats.totalStudents ?? 0).toLocaleString()}
          hint="Across all schools"
          icon="school-outline"
          accent="emerald"
        />
        <SaStatCard
          label="School admins"
          value={(stats.totalAdmins ?? 0).toLocaleString()}
          icon="business-outline"
          accent="navy"
        />
        <SaStatCard
          label="Pass rate"
          value={`${Math.round(stats.passRate ?? 0)}%`}
          icon="stats-chart-outline"
          accent="gold"
        />
        <SaStatCard
          label="Active learners"
          value={`${(stats.activeStudents ?? 0).toLocaleString()} (${stats.activeStudentsPercentage ?? 0}%)`}
          icon="pulse-outline"
          accent="sky"
        />
      </View>

      <Text style={styles.section}>Quick actions</Text>
      <View style={styles.actions}>
        <SaActionTile
          title="Product catalog"
          subtitle="Define products schools subscribe to"
          icon="layers-outline"
          accent="navy"
          onPress={() => router.push('/super-admin/products')}
        />
        <SaActionTile
          title="Subject & content"
          subtitle="Curriculum, uploads, and learning paths"
          icon="library-outline"
          accent="sky"
          onPress={() => router.push('/super-admin/content')}
        />
        <SaActionTile
          title="Analytics"
          subtitle="Platform usage and performance"
          icon="stats-chart-outline"
          accent="emerald"
          onPress={() => router.push('/super-admin/analytics')}
        />
        <SaActionTile
          title="Viswam OTT studio"
          subtitle="Upload and manage streaming catalog"
          icon="play-circle-outline"
          accent="emerald"
          onPress={() => router.push('/super-admin/ott-studio')}
        />
      </View>

      <Text style={styles.section}>All modules</Text>
      <SuperAdminModuleGrid hideDashboard />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.md,
    justifyContent: 'space-between',
  },
  section: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.textMuted,
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  actions: { paddingHorizontal: spacing.md },
});
