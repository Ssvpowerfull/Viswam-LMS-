import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingView } from '@/src/components/LoadingView';
import { ChipRow, SaButton, SaMessage, SectionTitle } from '@/src/components/super-admin/form-ui';
import {
  approveSuperAdminQuotaResetRequest,
  fetchSuperAdminQuotaResetRequests,
  rejectSuperAdminQuotaResetRequest,
  type OttQuotaResetRequest,
} from '@/src/lib/super-admin/quota-requests';
import { colors, spacing } from '@/src/theme';

type StatusFilter = 'pending' | 'approved' | 'rejected' | 'all';

function formatWhen(iso?: string | null) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return '-';
  }
}

export function SuperAdminQuotaRequestsManager() {
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<OttQuotaResetRequest[]>([]);
  const [msg, setMsg] = useState('');
  const [actingId, setActingId] = useState<string | null>(null);

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setRows(await fetchSuperAdminQuotaResetRequests(status));
    } catch (err) {
      // clear the previous status filter's rows so they never show under the new one
      setRows([]);
      setLoadError(loadErrorMessage(err, 'quota requests'));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  const approve = (row: OttQuotaResetRequest) => {
    Alert.alert(
      'Approve quota reset?',
      `Clear counted OTT downloads for ${row.schoolName || 'this school'} (${row.monthKey})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve & reset',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setActingId(row._id);
              const res = await approveSuperAdminQuotaResetRequest(row._id);
              setActingId(null);
              if (res.ok) {
                setMsg(res.message || 'Quota reset approved');
                void load();
              } else {
                setMsg(res.message || 'Approve failed');
              }
            })();
          },
        },
      ],
    );
  };

  const reject = (row: OttQuotaResetRequest) => {
    Alert.alert('Reject request?', `Decline quota reset for ${row.schoolName || 'this school'}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reject',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setActingId(row._id);
            const res = await rejectSuperAdminQuotaResetRequest(row._id);
            setActingId(null);
            if (res.ok) {
              setMsg('Request rejected');
              void load();
            } else {
              setMsg(res.message || 'Reject failed');
            }
          })();
        },
      },
    ]);
  };

  if (loading && !rows.length) return <LoadingView label="Loading requests…" />;

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.content}>
      <SaMessage text={msg} type={msg.includes('fail') ? 'error' : msg ? 'ok' : 'info'} />

      <SectionTitle>Filter</SectionTitle>
      <ChipRow
        items={(
          [
            { id: 'pending', label: 'Pending' },
            { id: 'approved', label: 'Approved' },
            { id: 'rejected', label: 'Rejected' },
            { id: 'all', label: 'All' },
          ] as { id: StatusFilter; label: string }[]
        ).map((x) => ({ id: x.id, label: x.label }))}
        selected={status}
        onSelect={(id) => setStatus(id as StatusFilter)}
      />

      <SaButton label="Refresh" variant="outline" onPress={() => void load()} loading={loading} />

      {loadError ? (
        <LoadErrorView message={loadError} onRetry={() => void load()} />
      ) : !rows.length ? (
        <Text style={styles.empty}>No {status === 'all' ? '' : status} requests.</Text>
      ) : (
        rows.map((row) => (
          <View key={row._id} style={styles.card}>
            <Text style={styles.title}>{row.schoolName || 'School'}</Text>
            <Text style={styles.meta}>
              {row.monthKey} · {row.requestedByName || row.requestedByEmail || row.requestedByRole}
            </Text>
            <Text style={styles.meta}>{formatWhen(row.createdAt)}</Text>
            <Text style={styles.badge}>{row.status}</Text>
            {row.message ? <Text style={styles.message}>{row.message}</Text> : null}
            {row.status === 'pending' ? (
              <View style={styles.actions}>
                <SaButton
                  label="Approve & reset"
                  variant="danger"
                  loading={actingId === row._id}
                  onPress={() => approve(row)}
                />
                <SaButton
                  label="Reject"
                  variant="outline"
                  disabled={actingId === row._id}
                  onPress={() => reject(row)}
                />
              </View>
            ) : null}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  empty: { textAlign: 'center', color: colors.textMuted, marginTop: spacing.lg },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 6,
  },
  title: { fontSize: 16, fontWeight: '800', color: colors.navy },
  meta: { fontSize: 12, color: colors.textMuted },
  badge: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: colors.emerald,
  },
  message: {
    fontSize: 13,
    color: colors.text,
    backgroundColor: '#f8fafc',
    padding: 8,
    borderRadius: 8,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
});
