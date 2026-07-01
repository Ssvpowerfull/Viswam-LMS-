import { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SaButton, SaField, SaMessage } from '@/src/components/super-admin/form-ui';
import {
  TeacherProductAssignmentNative,
  rowsFromTeacherApi,
  rowsToApiPayload,
  type TeacherProductRow,
} from '@/src/components/super-admin/TeacherProductAssignmentNative';
import {
  resetSchoolTeacherPassword,
  saveTeacherProductAssignments,
  updateSchoolTeacher,
  type SchoolProductAssignment,
  type SchoolTeacher,
} from '@/src/lib/school-workspace-api';
import { AbacusAccessPanelNative } from '@/src/components/super-admin/AbacusAccessPanelNative';
import {
  fetchAbacusStudents,
  fetchAbacusTeachers,
} from '@/src/lib/abacus/admin';
import type { AbacusCategory } from '@/src/lib/abacus/types';
import type { Product } from '@/src/lib/super-admin/products';
import { colors, spacing } from '@/src/theme';

type Props = {
  visible: boolean;
  schoolAdminId: string;
  teacher: SchoolTeacher | null;
  products: Product[];
  schoolAssignments: SchoolProductAssignment[];
  schoolHasAbacus?: boolean;
  abacusCatalog?: AbacusCategory[];
  abacusDefaults?: { category: string; level: string };
  abacusSchoolId?: string;
  onClose: () => void;
  onSaved: () => void;
};

export function EditTeacherModalNative({
  visible,
  schoolAdminId,
  teacher,
  products,
  schoolAssignments,
  schoolHasAbacus = false,
  abacusCatalog = [],
  abacusDefaults = { category: '', level: '' },
  abacusSchoolId,
  onClose,
  onSaved,
}: Props) {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [department, setDepartment] = useState('');
  const [qualifications, setQualifications] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [assignRows, setAssignRows] = useState<TeacherProductRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [abacusEnabled, setAbacusEnabled] = useState(false);
  const [hadAbacusProfile, setHadAbacusProfile] = useState(false);
  const [abacusCategory, setAbacusCategory] = useState('');
  const [abacusLevel, setAbacusLevel] = useState('');

  useEffect(() => {
    if (!teacher) return;
    setFullName(teacher.fullName || '');
    setUsername(teacher.username || '');
    setPhone(teacher.phone || '');
    setPassword('');
    setShowPassword(false);
    setDepartment(teacher.department || '');
    setQualifications(teacher.qualifications || '');
    setIsActive(teacher.isActive !== false);
    setAssignRows(rowsFromTeacherApi(teacher.productAssignments, schoolAssignments, products));
    setAbacusEnabled(false);
    setHadAbacusProfile(false);
    setAbacusCategory(abacusDefaults.category || '');
    setAbacusLevel(abacusDefaults.level || '');
    setMsg(null);

    if (!abacusSchoolId || !teacher.username) return;
    void fetchAbacusTeachers(abacusSchoolId)
      .then((rows) => {
        const bare = teacher.username!.trim().toLowerCase();
        const match = rows.find((row) => {
          const u = String(row.username || '').trim().toLowerCase();
          const e = String(row.email || '').trim().toLowerCase();
          return bare === u || bare === e || e.replace(/@abacus\.com$/, '') === bare;
        });
        if (match) {
          setAbacusEnabled(true);
          setHadAbacusProfile(true);
          setAbacusCategory(match.category || abacusDefaults.category || '');
          setAbacusLevel(match.level || abacusDefaults.level || '');
        }
      })
      .catch(() => {});
  }, [teacher, visible, schoolAssignments, products, abacusDefaults, abacusSchoolId]);

  const save = async () => {
    if (!teacher?.id || !fullName.trim()) {
      setMsg('Full name is required');
      return;
    }
    if (!username.trim()) {
      setMsg('Username is required');
      return;
    }
    const digits = phone.replace(/\D/g, '');
    if (digits && digits.length !== 10) {
      setMsg('Phone must be 10 digits or empty');
      return;
    }
    const productPayload = rowsToApiPayload(assignRows);
    if (!productPayload.length) {
      setMsg('Enable at least one product class/level with subjects or categories');
      return;
    }
    if (schoolHasAbacus && abacusEnabled && (!abacusCategory || !abacusLevel)) {
      setMsg('Select Abacus category and level when Abacus access is on.');
      return;
    }

    setSaving(true);
    setMsg(null);

    const res = await updateSchoolTeacher(schoolAdminId, teacher.id, {
      fullName: fullName.trim(),
      username: username.trim(),
      phone: digits,
      department: department.trim(),
      qualifications: qualifications.trim(),
      isActive,
      ...(schoolHasAbacus
        ? {
            abacusEnabled,
            ...(abacusEnabled ? { category: abacusCategory, level: abacusLevel } : {}),
          }
        : {}),
      ...(password.trim().length >= 6 ? { password: password.trim() } : {}),
    });
    if (!res.ok) {
      setSaving(false);
      setMsg(res.message || 'Could not update teacher');
      return;
    }

    if (password.trim()) {
      const pw = await resetSchoolTeacherPassword(schoolAdminId, teacher.id, password.trim());
      if (!pw.ok) {
        setSaving(false);
        setMsg(pw.message || 'Profile saved but password could not be updated');
        return;
      }
    }

    const assignRes = await saveTeacherProductAssignments(
      schoolAdminId,
      teacher.id,
      productPayload,
    );
    setSaving(false);
    if (!assignRes.ok) {
      setMsg(assignRes.message || 'Profile saved but product assignment failed');
      return;
    }

    onSaved();
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Edit teacher</Text>
          <Text style={styles.sub}>Update login, profile, password, and assigned products.</Text>
          {msg ? <SaMessage text={msg} type="error" /> : null}
          {schoolHasAbacus && abacusEnabled && !hadAbacusProfile && !msg ? (
            <SaMessage
              text="This teacher does not have Abacus access yet. Enter a new password (min 6 characters) below to create it, or save to sync using their existing LMS password."
              type="info"
            />
          ) : null}

          <Text style={styles.section}>Profile</Text>
          <SaField label="Full name *" value={fullName} onChangeText={setFullName} />
          <SaField
            label="Username (login) *"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
          />
          <SaField label="Phone (10 digits)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <SaField label="Department / product label" value={department} onChangeText={setDepartment} />
          <SaField
            label="Qualifications"
            value={qualifications}
            onChangeText={setQualifications}
            multiline
          />
          <View style={styles.activeRow}>
            <SaButton
              label={isActive ? 'Active' : 'Inactive'}
              variant={isActive ? 'primary' : 'outline'}
              onPress={() => setIsActive((v) => !v)}
            />
          </View>

          <Text style={styles.section}>Password</Text>
          <SaField
            label="New password (optional)"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
          />
          <SaButton
            label={showPassword ? 'Hide password' : 'Show password'}
            variant="outline"
            onPress={() => setShowPassword((v) => !v)}
          />

          {products.length ? (
            <>
              <Text style={styles.section}>Assigned products *</Text>
              <TeacherProductAssignmentNative
                products={products}
                schoolAssignments={schoolAssignments}
                rows={assignRows}
                onChange={setAssignRows}
              />
            </>
          ) : null}

          {schoolHasAbacus ? (
            <AbacusAccessPanelNative
              enabled={abacusEnabled}
              onEnabledChange={setAbacusEnabled}
              catalog={abacusCatalog}
              category={abacusCategory}
              level={abacusLevel}
              onCategoryChange={setAbacusCategory}
              onLevelChange={setAbacusLevel}
            />
          ) : null}

          <View style={styles.actions}>
            <SaButton label="Cancel" variant="outline" onPress={onClose} />
            <SaButton label="Save changes" onPress={() => void save()} loading={saving} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl * 2 },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  sub: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm },
  section: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.sm,
  },
  activeRow: { alignItems: 'flex-start' },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
});
