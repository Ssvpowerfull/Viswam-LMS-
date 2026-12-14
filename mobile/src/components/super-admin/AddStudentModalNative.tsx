import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SaButton, SaField, ChipRow, SaMessage } from '@/src/components/super-admin/form-ui';
import {
  createSchoolStudent,
  fetchSchoolClasses,
  type SchoolClassRow,
  type SchoolProductAssignment,
} from '@/src/lib/school-workspace-api';
import { productLabel, type Product } from '@/src/lib/super-admin/products';
import { AbacusAccessPanelNative } from '@/src/components/super-admin/AbacusAccessPanelNative';
import type { AbacusCategory } from '@/src/lib/abacus/types';
import { colors, radius, spacing } from '@/src/theme';
import { TeacherProductAssignmentNative, rowsFromTeacherApi, rowsToApiPayload, type TeacherProductRow } from './TeacherProductAssignmentNative';

type Props = {
  visible: boolean;
  schoolAdminId: string;
  products: Product[];
  schoolAssignments: SchoolProductAssignment[];
  /** Set when the school's licenses failed to load, so the empty text never claims there are none. */
  licensesError?: string;
  schoolHasAbacus?: boolean;
  abacusCatalog?: AbacusCategory[];
  abacusDefaults?: { category: string; level: string };
  onClose: () => void;
  onCreated: () => void;
};

const emptyForm = () => ({
  fullName: '',
  username: '',
  contactEmail: '',
  classNumber: '',
  section: 'A',
  phone: '',
  password: '',
  productCode: '',
});

function classLabel(row: SchoolClassRow): string {
  const num = String(row.classNumber || '').trim();
  const section = String(row.section || '').trim();
  if (num && section) return `${num}${section}`;
  if (num) return num;
  return row.name || 'Class';
}

export function AddStudentModalNative({
  visible,
  schoolAdminId,
  products,
  schoolAssignments,
  licensesError,
  schoolHasAbacus = false,
  abacusCatalog = [],
  abacusDefaults = { category: '', level: '' },
  onClose,
  onCreated,
}: Props) {
  const [form, setForm] = useState(emptyForm);
  const [productRows, setProductRows] = useState<TeacherProductRow[]>([]);
  useEffect(() => {
    if (visible) setProductRows(rowsFromTeacherApi(undefined, schoolAssignments, products));
  }, [visible, schoolAssignments, products]);
  const [classes, setClasses] = useState<SchoolClassRow[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [abacusEnabled, setAbacusEnabled] = useState(false);
  const [abacusCategory, setAbacusCategory] = useState('');
  const [abacusLevel, setAbacusLevel] = useState('');

  const bookAssignments = useMemo(
    () => schoolAssignments.filter((row) => !/abacus/i.test(row.productCode)),
    [schoolAssignments],
  );

  const enrollmentAssignments = useMemo(() => {
    const withCode = schoolAssignments.filter((row) => String(row.productCode || '').trim());
    return bookAssignments.length ? bookAssignments : withCode;
  }, [schoolAssignments, bookAssignments]);

  const productOptions = useMemo(
    () =>
      enrollmentAssignments.map((row) => ({
        id: row.productCode,
        label: productLabel(row.productCode, products),
        key: row.productCode,
      })),
    [enrollmentAssignments, products],
  );

  const classOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: { id: string; label: string; key: string }[] = [];
    for (const row of classes) {
      const num = String(row.classNumber || '').trim();
      if (!num || seen.has(num)) continue;
      seen.add(num);
      opts.push({
        id: num,
        label: classLabel(row),
        key: `${num}-${row.id}`,
      });
    }
    return opts.sort((a, b) =>
      a.id.localeCompare(b.id, undefined, { numeric: true }),
    );
  }, [classes]);

  const openedRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      openedRef.current = false;
      return;
    }
    if (openedRef.current) return;
    openedRef.current = true;

    setForm(emptyForm());
    setAbacusEnabled(false);
    setAbacusCategory(abacusDefaults.category || '');
    setAbacusLevel(abacusDefaults.level || '');
    setShowPassword(false);
    setMsg('');
    void (async () => {
      setLoadingClasses(true);
      const rows = await fetchSchoolClasses(schoolAdminId);
      setClasses(rows);
      setLoadingClasses(false);
      const defaultProduct = enrollmentAssignments[0]?.productCode || '';
      const defaultClass = rows.find((c) => c.classNumber)?.classNumber || '';
      setForm((f) => ({
        ...f,
        productCode: defaultProduct,
        classNumber: String(defaultClass || ''),
      }));
    })();
  }, [visible, schoolAdminId, enrollmentAssignments, abacusDefaults.category, abacusDefaults.level]);

  const submit = async () => {
    if (!form.fullName.trim() || !form.username.trim() || !form.classNumber.trim()) {
      setMsg('Name, username, and class are required.');
      return;
    }
    if (!form.password.trim() || form.password.length < 6) {
      setMsg('Password is required (minimum 6 characters).');
      return;
    }
    const productAssignments = rowsToApiPayload(productRows);
    if (!productAssignments.length) {
      setMsg('Select at least one product and class/level for this student.');
      return;
    }
    if (schoolHasAbacus && abacusEnabled && (!abacusCategory || !abacusLevel)) {
      setMsg('Select Abacus category and level when Abacus access is on.');
      return;
    }

    setSaving(true);
    const contactEmail = form.contactEmail.trim().toLowerCase();
    const res = await createSchoolStudent(schoolAdminId, {
      fullName: form.fullName.trim(),
      username: form.username.trim(),
      ...(contactEmail ? { email: contactEmail } : {}),
      password: form.password,
      classNumber: form.classNumber.trim(),
      section: form.section.trim() || 'A',
      phone: form.phone.trim(),
      productCode: productAssignments.find((r) => r.classLicenses.some((s) => s.classNumber === form.classNumber.trim()))?.productCode || productAssignments[0].productCode,
      productAssignments,
      ...(schoolHasAbacus
        ? {
            abacusEnabled,
            ...(abacusEnabled ? { category: abacusCategory, level: abacusLevel } : {}),
          }
        : {}),
    });
    setSaving(false);

    if (!res.ok) {
      setMsg(res.message || 'Could not add student.');
      return;
    }

    onCreated();
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>Add New Student</Text>
          <Text style={styles.sub}>
            Student gets their own login. Class must match a licensed class for the school.
          </Text>
        </View>

        <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
          <SaMessage text={msg} type={msg ? 'error' : 'info'} />

          <SaField
            label="Full name *"
            value={form.fullName}
            onChangeText={(v) => setForm((f) => ({ ...f, fullName: v }))}
          />
          <SaField
            label="Username (login) *"
            value={form.username}
            onChangeText={(v) => setForm((f) => ({ ...f, username: v }))}
            placeholder="Enter username"
            autoCapitalize="none"
          />
          <SaField
            label="Contact email (optional)"
            value={form.contactEmail}
            onChangeText={(v) => setForm((f) => ({ ...f, contactEmail: v }))}
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <SaField
            label="Phone (10 digits, optional)"
            value={form.phone}
            onChangeText={(v) => setForm((f) => ({ ...f, phone: v.replace(/\D/g, '').slice(0, 10) }))}
            keyboardType="numeric"
          />

          {loadingClasses ? (
            <Text style={styles.loading}>Loading classes…</Text>
          ) : classOptions.length > 0 ? (
            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>Class *</Text>
              <ChipRow
                items={classOptions}
                selected={form.classNumber}
                onSelect={(v) => setForm((f) => ({ ...f, classNumber: v }))}
              />
            </View>
          ) : (
            <SaField
              label="Class number *"
              value={form.classNumber}
              onChangeText={(v) => setForm((f) => ({ ...f, classNumber: v }))}
              placeholder="e.g. 7, 8, 10"
            />
          )}

          {productOptions.length > 0 ? (
            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>Assigned products *</Text>
              <Text style={styles.sub}>Select the products, classes/levels, and subjects/categories this student can access.</Text>
              <TeacherProductAssignmentNative rows={productRows} onChange={setProductRows} schoolAssignments={schoolAssignments} products={products} />
            </View>
          ) : (
            <Text style={styles.warn}>
              {licensesError || 'No licensed products. Assign products in School Management first.'}
            </Text>
          )}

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

          <SaField
            label="Password *"
            value={form.password}
            onChangeText={(v) => setForm((f) => ({ ...f, password: v }))}
            secureTextEntry={!showPassword}
            placeholder="Minimum 6 characters"
          />
          <SaButton
            label={showPassword ? 'Hide password' : 'Show password'}
            onPress={() => setShowPassword((p) => !p)}
            variant="outline"
          />
        </ScrollView>

        <View style={styles.footer}>
          <SaButton label="Cancel" variant="outline" onPress={onClose} />
          <SaButton label="Add Student" onPress={() => void submit()} loading={saving} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    padding: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.white,
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.emeraldDark },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 6, lineHeight: 18 },
  body: { flex: 1 },
  bodyContent: { padding: spacing.lg, paddingBottom: 32 },
  footer: {
    padding: spacing.lg,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
  },
  fieldBlock: { marginBottom: spacing.sm },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  loading: { fontSize: 13, color: colors.textMuted, paddingVertical: 8 },
  warn: {
    fontSize: 13,
    color: '#6d28d9',
    backgroundColor: '#f5f3ff',
    padding: spacing.sm,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
  },
});
