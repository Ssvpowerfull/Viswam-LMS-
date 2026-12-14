import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { LoadingView } from '@/src/components/LoadingView';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { OttSchoolAccessEditor } from '@/src/components/OttSchoolAccessEditor';
import {
  ChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import {
  fetchOttSchools,
  fetchSchoolOttAccessVideos,
  fetchSchoolOttQuota,
  fetchSchoolOttRestrictions,
  resetSchoolOttQuota,
  saveSchoolOttRestrictions,
  type OttSchoolRow,
  type SchoolOttQuota,
} from '@/src/lib/super-admin/ott';
import {
  normalizeOttRestrictionsForSave,
  type OttDeliveryMode,
  type OttRestrictionsPayload,
  type VideoForAccess,
} from '@/src/lib/ott-restrictions';
import { formatBytes } from '@/src/lib/ott-offline';
import { OTT_PLAN_OPTIONS, OTT_STATUS_OPTIONS } from '@/src/lib/school-form-options';
import { colors, spacing } from '@/src/theme';
import { mergeListOnRefresh } from '@/src/lib/super-admin/product-code';

const DEFAULT_GB = 10;

function schoolLabel(s: OttSchoolRow) {
  return s.schoolName || s.name || s.email || 'School';
}

export function SuperAdminOttAccessManager() {
  const [bootLoading, setBootLoading] = useState(true);
  const schoolLoadGen = useRef(0);
  const [detailsReload, setDetailsReload] = useState(0);
  const [schools, setSchools] = useState<OttSchoolRow[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [restrictions, setRestrictions] = useState<OttRestrictionsPayload | null>(null);
  const [quota, setQuota] = useState<SchoolOttQuota | null>(null);
  const [videos, setVideos] = useState<VideoForAccess[]>([]);
  const [videosMessage, setVideosMessage] = useState('');
  const [videosLoading, setVideosLoading] = useState(false);
  // tone comes from the outcome, not from guessing at the message text (HUI-007)
  const [msg, setMsgText] = useState('');
  const [msgIsError, setMsgIsError] = useState(false);
  const setMsg = (text: string, isError = false) => {
    setMsgText(text);
    setMsgIsError(isError);
  };
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  const [schoolsError, setSchoolsError] = useState('');
  const loadBase = useCallback(async () => {
    setBootLoading(true);
    setSchoolsError('');
    try {
      const sch = await fetchOttSchools();
      setSchools(sch);
      setSchoolId((prev) => prev || sch[0]?._id || '');
    } catch (err) {
      setSchoolsError(loadErrorMessage(err, 'schools'));
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (!schoolId) {
      setRestrictions(null);
      setQuota(null);
      setVideos([]);
      setVideosMessage('');
      return;
    }
    setRestrictions(null);
    setQuota(null);
    setVideos([]);
    setVideosMessage('');
    const gen = ++schoolLoadGen.current;
    void (async () => {
      setMsg('');
      setVideosLoading(true);
      try {
        const [data, q, access] = await Promise.all([
          fetchSchoolOttRestrictions(schoolId),
          fetchSchoolOttQuota(schoolId),
          fetchSchoolOttAccessVideos(schoolId),
        ]);
        if (gen !== schoolLoadGen.current) return;
        setRestrictions(data);
        setQuota(q);
        setVideos((prev) => mergeListOnRefresh(prev, access.videos, true));
        setVideosMessage(access.message || '');
      } finally {
        if (gen === schoolLoadGen.current) setVideosLoading(false);
      }
    })();
  }, [schoolId, detailsReload]);

  const schoolItems = useMemo(
    () => schools.map((s) => ({ id: s._id, label: schoolLabel(s) })),
    [schools],
  );

  const save = async () => {
    if (!schoolId || !restrictions) {
      setMsg('Select a school first', true);
      return;
    }
    // 0 used to be stored but enforced as the default, negatives stayed in effect (HUI-008); backend also rejects
    if (!(Number(restrictions.limits?.schoolMonthlyDownloadGB ?? DEFAULT_GB) > 0)) {
      setMsg('Monthly download quota must be greater than 0 GB', true);
      return;
    }
    setSaving(true);
    const res = await saveSchoolOttRestrictions(
      schoolId,
      normalizeOttRestrictionsForSave(restrictions),
    );
    setSaving(false);
    if (res.ok) {
      if (res.data) setRestrictions(res.data);
      setMsg('GB limits & access saved');
      setQuota(await fetchSchoolOttQuota(schoolId));
    } else {
      setMsg(res.message || 'Save failed', true);
    }
  };

  const confirmReset = () => {
    if (!schoolId) return;
    Alert.alert(
      'Reset monthly quota?',
      'Clears all counted OTT downloads for this school for the current calendar month. Each user can download again within their personal GB limit.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset quota',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setResetting(true);
              const res = await resetSchoolOttQuota(schoolId);
              setResetting(false);
              if (res.ok) {
                setMsg(res.message || 'Quota reset');
                setQuota(await fetchSchoolOttQuota(schoolId));
              } else {
                setMsg(res.message || 'Reset failed', true);
              }
            })();
          },
        },
      ],
    );
  };

  if (bootLoading) return <LoadingView label="Loading schools…" />;

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.content}>
      <SaMessage text={msg} type={msgIsError ? 'error' : msg ? 'ok' : 'info'} />

      {schoolItems.length ? (
        <>
          <SectionTitle>School</SectionTitle>
          <OttFilterDropdown
            label="Select school"
            value={schoolId}
            options={schoolItems.map((s) => ({ value: s.id, label: s.label }))}
            onChange={setSchoolId}
          />
        </>
      ) : schoolsError ? (
        <LoadErrorView message={schoolsError} onRetry={() => void loadBase()} />
      ) : (
        <Text style={styles.empty}>No schools with OTT access yet.</Text>
      )}

      {restrictions && schoolId ? (
        <>
          {quota ? (
            <View style={styles.quotaCard}>
              <Text style={styles.quotaTitle}>This month ({quota.monthKey})</Text>
              <Text style={styles.quotaLine}>
                Per user: {quota.schoolMonthlyDownloadGB} GB/month · School total downloaded:{' '}
                {formatBytes(quota.schoolAggregateBytesUsed ?? quota.schoolBytesUsed)}
              </Text>
              <SaButton
                label="Reset quota for this month"
                variant="danger"
                onPress={confirmReset}
                loading={resetting}
              />
            </View>
          ) : null}

          <Text style={styles.miniLabel}>Plan</Text>
          <ChipRow
            items={OTT_PLAN_OPTIONS.map((p) => ({ id: p, label: p }))}
            selected={restrictions.plan || 'basic'}
            onSelect={(plan) => setRestrictions((r) => (r ? { ...r, plan } : r))}
          />
          <Text style={styles.miniLabel}>Status</Text>
          <ChipRow
            items={OTT_STATUS_OPTIONS.map((s) => ({ id: s.value, label: s.label }))}
            selected={restrictions.status || 'active'}
            onSelect={(status) => setRestrictions((r) => (r ? { ...r, status } : r))}
          />

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Downloads enabled</Text>
            <Switch
              value={!!restrictions.features?.downloads}
              onValueChange={(downloads) =>
                setRestrictions((r) => (r ? { ...r, features: { ...r.features, downloads } } : r))
              }
              trackColor={{ false: colors.border, true: colors.emerald }}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>HD streaming (legacy)</Text>
            <Switch
              value={!!restrictions.features?.hdStreaming}
              onValueChange={(hdStreaming) =>
                setRestrictions((r) =>
                  r ? { ...r, features: { ...r.features, hdStreaming } } : r,
                )
              }
              trackColor={{ false: colors.border, true: colors.emerald }}
            />
          </View>
          <View style={styles.switchRow}>
            <View style={styles.switchTextCol}>
              <Text style={styles.switchLabel}>Screen protection</Text>
              <Text style={styles.switchHint}>
                Mobile only. ON: blocks screenshots/recording on phone (Cast hidden). OFF: allows Cast / Smart View. Does not affect EXE.
              </Text>
            </View>
            <Switch
              value={restrictions.features?.screenProtection !== false}
              onValueChange={(screenProtection) =>
                setRestrictions((r) =>
                  r
                    ? {
                        ...r,
                        features: { ...r.features, screenProtection },
                        screenProtectionEnabled: screenProtection,
                      }
                    : r,
                )
              }
              trackColor={{ false: colors.border, true: colors.emerald }}
            />
          </View>
          <SectionTitle>OTT delivery mode</SectionTitle>
          <ChipRow
            items={[
              { id: 'download', label: 'Download only' },
              { id: 'stream', label: 'Streaming only' },
              { id: 'hybrid', label: 'Hybrid' },
            ]}
            selected={restrictions.mode || 'download'}
            onSelect={(mode) =>
              setRestrictions((r) =>
                r
                  ? {
                      ...r,
                      mode: mode as OttDeliveryMode,
                      downloadsEnabled: mode !== 'stream',
                      streamingEnabled: mode !== 'download',
                      features: { ...r.features, downloads: mode !== 'stream' },
                      delivery: {
                        ...r.delivery,
                        mobileDownloads: mode !== 'stream',
                        webStreaming: mode !== 'download',
                      },
                    }
                  : r,
              )
            }
          />
          {(restrictions.mode === 'stream' || restrictions.mode === 'hybrid') ? (
            <>
              <Text style={styles.miniLabel}>Streaming view limit (per video)</Text>
              <ChipRow
                items={[
                  { id: '1', label: '1' },
                  { id: '2', label: '2' },
                  { id: '3', label: '3' },
                  { id: '4', label: '4' },
                  { id: '5', label: '5' },
                  { id: 'unlimited', label: 'Unlimited' },
                ]}
                selected={
                  restrictions.maxVideoViews == null
                    ? 'unlimited'
                    : String(restrictions.maxVideoViews)
                }
                onSelect={(v) =>
                  setRestrictions((r) =>
                    r
                      ? {
                          ...r,
                          maxVideoViews: v === 'unlimited' ? null : Number(v),
                        }
                      : r,
                  )
                }
              />
            </>
          ) : null}

          <Text style={styles.hint}>
            Hide/unhide only shows videos for this school&apos;s licensed products and classes.
          </Text>

          {videosLoading ? (
            <Text style={styles.hint}>Loading licensed OTT videos…</Text>
          ) : videosMessage && videos.length === 0 ? (
            <Text style={styles.hint}>{videosMessage}</Text>
          ) : null}

          <SaField
            label={`Per-user monthly download quota (GB) - default ${DEFAULT_GB}`}
            value={String(restrictions.limits?.schoolMonthlyDownloadGB ?? DEFAULT_GB)}
            onChangeText={(t) => {
              const v = Number(t);
              setRestrictions((r) =>
                r
                  ? {
                      ...r,
                      limits: {
                        ...r.limits,
                        schoolMonthlyDownloadGB: Number.isFinite(v) ? v : DEFAULT_GB,
                      },
                    }
                  : r,
              );
            }}
            keyboardType="numeric"
          />

          <OttSchoolAccessEditor
            restrictions={restrictions}
            videos={videos}
            onChange={setRestrictions}
          />

          <SaButton label="Save GB limits & access" onPress={() => void save()} loading={saving} />
        </>
      ) : schoolId && videosLoading ? (
        <Text style={styles.hint}>Loading school access…</Text>
      ) : schoolId ? (
        // APX-02: error with Retry, like the schools list above
        <LoadErrorView
          message="Could not load restrictions for this school."
          onRetry={() => setDetailsReload((k) => k + 1)}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  quotaCard: {
    padding: spacing.md,
    borderRadius: 14,
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
    marginBottom: spacing.md,
    gap: 8,
  },
  quotaTitle: { fontWeight: '800', color: colors.navy, fontSize: 14 },
  meterTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  meterFill: { height: '100%', backgroundColor: colors.navy },
  quotaLine: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    marginBottom: 8,
    gap: 12,
  },
  switchTextCol: { flex: 1 },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  switchHint: { fontSize: 11, color: colors.textMuted, marginTop: 2, lineHeight: 15 },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 8 },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 17, marginBottom: 8 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.lg },
});
