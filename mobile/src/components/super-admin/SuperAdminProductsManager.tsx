import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { LoadingView } from '@/src/components/LoadingView';
import {
  ChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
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
  hydrateProductsCache,
  isLevelBasedProduct,
  productToEdit,
  productToMetaEdit,
  updateProduct,
  uploadProductPoster,
  validateProductCatalog,
  type Product,
  type ProductCatalogEdit,
  type ProductMetaEdit,
} from '@/src/lib/super-admin/products';
import {
  CURRICULUM_PRODUCT_GROUP_OPTIONS,
  OPEN_ACCESS_PRODUCT_GROUPS,
  PRODUCT_POSTER_SIZE_HINT,
  isOpenAccessProduct,
  normalizeProductGroup,
  type OpenAccessProductGroup,
} from '@/src/lib/product-groups';
import { invalidateAdminContentCache } from '@/src/lib/admin-api';
import { invalidateTeacherContentCache } from '@/src/lib/teacher-api';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import { dedupeChipItems } from '@/src/lib/super-admin/subject-slots';
import { colors, radius, spacing } from '@/src/theme';
import { mergeListOnRefresh } from '@/src/lib/super-admin/product-code';
import { resolveProductPosterPreviewUrl } from '@/src/lib/product-posters';

export function SuperAdminProductsManager() {
  const [bootLoading, setBootLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [editCatalog, setEditCatalog] = useState<Record<string, ProductCatalogEdit>>({});
  const [editMeta, setEditMeta] = useState<Record<string, ProductMetaEdit>>({});
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingCatalogCode, setSavingCatalogCode] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [createProductGroup, setCreateProductGroup] = useState('');
  const [createPosterUrl, setCreatePosterUrl] = useState('');
  const [createPosterPreviewUri, setCreatePosterPreviewUri] = useState('');
  const [uploadingCreatePoster, setUploadingCreatePoster] = useState(false);
  const [uploadingEditPosterCode, setUploadingEditPosterCode] = useState<string | null>(null);
  const [form, setForm] = useState<ProductCatalogEdit>(emptyProductCatalogEdit());
  const [openAccessCreateGroup, setOpenAccessCreateGroup] = useState<OpenAccessProductGroup | null>(
    null,
  );
  const [openAccessCode, setOpenAccessCode] = useState('');
  const [openAccessName, setOpenAccessName] = useState('');
  const [openAccessPosterUrl, setOpenAccessPosterUrl] = useState('');
  const [openAccessPosterPreviewUri, setOpenAccessPosterPreviewUri] = useState('');
  const [uploadingOpenAccessPoster, setUploadingOpenAccessPoster] = useState(false);

  const persistPosterUrl = async (product: Product, posterUrl: string): Promise<boolean> => {
    const res = await updateProduct(product.code, {
      posterUrl,
      ...(isOpenAccessProduct(product) ? { openAccess: true } : {}),
    });
    if (!res.ok) {
      setMsg(res.message || 'Failed to save poster');
      return false;
    }
    invalidateAdminContentCache();
    invalidateTeacherContentCache();
    await load({ silent: true });
    return true;
  };

  const pickAndUploadPoster = async (
    onUploaded: (posterUrl: string, previewUri: string) => void,
  ): Promise<boolean> => {
    const pick = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
      type: 'image/*',
    });
    if (pick.canceled || !pick.assets?.[0]) return false;

    const asset = pick.assets[0];
    const uri = asset.uri;
    const fileName = asset.name || 'poster.jpg';
    const mimeType = asset.mimeType || 'image/jpeg';

    const result = await uploadProductPoster(uri, fileName, mimeType);
    if (!result.ok || !result.posterUrl) {
      setMsg(result.message || 'Poster upload failed');
      return false;
    }
    onUploaded(result.posterUrl, uri);
    return true;
  };

  // A failed product read must not look like "No products yet" (HUI-096).
  const [productsError, setProductsError] = useState('');
  const load = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    setProductsError('');
    if (silent) setRefreshing(true);
    else setBootLoading(true);
    try {
      const cached = silent ? null : await hydrateProductsCache();
      if (cached?.length) {
        setProducts((prev) => (prev.length ? prev : cached));
        setBootLoading(false);
      }
      const list = await fetchProducts({ strict: true }).catch((err: unknown) => {
        setProductsError(loadErrorMessage(err, 'products'));
        return null;
      });
      if (!list) return;
      setProducts((prev) => mergeListOnRefresh(prev, list, silent));
      const catalogMap: Record<string, ProductCatalogEdit> = {};
      const metaMap: Record<string, ProductMetaEdit> = {};
      list.forEach((p) => {
        catalogMap[p.code] = productToEdit(p);
        metaMap[p.code] = productToMetaEdit(p);
      });
      if (list.length) {
        setEditCatalog(catalogMap);
        setEditMeta(metaMap);
      }
    } finally {
      setBootLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setCode('');
    setName('');
    setDescription('');
    setCreateProductGroup('');
    setCreatePosterUrl('');
    setCreatePosterPreviewUri('');
    setForm(emptyProductCatalogEdit());
    setShowCreate(false);
  };

  const productsByGroup = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of products) {
      if (isOpenAccessProduct(p)) continue;
      const group = normalizeProductGroup(p.productGroup) || 'Other';
      if (!map.has(group)) map.set(group, []);
      map.get(group)!.push(p);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [products]);

  const openAccessByGroup = useMemo(
    () =>
      OPEN_ACCESS_PRODUCT_GROUPS.map((group) => ({
        group,
        products: products.filter((p) => normalizeProductGroup(p.productGroup) === group),
      })),
    [products],
  );

  const resetOpenAccessForm = () => {
    setOpenAccessCode('');
    setOpenAccessName('');
    setOpenAccessPosterUrl('');
    setOpenAccessPosterPreviewUri('');
    setOpenAccessCreateGroup(null);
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
      productGroup: createProductGroup.trim() || undefined,
      posterUrl: createPosterUrl.trim() || undefined,
      ...buildProductSavePayload(form),
    });
    setSaving(false);
    if (res.ok) {
      invalidateAdminContentCache();
      invalidateTeacherContentCache();
      setMsg('Product created');
      resetForm();
      await load({ silent: true });
    } else {
      setMsg(res.message || 'Create failed');
    }
  };

  const handleCreateOpenAccess = async (group: OpenAccessProductGroup) => {
    if (!openAccessCode.trim() || !openAccessName.trim()) {
      setMsg('Product name and product code are required');
      return;
    }
    setSaving(true);
    setMsg('');
    const res = await createProduct({
      code: openAccessCode.trim().toUpperCase().replace(/\s+/g, '_'),
      name: openAccessName.trim(),
      productGroup: group,
      posterUrl: openAccessPosterUrl.trim() || undefined,
      openAccess: true,
      structureType: 'class_based',
      catalogClassNumbers: [],
    });
    setSaving(false);
    if (res.ok) {
      invalidateAdminContentCache();
      invalidateTeacherContentCache();
      setMsg(`${group} product created`);
      resetOpenAccessForm();
      await load({ silent: true });
    } else {
      setMsg(res.message || 'Create failed');
    }
  };

  const startEdit = (p: Product) => {
    setEditingCode(p.code);
    setEditCatalog((m) => ({ ...m, [p.code]: productToEdit(p) }));
    setEditMeta((m) => ({ ...m, [p.code]: productToMetaEdit(p) }));
  };

  const cancelEdit = (p: Product) => {
    setEditingCode((code) => (code === p.code ? null : code));
    setEditCatalog((m) => ({ ...m, [p.code]: productToEdit(p) }));
    setEditMeta((m) => ({ ...m, [p.code]: productToMetaEdit(p) }));
  };

  const saveProduct = async (p: Product) => {
    const edit = editCatalog[p.code];
    const meta = editMeta[p.code];
    if (!edit || !meta) return;
    if (!meta.name.trim()) {
      setMsg('Product name is required');
      return;
    }
    const openAccess = isOpenAccessProduct(p) || isOpenAccessProduct(meta);
    if (!openAccess) {
      const catalogErr = validateProductCatalog(edit);
      if (catalogErr) {
        setMsg(catalogErr);
        return;
      }
    }
    setSavingCatalogCode(p.code);
    setMsg('');
    const res = await updateProduct(p.code, {
      name: meta.name.trim(),
      description: meta.description.trim(),
      productGroup: meta.productGroup.trim() || '',
      posterUrl: meta.posterUrl.trim() || '',
      ...(openAccess
        ? { openAccess: true }
        : { periodUseSubtopics: meta.periodUseSubtopics, ...buildProductSavePayload(edit) }),
    });
    setSavingCatalogCode(null);
    if (res.ok) {
      invalidateAdminContentCache();
      invalidateTeacherContentCache();
      setEditingCode((code) => (code === p.code ? null : code));
      setMsg(`${meta.name.trim()} updated`);
      await load({ silent: true });
    } else {
      setMsg(res.message || 'Save failed');
    }
  };

  const requestDelete = (p: Product) => {
    setConfirmDelete(p);
  };

  const executeDelete = async () => {
    if (!confirmDelete?.code) return;
    const codeToDelete = confirmDelete.code;
    const label = confirmDelete.name || codeToDelete;
    setConfirmDelete(null);
    setDeletingCode(codeToDelete);
    setMsg('');
    try {
      const res = await deleteProduct(codeToDelete);
      if (res.ok) {
        invalidateAdminContentCache();
        invalidateTeacherContentCache();
        setEditingCode((code) => (code === codeToDelete ? null : code));
        setEditCatalog((m) => {
          const next = { ...m };
          delete next[codeToDelete];
          return next;
        });
        setEditMeta((m) => {
          const next = { ...m };
          delete next[codeToDelete];
          return next;
        });
        setProducts((prev) => prev.filter((x) => x.code !== codeToDelete));
        setMsg(`${label} deleted`);
        await load({ silent: true });
      } else {
        setMsg(res.message || 'Delete failed');
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeletingCode(null);
    }
  };

  const msgIsError =
    /fail|cannot|error|required|not found|denied|unable/i.test(msg);

  if (bootLoading) return <LoadingView label="Loading products…" />;

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        {refreshing ? <Text style={styles.refreshHint}>Refreshing…</Text> : null}
        <SaMessage text={msg} type={msgIsError ? 'error' : 'ok'} />

        {!showCreate ? (
          <SaButton label="+ Add product" onPress={() => setShowCreate(true)} />
        ) : (
          <SaPanel title="New product">
            <SaField label="Code" value={code} onChangeText={setCode} placeholder="e.g. IT_PRIDE" />
            <SaField label="Name" value={name} onChangeText={setName} placeholder="Display name" />
            <OttFilterDropdown
              label="Product group"
              value={createProductGroup}
              options={CURRICULUM_PRODUCT_GROUP_OPTIONS.map((g) => ({ value: g, label: g }))}
              onChange={(g) => setCreateProductGroup(g || '')}
            />
            <SaField
              label="Description"
              value={description}
              onChangeText={setDescription}
              multiline
            />
            <Text style={styles.miniLabel}>Product poster</Text>
            {createPosterPreviewUri || createPosterUrl ? (
              <View style={styles.posterPreviewWrap}>
                <Image
                  source={{
                    uri:
                      createPosterPreviewUri ||
                      resolveProductPosterPreviewUrl(createPosterUrl) ||
                      '',
                  }}
                  style={styles.posterPreview}
                />
                <Pressable
                  onPress={() => {
                    setCreatePosterUrl('');
                    setCreatePosterPreviewUri('');
                  }}
                  style={styles.posterRemove}
                >
                  <Text style={styles.posterRemoveText}>Remove</Text>
                </Pressable>
              </View>
            ) : null}
            <SaButton
              label={uploadingCreatePoster ? 'Uploading poster…' : 'Choose poster photo'}
              onPress={() => {
                void (async () => {
                  setUploadingCreatePoster(true);
                  setMsg('');
                  await pickAndUploadPoster((posterUrl, previewUri) => {
                    setCreatePosterUrl(posterUrl);
                    setCreatePosterPreviewUri(previewUri);
                  });
                  setUploadingCreatePoster(false);
                })();
              }}
              variant="outline"
              disabled={uploadingCreatePoster}
            />
            <Text style={styles.posterHint}>{PRODUCT_POSTER_SIZE_HINT}</Text>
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

        {openAccessByGroup.map(({ group, products: groupProducts }) => {
          const isCreating = openAccessCreateGroup === group;
          return (
            <View key={group} style={{ gap: spacing.sm, marginBottom: spacing.md }}>
              <View style={styles.openAccessHead}>
                <Text style={styles.groupHeading}>
                  {group} ({groupProducts.length})
                </Text>
                {!isCreating ? (
                  <SaButton
                    label="+ Add Product"
                    onPress={() => {
                      resetOpenAccessForm();
                      setOpenAccessCreateGroup(group);
                    }}
                  />
                ) : null}
              </View>
              <Text style={styles.desc}>
                Visible automatically to Admin, Teacher, and Student dashboards. No assignment
                required. {PRODUCT_POSTER_SIZE_HINT}
              </Text>

              {isCreating ? (
                <SaPanel title={`New ${group} product`}>
                  <SaField
                    label="Product Name"
                    value={openAccessName}
                    onChangeText={setOpenAccessName}
                    placeholder="Display name"
                  />
                  <SaField
                    label="Product Code"
                    value={openAccessCode}
                    onChangeText={setOpenAccessCode}
                    placeholder="e.g. VOC_WELDING"
                  />
                  <Text style={styles.miniLabel}>Upload Image</Text>
                  {openAccessPosterPreviewUri || openAccessPosterUrl ? (
                    <View style={styles.posterPreviewWrap}>
                      <Image
                        source={{
                          uri:
                            openAccessPosterPreviewUri ||
                            resolveProductPosterPreviewUrl(openAccessPosterUrl) ||
                            '',
                        }}
                        style={styles.posterPreview}
                      />
                      <Pressable
                        onPress={() => {
                          setOpenAccessPosterUrl('');
                          setOpenAccessPosterPreviewUri('');
                        }}
                        style={styles.posterRemove}
                      >
                        <Text style={styles.posterRemoveText}>Remove</Text>
                      </Pressable>
                    </View>
                  ) : null}
                  <SaButton
                    label={uploadingOpenAccessPoster ? 'Uploading image…' : 'Choose image'}
                    onPress={() => {
                      void (async () => {
                        setUploadingOpenAccessPoster(true);
                        setMsg('');
                        await pickAndUploadPoster((posterUrl, previewUri) => {
                          setOpenAccessPosterUrl(posterUrl);
                          setOpenAccessPosterPreviewUri(previewUri);
                        });
                        setUploadingOpenAccessPoster(false);
                      })();
                    }}
                    variant="outline"
                    disabled={uploadingOpenAccessPoster}
                  />
                  <Text style={styles.posterHint}>{PRODUCT_POSTER_SIZE_HINT}</Text>
                  <SaButton
                    label="Create product"
                    onPress={() => void handleCreateOpenAccess(group)}
                    loading={saving}
                    disabled={!openAccessCode.trim() || !openAccessName.trim()}
                  />
                  <SaButton
                    label="Cancel"
                    onPress={resetOpenAccessForm}
                    variant="outline"
                    disabled={saving}
                  />
                </SaPanel>
              ) : null}

              {groupProducts.length === 0 && !isCreating ? (
                <Text style={styles.empty}>No {group} products yet.</Text>
              ) : (
                groupProducts.map((p) => {
                  const meta = editMeta[p.code] || productToMetaEdit(p);
                  const isEditing = editingCode === p.code;
                  return (
                    <View key={p.code} style={styles.productCard}>
                      {!isEditing && (meta.posterUrl || p.posterUrl) ? (
                        <Image
                          source={{
                            uri:
                              resolveProductPosterPreviewUrl(meta.posterUrl || p.posterUrl) || '',
                          }}
                          style={styles.cardPoster}
                        />
                      ) : null}
                      <View style={styles.cardHead}>
                        <View style={styles.cardHeadText}>
                          {isEditing ? (
                            <>
                              <SaField
                                label="Product Name"
                                value={meta.name}
                                onChangeText={(name) =>
                                  setEditMeta((m) => ({ ...m, [p.code]: { ...meta, name } }))
                                }
                              />
                              <Text style={styles.miniLabel}>Upload Image</Text>
                              {meta.posterUrl ? (
                                <Image
                                  source={{
                                    uri: resolveProductPosterPreviewUrl(meta.posterUrl) || '',
                                  }}
                                  style={styles.posterPreview}
                                />
                              ) : null}
                              <SaButton
                                label={
                                  uploadingEditPosterCode === p.code
                                    ? 'Uploading image…'
                                    : 'Choose image'
                                }
                                onPress={() => {
                                  void (async () => {
                                    setUploadingEditPosterCode(p.code);
                                    setMsg('');
                                    await pickAndUploadPoster(async (posterUrl) => {
                                      setEditMeta((m) => ({
                                        ...m,
                                        [p.code]: { ...meta, posterUrl },
                                      }));
                                      const saved = await persistPosterUrl(p, posterUrl);
                                      if (saved) setMsg(`${meta.name.trim() || p.name} image saved`);
                                    });
                                    setUploadingEditPosterCode(null);
                                  })();
                                }}
                                variant="outline"
                                disabled={uploadingEditPosterCode === p.code}
                              />
                              <Text style={styles.posterHint}>{PRODUCT_POSTER_SIZE_HINT}</Text>
                            </>
                          ) : (
                            <>
                              <Text style={styles.title}>{p.name}</Text>
                              <Text style={styles.code}>{p.code}</Text>
                            </>
                          )}
                        </View>
                        <View style={styles.cardActions}>
                          {!isEditing ? (
                            <SaButton label="Edit" onPress={() => startEdit(p)} variant="outline" />
                          ) : null}
                          <SaButton
                            label="Delete"
                            onPress={() => requestDelete(p)}
                            variant="danger"
                            disabled={deletingCode === p.code}
                          />
                        </View>
                      </View>
                      {isEditing ? (
                        <View style={styles.editActions}>
                          <SaButton
                            label="Save changes"
                            onPress={() => void saveProduct(p)}
                            loading={savingCatalogCode === p.code}
                            disabled={!meta.name.trim()}
                          />
                          <SaButton
                            label="Cancel"
                            onPress={() => cancelEdit(p)}
                            variant="outline"
                            disabled={savingCatalogCode === p.code}
                          />
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
            </View>
          );
        })}

        <SectionTitle>
          Licensed catalog ({productsByGroup.reduce((n, [, list]) => n + list.length, 0)})
        </SectionTitle>
        <Text style={styles.desc}>
          Class-based: add class numbers and subjects. Level-based: add level numbers and optional
          categories - same as web.
        </Text>

        {productsByGroup.map(([group, groupProducts]) => (
          <View key={group} style={{ gap: spacing.sm, marginBottom: spacing.md }}>
            <Text style={styles.groupHeading}>
              {group} ({groupProducts.length})
            </Text>
            {groupProducts.map((p) => {
          const levelBased = isLevelBasedProduct(p);
          const edit = editCatalog[p.code] || productToEdit(p);
          const meta = editMeta[p.code] || productToMetaEdit(p);
          const isEditing = editingCode === p.code;
          const slotLabel = levelBased ? 'Levels' : 'Classes';
          return (
            <View key={p.code} style={styles.productCard}>
              {!isEditing && (meta.posterUrl || p.posterUrl) ? (
                <Image
                  source={{
                    uri: resolveProductPosterPreviewUrl(meta.posterUrl || p.posterUrl) || '',
                  }}
                  style={styles.cardPoster}
                />
              ) : null}
              <View style={styles.cardHead}>
                <View style={styles.cardHeadText}>
                  {isEditing ? (
                    <>
                      <SaField
                        label="Name"
                        value={meta.name}
                        onChangeText={(name) =>
                          setEditMeta((m) => ({ ...m, [p.code]: { ...meta, name } }))
                        }
                      />
                      <OttFilterDropdown
                        label="Product group"
                        value={meta.productGroup || ''}
                        options={CURRICULUM_PRODUCT_GROUP_OPTIONS.map((g) => ({ value: g, label: g }))}
                        onChange={(productGroup) =>
                          setEditMeta((m) => ({
                            ...m,
                            [p.code]: { ...meta, productGroup: productGroup || '' },
                          }))
                        }
                      />
                      <SaField
                        label="Description"
                        value={meta.description}
                        onChangeText={(description) =>
                          setEditMeta((m) => ({ ...m, [p.code]: { ...meta, description } }))
                        }
                        multiline
                      />
                      <Text style={styles.miniLabel}>Product poster</Text>
                      {meta.posterUrl ? (
                        <Image
                          source={{ uri: resolveProductPosterPreviewUrl(meta.posterUrl) || '' }}
                          style={styles.cardPoster}
                        />
                      ) : null}
                      <SaButton
                        label={
                          uploadingEditPosterCode === p.code
                            ? 'Uploading poster…'
                            : 'Choose poster photo'
                        }
                        onPress={() => {
                          void (async () => {
                            setUploadingEditPosterCode(p.code);
                            setMsg('');
                            await pickAndUploadPoster(async (posterUrl) => {
                              setEditMeta((m) => ({
                                ...m,
                                [p.code]: { ...meta, posterUrl },
                              }));
                              const saved = await persistPosterUrl(p, posterUrl);
                              if (saved) setMsg(`${meta.name.trim() || p.name} poster saved`);
                            });
                            setUploadingEditPosterCode(null);
                          })();
                        }}
                        variant="outline"
                        disabled={uploadingEditPosterCode === p.code}
                      />
                      {meta.posterUrl ? (
                        <Pressable
                          onPress={() =>
                            setEditMeta((m) => ({
                              ...m,
                              [p.code]: { ...meta, posterUrl: '' },
                            }))
                          }
                        >
                          <Text style={styles.posterRemoveText}>Remove poster</Text>
                        </Pressable>
                      ) : null}
                      <View style={styles.toggleRow}>
                        <View style={styles.toggleText}>
                          <Text style={styles.toggleLabel}>Period subtopics</Text>
                          <Text style={styles.toggleHint}>
                            On: Period → Subtopic → Videos. Off: Period → Videos (classic).
                          </Text>
                        </View>
                        <Switch
                          value={meta.periodUseSubtopics}
                          onValueChange={(periodUseSubtopics) =>
                            setEditMeta((m) => ({
                              ...m,
                              [p.code]: { ...meta, periodUseSubtopics },
                            }))
                          }
                          trackColor={{ false: colors.border, true: colors.emerald }}
                        />
                      </View>
                    </>
                  ) : (
                    <>
                      <Text style={styles.title}>{p.name}</Text>
                      {normalizeProductGroup(p.productGroup) ? (
                        <Text style={styles.groupBadge}>{normalizeProductGroup(p.productGroup)}</Text>
                      ) : null}
                      {p.description ? <Text style={styles.sub}>{p.description}</Text> : null}
                    </>
                  )}
                  <Text style={styles.code}>{p.code}</Text>
                  <View style={styles.badgeRow}>
                    <Text style={styles.badge}>{levelBased ? 'Level based' : 'Class based'}</Text>
                    {p.isPremium !== false ? (
                      <Text style={[styles.badge, styles.badgePremium]}>Premium</Text>
                    ) : null}
                    {p.periodUseSubtopics ? (
                      <Text style={[styles.badge, styles.badgeSubtopics]}>Subtopic periods</Text>
                    ) : null}
                  </View>
                  {!isEditing && edit.catalogClassNumbers.length > 0 ? (
                    <Text style={styles.slots}>
                      {slotLabel}:{' '}
                      {edit.catalogClassNumbers
                        .map((n) => (levelBased ? `Level ${n}` : `Class ${n}`))
                        .join(', ')}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.cardActions}>
                  {!isEditing ? (
                    <SaButton label="Edit" onPress={() => startEdit(p)} variant="outline" />
                  ) : null}
                  <SaButton
                    label="Delete"
                    onPress={() => requestDelete(p)}
                    variant="danger"
                    disabled={deletingCode === p.code}
                  />
                </View>
              </View>

              {isEditing ? (
                <>
                  {levelBased ? (
                    <LevelBasedCatalogBlock
                      edit={edit}
                      onChange={(next) => setEditCatalog((m) => ({ ...m, [p.code]: next }))}
                    />
                  ) : (
                    <ClassBasedCatalogBlock
                      edit={edit}
                      onChange={(next) => setEditCatalog((m) => ({ ...m, [p.code]: next }))}
                    />
                  )}
                  <View style={styles.editActions}>
                    <SaButton
                      label="Save changes"
                      onPress={() => void saveProduct(p)}
                      loading={savingCatalogCode === p.code}
                      disabled={edit.catalogClassNumbers.length === 0}
                    />
                    <SaButton
                      label="Cancel"
                      onPress={() => cancelEdit(p)}
                      variant="outline"
                      disabled={savingCatalogCode === p.code}
                    />
                  </View>
                </>
              ) : null}
            </View>
          );
        })}
          </View>
        ))}
        {productsError ? (
          <LoadErrorView message={productsError} onRetry={() => void load()} />
        ) : !products.length ? (
          <Text style={styles.empty}>No products yet.</Text>
        ) : null}
      </ScrollView>

      <Modal
        visible={!!confirmDelete}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDelete(null)}
      >
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>Delete product?</Text>
            <Text style={styles.confirmBody}>
              Remove {confirmDelete?.name || confirmDelete?.code || 'this product'} from the
              catalog? If it is assigned to schools, those licenses will be removed first.
            </Text>
            <View style={styles.confirmActions}>
              <SaButton
                label="Cancel"
                variant="outline"
                onPress={() => setConfirmDelete(null)}
              />
              <SaButton label="Delete" variant="danger" onPress={() => void executeDelete()} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!deletingCode} transparent animationType="fade">
        <View style={styles.deletingBackdrop}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.deletingText}>Deleting product…</Text>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  wrap: { paddingHorizontal: spacing.md, paddingBottom: 48 },
  refreshHint: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginBottom: 4 },
  desc: { fontSize: 12, color: colors.textMuted, marginBottom: 12, lineHeight: 18 },
  groupHeading: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 8,
  },
  openAccessHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 8,
  },
  groupBadge: {
    alignSelf: 'flex-start',
    marginTop: 4,
    fontSize: 10,
    fontWeight: '700',
    color: colors.emerald,
    backgroundColor: colors.surfaceLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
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
  cardActions: { gap: 8, alignItems: 'flex-end' },
  editActions: { gap: 8, marginTop: 8 },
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
  badgeSubtopics: { color: '#7c3aed', backgroundColor: '#f3e8ff' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 8,
    paddingVertical: 8,
  },
  toggleText: { flex: 1 },
  toggleLabel: { fontSize: 13, fontWeight: '700', color: colors.navy },
  toggleHint: { fontSize: 11, color: colors.textMuted, marginTop: 2, lineHeight: 16 },
  posterHint: { fontSize: 11, color: colors.textMuted, marginBottom: 8, lineHeight: 16 },
  posterPreviewWrap: { marginVertical: 8, gap: 8 },
  posterPreview: {
    width: '100%',
    height: 140,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceLight,
  },
  cardPoster: {
    width: '100%',
    height: 120,
    borderRadius: radius.md,
    marginBottom: 10,
    backgroundColor: colors.surfaceLight,
  },
  posterRemove: { alignSelf: 'flex-start' },
  posterRemoveText: { fontSize: 12, fontWeight: '600', color: colors.danger, marginTop: 4 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  confirmBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: 12,
  },
  confirmTitle: { fontSize: 18, fontWeight: '700', color: colors.navy },
  confirmBody: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
  confirmActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  deletingBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  deletingText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
