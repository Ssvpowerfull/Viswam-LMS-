import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import { LoadingView } from '@/src/components/LoadingView';
import {
  ChipRow,
  MultiChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import {
  createSchoolAdmin,
  deleteSchoolAdmin,
  fetchSchoolAdmins,
  updateSchoolAdmin,
  type SchoolAdmin,
} from '@/src/lib/super-admin/admins';
import { fetchProducts, type Product } from '@/src/lib/super-admin/products';
import {
  MEDIUM_OPTIONS,
  SCHOOL_TYPE_OPTIONS,
  STATE_OPTIONS,
} from '@/src/lib/school-form-options';
import { formatPhoneInputValue, isValidOptionalPhoneTenDigits } from '@/src/lib/phone';
import { colors, radius, spacing } from '@/src/theme';

export function SuperAdminSchoolsManager() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState<SchoolAdmin[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [secondaryContactPerson, setSecondaryContactPerson] = useState('');
  const [secondaryContactPhone, setSecondaryContactPhone] = useState('');
  const [doorNo, setDoorNo] = useState('');
  const [street, setStreet] = useState('');
  const [area, setArea] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('');
  const [pin, setPin] = useState('');
  const [medium, setMedium] = useState('');
  const [classesFrom, setClassesFrom] = useState('');
  const [classesTo, setClassesTo] = useState('');
  const [schoolType, setSchoolType] = useState('');
  const [productCodes, setProductCodes] = useState<string[]>([]);
  const [primaryProduct, setPrimaryProduct] = useState('');
  const [isActive, setIsActive] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [admins, prods] = await Promise.all([fetchSchoolAdmins(), fetchProducts()]);
    setSchools(admins);
    setProducts(prods);
    setPrimaryProduct((prev) => prev || prods[0]?.code || '');
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setName('');
    setEmail('');
    setPassword('');
    setSchoolName('');
    setSchoolCode('');
    setContactPerson('');
    setPhone('');
    setSecondaryContactPerson('');
    setSecondaryContactPhone('');
    setDoorNo('');
    setStreet('');
    setArea('');
    setCity('');
    setDistrict('');
    setState('');
    setPin('');
    setMedium('');
    setClassesFrom('');
    setClassesTo('');
    setSchoolType('');
    setProductCodes([]);
    setPrimaryProduct(products[0]?.code || '');
    setIsActive(true);
    setShowPassword(false);
    setEditId(null);
    setShowForm(false);
  };

  const startEdit = (s: SchoolAdmin) => {
    const sd = s.schoolDetails || {};
    setEditId(s._id);
    setShowForm(true);
    setName(s.name || '');
    setEmail(s.email || '');
    setPassword('');
    setSchoolName(s.schoolName || '');
    setSchoolCode(s.schoolCode || '');
    setContactPerson(s.contactPerson || '');
    setPhone(s.phone || '');
    setSecondaryContactPerson(s.secondaryContactPerson || '');
    setSecondaryContactPhone(s.secondaryContactPhone || '');
    setDoorNo(sd.doorNo || '');
    setStreet(sd.street || '');
    setArea(sd.area || '');
    setCity(s.city || sd.city || '');
    setDistrict(s.district || sd.district || '');
    setState(s.state || sd.state || '');
    setPin(s.pin || '');
    setMedium(sd.medium || '');
    setClassesFrom(sd.classesFrom || '');
    setClassesTo(sd.classesTo || '');
    setSchoolType(sd.schoolType || '');
    const codes = s.productCodes?.length ? [...s.productCodes] : s.primaryProductCode ? [s.primaryProductCode] : [];
    setProductCodes(codes);
    setPrimaryProduct(s.primaryProductCode || codes[0] || products[0]?.code || '');
    setIsActive(s.status !== 'inactive' && s.isActive !== false);
  };

  const toggleProduct = (code: string) => {
    setProductCodes((prev) => {
      const has = prev.includes(code);
      const next = has ? prev.filter((c) => c !== code) : [...prev, code];
      if (!has && !primaryProduct) setPrimaryProduct(code);
      if (has && primaryProduct === code) setPrimaryProduct(next[0] || '');
      return next;
    });
  };

  const buildPayload = (): Record<string, unknown> => {
    const codes = productCodes.length ? productCodes : primaryProduct ? [primaryProduct] : [];
    const primary = primaryProduct && codes.includes(primaryProduct) ? primaryProduct : codes[0] || '';
    const classFrom = classesFrom.trim() || '1';
    const classTo = classesTo.trim() || '12';
    const productAssignments = codes.map((code) => ({
      productCode: code,
      classesFrom: classFrom,
      classesTo: classTo,
      maxStrength: 30,
    }));
    return {
      name: name.trim(),
      email: email.trim(),
      schoolName: schoolName.trim(),
      schoolCode: schoolCode.trim().toUpperCase(),
      state: state.trim(),
      city: city.trim(),
      district: district.trim(),
      contactPerson: contactPerson.trim(),
      phone: phone.trim(),
      secondaryContactPerson: secondaryContactPerson.trim(),
      secondaryContactPhone: secondaryContactPhone.trim(),
      pin: pin.trim(),
      primaryProductCode: primary,
      productCodes: codes,
      productAssignments,
      isActive,
      status: isActive ? 'active' : 'inactive',
      schoolDetails: {
        city: city.trim(),
        district: district.trim(),
        state: state.trim(),
        doorNo: doorNo.trim(),
        street: street.trim(),
        area: area.trim(),
        medium: medium.trim(),
        classesFrom: classesFrom.trim(),
        classesTo: classesTo.trim(),
        schoolType: schoolType.trim(),
      },
      ...(password.trim() ? { password: password.trim() } : {}),
    };
  };

  const handleSave = async () => {
    if (!name.trim() || !email.trim() || !schoolName.trim() || !schoolCode.trim()) {
      setMsg('Admin name, email, school name, and school code are required');
      return;
    }
    if (!city.trim() || !district.trim() || !state.trim()) {
      setMsg('Fill in City, District, and State under Location (required)');
      return;
    }
    if (!editId && !password.trim()) {
      setMsg('Password required for new school');
      return;
    }
    if (!isValidOptionalPhoneTenDigits(phone) || !isValidOptionalPhoneTenDigits(secondaryContactPhone)) {
      setMsg('Phone numbers must be 10 digits or empty');
      return;
    }
    if (!productCodes.length && !primaryProduct) {
      setMsg('Select at least one product');
      return;
    }
    setSaving(true);
    setMsg('');
    const res = editId
      ? await updateSchoolAdmin(editId, buildPayload())
      : await createSchoolAdmin(buildPayload());
    setSaving(false);
    if (res.ok) {
      setMsg(editId ? 'School updated' : 'School created');
      resetForm();
      await load();
    } else {
      setMsg(res.message || 'Save failed');
    }
  };

  const handleDelete = (s: SchoolAdmin) => {
    Alert.alert('Delete school', `Remove ${s.schoolName || s.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const res = await deleteSchoolAdmin(s._id);
            if (res.ok) await load();
            setMsg(res.ok ? 'Deleted' : res.message || 'Delete failed');
          })();
        },
      },
    ]);
  };

  if (loading) return <LoadingView label="Loading schools…" />;

  const productChips = products.map((p) => ({ id: p.code, label: p.name }));

  return (
    <View style={styles.wrap}>
      <SaMessage text={msg} type={msg.includes('fail') || msg.includes('required') ? 'error' : 'ok'} />
      {!showForm ? (
        <SaButton label="+ Add school" onPress={() => setShowForm(true)} />
      ) : (
        <SaPanel title={editId ? 'Edit school' : 'New school'}>
          <Text style={styles.sectionHead}>Administrator</Text>
          <SaField label="Admin name *" value={name} onChangeText={setName} />
          <SaField
            label="Email *"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
          />
          <SaField
            label={editId ? 'New password (optional)' : 'Password *'}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
          />
          <SaButton
            label={showPassword ? 'Hide password' : 'Show password'}
            onPress={() => setShowPassword((p) => !p)}
            variant="outline"
          />
          <SaField label="Primary contact name" value={contactPerson} onChangeText={setContactPerson} />
          <SaField
            label="Primary contact number"
            value={phone}
            onChangeText={(v) => setPhone(formatPhoneInputValue(v))}
            keyboardType="numeric"
            placeholder="10-digit mobile"
          />
          <SaField
            label="Secondary contact name"
            value={secondaryContactPerson}
            onChangeText={setSecondaryContactPerson}
          />
          <SaField
            label="Secondary contact number"
            value={secondaryContactPhone}
            onChangeText={(v) => setSecondaryContactPhone(formatPhoneInputValue(v))}
            keyboardType="numeric"
            placeholder="10-digit mobile"
          />

          <Text style={styles.sectionHead}>School information</Text>
          <SaField label="School name *" value={schoolName} onChangeText={setSchoolName} />
          <SaField
            label="School code *"
            value={schoolCode}
            onChangeText={setSchoolCode}
            placeholder="e.g. ABC_HIGH_SCHOOL"
          />

          <Text style={styles.sectionHead}>Location (required)</Text>
          <SaField label="City *" value={city} onChangeText={setCity} placeholder="e.g. Hyderabad" />
          <SaField
            label="District *"
            value={district}
            onChangeText={setDistrict}
            placeholder="e.g. Rangareddy"
          />
          <Text style={styles.miniLabel}>State *</Text>
          <ChipRow
            items={STATE_OPTIONS.map((s) => ({ id: s, label: s }))}
            selected={state}
            onSelect={setState}
          />

          <Text style={styles.sectionHead}>Address (optional)</Text>
          <SaField label="Door / plot no." value={doorNo} onChangeText={setDoorNo} />
          <SaField label="Street" value={street} onChangeText={setStreet} />
          <SaField label="Area / locality" value={area} onChangeText={setArea} />
          <SaField label="Pincode" value={pin} onChangeText={setPin} keyboardType="numeric" />
          <Text style={styles.miniLabel}>Medium</Text>
          <ChipRow
            items={MEDIUM_OPTIONS.map((m) => ({ id: m, label: m }))}
            selected={medium}
            onSelect={setMedium}
          />
          <SaField label="Classes from" value={classesFrom} onChangeText={setClassesFrom} placeholder="e.g. 6" />
          <SaField label="Classes to" value={classesTo} onChangeText={setClassesTo} placeholder="e.g. 10" />
          <Text style={styles.miniLabel}>School type</Text>
          <ChipRow
            items={SCHOOL_TYPE_OPTIONS.map((t) => ({ id: t, label: t }))}
            selected={schoolType}
            onSelect={setSchoolType}
          />

          {productChips.length ? (
            <>
              <Text style={styles.sectionHead}>Products</Text>
              <Text style={styles.hint}>Tap to assign multiple products; set primary below.</Text>
              <MultiChipRow items={productChips} selectedIds={productCodes} onToggle={toggleProduct} />
              <Text style={styles.miniLabel}>Primary product</Text>
              <ChipRow
                items={productChips.filter((p) => productCodes.includes(p.id) || productCodes.length === 0)}
                selected={primaryProduct}
                onSelect={setPrimaryProduct}
              />
            </>
          ) : (
            <Text style={styles.hint}>Add products in Product catalog before creating a school.</Text>
          )}

          {editId ? (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>School active</Text>
              <Switch
                value={isActive}
                onValueChange={setIsActive}
                trackColor={{ false: colors.border, true: colors.emerald }}
              />
            </View>
          ) : null}

          <SaButton label="Save school" onPress={() => void handleSave()} loading={saving} />
          <SaButton label="Cancel" onPress={resetForm} variant="outline" />
        </SaPanel>
      )}

      <SectionTitle>Schools ({schools.length})</SectionTitle>
      {schools.map((s) => (
        <Pressable
          key={s._id}
          style={styles.row}
          onPress={() => router.push(`/super-admin/schools/${s._id}` as '/super-admin/schools')}
        >
          <View style={styles.rowHead}>
            <Text style={styles.title}>{s.schoolName || s.name}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.emerald} />
          </View>
          <Text style={styles.sub}>{s.email}</Text>
          <Text style={styles.sub}>
            {[s.city, s.district, s.state].filter(Boolean).join(' · ') || '—'}
          </Text>
          <Text style={styles.badge}>{s.status || 'active'}</Text>
          <View style={styles.rowActions}>
            <SaButton
              label="Workspace"
              onPress={() => router.push(`/super-admin/schools/${s._id}` as '/super-admin/schools')}
              variant="outline"
            />
            <SaButton label="Edit" onPress={() => startEdit(s)} variant="outline" />
            <SaButton label="Delete" onPress={() => handleDelete(s)} variant="danger" />
          </View>
        </Pressable>
      ))}
      {!schools.length ? <Text style={styles.empty}>No schools yet.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  sectionHead: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.navy,
    marginTop: spacing.sm,
    marginBottom: 4,
  },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 4 },
  hint: { fontSize: 12, color: colors.textMuted, marginBottom: 6, lineHeight: 17 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginTop: 4,
  },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  row: {
    marginBottom: 8,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontWeight: '700', color: colors.text, fontSize: 15, flex: 1 },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  badge: { fontSize: 11, color: colors.emerald, fontWeight: '600', marginTop: 4 },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
});
