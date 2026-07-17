import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { SaMessage } from '@/src/components/super-admin/form-ui';
import { SaPanel, SaStatCard } from '@/src/components/super-admin/premium-ui';
import {
  fetchSuperAdminBilling,
  formatBillingDate,
  formatInr,
  type BillingPayload,
  type PaymentRow,
  type SubscriptionRow,
} from '@/src/lib/super-admin/billing';
import { colors, spacing } from '@/src/theme';

type Tab = 'payments' | 'subscriptions';

function StatusPill({ status }: { status: string }) {
  const s = (status || '').toLowerCase();
  const good = s === 'captured' || s === 'active' || s === 'authenticated';
  const bad = s === 'failed' || s === 'cancelled' || s === 'halted';
  return (
    <View
      style={[
        styles.pill,
        good ? styles.pillGood : bad ? styles.pillBad : styles.pillMuted,
      ]}
    >
      <Text style={styles.pillText}>{status || '-'}</Text>
    </View>
  );
}

function PaymentCard({ row }: { row: PaymentRow }) {
  return (
    <View style={styles.rowCard}>
      <View style={styles.rowTop}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {formatInr(row.amount)}
        </Text>
        <StatusPill status={row.status} />
      </View>
      <Text style={styles.rowMeta}>{formatBillingDate(row.createdAt)}</Text>
      <Text style={styles.rowSub} numberOfLines={1}>
        {row.method} · {row.email}
      </Text>
      <Text style={styles.rowMono} numberOfLines={1}>
        {row.id}
      </Text>
    </View>
  );
}

function SubscriptionCard({ row }: { row: SubscriptionRow }) {
  return (
    <View style={styles.rowCard}>
      <View style={styles.rowTop}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {row.planId}
        </Text>
        <StatusPill status={row.status} />
      </View>
      <Text style={styles.rowMeta}>
        {formatBillingDate(row.currentStart)} → {formatBillingDate(row.currentEnd)}
      </Text>
      <Text style={styles.rowSub}>
        Paid {row.paidCount ?? '-'} · Remaining {row.remainingCount ?? '-'}
      </Text>
      <Text style={styles.rowMono} numberOfLines={1}>
        {row.id}
      </Text>
    </View>
  );
}

export function SuperAdminSubscriptionsManager() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>('payments');
  const [error, setError] = useState('');
  const [data, setData] = useState<BillingPayload | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    const res = await fetchSuperAdminBilling();
    if (!res.ok) setError(res.message || 'Failed to load billing data');
    setData(res.data);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return <LoadingView label="Loading billing…" />;
  }

  const billing = data!;

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Pressable style={styles.refreshBtn} onPress={() => void load(true)} disabled={refreshing}>
        <Ionicons name="refresh" size={18} color={colors.emerald} />
        <Text style={styles.refreshText}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
      </Pressable>

      {error ? <SaMessage text={error} type="error" /> : null}

      {!billing.razorpayConfigured ? (
        <SaMessage
          text="Razorpay is not connected on the server. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to backend .env, then restart the API."
          type="info"
        />
      ) : null}

      {billing.razorpayError ? (
        <SaMessage text={`Razorpay error: ${billing.razorpayError}`} type="error" />
      ) : null}

      <View style={styles.statsGrid}>
        <SaStatCard
          label="Captured revenue"
          value={formatInr(billing.summary.capturedAmountInr)}
          icon="cash-outline"
          accent="emerald"
          valueSingleLine
        />
        <SaStatCard
          label="Payments"
          value={billing.summary.paymentsListed}
          icon="card-outline"
          accent="sky"
        />
        <SaStatCard
          label="Subscriptions"
          value={billing.summary.subscriptionsListed}
          icon="repeat-outline"
          accent="gold"
        />
        <SaStatCard
          label="Active subs"
          value={billing.summary.activeSubscriptions}
          icon="wallet-outline"
          accent="navy"
        />
      </View>

      <View style={styles.tabs}>
        {(['payments', 'subscriptions'] as Tab[]).map((key) => (
          <Pressable
            key={key}
            style={[styles.tab, tab === key && styles.tabActive]}
            onPress={() => setTab(key)}
          >
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>
              {key === 'payments' ? 'Payments' : 'Subscriptions'}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'payments' ? (
        <SaPanel title="Recent payments">
          {billing.payments.length === 0 ? (
            <Text style={styles.empty}>
              No payments returned. Complete a test payment in Razorpay or check dashboard settings.
            </Text>
          ) : (
            billing.payments.map((p) => <PaymentCard key={p.id} row={p} />)
          )}
        </SaPanel>
      ) : (
        <SaPanel title="Subscriptions">
          {billing.subscriptions.length === 0 ? (
            <Text style={styles.empty}>
              No subscriptions yet. Create plans in the Razorpay dashboard or your checkout flow.
            </Text>
          ) : (
            billing.subscriptions.map((s) => <SubscriptionCard key={s.id} row={s} />)
          )}
        </SaPanel>
      )}

      <Pressable
        style={styles.razorpayLink}
        onPress={() => void Linking.openURL('https://dashboard.razorpay.com/')}
      >
        <Ionicons name="open-outline" size={18} color={colors.emerald} />
        <Text style={styles.razorpayLinkText}>Open Razorpay dashboard</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  refreshText: {
    color: colors.emerald,
    fontWeight: '700',
    fontSize: 14,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: 'rgba(0,168,107,0.12)',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.emerald,
  },
  rowCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    backgroundColor: '#fff',
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
    color: colors.navy,
  },
  rowMeta: {
    marginTop: 4,
    fontSize: 12,
    color: colors.textMuted,
  },
  rowSub: {
    marginTop: 4,
    fontSize: 13,
    color: colors.text,
  },
  rowMono: {
    marginTop: 6,
    fontSize: 11,
    color: colors.textMuted,
    fontFamily: 'monospace',
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pillGood: { backgroundColor: 'rgba(0,168,107,0.15)' },
  pillBad: { backgroundColor: 'rgba(220,38,38,0.12)' },
  pillMuted: { backgroundColor: 'rgba(100,116,139,0.12)' },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.navy,
    textTransform: 'capitalize',
  },
  empty: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: spacing.md,
  },
  razorpayLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.emerald,
  },
  razorpayLinkText: {
    color: colors.emerald,
    fontWeight: '700',
    fontSize: 14,
  },
});
