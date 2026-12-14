import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { SaButton, SaField, SaMessage } from '@/src/components/super-admin/form-ui';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import {
  BANNER_GRADIENT_PRESETS,
  type GradientStops,
  BANNER_ICON_OPTIONS,
  BANNER_IMAGE_SIZE_HINT,
  DESKTOP_BANNER_IMAGE_SIZE_HINT,
  createDashboardBanner,
  deleteDashboardBanner,
  listDashboardBannersAdmin,
  reorderDashboardBanners,
  resolveBannerImageUrl,
  updateDashboardBanner,
  uploadDashboardBannerImage,
  type DashboardBanner,
  type DashboardBannerAudience,
  type DashboardBannerCtaAction,
} from '@/src/lib/dashboard-banners';
import { colors, radius, spacing } from '@/src/theme';

const AUDIENCE_OPTIONS: { id: DashboardBannerAudience; label: string }[] = [
  { id: 'all', label: 'Everyone' },
  { id: 'admin', label: 'School admin' },
  { id: 'teacher', label: 'Teacher' },
];

const CTA_OPTIONS: { id: DashboardBannerCtaAction; label: string }[] = [
  { id: 'open_paths', label: 'Open My Programs' },
  { id: 'open_product', label: 'Open product' },
  { id: 'none', label: 'No button' },
];

function emptyForm(): Partial<DashboardBanner> {
  return {
    title: '',
    subtitle: '',
    eyebrow: '',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_paths',
    productCode: '',
    bannerImageUrl: '',
    desktopBannerImageUrl: '',
    gradientColors: BANNER_GRADIENT_PRESETS[0].colors,
    icon: 'school-outline',
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  };
}

export function SuperAdminBannerManager() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [banners, setBanners] = useState<DashboardBanner[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<DashboardBanner>>(emptyForm);
  const [uploadingImage, setUploadingImage] = useState<'mobile' | 'desktop' | false>(false);
  const [previewLocalUri, setPreviewLocalUri] = useState('');
  const [desktopPreviewLocalUri, setDesktopPreviewLocalUri] = useState('');

  const [loadError, setLoadError] = useState('');
  const hasLoadedRef = useRef(false);

  const load = useCallback(async () => {
    // Only show the blocking loader on first load; refocus refreshes silently.
    if (!hasLoadedRef.current) setLoading(true);
    try {
      setBanners(await listDashboardBannersAdmin(true));
      hasLoadedRef.current = true;
      setLoadError('');
    } catch (err) {
      setLoadError(loadErrorMessage(err, 'banners'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const editingBanner = useMemo(
    () => banners.find((b) => b.id === editingId) ?? null,
    [banners, editingId],
  );

  const startNew = () => {
    setEditingId(null);
    setForm(emptyForm());
    setPreviewLocalUri('');
    setDesktopPreviewLocalUri('');
    setMsg('');
  };

  const startEdit = (banner: DashboardBanner) => {
    setEditingId(banner.id);
    setForm({ ...banner });
    setPreviewLocalUri('');
    setDesktopPreviewLocalUri('');
    setMsg('');
  };

  const pickAndUploadBannerImage = async (target: 'mobile' | 'desktop') => {
    Alert.alert(
      target === 'desktop' ? 'Desktop app banner' : 'Mobile app banner',
      'Choose an image for this slide',
      [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Choose image',
        onPress: () => {
          void (async () => {
            const pick = await DocumentPicker.getDocumentAsync({
              copyToCacheDirectory: true,
              multiple: false,
              type: 'image/*',
            });
            if (pick.canceled || !pick.assets?.[0]) return;

            const asset = pick.assets[0];
            setUploadingImage(target);
            setMsg('');
            if (target === 'desktop') setDesktopPreviewLocalUri(asset.uri);
            else setPreviewLocalUri(asset.uri);
            const result = await uploadDashboardBannerImage(
              asset.uri,
              asset.name || 'banner.jpg',
              asset.mimeType || 'image/jpeg',
            );
            setUploadingImage(false);
            if (!result.ok || !result.bannerImageUrl) {
              setMsg(result.message || 'Banner image upload failed');
              if (target === 'desktop') setDesktopPreviewLocalUri('');
              else setPreviewLocalUri('');
              return;
            }
            setForm((f) =>
              target === 'desktop'
                ? { ...f, desktopBannerImageUrl: result.bannerImageUrl }
                : { ...f, bannerImageUrl: result.bannerImageUrl },
            );
            setMsg(target === 'desktop' ? 'Desktop banner uploaded' : 'Mobile banner uploaded');
          })();
        },
      },
    ]);
  };

  const save = async () => {
    if (!String(form.title || '').trim()) {
      setMsg('Title is required');
      return;
    }
    setSaving(true);
    setMsg('');
    const payload = {
      title: String(form.title).trim(),
      subtitle: String(form.subtitle || '').trim(),
      eyebrow: String(form.eyebrow || '').trim(),
      ctaLabel: String(form.ctaLabel || '').trim(),
      ctaAction: form.ctaAction || 'open_paths',
      productCode: String(form.productCode || '').trim(),
      bannerImageUrl: String(form.bannerImageUrl || '').trim(),
      desktopBannerImageUrl: String(form.desktopBannerImageUrl || '').trim(),
      gradientColors: form.gradientColors || BANNER_GRADIENT_PRESETS[0].colors,
      icon: form.icon || 'school-outline',
      isActive: form.isActive !== false,
      audience: form.audience || 'all',
      includeFeaturedPrograms: form.includeFeaturedPrograms === true,
    };
    const data = editingId
      ? await updateDashboardBanner(editingId, payload)
      : await createDashboardBanner(payload as DashboardBanner);
    setSaving(false);
    if (!data) {
      setMsg('Could not save banner');
      return;
    }
    setMsg(editingId ? 'Banner updated' : 'Banner added');
    setEditingId(data.id);
    setForm({ ...data });
    void load();
  };

  const remove = (banner: DashboardBanner) => {
    Alert.alert('Delete banner?', `"${banner.title}" will be removed from the carousel.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const ok = await deleteDashboardBanner(banner.id);
            if (!ok) {
              setMsg('Delete failed');
              return;
            }
            if (editingId === banner.id) startNew();
            void load();
          })();
        },
      },
    ]);
  };

  const moveBanner = async (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= banners.length) return;
    const orderedIds = banners.map((b) => b.id);
    const [item] = orderedIds.splice(index, 1);
    orderedIds.splice(nextIndex, 0, item);
    const rows = await reorderDashboardBanners(orderedIds);
    setBanners(rows);
  };

  if (loading) return <LoadingView label="Loading banners…" />;

  const formStops = form.gradientColors;
  const previewColors: GradientStops =
    formStops && formStops.length >= 2
      ? [formStops[0], formStops[1], ...formStops.slice(2)]
      : BANNER_GRADIENT_PRESETS[0].colors;
  const previewImageSrc =
    previewLocalUri ||
    (form.bannerImageUrl ? resolveBannerImageUrl(String(form.bannerImageUrl)) : '');
  const desktopPreviewSrc =
    desktopPreviewLocalUri ||
    (form.desktopBannerImageUrl ? resolveBannerImageUrl(String(form.desktopBannerImageUrl)) : '');

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.lead}>
        Every home carousel slide is listed below - welcome plus all program banners. Tap edit on any row to change title, subtitle, button, gradient, or hide it.
      </Text>

      <SaPanel title="Carousel banners">
        {loadError ? <LoadErrorView message={loadError} onRetry={() => void load()} /> : null}
        {banners.map((banner, index) => (
          <View key={banner.id} style={styles.row}>
            {banner.bannerImageUrl ? (
              <Image
                source={{ uri: resolveBannerImageUrl(banner.bannerImageUrl) }}
                style={styles.rowThumb}
              />
            ) : (
              <View style={styles.rowThumbPlaceholder}>
                <Ionicons name="image-outline" size={16} color={colors.textMuted} />
              </View>
            )}
            <View style={styles.rowMain}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {banner.title}
              </Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                {banner.audience === 'all' ? 'All roles' : banner.audience} · {banner.isActive ? 'Active' : 'Hidden'}
                {banner.productCode ? ` · ${banner.productCode}` : ''}
                {banner.includeFeaturedPrograms ? ' · + auto programs' : ''}
              </Text>
            </View>
            <View style={styles.rowActions}>
              <Pressable onPress={() => void moveBanner(index, -1)} disabled={index === 0} hitSlop={8}>
                <Ionicons name="chevron-up" size={18} color={index === 0 ? '#cbd5e1' : colors.navy} />
              </Pressable>
              <Pressable
                onPress={() => void moveBanner(index, 1)}
                disabled={index === banners.length - 1}
                hitSlop={8}
              >
                <Ionicons
                  name="chevron-down"
                  size={18}
                  color={index === banners.length - 1 ? '#cbd5e1' : colors.navy}
                />
              </Pressable>
              <Pressable onPress={() => startEdit(banner)} hitSlop={8}>
                <Ionicons name="create-outline" size={18} color={colors.navy} />
              </Pressable>
              <Pressable onPress={() => remove(banner)} hitSlop={8}>
                <Ionicons name="trash-outline" size={18} color="#b91c1c" />
              </Pressable>
            </View>
          </View>
        ))}
        <SaButton label="Add banner" onPress={startNew} variant="outline" />
      </SaPanel>

      <SaPanel title={editingId ? 'Edit banner' : 'New banner'}>
        <View style={styles.previewWrap}>
          <LinearGradient colors={previewColors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.preview}>
            {previewImageSrc ? (
              <Image source={{ uri: previewImageSrc }} style={styles.previewImage} resizeMode="cover" />
            ) : null}
            <View style={styles.previewScrim} />
            {form.eyebrow ? <Text style={styles.previewEyebrow}>{form.eyebrow}</Text> : null}
            <Text style={styles.previewTitle} numberOfLines={2}>
              {form.title || 'Banner title'}
            </Text>
            <Text style={styles.previewSub} numberOfLines={2}>
              {form.subtitle || 'Subtitle text'}
            </Text>
            {form.ctaAction !== 'none' && form.ctaLabel ? (
              <View style={styles.previewCta}>
                <Text style={styles.previewCtaText}>{form.ctaLabel}</Text>
              </View>
            ) : null}
          </LinearGradient>
        </View>

        <SaField label="Title" value={String(form.title || '')} onChangeText={(title) => setForm((f) => ({ ...f, title }))} />
        <SaField
          label="Subtitle"
          value={String(form.subtitle || '')}
          onChangeText={(subtitle) => setForm((f) => ({ ...f, subtitle }))}
          multiline
        />
        <SaField
          label="Eyebrow (optional)"
          value={String(form.eyebrow || '')}
          onChangeText={(eyebrow) => setForm((f) => ({ ...f, eyebrow }))}
          placeholder="Featured program"
        />
        <SaField
          label="Mobile app banner URL"
          value={String(form.bannerImageUrl || '')}
          onChangeText={(bannerImageUrl) => {
            setPreviewLocalUri('');
            setForm((f) => ({ ...f, bannerImageUrl }));
          }}
          placeholder="https://example.com/banner.jpg or /uploads/dashboard-banners/..."
          autoCapitalize="none"
        />
        <View style={styles.sizeHintBox}>
          <Text style={styles.sizeHintLabel}>Mobile recommended size</Text>
          <Text style={styles.sizeHintValue}>{BANNER_IMAGE_SIZE_HINT}</Text>
        </View>
        <View style={styles.uploadRow}>
          <SaButton
            label={uploadingImage === 'mobile' ? 'Uploading image…' : 'Upload mobile banner'}
            onPress={() => void pickAndUploadBannerImage('mobile')}
            disabled={uploadingImage !== false}
            variant="outline"
          />
          {form.bannerImageUrl ? (
            <SaButton
              label="Remove mobile image"
              onPress={() => {
                setPreviewLocalUri('');
                setForm((f) => ({ ...f, bannerImageUrl: '' }));
              }}
              variant="outline"
            />
          ) : null}
        </View>
        <Text style={styles.uploadHint}>Used on the phone/tablet app. Leave empty to use the gradient.</Text>

        <SaField
          label="Desktop app banner URL"
          value={String(form.desktopBannerImageUrl || '')}
          onChangeText={(desktopBannerImageUrl) => {
            setDesktopPreviewLocalUri('');
            setForm((f) => ({ ...f, desktopBannerImageUrl }));
          }}
          placeholder="https://example.com/desktop-banner.jpg or /uploads/dashboard-banners/..."
          autoCapitalize="none"
        />
        <View style={styles.sizeHintBox}>
          <Text style={styles.sizeHintLabel}>Desktop recommended size</Text>
          <Text style={styles.sizeHintValue}>{DESKTOP_BANNER_IMAGE_SIZE_HINT}</Text>
        </View>
        {desktopPreviewSrc ? (
          <Image source={{ uri: desktopPreviewSrc }} style={styles.desktopThumb} />
        ) : null}
        <View style={styles.uploadRow}>
          <SaButton
            label={uploadingImage === 'desktop' ? 'Uploading image…' : 'Upload desktop banner'}
            onPress={() => void pickAndUploadBannerImage('desktop')}
            disabled={uploadingImage !== false}
            variant="outline"
          />
          {form.desktopBannerImageUrl ? (
            <SaButton
              label="Remove desktop image"
              onPress={() => {
                setDesktopPreviewLocalUri('');
                setForm((f) => ({ ...f, desktopBannerImageUrl: '' }));
              }}
              variant="outline"
            />
          ) : null}
        </View>
        <Text style={styles.uploadHint}>
          Used on the desktop/EXE app. If empty, the mobile image is shown instead.
        </Text>
        <SaField
          label="Button label"
          value={String(form.ctaLabel || '')}
          onChangeText={(ctaLabel) => setForm((f) => ({ ...f, ctaLabel }))}
        />

        <Text style={styles.fieldLabel}>Button action</Text>
        <View style={styles.chipRow}>
          {CTA_OPTIONS.map((opt) => (
            <Pressable
              key={opt.id}
              style={[styles.chip, form.ctaAction === opt.id && styles.chipOn]}
              onPress={() => setForm((f) => ({ ...f, ctaAction: opt.id }))}
            >
              <Text style={[styles.chipText, form.ctaAction === opt.id && styles.chipTextOn]}>{opt.label}</Text>
            </Pressable>
          ))}
        </View>

        {form.ctaAction === 'open_product' ? (
          <SaField
            label="Product code"
            value={String(form.productCode || '')}
            onChangeText={(productCode) => setForm((f) => ({ ...f, productCode: productCode.toUpperCase() }))}
            placeholder="IIT_PRIME"
            autoCapitalize="characters"
          />
        ) : null}

        <Text style={styles.fieldLabel}>Audience</Text>
        <View style={styles.chipRow}>
          {AUDIENCE_OPTIONS.map((opt) => (
            <Pressable
              key={opt.id}
              style={[styles.chip, form.audience === opt.id && styles.chipOn]}
              onPress={() => setForm((f) => ({ ...f, audience: opt.id }))}
            >
              <Text style={[styles.chipText, form.audience === opt.id && styles.chipTextOn]}>{opt.label}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.fieldLabel}>Gradient</Text>
        <View style={styles.chipRow}>
          {BANNER_GRADIENT_PRESETS.map((preset) => (
            <Pressable
              key={preset.label}
              style={styles.gradientChip}
              onPress={() => setForm((f) => ({ ...f, gradientColors: preset.colors }))}
            >
              <LinearGradient colors={preset.colors} style={styles.gradientSwatch} />
              <Text style={styles.gradientLabel}>{preset.label}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.fieldLabel}>Icon</Text>
        <View style={styles.chipRow}>
          {BANNER_ICON_OPTIONS.map((icon) => (
            <Pressable
              key={icon}
              style={[styles.iconChip, form.icon === icon && styles.chipOn]}
              onPress={() => setForm((f) => ({ ...f, icon }))}
            >
              <Ionicons name={icon} size={16} color={form.icon === icon ? '#fff' : colors.navy} />
            </Pressable>
          ))}
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Active</Text>
          <Switch value={form.isActive !== false} onValueChange={(isActive) => setForm((f) => ({ ...f, isActive }))} />
        </View>

        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchLabel}>Also append school program slides</Text>
            <Text style={styles.switchHint}>
              Extra slides from each school's licensed products (usually leave off - all banners above are already editable).
            </Text>
          </View>
          <Switch
            value={form.includeFeaturedPrograms === true}
            onValueChange={(includeFeaturedPrograms) => setForm((f) => ({ ...f, includeFeaturedPrograms }))}
          />
        </View>

        {msg ? <SaMessage text={msg} type={msg.includes('Could not') || msg.includes('failed') ? 'error' : 'ok'} /> : null}

        <View style={styles.saveRow}>
          <SaButton label={saving ? 'Saving…' : editingId ? 'Save changes' : 'Add banner'} onPress={() => void save()} disabled={saving} />
          {editingId ? <SaButton label="Cancel edit" onPress={startNew} variant="outline" /> : null}
        </View>
      </SaPanel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  lead: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.border,
  },
  rowThumbPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,23,42,0.06)',
  },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontWeight: '700', color: colors.text, fontSize: 14 },
  rowMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  previewWrap: { borderRadius: radius.lg, overflow: 'hidden', marginBottom: spacing.md },
  preview: { minHeight: 140, padding: spacing.lg, justifyContent: 'flex-end', overflow: 'hidden' },
  previewImage: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  previewScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  previewEyebrow: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '700', marginBottom: 4 },
  previewTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  previewSub: { color: 'rgba(255,255,255,0.88)', fontSize: 13, marginTop: 4 },
  previewCta: {
    alignSelf: 'flex-start',
    marginTop: spacing.md,
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  previewCtaText: { color: colors.navy, fontWeight: '700', fontSize: 13 },
  sizeHintBox: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(15,23,42,0.04)',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  sizeHintLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '600', marginBottom: 2 },
  sizeHintValue: { color: colors.text, fontSize: 14, fontWeight: '700' },
  uploadRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.xs },
  uploadHint: { color: colors.textMuted, fontSize: 12, marginBottom: spacing.sm },
  desktopThumb: {
    width: '100%',
    height: 72,
    borderRadius: 10,
    backgroundColor: colors.border,
    marginBottom: spacing.sm,
  },
  fieldLabel: { fontWeight: '700', color: colors.text, fontSize: 13, marginTop: spacing.sm, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
  },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { color: colors.navy, fontSize: 12, fontWeight: '600' },
  chipTextOn: { color: '#fff' },
  iconChip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  gradientChip: { alignItems: 'center', gap: 4 },
  gradientSwatch: { width: 54, height: 28, borderRadius: 8 },
  gradientLabel: { fontSize: 11, color: colors.textMuted },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  switchCopy: { flex: 1 },
  switchLabel: { color: colors.text, fontWeight: '600', fontSize: 14 },
  switchHint: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  saveRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
});
