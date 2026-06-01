import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { LoadingView } from '@/src/components/LoadingView';
import {
  ChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import {
  SaEmptyState,
  SaPanel,
  SaSegmentTabs,
} from '@/src/components/super-admin/premium-ui';
import {
  addLearningPathYoutube,
  createContent,
  deleteChannelContent,
  deleteContent,
  fetchChannelContent,
  fetchSubjectContent,
  uploadContentFile,
  type ChannelContent,
} from '@/src/lib/super-admin/content';
import {
  fetchProductCurriculum,
  fetchProducts,
  getProductClassNumbers,
  provisionProductCurriculum,
  type Product,
} from '@/src/lib/super-admin/products';
import { buildSubjectSlots, dedupeChipItems } from '@/src/lib/super-admin/subject-slots';
import { colors, spacing } from '@/src/theme';

type HubTab = 'curriculum' | 'uploads' | 'learning';

export function SuperAdminContentStudioManager() {
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCode, setProductCode] = useState('');
  const [hubTab, setHubTab] = useState<HubTab>('curriculum');
  const [classes, setClasses] = useState<{ classNumber: string }[]>([]);
  const [subjects, setSubjects] = useState<{ _id: string; name: string; classNumber?: string }[]>([]);
  const [classNum, setClassNum] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [items, setItems] = useState<ChannelContent[]>([]);
  const [learningItems, setLearningItems] = useState<ChannelContent[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [provisioning, setProvisioning] = useState(false);

  const [title, setTitle] = useState('');
  const [contentType, setContentType] = useState<'PDF' | 'Video'>('PDF');
  const [fileUrl, setFileUrl] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');

  const selectedProduct = useMemo(
    () => products.find((p) => p.code === productCode),
    [products, productCode],
  );

  const subjectSlots = useMemo(
    () => buildSubjectSlots(selectedProduct ?? null, classNum, subjects),
    [selectedProduct, classNum, subjects],
  );

  const chipSubjects = useMemo(
    () => dedupeChipItems(subjectSlots.map((s) => ({ id: s.id, label: s.label, key: s.key }))),
    [subjectSlots],
  );

  const loadBase = useCallback(async () => {
    setLoading(true);
    const prods = await fetchProducts();
    setProducts(prods);
    if (prods.length && !productCode) setProductCode(prods[0].code);
    setLearningItems(await fetchChannelContent('learning_path'));
    setLoading(false);
  }, [productCode]);

  const syncCurriculum = useCallback(async () => {
    if (!productCode || !selectedProduct) return;
    const data = await fetchProductCurriculum(productCode);
    setClasses(data.classes.map((c) => ({ classNumber: c.classNumber })));
    setSubjects(data.subjects);
    if (!classNum && data.classes[0]) setClassNum(data.classes[0].classNumber);
  }, [productCode, selectedProduct, classNum]);

  const loadSubjectContent = useCallback(async () => {
    if (!subjectId) {
      setItems([]);
      return;
    }
    setItems(await fetchSubjectContent(subjectId));
  }, [subjectId]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    void syncCurriculum();
  }, [syncCurriculum]);

  useEffect(() => {
    void loadSubjectContent();
  }, [loadSubjectContent]);

  useEffect(() => {
    if (chipSubjects.length) setSubjectId(chipSubjects[0].id);
  }, [chipSubjects.length, classNum, productCode]);

  const runProvision = async () => {
    if (!productCode || !selectedProduct) return;
    setProvisioning(true);
    setMsg('');
    const classNums = getProductClassNumbers(selectedProduct);
    const ok = await provisionProductCurriculum(productCode, { classNumbers: classNums });
    setProvisioning(false);
    if (ok) {
      setMsg('Curriculum classes & subjects provisioned');
      await syncCurriculum();
    } else {
      setMsg('Provision failed — check product catalog');
    }
  };

  const pickAndUpload = async () => {
    const pick = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      type: contentType === 'PDF' ? 'application/pdf' : 'video/*',
    });
    if (pick.canceled || !pick.assets?.[0]) return;
    const asset = pick.assets[0];
    setSaving(true);
    setMsg('Uploading…');
    const up = await uploadContentFile(
      asset.uri,
      asset.name || 'file',
      asset.mimeType || (contentType === 'PDF' ? 'application/pdf' : 'video/mp4'),
      contentType,
    );
    setSaving(false);
    if (up.fileUrl) {
      setFileUrl(up.fileUrl);
      setMsg('File ready — tap Save to subject');
    } else {
      setMsg(up.message || 'Upload failed');
    }
  };

  const saveSubjectContent = async () => {
    if (!subjectId || !title.trim() || !fileUrl) {
      setMsg('Title, subject, and uploaded file required');
      return;
    }
    setSaving(true);
    const res = await createContent({
      subject: subjectId,
      title: title.trim(),
      type: contentType,
      fileUrl,
    });
    setSaving(false);
    if (res.ok) {
      setTitle('');
      setFileUrl('');
      setMsg('Saved to subject');
      await loadSubjectContent();
    } else {
      setMsg(res.message || 'Save failed');
    }
  };

  const saveLearningPath = async () => {
    if (!productCode || !subjectId || !classNum || !title.trim() || !youtubeUrl.trim()) {
      setMsg('Fill product, class, subject, title, and YouTube URL');
      return;
    }
    setSaving(true);
    const res = await addLearningPathYoutube({
      productCode,
      subjectId,
      classNumber: classNum,
      title: title.trim(),
      fileUrl: youtubeUrl.trim(),
    });
    setSaving(false);
    if (res.ok) {
      setTitle('');
      setYoutubeUrl('');
      setLearningItems(await fetchChannelContent('learning_path', productCode));
      setMsg('Learning path item added');
    } else {
      setMsg(res.message || 'Failed');
    }
  };

  const removeItem = (id: string, channel: 'subject' | 'learning') => {
    Alert.alert('Delete', 'Remove this item?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const res =
              channel === 'learning' ? await deleteChannelContent(id) : await deleteContent(id);
            if (res.ok) {
              if (channel === 'learning') {
                setLearningItems(await fetchChannelContent('learning_path', productCode));
              } else {
                await loadSubjectContent();
              }
              setMsg('Deleted');
            } else {
              setMsg(res.message || 'Delete failed');
            }
          })();
        },
      },
    ]);
  };

  if (loading) return <LoadingView label="Loading content studio…" />;

  const productChips = dedupeChipItems(
    products.map((p) => ({ id: p.code, label: p.name, key: `prod-${p.code}` })),
  );
  const classChips = dedupeChipItems(
    classes.map((c) => ({
      id: c.classNumber,
      label: `Class ${c.classNumber}`,
      key: `cls-${c.classNumber}`,
    })),
  );
  const filteredLearning = learningItems.filter(
    (i) => !productCode || i.productCode === productCode,
  );

  return (
    <View style={styles.wrap}>
      <SaMessage text={msg} type={msg.includes('fail') || msg.includes('required') ? 'error' : 'ok'} />

      <SaSegmentTabs
        tabs={[
          { id: 'curriculum', label: 'Curriculum', icon: 'book-outline' },
          { id: 'uploads', label: 'Uploads', icon: 'cloud-upload-outline' },
          { id: 'learning', label: 'Learning paths', icon: 'logo-youtube' },
        ]}
        active={hubTab}
        onChange={(id) => setHubTab(id as HubTab)}
      />

      <SaPanel title="Product" subtitle="Select product for curriculum & content">
        <ChipRow
          items={productChips}
          selected={productCode}
          onSelect={setProductCode}
        />
      </SaPanel>

      {hubTab === 'curriculum' ? (
        <SaPanel
          title="Curriculum setup"
          subtitle="Provision classes and subjects from the product catalog (same as web)"
        >
          <Text style={styles.meta}>
            {classes.length} classes · {subjects.length} subject rows
          </Text>
          <SaButton
            label={provisioning ? 'Provisioning…' : 'Provision curriculum'}
            onPress={() => void runProvision()}
            loading={provisioning}
          />
          {classChips.length ? (
            <>
              <SectionTitle>Classes</SectionTitle>
              <ChipRow items={classChips} selected={classNum} onSelect={setClassNum} />
            </>
          ) : (
            <SaEmptyState
              title="No curriculum yet"
              description="Tap Provision curriculum to create classes and subjects for this product."
            />
          )}
        </SaPanel>
      ) : null}

      {hubTab === 'uploads' ? (
        <>
          {classChips.length ? (
            <SaPanel title="Class & subject">
              <ChipRow items={classChips} selected={classNum} onSelect={setClassNum} />
              {chipSubjects.length ? (
                <ChipRow items={chipSubjects} selected={subjectId} onSelect={setSubjectId} />
              ) : (
                <SaEmptyState
                  title="No linked subjects"
                  description="Provision curriculum first, then pick a class."
                />
              )}
            </SaPanel>
          ) : null}
          <SaPanel title="Add PDF or video" subtitle="Upload to the selected subject">
            <ChipRow
              items={[
                { id: 'PDF', label: 'PDF', key: 'type-pdf' },
                { id: 'Video', label: 'Video', key: 'type-video' },
              ]}
              selected={contentType}
              onSelect={(id) => setContentType(id as 'PDF' | 'Video')}
            />
            <SaField label="Title" value={title} onChangeText={setTitle} />
            <SaButton label="Pick & upload file" onPress={() => void pickAndUpload()} loading={saving} />
            {fileUrl ? <Text style={styles.fileOk}>✓ File uploaded</Text> : null}
            <SaButton label="Save to subject" onPress={() => void saveSubjectContent()} loading={saving} />
          </SaPanel>
          <SaPanel title={`Subject content (${items.length})`}>
            {items.map((c) => (
              <View key={c._id} style={styles.listRow}>
                <Text style={styles.listTitle}>{c.title || 'Untitled'}</Text>
                <Text style={styles.listSub}>{c.type}</Text>
                <SaButton label="Delete" variant="danger" onPress={() => removeItem(c._id, 'subject')} />
              </View>
            ))}
            {!items.length ? (
              <SaEmptyState title="No content" description="Upload PDFs or videos for this subject." />
            ) : null}
          </SaPanel>
        </>
      ) : null}

      {hubTab === 'learning' ? (
        <>
          {classChips.length && chipSubjects.length ? (
            <SaPanel title="Class & subject">
              <ChipRow items={classChips} selected={classNum} onSelect={setClassNum} />
              <ChipRow items={chipSubjects} selected={subjectId} onSelect={setSubjectId} />
            </SaPanel>
          ) : null}
          <SaPanel title="YouTube learning path">
            <SaField label="Title" value={title} onChangeText={setTitle} />
            <SaField label="YouTube URL" value={youtubeUrl} onChangeText={setYoutubeUrl} />
            <SaButton label="Add learning path" onPress={() => void saveLearningPath()} loading={saving} />
          </SaPanel>
          <SaPanel title={`Learning paths (${filteredLearning.length})`}>
            {filteredLearning.map((c) => (
              <View key={c._id} style={styles.listRow}>
                <Text style={styles.listTitle}>{c.title || 'Untitled'}</Text>
                <Text style={styles.listSub}>Class {c.classNumber}</Text>
                <SaButton label="Delete" variant="danger" onPress={() => removeItem(c._id, 'learning')} />
              </View>
            ))}
          </SaPanel>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: spacing.xl },
  meta: { fontSize: 13, color: colors.textMuted, marginBottom: spacing.sm },
  fileOk: { color: colors.emerald, fontWeight: '700', marginBottom: 8 },
  listRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  listTitle: { fontWeight: '700', color: colors.navy },
  listSub: { fontSize: 11, color: colors.textMuted, marginBottom: 6 },
});
