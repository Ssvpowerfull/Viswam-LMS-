import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import { LoadingView } from '@/src/components/LoadingView';
import {
  ChipRow,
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

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('');
  const [primaryProduct, setPrimaryProduct] = useState('');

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
    setCity('');
    setDistrict('');
    setState('');
    setEditId(null);
    setShowForm(false);
  };

  const startEdit = (s: SchoolAdmin) => {
    setEditId(s._id);
    setShowForm(true);
    setName(s.name || '');
    setEmail(s.email || '');
    setPassword('');
    setSchoolName(s.schoolName || '');
    setSchoolCode(s.schoolCode || '');
    setCity(s.city || s.schoolDetails?.city || '');
    setDistrict(s.district || s.schoolDetails?.district || '');
    setState(s.state || s.schoolDetails?.state || '');
    setPrimaryProduct(s.primaryProductCode || products[0]?.code || '');
  };

  const buildPayload = (): Record<string, unknown> => {
    const productCodes = primaryProduct ? [primaryProduct] : [];
    const base: Record<string, unknown> = {
      name: name.trim(),
      email: email.trim(),
      schoolName: schoolName.trim(),
      schoolCode: schoolCode.trim().toUpperCase(),
      state: state.trim(),
      city: city.trim(),
      district: district.trim(),
      primaryProductCode: primaryProduct,
      productCodes,
      schoolDetails: {
        city: city.trim(),
        district: district.trim(),
        state: state.trim(),
      },
    };
    if (password.trim()) base.password = password.trim();
    return base;
  };

  const handleSave = async () => {
    if (!name.trim() || !email.trim() || !schoolName.trim()) {
      setMsg('Name, email, and school name are required');
      return;
    }
    if (!city.trim() || !district.trim() || !state.trim()) {
      setMsg('City, district, and state are required');
      return;
    }
    if (!editId && !password.trim()) {
      setMsg('Password required for new school');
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
          <SaField label="Admin name" value={name} onChangeText={setName} />
          <SaField
            label="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
          />
          <SaField
            label={editId ? 'New password (optional)' : 'Password'}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />
          <SaField label="School name" value={schoolName} onChangeText={setSchoolName} />
          <SaField label="School code" value={schoolCode} onChangeText={setSchoolCode} />
          <SaField label="City *" value={city} onChangeText={setCity} />
          <SaField label="District *" value={district} onChangeText={setDistrict} />
          <SaField label="State *" value={state} onChangeText={setState} />
          {productChips.length ? (
            <>
              <Text style={styles.miniLabel}>Primary product</Text>
              <ChipRow
                items={productChips}
                selected={primaryProduct}
                onSelect={setPrimaryProduct}
              />
            </>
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
  wrap: { paddingHorizontal: spacing.md },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 4 },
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
  rowActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
});
