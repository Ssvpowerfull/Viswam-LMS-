import { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { apiFetch } from '@/src/lib/api';
import { DsText, useTheme } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { Colors } from '@/constants/Colors';

type Volume = {
  id: string;
  label: string;
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  availableBytes: number;
  usedPercent: number;
};

type Snapshot = {
  updatedAt: string;
  volumes: Volume[];
};

const POLL_MS = 10_000;

function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / 1024 ** 2;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function ServerStoragePanel() {
  const { theme } = useTheme();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<{ success?: boolean; data?: Snapshot; message?: string }>(
      '/api/super-admin/dashboard/storage',
      { cache: 'no-store' },
    );
    if (!res.ok || !res.data?.data?.volumes?.length) {
      setError(res.message || res.data?.message || 'Could not read server storage');
      return;
    }
    setSnapshot(res.data.data);
    setError(null);
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void load();
    }, POLL_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [load]);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}
    >
      <View style={styles.header}>
        <Ionicons name="server-outline" size={18} color={Colors.primary} />
        <DsText variant="label" style={styles.title}>
          Server disk
        </DsText>
        <DsText variant="caption" style={styles.live}>
          Live
        </DsText>
      </View>
      <DsText variant="caption">Files in DigitalOcean Spaces are not counted here.</DsText>
      {!snapshot && error ? (
        <DsText variant="caption" style={styles.error}>
          {error}
        </DsText>
      ) : null}
      {!snapshot && !error ? (
        <DsText variant="caption">Reading server disk…</DsText>
      ) : null}
      {snapshot?.volumes.map((volume) => (
        <View key={volume.id} style={styles.volume}>
          <DsText variant="label">{volume.label}</DsText>
          <View style={styles.grid}>
            <Figure label="Total" value={formatStorageBytes(volume.totalBytes)} />
            <Figure label="Used" value={formatStorageBytes(volume.usedBytes)} />
            <Figure label="Free" value={formatStorageBytes(volume.freeBytes)} />
            <Figure
              label="Available"
              value={formatStorageBytes(volume.availableBytes)}
              danger={volume.usedPercent >= 90}
            />
          </View>
          <View style={styles.track}>
            <View
              style={[
                styles.fill,
                {
                  width: `${Math.min(100, Math.max(0, volume.usedPercent))}%`,
                  backgroundColor: volume.usedPercent >= 90 ? '#dc2626' : Colors.success,
                },
              ]}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

function Figure({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <View style={styles.figure}>
      <DsText variant="caption" style={styles.figureLabel}>
        {label}
      </DsText>
      <DsText variant="label" style={danger ? styles.danger : undefined}>
        {value}
      </DsText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: layout.screenPadding,
    marginTop: spacing['3'],
    marginBottom: spacing['2'],
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  title: { flex: 1, fontWeight: '800' },
  live: { color: Colors.success, fontWeight: '700' },
  error: { color: '#b91c1c' },
  volume: { marginTop: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  figure: { width: '50%', marginBottom: 8 },
  figureLabel: { textTransform: 'uppercase', letterSpacing: 0.4 },
  danger: { color: '#b91c1c' },
  track: {
    height: 8,
    borderRadius: 99,
    backgroundColor: '#e2e8f0',
    overflow: 'hidden',
    marginTop: 4,
  },
  fill: { height: '100%', borderRadius: 99 },
});
