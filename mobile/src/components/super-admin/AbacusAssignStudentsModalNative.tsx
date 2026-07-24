import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  assignAbacusStudentsToTeacher,
  fetchAbacusTeacherStudents,
} from '@/src/lib/abacus/admin';
import type { AbacusTeacherStudentCandidate } from '@/src/lib/abacus/types';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  visible: boolean;
  abacusTeacherId: string | null;
  teacherName?: string;
  teacherCeilingLabel?: string;
  onClose: () => void;
  onSaved?: () => void;
};

export function AbacusAssignStudentsModalNative({
  visible,
  abacusTeacherId,
  teacherName,
  teacherCeilingLabel,
  onClose,
  onSaved,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [candidates, setCandidates] = useState<AbacusTeacherStudentCandidate[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!visible || !abacusTeacherId) {
      setCandidates([]);
      setSelected(new Set());
      setMsg('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setMsg('');
    void (async () => {
      try {
        const rows = await fetchAbacusTeacherStudents(abacusTeacherId);
        if (cancelled) return;
        setCandidates(rows);
        setSelected(
          new Set(rows.filter((r) => r.assigned && r.eligible !== false).map((r) => r.id)),
        );
      } catch (e) {
        if (!cancelled) {
          setMsg(e instanceof Error ? e.message : 'Could not load students');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, abacusTeacherId]);

  const eligibleCount = candidates.filter((s) => s.eligible !== false).length;

  const toggle = (id: string, eligible: boolean) => {
    if (!eligible) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = async () => {
    if (!abacusTeacherId) return;
    setSaving(true);
    setMsg('');
    try {
      await assignAbacusStudentsToTeacher(abacusTeacherId, [...selected]);
      onSaved?.();
      onClose();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Assign failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Assign Abacus students</Text>
          <Text style={styles.sub}>
            {teacherName
              ? `${teacherName}${teacherCeilingLabel ? ` · ${teacherCeilingLabel}` : ''}`
              : 'Select students for this teacher'}
          </Text>
          <Text style={styles.hint}>
            Only students with Abacus portal enabled at or below this level can be assigned.
          </Text>
          {msg ? <Text style={styles.err}>{msg}</Text> : null}
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {loading ? (
              <ActivityIndicator color={colors.emerald} style={{ marginTop: 24 }} />
            ) : !candidates.length ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>No Abacus students in this school yet</Text>
                <Text style={styles.empty}>
                  Your school may have LMS students, but they need Abacus portal turned on first.
                </Text>
                <Text style={styles.emptySteps}>
                  Students tab → Edit student → enable Abacus portal → pick category & level at or
                  below {teacherCeilingLabel || 'this teacher'} → Save. Then open Assign students
                  again.
                </Text>
              </View>
            ) : (
              <>
                {eligibleCount === 0 ? (
                  <Text style={styles.warn}>
                    {candidates.length} Abacus student{candidates.length === 1 ? '' : 's'} found, but
                    none are at or below {teacherCeilingLabel || "this teacher's level"}. Raise the
                    teacher ceiling or lower the student level.
                  </Text>
                ) : null}
                {candidates.map((s) => {
                  const eligible = s.eligible !== false;
                  const on = selected.has(s.id);
                  return (
                    <Pressable
                      key={s.id}
                      style={[styles.row, !eligible && styles.rowDisabled]}
                      onPress={() => toggle(s.id, eligible)}
                      disabled={!eligible}
                    >
                      <View style={[styles.check, on && styles.checkOn, !eligible && styles.checkDisabled]}>
                        {on ? <Text style={styles.checkMark}>✓</Text> : null}
                      </View>
                      <View style={styles.rowText}>
                        <Text style={styles.name}>{s.fullName}</Text>
                        <Text style={styles.meta}>
                          {s.category} · {s.level}
                          {s.className ? ` · Class ${s.className}` : ''}
                          {s.teacherId && !s.assigned
                            ? s.teacherName
                              ? ` · currently ${s.teacherName}`
                              : ' · another teacher'
                            : ''}
                        </Text>
                        {!eligible && s.ineligibleReason ? (
                          <Text style={styles.ineligible}>{s.ineligibleReason}</Text>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </>
            )}
          </ScrollView>
          <View style={styles.actions}>
            <Pressable style={styles.cancel} onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.save, (loading || saving || !abacusTeacherId) && styles.saveDisabled]}
              disabled={loading || saving || !abacusTeacherId}
              onPress={() => void save()}
            >
              <Text style={styles.saveText}>
                {saving ? 'Saving…' : `Save (${selected.size})`}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.md,
    paddingBottom: spacing.lg,
  },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: 6, marginBottom: spacing.sm, lineHeight: 17 },
  err: { color: colors.danger, fontSize: 13, marginBottom: 8 },
  warn: {
    fontSize: 12,
    color: '#92400e',
    backgroundColor: '#fffbeb',
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 8,
    lineHeight: 17,
  },
  list: { maxHeight: 420 },
  listContent: { paddingBottom: 8 },
  emptyBox: { paddingVertical: 20, paddingHorizontal: 8 },
  emptyTitle: {
    textAlign: 'center',
    fontWeight: '700',
    color: colors.text,
    fontSize: 15,
    marginBottom: 8,
  },
  empty: { textAlign: 'center', color: colors.textMuted, lineHeight: 18, marginBottom: 8 },
  emptySteps: { textAlign: 'center', color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10 },
  rowDisabled: { opacity: 0.55 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkOn: { backgroundColor: colors.emerald, borderColor: colors.emerald },
  checkDisabled: { backgroundColor: '#f1f5f9' },
  checkMark: { color: '#fff', fontSize: 12, fontWeight: '800' },
  rowText: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, fontWeight: '700', color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  ineligible: { fontSize: 11, color: '#b45309', marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10, marginTop: spacing.sm },
  cancel: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  cancelText: { fontWeight: '700', color: colors.text },
  save: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.emerald,
    alignItems: 'center',
  },
  saveDisabled: { opacity: 0.5 },
  saveText: { fontWeight: '800', color: '#fff' },
});
