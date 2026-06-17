import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatBytes } from '@/src/lib/ott-offline';
import type { OttQuotaResetRequest, OttUsageReport } from '@/src/lib/ott-api';
import { Colors } from '@/constants/Colors';
import { Typography } from '@/constants/Styles';

type Props = {
  usage: OttUsageReport | null;
  loading?: boolean;
  perUserGb?: number;
  showRequestReset?: boolean;
  pendingRequest?: OttQuotaResetRequest | null;
  requesting?: boolean;
  onRequestReset?: (message: string) => void;
};

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  } catch {
    return '—';
  }
}

export function OttUsageSectionNative({
  usage,
  loading,
  perUserGb,
  showRequestReset = false,
  pendingRequest = null,
  requesting = false,
  onRequestReset,
}: Props) {
  const [message, setMessage] = useState('');
  if (loading) {
    return (
      <View style={styles.box}>
        <ActivityIndicator color={Colors.primary} />
        <Text style={styles.muted}>Loading usage…</Text>
      </View>
    );
  }

  if (!usage) {
    return (
      <View style={styles.box}>
        <Text style={styles.muted}>Usage data unavailable.</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Your data usage</Text>
      <Text style={styles.sub}>
        Month {usage.downloads.monthKey}
        {perUserGb ? ` · ${perUserGb} GB/month limit` : ''}
      </Text>

      {showRequestReset ? (
        <View style={styles.requestBox}>
          <Text style={styles.requestTitle}>Need more download quota this month?</Text>
          {pendingRequest ? (
            <Text style={styles.requestPending}>
              Reset request pending. Super admin will review it from Requests.
            </Text>
          ) : (
            <>
              <TextInput
                value={message}
                onChangeText={setMessage}
                placeholder="Optional message for super admin"
                placeholderTextColor={Colors.muted}
                style={styles.requestInput}
                multiline
              />
              <Pressable
                style={[styles.requestBtn, requesting && styles.requestBtnDisabled]}
                disabled={requesting}
                onPress={() => onRequestReset?.(message)}
              >
                {requesting ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.requestBtnText}>Request quota reset</Text>
                )}
              </Pressable>
            </>
          )}
        </View>
      ) : null}

      <View style={styles.statRow}>
        <View style={styles.stat}>
          <Text style={styles.statLabel}>This month</Text>
          <Text style={styles.statValue}>{formatBytes(usage.downloads.monthBytes)}</Text>
          <Text style={styles.statHint}>{usage.downloads.monthCount} download(s)</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statLabel}>All-time DL</Text>
          <Text style={styles.statValue}>{formatBytes(usage.downloads.allTimeBytes)}</Text>
          <Text style={styles.statHint}>{usage.downloads.count} video(s)</Text>
        </View>
        <View style={[styles.stat, styles.statSky]}>
          <Text style={styles.statLabel}>Stream views</Text>
          <Text style={styles.statValue}>{usage.streams.totalViews}</Text>
          <Text style={styles.statHint}>
            {usage.streams.maxViewsPerVideo != null
              ? `Limit ${usage.streams.maxViewsPerVideo}/video`
              : 'Unlimited/video'}
          </Text>
        </View>
      </View>

      {usage.downloads.items.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Ionicons name="download-outline" size={16} color={Colors.primary} />
            <Text style={styles.sectionTitle}>Downloads by video</Text>
          </View>
          {usage.downloads.items.map((row) => (
            <View key={`dl-${row.contentId}`} style={styles.row}>
              <Text style={styles.rowTitle} numberOfLines={2}>
                {row.title}
              </Text>
              <Text style={styles.rowMeta}>
                {formatBytes(row.bytes)} · {row.monthKey} · {formatDate(row.downloadedAt)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {usage.streams.items.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Ionicons name="eye-outline" size={16} color="#0369a1" />
            <Text style={styles.sectionTitle}>Streams by video</Text>
          </View>
          {usage.streams.items.map((row) => (
            <View key={`st-${row.contentId}`} style={styles.row}>
              <Text style={styles.rowTitle} numberOfLines={2}>
                {row.title}
              </Text>
              <Text style={styles.rowMeta}>
                {row.maxViews != null
                  ? `${row.viewsUsed} / ${row.maxViews} views`
                  : `${row.viewsUsed} views (unlimited)`}
                {row.viewsRemaining === 0 ? ' · limit reached' : ''}
                {' · '}
                {formatDate(row.lastViewedAt)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {usage.downloads.items.length === 0 && usage.streams.items.length === 0 ? (
        <Text style={styles.muted}>No downloads or streams recorded yet.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, paddingBottom: 8 },
  box: { padding: 16, alignItems: 'center', gap: 8 },
  heading: { fontSize: 16, fontWeight: '800', color: Colors.primary },
  sub: { ...Typography.meta, color: Colors.muted },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: {
    flex: 1,
    minWidth: 100,
    backgroundColor: '#f8f6f1',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e0d9ce',
  },
  statSky: { backgroundColor: '#f0f9ff', borderColor: '#bae6fd' },
  statLabel: { fontSize: 10, fontWeight: '700', color: Colors.muted, textTransform: 'uppercase' },
  statValue: { fontSize: 15, fontWeight: '800', color: Colors.primary, marginTop: 4 },
  statHint: { fontSize: 10, color: Colors.muted, marginTop: 2 },
  section: { marginTop: 4, gap: 6 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: Colors.text },
  row: {
    backgroundColor: Colors.card,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rowTitle: { fontSize: 13, fontWeight: '600', color: Colors.text },
  rowMeta: { fontSize: 11, color: Colors.muted, marginTop: 4 },
  muted: { fontSize: 13, color: Colors.muted, textAlign: 'center' },
  requestBox: {
    backgroundColor: '#fffbeb',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#fcd34d',
    padding: 10,
    gap: 8,
  },
  requestTitle: { fontSize: 13, fontWeight: '700', color: '#92400e' },
  requestPending: { fontSize: 12, color: '#b45309', lineHeight: 18 },
  requestInput: {
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fde68a',
    padding: 8,
    fontSize: 13,
    color: Colors.text,
    minHeight: 56,
    textAlignVertical: 'top',
  },
  requestBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  requestBtnDisabled: { opacity: 0.6 },
  requestBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
});
