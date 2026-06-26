import { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SaButton, SaField, SaMessage } from '@/src/components/super-admin/form-ui';
import { AbacusCategoryLevelFieldsNative } from '@/src/components/super-admin/AbacusCategoryLevelFieldsNative';
import { fetchAbacusStudents } from '@/src/lib/abacus/admin';
import type { AbacusCategory } from '@/src/lib/abacus/types';
import {
  resetSchoolStudentPassword,
  updateSchoolStudent,
  type SchoolStudent,
} from '@/src/lib/school-workspace-api';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  visible: boolean;
  schoolAdminId: string;
  student: SchoolStudent | null;
  schoolHasAbacus?: boolean;
  abacusCatalog?: AbacusCategory[];
  abacusDefaults?: { category: string; level: string };
  abacusSchoolId?: string;
  onClose: () => void;
  onSaved: () => void;
};

export function EditStudentModalNative({
  visible,
  schoolAdminId,
  student,
  schoolHasAbacus = false,
  abacusCatalog = [],
  abacusDefaults = { category: '', level: '' },
  abacusSchoolId,
  onClose,
  onSaved,
}: Props) {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [classNumber, setClassNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [abacusCategory, setAbacusCategory] = useState('');
  const [abacusLevel, setAbacusLevel] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [hasAbacusProfile, setHasAbacusProfile] = useState<boolean | null>(null);

  useEffect(() => {
    if (!student) return;
    setFullName(student.name || student.fullName || '');
    setUsername(student.username || '');
    setClassNumber(String(student.classNumber || ''));
    setPhone(student.phone || '');
    setIsActive(student.isActive !== false);
    setPassword('');
    setShowPassword(false);
    setAbacusCategory(abacusDefaults.category || '');
    setAbacusLevel(abacusDefaults.level || '');
    setMsg(null);
    setHasAbacusProfile(schoolHasAbacus ? false : null);

    if (!abacusSchoolId || !student.username) return;
    void fetchAbacusStudents(abacusSchoolId)
      .then((rows) => {
        const bare = student.username!.trim().toLowerCase();
        const match = rows.find((row) => {
          const u = String(row.username || '').trim().toLowerCase();
          const e = String(row.email || '').trim().toLowerCase();
          return bare === u || bare === e || e.replace(/@abacus\.com$/, '') === bare;
        });
        if (match) {
          setHasAbacusProfile(true);
          setAbacusCategory(match.category || abacusDefaults.category || '');
          setAbacusLevel(match.level || abacusDefaults.level || '');
        } else {
          setHasAbacusProfile(false);
        }
      })
      .catch(() => setHasAbacusProfile(null));
  }, [student, visible, abacusDefaults, abacusSchoolId, schoolHasAbacus]);

  const save = async () => {
    if (!student?.id || !fullName.trim()) {
      setMsg('Full name is required');
      return;
    }
    if (schoolHasAbacus && (!abacusCategory || !abacusLevel)) {
      setMsg('Select Abacus category and level for this student.');
      return;
    }

    setSaving(true);
    setMsg(null);

    const res = await updateSchoolStudent(schoolAdminId, student.id, {
      fullName: fullName.trim(),
      classNumber: classNumber.trim(),
      phone: phone.replace(/\D/g, ''),
      isActive,
      ...(schoolHasAbacus ? { category: abacusCategory, level: abacusLevel } : {}),
      ...(password.trim().length >= 6 ? { password: password.trim() } : {}),
    });

    if (!res.ok) {
      setSaving(false);
      setMsg(res.message || 'Could not update student');
      return;
    }

    if (password.trim().length >= 6) {
      const pw = await resetSchoolStudentPassword(schoolAdminId, student.id, password.trim());
      if (!pw.ok) {
        setSaving(false);
        setMsg(pw.message || 'Profile saved but password could not be updated');
        return;
      }
    }

    setSaving(false);
    onSaved();
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Edit student</Text>
          <Text style={styles.sub}>Update profile, Abacus access, and optional password.</Text>
          {msg ? <SaMessage text={msg} type="error" /> : null}
          {schoolHasAbacus && hasAbacusProfile === false && !msg ? (
            <SaMessage
              text="This student does not have Abacus access yet. Enter a new password (min 6 characters) below to create it, or save to sync using their existing LMS password."
              type="info"
            />
          ) : null}

          <Text style={styles.section}>Profile</Text>
          <SaField label="Full name *" value={fullName} onChangeText={setFullName} />
          <View style={styles.readOnlyField}>
            <Text style={styles.readOnlyLabel}>Username (login)</Text>
            <Text style={styles.readOnlyValue}>{username || '—'}</Text>
          </View>
          <SaField label="Class number" value={classNumber} onChangeText={setClassNumber} />
          <SaField label="Phone (10 digits)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <View style={styles.activeRow}>
            <SaButton
              label={isActive ? 'Active' : 'Inactive'}
              variant={isActive ? 'primary' : 'outline'}
              onPress={() => setIsActive((v) => !v)}
            />
          </View>

          {schoolHasAbacus ? (
            <View style={styles.abacusPanel}>
              <Text style={styles.section}>Abacus access *</Text>
              <AbacusCategoryLevelFieldsNative
                catalog={abacusCatalog}
                category={abacusCategory}
                level={abacusLevel}
                onCategoryChange={setAbacusCategory}
                onLevelChange={setAbacusLevel}
              />
            </View>
          ) : null}

          <Text style={styles.section}>Password</Text>
          <SaField
            label="New password (optional)"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            placeholder="Min 6 chars — needed first time for Abacus"
          />
          <SaButton
            label={showPassword ? 'Hide password' : 'Show password'}
            variant="outline"
            onPress={() => setShowPassword((v) => !v)}
          />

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
  readOnlyField: { marginBottom: spacing.sm },
  readOnlyLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  readOnlyValue: {
    fontSize: 15,
    color: colors.textMuted,
    paddingVertical: 10,
  },
  abacusPanel: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#fcd34d',
    backgroundColor: '#fffbeb',
  },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
});
