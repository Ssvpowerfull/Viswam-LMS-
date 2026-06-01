import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { apiFetch } from '@/src/lib/api';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { OttSchoolAccessEditor } from '@/src/components/OttSchoolAccessEditor';
import {
  ensureRestrictionsShape,
  type OttRestrictionsPayload,
  type VideoForAccess,
} from '@/src/lib/ott-restrictions';
import { colors, radius, spacing } from '@/src/theme';

type School = { _id: string; name: string };

export default function SuperAdminOttScreen() {
  const router = useRouter();
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [videos, setVideos] = useState<VideoForAccess[]>([]);
  const [restrictions, setRestrictions] = useState<OttRestrictionsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    Promise.all([
      apiFetch<{ data?: School[] }>('/api/super-admin/ott/schools'),
      apiFetch<{ data?: Record<string, unknown>[] }>(
        '/api/super-admin/curriculum/channel-content?channel=ott',
      ),
    ]).then(([sch, vid]) => {
      setSchools(
        (sch.data?.data || []).map((s) => ({
          _id: String(s._id),
          name: String(s.name || 'School'),
        })),
      );
      const list = Array.isArray(vid.data?.data) ? vid.data.data : [];
      setVideos(
        list.map((c) => ({
          _id: String(c._id),
          title: String(c.title || 'Untitled'),
          classNumber: c.classNumber != null ? String(c.classNumber) : undefined,
        })),
      );
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!schoolId) {
      setRestrictions(null);
      return;
    }
    apiFetch<{ data?: OttRestrictionsPayload }>(
      `/api/super-admin/ott/schools/${schoolId}/restrictions`,
    ).then((res) => {
      setRestrictions(ensureRestrictionsShape(res.data?.data || null));
    });
  }, [schoolId]);

  const save = async () => {
    if (!schoolId || !restrictions) return;
    setSaving(true);
    setMessage('');
    const res = await apiFetch(`/api/super-admin/ott/schools/${schoolId}/restrictions`, {
      method: 'PUT',
      body: JSON.stringify(restrictions),
    });
    setSaving(false);
    if (res.ok) {
      setRestrictions(ensureRestrictionsShape((res.data as { data?: OttRestrictionsPayload })?.data || null));
      setMessage('Saved');
    } else {
      setMessage(res.message || 'Save failed');
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.emerald} size="large" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Text style={styles.backText}>← Back</Text>
      </Pressable>
      <PremiumHeader
        title="OTT School access"
        subtitle="Hide classes or videos per school"
        badge="Mint premium"
      />

      <Text style={styles.label}>Select school</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.schoolScroll}>
        {schools.map((s) => (
          <Pressable
            key={s._id}
            style={[styles.schoolChip, schoolId === s._id && styles.schoolChipOn]}
            onPress={() => setSchoolId(s._id)}
          >
            <Text style={[styles.schoolChipText, schoolId === s._id && styles.schoolChipTextOn]}>
              {s.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {restrictions ? (
        <>
          <OttSchoolAccessEditor
            restrictions={restrictions}
            videos={videos}
            onChange={setRestrictions}
          />
          <Pressable style={styles.saveBtn} onPress={save} disabled={saving}>
            {saving ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.saveBtnText}>Save restrictions</Text>
            )}
          </Pressable>
          {message ? <Text style={styles.msg}>{message}</Text> : null}
        </>
      ) : (
        <Text style={styles.pick}>Choose a school to edit hide rules.</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f0fdf4' },
  content: { paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f0fdf4' },
  back: { paddingHorizontal: spacing.md, paddingTop: 48 },
  backText: { color: colors.emeraldDark, fontWeight: '600' },
  label: { color: colors.navy, fontWeight: '600', marginHorizontal: spacing.md, marginTop: spacing.md },
  schoolScroll: { paddingHorizontal: spacing.md, marginTop: 8, marginBottom: spacing.md },
  schoolChip: {
    marginRight: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#d1fae5',
  },
  schoolChipOn: { backgroundColor: colors.emerald, borderColor: colors.emerald },
  schoolChipText: { color: colors.navy, fontSize: 13, fontWeight: '600' },
  schoolChipTextOn: { color: colors.white },
  saveBtn: {
    margin: spacing.md,
    backgroundColor: colors.emerald,
    padding: 16,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  saveBtnText: { color: colors.white, fontWeight: '700', fontSize: 16 },
  msg: { textAlign: 'center', color: colors.emeraldDark, fontWeight: '600' },
  pick: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
});
