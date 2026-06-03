import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingView } from '@/src/components/LoadingView';
import {
  ChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import {
  ClassBasedCatalogBlock,
  LevelBasedCatalogBlock,
} from '@/src/components/super-admin/ProductCatalogEditor';
import {
  buildProductSavePayload,
  createProduct,
  deleteProduct,
  emptyProductCatalogEdit,
  fetchProducts,
  isLevelBasedProduct,
  productToEdit,
  updateProduct,
  validateProductCatalog,
  type Product,
  type ProductCatalogEdit,
} from '@/src/lib/super-admin/products';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import { dedupeChipItems } from '@/src/lib/super-admin/subject-slots';
import { colors, radius, spacing } from '@/src/theme';

export function SuperAdminProductsManager() {
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [editCatalog, setEditCatalog] = useState<Record<string, ProductCatalogEdit>>({});
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingCatalogCode, setSavingCatalogCode] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [form, setForm] = useState<ProductCatalogEdit>(emptyProductCatalogEdit());

  const load = useCallback(async () => {
    setLoading(true);
    const list = await fetchProducts();
    setProducts(list);
    const map: Record<string, ProductCatalogEdit> = {};
    list.forEach((p) => {
      map[p.code] = productToEdit(p);
    });
    setEditCatalog(map);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setCode('');
    setName('');
    setDescription('');
    setForm(emptyProductCatalogEdit());
    setShowCreate(false);
  };

  const handleCreate = async () => {
    if (!code.trim() || !name.trim()) {
      setMsg('Code and name are required');
      return;
    }
    const catalogErr = validateProductCatalog(form);
    if (catalogErr) {
      setMsg(catalogErr);
      return;
    }
    setSaving(true);
    setMsg('');
    const res = await createProduct({
      code: code.trim().toUpperCase().replace(/\s+/g, '_'),
      name: name.trim(),
      description: description.trim(),
      ...buildProductSavePayload(form),
    });
    setSaving(false);
    if (res.ok) {
      setMsg('Product created');
      resetForm();
      await load();
    } else {
      setMsg(res.message || 'Create failed');
    }
  };

  const saveProductCatalog = async (p: Product) => {
    const edit = editCatalog[p.code];
    if (!edit) return;
    const catalogErr = validateProductCatalog(edit);
    if (catalogErr) {
      setMsg(catalogErr);
      return;
    }
    setSavingCatalogCode(p.code);
    setMsg('');
    const res = await updateProduct(p.code, buildProductSavePayload(edit));
    setSavingCatalogCode(null);
    if (res.ok) {
      setMsg(`${p.name} catalog saved`);
      await load();
    } else {
      setMsg(res.message || 'Save failed');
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
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <SaMessage text={msg} type={msg.includes('fail') || msg.includes('required') ? 'error' : 'ok'} />

      {!showCreate ? (
        <SaButton label="+ Add product" onPress={() => setShowCreate(true)} />
      ) : (
        <SaPanel title="New product">
          <SaField label="Code" value={code} onChangeText={setCode} placeholder="e.g. IT_PRIDE" />
          <SaField label="Name" value={name} onChangeText={setName} placeholder="Display name" />
          <SaField
            label="Description"
            value={description}
            onChangeText={setDescription}
            multiline
          />
          <Text style={styles.miniLabel}>Product structure</Text>
          <ChipRow
            items={dedupeChipItems([
              { id: 'class_based', label: 'Class based', key: 'st-class' },
              { id: 'level_based', label: 'Level based', key: 'st-level' },
            ])}
            selected={form.structureType}
            onSelect={(id) =>
              setForm((f) => ({
                ...f,
                structureType: id as ProductCatalogEdit['structureType'],
              }))
            }
          />
          {form.structureType === 'level_based' ? (
            <LevelBasedCatalogBlock edit={form} onChange={setForm} />
          ) : (
            <ClassBasedCatalogBlock edit={form} onChange={setForm} />
          )}
          <SaButton
            label="Create product"
            onPress={() => void handleCreate()}
            loading={saving}
            disabled={form.catalogClassNumbers.length === 0}
          />
          <SaButton label="Cancel" onPress={resetForm} variant="outline" />
        </SaPanel>
      )}

      <SectionTitle>Product catalog ({products.length})</SectionTitle>
      <Text style={styles.desc}>
        Class-based: add class numbers and subjects. Level-based: add level numbers and optional
        categories — same as web.
      </Text>

      {products.map((p) => {
        const levelBased = isLevelBasedProduct(p);
        const edit = editCatalog[p.code] || productToEdit(p);
        const slotLabel = levelBased ? 'Levels' : 'Classes';
        return (
          <View key={p.code} style={styles.productCard}>
            <View style={styles.cardHead}>
              <View style={styles.cardHeadText}>
                <Text style={styles.title}>{p.name}</Text>
                <Text style={styles.code}>{p.code}</Text>
                <View style={styles.badgeRow}>
                  <Text style={styles.badge}>{levelBased ? 'Level based' : 'Class based'}</Text>
                  {p.isPremium !== false ? (
                    <Text style={[styles.badge, styles.badgePremium]}>Premium</Text>
                  ) : null}
                </View>
                {edit.catalogClassNumbers.length > 0 ? (
                  <Text style={styles.slots}>
                    {slotLabel}:{' '}
                    {edit.catalogClassNumbers
                      .map((n) => (levelBased ? `Level ${n}` : `Class ${n}`))
                      .join(', ')}
                  </Text>
                ) : null}
                {p.description ? <Text style={styles.sub}>{p.description}</Text> : null}
              </View>
              <SaButton label="Delete" onPress={() => handleDelete(p)} variant="danger" />
            </View>

            {levelBased ? (
              <LevelBasedCatalogBlock
                edit={edit}
                onChange={(next) => setEditCatalog((m) => ({ ...m, [p.code]: next }))}
                showSave
                onSave={() => void saveProductCatalog(p)}
                saving={savingCatalogCode === p.code}
              />
            ) : (
              <ClassBasedCatalogBlock
                edit={edit}
                onChange={(next) => setEditCatalog((m) => ({ ...m, [p.code]: next }))}
                showSave
                onSave={() => void saveProductCatalog(p)}
                saving={savingCatalogCode === p.code}
              />
            )}
          </View>
        );
      })}
      {!products.length ? <Text style={styles.empty}>No products yet.</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md, paddingBottom: 48 },
  desc: { fontSize: 12, color: colors.textMuted, marginBottom: 12, lineHeight: 18 },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 4 },
  productCard: {
    marginBottom: 16,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 4,
  },
  cardHeadText: { flex: 1 },
  code: { fontSize: 11, fontWeight: '700', color: colors.emerald, fontFamily: 'monospace' },
  title: { fontSize: 16, fontWeight: '700', color: colors.navy, marginTop: 2 },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  slots: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  badge: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.navy,
    backgroundColor: colors.surfaceLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  badgePremium: { color: colors.emerald },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
});
