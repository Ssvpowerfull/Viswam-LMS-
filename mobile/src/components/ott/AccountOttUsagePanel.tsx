import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { OttUsageSectionNative } from '@/src/components/ott/OttUsageSectionNative';
import {
  fetchOttQuota,
  fetchOttUsage,
  type OttAudience,
  type OttQuotaStatus,
  type OttUsageReport,
} from '@/src/lib/ott-api';
import { STREAMING_BORDER, STREAMING_TEXT_MUTED } from '@/src/theme/streaming';

type Props = {
  audience: OttAudience;
  /** Hide outer headings when shown inside a sheet. */
  embedded?: boolean;
};

/** OTT data usage - shown on Account instead of OTT tab. */
export function AccountOttUsagePanel({ audience, embedded = false }: Props) {
  const [usage, setUsage] = useState<OttUsageReport | null>(null);
  const [quota, setQuota] = useState<OttQuotaStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [usageRes, quotaRes] = await Promise.all([
      fetchOttUsage(audience),
      fetchOttQuota(audience),
    ]);
    setUsage(usageRes);
    setQuota(quotaRes);
    setLoading(false);
  }, [audience]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={[styles.wrap, embedded && styles.wrapEmbedded]}>
      {!embedded ? (
        <>
          <Text style={styles.sectionTitle}>Data usage</Text>
          <Text style={styles.sectionSub}>
            Downloads and streaming for your login — same on every device
          </Text>
        </>
      ) : (
        <Text style={styles.sectionSub}>Downloads and streaming for your school account</Text>
      )}
      <OttUsageSectionNative
        usage={usage}
        loading={loading}
        perUserGb={quota?.schoolMonthlyDownloadGB}
        variant="dark"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: STREAMING_BORDER,
    gap: 8,
  },
  wrapEmbedded: {
    marginTop: 0,
    paddingTop: 0,
    borderTopWidth: 0,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
  },
  sectionSub: {
    color: STREAMING_TEXT_MUTED,
    fontSize: 13,
    marginBottom: 4,
  },
});
