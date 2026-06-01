import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { LoadingView } from '@/src/components/LoadingView';
import { SaStatCard } from '@/src/components/super-admin/premium-ui';
import { saFetch } from '@/src/lib/super-admin/fetch';
import { spacing } from '@/src/theme';

type Stats = {
  totalStudents?: number;
  totalTeachers?: number;
  totalAdmins?: number;
  activeVideos?: number;
  passRate?: number;
  contentEngagement?: number;
  activeStudents?: number;
  activeStudentsPercentage?: number;
};

export default function SuperAdminAnalytics() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<Stats>({});

  useEffect(() => {
    void (async () => {
      const [dash, rt] = await Promise.all([
        saFetch<Stats>('/api/super-admin/dashboard/stats'),
        saFetch<Stats>('/api/super-admin/analytics/realtime'),
      ]);
      const s = dash.ok ? dash.data : {};
      const r = rt.ok ? rt.data : {};
      setStats({
        totalStudents: Number(s.totalStudents ?? r.totalStudents ?? 0),
        totalTeachers: Number(s.totalTeachers ?? r.totalTeachers ?? 0),
        totalAdmins: Number(s.totalAdmins ?? r.totalAdmins ?? 0),
        activeVideos: Number(s.activeVideos ?? 0),
        passRate: Number(s.passRate ?? 0),
        contentEngagement: Number(s.contentEngagement ?? 0),
        activeStudents: Number(s.activeStudents ?? 0),
        activeStudentsPercentage: Number(s.activeStudentsPercentage ?? 0),
      });
      setLoading(false);
    })();
  }, []);

  if (loading) return <LoadingView label="Loading analytics…" />;

  return (
    <SuperAdminScreenShell
      title="Analytics"
      subtitle="Platform insights — same data as web dashboard"
      eyebrow="Insights"
    >
      <View style={styles.grid}>
        <SaStatCard
          label="Students"
          value={(stats.totalStudents ?? 0).toLocaleString()}
          icon="school-outline"
          accent="emerald"
        />
        <SaStatCard
          label="Teachers"
          value={(stats.totalTeachers ?? 0).toLocaleString()}
          icon="people-outline"
          accent="sky"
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
          icon="trending-up-outline"
          accent="gold"
        />
        <SaStatCard
          label="Active videos"
          value={stats.activeVideos ?? 0}
          icon="videocam-outline"
          accent="emerald"
        />
        <SaStatCard
          label="Engagement"
          value={`${Math.round(stats.contentEngagement ?? 0)}%`}
          icon="pulse-outline"
          accent="sky"
        />
        <SaStatCard
          label="Active learners"
          value={`${(stats.activeStudents ?? 0).toLocaleString()} (${stats.activeStudentsPercentage ?? 0}%)`}
          icon="flash-outline"
          accent="navy"
        />
      </View>
    </SuperAdminScreenShell>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.md,
    justifyContent: 'space-between',
    marginBottom: 8,
  },
});
