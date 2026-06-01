import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { LoadingView } from '@/src/components/LoadingView';
import {
  ChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import {
  createProduct,
  deleteProduct,
  fetchProducts,
  updateProduct,
  type Product,
} from '@/src/lib/super-admin/products';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import { dedupeChipItems } from '@/src/lib/super-admin/subject-slots';
import { colors, radius, spacing } from '@/src/theme';

function parseList(s: string): string[] {
  return s
    .split(/[,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function SuperAdminProductsManager() {
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [editCode, setEditCode] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [structureType, setStructureType] = useState<'class_based' | 'level_based'>('class_based');
  const [classesStr, setClassesStr] = useState('1,2,3,4,5');
  const [subjectsStr, setSubjectsStr] = useState('Maths,English,Science');

  const load = useCallback(async () => {
    setLoading(true);
    setProducts(await fetchProducts());
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setCode('');
    setName('');
    setDescription('');
    setStructureType('class_based');
    setClassesStr('1,2,3,4,5');
    setSubjectsStr('Maths,English,Science');
    setEditCode(null);
    setShowCreate(false);
  };

  const startEdit = (p: Product) => {
    setEditCode(p.code);
    setShowCreate(true);
    setCode(p.code);
    setName(p.name);
    setDescription(p.description || '');
    setStructureType(p.structureType === 'level_based' ? 'level_based' : 'class_based');
    setClassesStr((p.catalogClassNumbers || []).join(', '));
    setSubjectsStr((p.catalogSubjects || []).join(', '));
  };

  const handleCreate = async () => {
    if (!code.trim() || !name.trim()) {
      setMsg('Code and name are required');
      return;
    }
    setSaving(true);
    setMsg('');
    const payload = {
      code: code.trim().toUpperCase().replace(/\s+/g, '_'),
      name: name.trim(),
      description: description.trim(),
      structureType,
      catalogClassNumbers: parseList(classesStr),
      catalogSubjects: parseList(subjectsStr),
      sameSubjectsForAllClasses: true,
      isPremium: true,
    };
    const res = await createProduct(payload);
    setSaving(false);
    if (res.ok) {
      setMsg('Product created');
      resetForm();
      await load();
    } else {
      setMsg(res.message || 'Create failed');
    }
  };

  const handleUpdate = async () => {
    if (!editCode) return;
    setSaving(true);
    setMsg('');
    const res = await updateProduct(editCode, {
      name: name.trim(),
      description: description.trim(),
      structureType,
      catalogClassNumbers: parseList(classesStr),
      catalogSubjects: parseList(subjectsStr),
      sameSubjectsForAllClasses: true,
    });
    setSaving(false);
    if (res.ok) {
      setMsg('Product updated');
      resetForm();
      await load();
    } else {
      setMsg(res.message || 'Update failed');
    }
  };

  const handleDelete = (p: Product) => {
    Alert.alert('Delete product', `Remove ${p.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const res = await deleteProduct(p.code);
            if (res.ok) {
              await load();
              setMsg('Deleted');
            } else {
              setMsg(res.message || 'Delete failed');
            }
          })();
        },
      },
    ]);
  };

  if (loading) return <LoadingView label="Loading products…" />;

  return (
    <View style={styles.wrap}>
      <SaMessage text={msg} type={msg.includes('fail') ? 'error' : 'ok'} />
      {!showCreate ? (
        <SaButton label="+ Add product" onPress={() => setShowCreate(true)} />
      ) : (
        <SaPanel title={editCode ? `Edit ${editCode}` : 'New product'}>
          <SaField label="Code" value={code} onChangeText={setCode} placeholder="ABACUS" />
          <SaField label="Name" value={name} onChangeText={setName} placeholder="Abacus" />
          <SaField
            label="Description"
            value={description}
            onChangeText={setDescription}
            multiline
          />
          <Text style={styles.miniLabel}>Structure</Text>
          <ChipRow
            items={dedupeChipItems([
              { id: 'class_based', label: 'Class based', key: 'st-class' },
              { id: 'level_based', label: 'Level based', key: 'st-level' },
            ])}
            selected={structureType}
            onSelect={(id) => setStructureType(id as 'class_based' | 'level_based')}
          />
          <SaField
            label="Classes / levels (comma)"
            value={classesStr}
            onChangeText={setClassesStr}
          />
          <SaField label="Subjects (comma)" value={subjectsStr} onChangeText={setSubjectsStr} />
          <SaButton
            label={editCode ? 'Save changes' : 'Create product'}
            onPress={() => void (editCode ? handleUpdate() : handleCreate())}
            loading={saving}
          />
          <SaButton label="Cancel" onPress={resetForm} variant="outline" />
        </SaPanel>
      )}

      <SaPanel title={`Catalog (${products.length})`}>
      {products.map((p) => (
        <View key={p.code} style={styles.listRow}>
          <Text style={styles.code}>{p.code}</Text>
          <Text style={styles.title}>{p.name}</Text>
          {p.description ? <Text style={styles.sub}>{p.description}</Text> : null}
          <View style={styles.rowActions}>
            <SaButton label="Edit" onPress={() => startEdit(p)} variant="outline" />
            <SaButton label="Delete" onPress={() => handleDelete(p)} variant="danger" />
          </View>
        </View>
      ))}
      {!products.length ? <Text style={styles.empty}>No products yet.</Text> : null}
      </SaPanel>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md },
  panel: {
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 4 },
  listRow: {
    marginBottom: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  code: { fontSize: 11, fontWeight: '700', color: colors.emerald },
  title: { fontSize: 16, fontWeight: '700', color: colors.navy, marginTop: 2 },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  rowActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
});
