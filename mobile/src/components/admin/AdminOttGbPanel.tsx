import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fetchOttQuota } from '@/src/lib/ott-api';
import { formatBytes } from '@/src/lib/ott-offline';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { DsText } from '@/src/design-system';

/** Read-only monthly quota — limits are set by super admin (default 10 GB). */
export function AdminOttGbPanel() {
  const [loading, setLoading] = useState(true);
  const [quota, setQuota] = useState<{
    monthKey: string;
    schoolMonthlyDownloadGB: number;
    schoolBytesUsed: number;
    schoolBytesRemaining: number;
    downloadsEnabled: boolean;
    canDownloadMore?: boolean;
    adminBytesUsed?: number;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setQuota(await fetchOttQuota('admin'));
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <View style={styles.panel}>
        <DsText variant="body" color="muted">
          Loading monthly quota…
        </DsText>
      </View>
    );
  }

  if (!quota) {
    return (
      <View style={styles.panel}>
        <DsText variant="body" color="muted">
          Quota unavailable. Ask super admin to enable OTT for your school.
        </DsText>
      </View>
    );
  }

  const totalBytes = quota.schoolMonthlyDownloadGB * 1024 * 1024 * 1024;
  const usedPct = totalBytes > 0 ? Math.min(100, (quota.schoolBytesUsed / totalBytes) * 100) : 0;

  return (
    <View style={styles.panel}>
      <DsText variant="h3">Monthly download quota</DsText>
      <DsText variant="caption" color="muted" style={styles.hint}>
        You get {quota.schoolMonthlyDownloadGB} GB per month (set by super admin). Resets each calendar
        month.
      </DsText>

      <View style={styles.meter}>
        <View style={styles.meterTrack}>
          <View style={[styles.meterFill, { width: `${usedPct}%` }]} />
        </View>
        <Text style={styles.meterPct}>{usedPct.toFixed(0)}% used</Text>
      </View>

      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Your limit</Text>
        <Text style={styles.statValue}>{quota.schoolMonthlyDownloadGB} GB</Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Downloaded</Text>
        <Text style={styles.statValue}>{formatBytes(quota.schoolBytesUsed)}</Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Remaining</Text>
        <Text style={[styles.statValue, styles.statHighlight]}>
          {formatBytes(quota.schoolBytesRemaining)}
        </Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Month</Text>
        <Text style={styles.statValue}>{quota.monthKey || '—'}</Text>
      </View>
      <View style={styles.statRow}>
        <Text style={styles.statLabel}>Downloads</Text>
        <Text style={styles.statValue}>{quota.downloadsEnabled ? 'Enabled' : 'Disabled'}</Text>
      </View>
      {typeof quota.adminBytesUsed === 'number' &&
      quota.adminBytesUsed !== quota.schoolBytesUsed ? (
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>Your downloads</Text>
          <Text style={styles.statValue}>{formatBytes(quota.adminBytesUsed)}</Text>
        </View>
      ) : null}
      {quota.canDownloadMore === false && quota.downloadsEnabled !== false ? (
        <Text style={styles.warn}>Your quota is full — new downloads blocked until next month.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginHorizontal: layout.screenPadding,
    marginBottom: spacing['4'],
    padding: spacing['4'],
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    gap: 10,
  },
  hint: { marginBottom: 4 },
  meter: { gap: 6, marginVertical: 4 },
  meterTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.surfaceSubtle,
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: 5,
  },
  meterPct: { fontSize: 11, color: Colors.textSecondary, fontWeight: '600' },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statLabel: { fontSize: 13, color: Colors.textSecondary },
  statValue: { fontSize: 14, fontWeight: '700', color: Colors.text },
  statHighlight: { color: Colors.success },
  warn: { fontSize: 12, color: '#b91c1c', fontWeight: '600', marginTop: 4 },
});
