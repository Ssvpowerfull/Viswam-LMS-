import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SaButton, SaField, ChipRow, SaMessage } from '@/src/components/super-admin/form-ui';
import {
  TeacherProductAssignmentNative,
  newTeacherProductRow,
  rowsToApiPayload,
  type TeacherProductRow,
} from '@/src/components/super-admin/TeacherProductAssignmentNative';
import {
  createSchoolTeacher,
  fetchSchoolLicenseAssignments,
  type SchoolProductAssignment,
} from '@/src/lib/school-workspace-api';
import { productLabel, type Product } from '@/src/lib/super-admin/products';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  visible: boolean;
  schoolAdminId: string;
  products: Product[];
  schoolAssignments: SchoolProductAssignment[];
  onClose: () => void;
  onCreated: () => void;
};

const emptyForm = () => ({
  fullName: '',
  username: '',
  contactEmail: '',
  phone: '',
  password: '',
  qualifications: '',
  productName: '',
});

export function AddTeacherModalNative({
  visible,
  schoolAdminId,
  products,
  schoolAssignments: initialAssignments,
  onClose,
  onCreated,
}: Props) {
  const [form, setForm] = useState(emptyForm);
  const [licenses, setLicenses] = useState<SchoolProductAssignment[]>(initialAssignments);
  const [assignRows, setAssignRows] = useState<TeacherProductRow[]>([]);
  const [loadingLicenses, setLoadingLicenses] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const productNameOptions = useMemo(
    () =>
      licenses.map((row) => ({
        id: productLabel(row.productCode, products),
        label: productLabel(row.productCode, products),
        key: row.productCode,
      })),
    [licenses, products],
  );

  useEffect(() => {
    if (!visible) return;
    setForm(emptyForm());
    setShowPassword(false);
    setMsg('');
    void (async () => {
      setLoadingLicenses(true);
      const rows =
        initialAssignments.length > 0
          ? initialAssignments
          : await fetchSchoolLicenseAssignments(schoolAdminId);
      setLicenses(rows);
      setLoadingLicenses(false);
      if (rows.length) {
        const name = productLabel(rows[0].productCode, products);
        setForm((f) => ({ ...f, productName: name }));
        setAssignRows([newTeacherProductRow(rows[0].productCode, rows, products)]);
      } else {
        setAssignRows([]);
      }
    })();
  }, [visible, schoolAdminId, initialAssignments, products]);

  const onProductNameChange = (name: string) => {
    setForm((f) => ({ ...f, productName: name }));
    const license = licenses.find(
      (row) => productLabel(row.productCode, products) === name,
    );
    if (license) {
      setAssignRows([newTeacherProductRow(license.productCode, licenses, products)]);
    }
  };

  const submit = async () => {
    const payload = rowsToApiPayload(assignRows);
    const productName =
      form.productName.trim() ||
      (payload[0] ? productLabel(payload[0].productCode, products) : '');

    if (!form.fullName.trim() || !form.username.trim() || !form.password.trim() || !productName) {
      setMsg('Name, username, password, and product name are required.');
      return;
    }
    if (form.password.length < 6) {
      setMsg('Password must be at least 6 characters.');
      return;
    }
    const contactEmailRaw = form.contactEmail.trim();
    if (contactEmailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmailRaw)) {
      setMsg('Contact email is optional — enter a valid email or leave blank.');
      return;
    }
    if (!payload.length) {
      setMsg('Enable at least one class/level and pick subjects or categories.');
      return;
    }

    setSaving(true);
    const contactEmail = form.contactEmail.trim().toLowerCase();
    const res = await createSchoolTeacher(schoolAdminId, {
      fullName: form.fullName.trim(),
      username: form.username.trim(),
      ...(contactEmail ? { email: contactEmail } : {}),
      password: form.password,
      phone: form.phone.trim(),
      department: productName,
      qualifications: form.qualifications.trim(),
      productAssignments: payload,
    });
    setSaving(false);

    if (!res.ok) {
      const legacy =
        res.message &&
        /department/i.test(res.message) &&
        /subject/i.test(res.message);
      setMsg(
        legacy
          ? 'API server needs the latest backend. Set EXPO_PUBLIC_API_URL to your local server (see mobile/.env).'
          : res.message || 'Could not create teacher.',
      );
      return;
    }

    onCreated();
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>Add New Teacher</Text>
          <Text style={styles.sub}>
            Assign book products — classes are created automatically for students.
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

          {loadingLicenses ? (
            <Text style={styles.loading}>Loading school products…</Text>
          ) : productNameOptions.length > 0 ? (
            <View style={styles.fieldBlock}>
              <Text style={styles.fieldLabel}>Product name *</Text>
              <ChipRow
                items={productNameOptions}
                selected={form.productName}
                onSelect={onProductNameChange}
              />
            </View>
          ) : (
            <Text style={styles.warn}>
              No licensed products. Assign products in School Management first.
            </Text>
          )}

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
          <SaField
            label="Qualifications"
            value={form.qualifications}
            onChangeText={(v) => setForm((f) => ({ ...f, qualifications: v }))}
            multiline
          />

          <Text style={styles.sectionTitle}>Assign products *</Text>
          {licenses.length > 0 ? (
            <TeacherProductAssignmentNative
              rows={assignRows}
              onChange={setAssignRows}
              schoolAssignments={licenses}
              products={products}
            />
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <SaButton label="Cancel" variant="outline" onPress={onClose} />
          <SaButton label="Add Teacher" onPress={() => void submit()} loading={saving} />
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
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.navy,
    marginTop: spacing.md,
    marginBottom: 8,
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
