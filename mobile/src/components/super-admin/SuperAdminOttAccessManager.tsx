import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { LoadingView } from '@/src/components/LoadingView';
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
  fetchSchoolOttQuota,
  fetchSchoolOttRestrictions,
  resetSchoolOttQuota,
  saveSchoolOttRestrictions,
  type OttSchoolRow,
  type OttVideoRow,
  type SchoolOttQuota,
} from '@/src/lib/super-admin/ott';
import { fetchChannelContent } from '@/src/lib/super-admin/content';
import type { OttRestrictionsPayload } from '@/src/lib/ott-restrictions';
import type { VideoForAccess } from '@/src/lib/ott-restrictions';
import { formatBytes } from '@/src/lib/ott-offline';
import { colors, spacing } from '@/src/theme';

const DEFAULT_GB = 10;

function schoolLabel(s: OttSchoolRow) {
  return s.schoolName || s.name || s.email || 'School';
}

function toAccessVideos(rows: OttVideoRow[]): VideoForAccess[] {
  return rows.map((v) => ({
    _id: v._id,
    title: v.title || 'Untitled',
    classNumber: v.classNumber,
    productCode: v.productCode,
    subject:
      typeof v.subject === 'object' && v.subject?.name
        ? { name: v.subject.name }
        : typeof v.subject === 'string'
          ? { name: v.subject }
          : undefined,
  }));
}

export function SuperAdminOttAccessManager() {
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState<OttSchoolRow[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [restrictions, setRestrictions] = useState<OttRestrictionsPayload | null>(null);
  const [quota, setQuota] = useState<SchoolOttQuota | null>(null);
  const [videos, setVideos] = useState<VideoForAccess[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadBase = useCallback(async () => {
    setLoading(true);
    const [sch, ottVideos] = await Promise.all([fetchOttSchools(), fetchChannelContent('ott')]);
    setSchools(sch);
    setVideos(toAccessVideos(ottVideos));
    setSchoolId((prev) => prev || sch[0]?._id || '');
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (!schoolId) {
      setRestrictions(null);
      setQuota(null);
      return;
    }
    void (async () => {
      setMsg('');
      const [data, q] = await Promise.all([
        fetchSchoolOttRestrictions(schoolId),
        fetchSchoolOttQuota(schoolId),
      ]);
      setRestrictions(data);
      setQuota(q);
    })();
  }, [schoolId]);

  const schoolItems = useMemo(
    () => schools.map((s) => ({ id: s._id, label: schoolLabel(s) })),
    [schools],
  );

  const usedPct = useMemo(() => {
    if (!quota) return 0;
    const cap = quota.schoolBytesCap ?? quota.schoolMonthlyDownloadGB * 1024 ** 3;
    if (!cap) return 0;
    return Math.min(100, (quota.schoolBytesUsed / cap) * 100);
  }, [quota]);

  const save = async () => {
    if (!schoolId || !restrictions) {
      setMsg('Select a school first');
      return;
    }
    setSaving(true);
    const res = await saveSchoolOttRestrictions(schoolId, restrictions);
    setSaving(false);
    if (res.ok) {
      if (res.data) setRestrictions(res.data);
      setMsg('GB limits & access saved');
      setQuota(await fetchSchoolOttQuota(schoolId));
    } else {
      setMsg(res.message || 'Save failed');
    }
  };

  const confirmReset = () => {
    if (!schoolId) return;
    Alert.alert(
      'Reset monthly quota?',
      'Clears all counted OTT downloads for this school for the current calendar month. Students can download again within the GB limit.',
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
                setMsg(res.message || 'Reset failed');
              }
            })();
          },
        },
      ],
    );
  };

  if (loading) return <LoadingView label="Loading schools…" />;

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={styles.content}>
      <SaMessage text={msg} type={msg.includes('fail') ? 'error' : msg ? 'ok' : 'info'} />

      {schoolItems.length ? (
        <>
          <SectionTitle>School</SectionTitle>
          <ChipRow items={schoolItems} selected={schoolId} onSelect={setSchoolId} />
        </>
      ) : (
        <Text style={styles.empty}>No schools with OTT access yet.</Text>
      )}

      {restrictions && schoolId ? (
        <>
          {quota ? (
            <View style={styles.quotaCard}>
              <Text style={styles.quotaTitle}>This month ({quota.monthKey})</Text>
              <View style={styles.meterTrack}>
                <View style={[styles.meterFill, { width: `${usedPct}%` }]} />
              </View>
              <Text style={styles.quotaLine}>
                Downloaded: {formatBytes(quota.schoolBytesUsed)} · Left:{' '}
                {formatBytes(quota.schoolBytesRemaining)} · Total: {quota.schoolMonthlyDownloadGB} GB
              </Text>
              <SaButton
                label="Reset quota for this month"
                variant="danger"
                onPress={confirmReset}
                loading={resetting}
              />
            </View>
          ) : null}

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

          <SaField
            label={`School monthly quota (GB) — default ${DEFAULT_GB}`}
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

          <SaField
            label="Default per-student cap (GB, optional)"
            value={
              restrictions.limits?.defaultStudentMonthlyDownloadGB
                ? String(restrictions.limits.defaultStudentMonthlyDownloadGB)
                : ''
            }
            onChangeText={(t) => {
              const v = t.trim() === '' ? 0 : Number(t);
              setRestrictions((r) =>
                r
                  ? {
                      ...r,
                      limits: {
                        ...r.limits,
                        defaultStudentMonthlyDownloadGB: Number.isFinite(v) ? v : 0,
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
      ) : schoolId ? (
        <Text style={styles.empty}>Could not load restrictions for this school.</Text>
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
  },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.lg },
});
