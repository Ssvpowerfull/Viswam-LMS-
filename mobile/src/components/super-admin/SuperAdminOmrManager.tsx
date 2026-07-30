import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SaButton, SaField } from '@/src/components/super-admin/form-ui';
import { fetchProducts, type Product } from '@/src/lib/super-admin/products';
import { fetchSchoolAdmins, type SchoolAdmin } from '@/src/lib/super-admin/admins';
import {
  saCreateOmrAssessment,
  saDeleteOmrAssessment,
  saImportOmrAnswerKey,
  saListOmrAssessments,
  saListOmrResults,
  saUpdateOmrAssessment,
  saUploadOmrQuestionPaper,
  type OmrAssessment,
  type OmrSheetResult,
} from '@/src/lib/omr-api';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { spacing } from '@/src/design-system/tokens/spacing';

type Mode = 'list' | 'create' | 'detail' | 'results';

export function SuperAdminOmrManager() {
  const { colors } = useAppAppearance();
  const [mode, setMode] = useState<Mode>('list');
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<OmrAssessment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [schools, setSchools] = useState<SchoolAdmin[]>([]);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [results, setResults] = useState<OmrSheetResult[]>([]);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [productCode, setProductCode] = useState('');
  const [classNumber, setClassNumber] = useState('8');
  const [subject, setSubject] = useState('Mathematics');
  const [examDate, setExamDate] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [totalQuestions, setTotalQuestions] = useState('50');
  const [totalMarks, setTotalMarks] = useState('50');
  const [answerKeyText, setAnswerKeyText] = useState('1,A\n2,C\n3,B\n4,D');
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<string[]>([]);
  const [publish, setPublish] = useState(true);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        row: {
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          padding: 14,
          marginBottom: 10,
          gap: 6,
        },
        title: { color: colors.text, fontSize: 16, fontWeight: '800' },
        meta: { color: colors.textMuted, fontSize: 12 },
        badge: {
          alignSelf: 'flex-start',
          paddingHorizontal: 8,
          paddingVertical: 3,
          borderRadius: 999,
          backgroundColor: colors.accentMuted,
        },
        badgeText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
        actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
        chip: {
          paddingHorizontal: 10,
          paddingVertical: 8,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.chipBg,
        },
        chipOn: {
          borderColor: colors.chipActiveBorder,
          backgroundColor: colors.chipActiveBg,
        },
        chipText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
        chipTextOn: { color: colors.chipActiveText },
        keyBox: {
          minHeight: 140,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          color: colors.text,
          padding: 12,
          textAlignVertical: 'top',
          fontFamily: 'monospace',
          fontSize: 13,
        },
        section: {
          color: colors.textMuted,
          fontSize: 12,
          fontWeight: '700',
          textTransform: 'uppercase',
          marginTop: spacing['3'],
          marginBottom: 8,
        },
      }),
    [colors],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, prods, admins] = await Promise.all([
        saListOmrAssessments(),
        fetchProducts().catch(() => [] as Product[]),
        fetchSchoolAdmins().catch(() => [] as SchoolAdmin[]),
      ]);
      setRows(list);
      setProducts(prods);
      setSchools(admins);
      if (!productCode && prods[0]?.code) setProductCode(prods[0].code);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [productCode]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setName('');
    setClassNumber('8');
    setSubject('Mathematics');
    setExamDate('');
    setDurationMinutes('30');
    setTotalQuestions('50');
    setTotalMarks('50');
    setAnswerKeyText('1,A\n2,C\n3,B\n4,D');
    setSelectedSchoolIds([]);
    setPublish(true);
    setSelected(null);
  };

  const openCreate = () => {
    resetForm();
    setMode('create');
  };

  const openDetail = (row: OmrAssessment) => {
    setSelected(row);
    setName(row.name);
    setProductCode(row.productCode);
    setClassNumber(row.classNumber);
    setSubject(row.subject);
    setExamDate(row.examDate ? String(row.examDate).slice(0, 10) : '');
    setDurationMinutes(String(row.durationMinutes || 30));
    setTotalQuestions(String(row.totalQuestions));
    setTotalMarks(String(row.totalMarks));
    setSelectedSchoolIds((row.targetSchoolAdminIds || []).map(String));
    setPublish(row.status === 'published');
    setAnswerKeyText(
      (row.questions || [])
        .map((q) => `${q.number},${(q.correctAnswers || []).join('|')},${q.marks},${q.negativeMarks || 0}`)
        .join('\n'),
    );
    setMode('detail');
  };

  const toggleSchool = (id: string) => {
    setSelectedSchoolIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const save = async () => {
    if (!name.trim() || !productCode.trim()) {
      Alert.alert('Missing fields', 'Name and program are required');
      return;
    }
    setBusy(true);
    try {
      const product = products.find((p) => p.code === productCode);
      const body = {
        name: name.trim(),
        productCode,
        productName: product?.name,
        classNumber: classNumber.trim(),
        subject: subject.trim(),
        examDate: examDate.trim() || undefined,
        durationMinutes: Number(durationMinutes) || 30,
        totalQuestions: Number(totalQuestions) || 1,
        totalMarks: Number(totalMarks) || 0,
        answerKeyText,
        targetSchoolAdminIds: selectedSchoolIds,
        publish,
      };
      if (mode === 'create') {
        await saCreateOmrAssessment(body);
      } else if (selected?.id) {
        await saUpdateOmrAssessment(selected.id, body);
      }
      await load();
      setMode('list');
    } catch (e) {
      Alert.alert('Save failed', e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  const remove = (row: OmrAssessment) => {
    Alert.alert('Delete assessment?', row.name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await saDeleteOmrAssessment(row.id);
              await load();
            } catch (e) {
              Alert.alert('Error', e instanceof Error ? e.message : 'Delete failed');
            }
          })();
        },
      },
    ]);
  };

  const uploadPaper = async () => {
    if (!selected?.id) return;
    const pick = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/*'],
      copyToCacheDirectory: true,
    });
    if (pick.canceled || !pick.assets?.[0]) return;
    const asset = pick.assets[0];
    setBusy(true);
    try {
      const updated = await saUploadOmrQuestionPaper(
        selected.id,
        asset.uri,
        asset.name || 'paper.pdf',
        asset.mimeType,
      );
      setSelected(updated);
      await load();
      Alert.alert('Uploaded', 'Question paper attached');
    } catch (e) {
      Alert.alert('Upload failed', e instanceof Error ? e.message : 'Could not upload');
    } finally {
      setBusy(false);
    }
  };

  const importKeyFile = async () => {
    if (!selected?.id) return;
    const pick = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/plain', '*/*'],
      copyToCacheDirectory: true,
    });
    if (pick.canceled || !pick.assets?.[0]) return;
    setBusy(true);
    try {
      const updated = await saImportOmrAnswerKey(selected.id, {
        fileUri: pick.assets[0].uri,
        fileName: pick.assets[0].name || 'key.csv',
      });
      setSelected(updated);
      await load();
      Alert.alert('Imported', `${updated.questions?.length || 0} answers loaded`);
    } catch (e) {
      Alert.alert('Import failed', e instanceof Error ? e.message : 'Could not import');
    } finally {
      setBusy(false);
    }
  };

  const openResults = async (row: OmrAssessment) => {
    setSelected(row);
    setBusy(true);
    try {
      const data = await saListOmrResults(row.id);
      setResults(data);
      setMode('results');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to load results');
    } finally {
      setBusy(false);
    }
  };

  const subtitle =
    mode === 'list'
      ? 'Create program-linked OMR exams, answer keys, and school assignments'
      : mode === 'create'
        ? 'Step through assessment details and answer key'
        : mode === 'results'
          ? selected?.name || 'Results'
          : selected?.name || 'Edit assessment';

  return (
    <SuperAdminNativeScreen title="OMR Assessments" subtitle={subtitle} badge="Programs">
      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : mode === 'list' ? (
        <View>
          <SaButton label="Create assessment" onPress={openCreate} />
          <View style={{ height: 12 }} />
          {rows.length === 0 ? (
            <Text style={styles.meta}>No OMR assessments yet. Create the first one for a program.</Text>
          ) : (
            rows.map((row) => (
              <Pressable key={row.id} style={styles.row} onPress={() => openDetail(row)}>
                <Text style={styles.title}>{row.name}</Text>
                <Text style={styles.meta}>
                  {row.productCode} · Class {row.classNumber} · {row.subject}
                </Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{row.status.toUpperCase()}</Text>
                </View>
                <Text style={styles.meta}>
                  {row.totalQuestions} Q · {row.totalMarks} marks ·{' '}
                  {(row.targetSchoolAdminIds || []).length} schools
                </Text>
                <View style={styles.actions}>
                  <SaButton label="Results" variant="outline" onPress={() => void openResults(row)} />
                  <SaButton label="Delete" variant="outline" onPress={() => remove(row)} />
                </View>
              </Pressable>
            ))
          )}
        </View>
      ) : mode === 'results' ? (
        <View>
          <SaButton label="Back" variant="outline" onPress={() => setMode('list')} />
          <View style={{ height: 12 }} />
          {results.length === 0 ? (
            <Text style={styles.meta}>No scanned sheets yet for this assessment.</Text>
          ) : (
            results.map((r) => (
              <View key={r.id} style={styles.row}>
                <Text style={styles.title}>
                  {r.studentName || r.rollNumber || 'Sheet'} · {r.percentage ?? 0}%
                </Text>
                <Text style={styles.meta}>
                  Marks {r.marksObtained ?? 0}/{r.totalMarks ?? 0} · Correct {r.correctCount ?? 0} ·
                  Wrong {r.wrongCount ?? 0} · Skip {r.skippedCount ?? 0}
                </Text>
                <Text style={styles.meta}>
                  Rank sec {r.rankSection ?? '-'} · class {r.rankClass ?? '-'} · school{' '}
                  {r.rankSchool ?? '-'} · {r.status}
                </Text>
              </View>
            ))
          )}
        </View>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled">
          <SaButton label="Back to list" variant="outline" onPress={() => setMode('list')} />
          <Text style={styles.section}>Basic details</Text>
          <SaField label="Assessment name" value={name} onChangeText={setName} placeholder="Unit Test 1" />
          <Text style={styles.section}>Program</Text>
          <View style={styles.actions}>
            {products.map((p) => (
              <Pressable
                key={p.code}
                style={[styles.chip, productCode === p.code && styles.chipOn]}
                onPress={() => setProductCode(p.code)}
              >
                <Text style={[styles.chipText, productCode === p.code && styles.chipTextOn]}>
                  {p.name || p.code}
                </Text>
              </Pressable>
            ))}
          </View>
          <SaField label="Class" value={classNumber} onChangeText={setClassNumber} placeholder="8" />
          <SaField label="Subject" value={subject} onChangeText={setSubject} placeholder="Mathematics" />
          <SaField
            label="Exam date (YYYY-MM-DD)"
            value={examDate}
            onChangeText={setExamDate}
            placeholder="2026-08-15"
          />
          <SaField
            label="Duration (minutes)"
            value={durationMinutes}
            onChangeText={setDurationMinutes}
            keyboardType="numeric"
          />
          <SaField
            label="Total questions"
            value={totalQuestions}
            onChangeText={setTotalQuestions}
            keyboardType="numeric"
          />
          <SaField
            label="Total marks"
            value={totalMarks}
            onChangeText={setTotalMarks}
            keyboardType="numeric"
          />

          <Text style={styles.section}>Answer key (CSV: Question,Answer,Marks,Negative)</Text>
          <TextInput
            style={styles.keyBox}
            multiline
            value={answerKeyText}
            onChangeText={setAnswerKeyText}
            placeholder={'1,A,1,0\n2,C,1,0'}
          />

          <Text style={styles.section}>Assign schools</Text>
          <View style={styles.actions}>
            {schools.slice(0, 40).map((s) => {
              const id = String(s._id);
              const on = selectedSchoolIds.includes(id);
              return (
                <Pressable
                  key={id}
                  style={[styles.chip, on && styles.chipOn]}
                  onPress={() => toggleSchool(id)}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>
                    {s.schoolName || s.name || s.username || id.slice(-6)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.section}>Publish</Text>
          <Pressable
            style={[styles.chip, publish && styles.chipOn, { alignSelf: 'flex-start' }]}
            onPress={() => setPublish((v) => !v)}
          >
            <Text style={[styles.chipText, publish && styles.chipTextOn]}>
              {publish ? 'Published' : 'Draft'}
            </Text>
          </Pressable>

          {mode === 'detail' && selected ? (
            <>
              <Text style={styles.section}>Question paper</Text>
              <View style={styles.actions}>
                <SaButton label="Upload PDF / image" variant="outline" onPress={() => void uploadPaper()} />
                <SaButton label="Import CSV key" variant="outline" onPress={() => void importKeyFile()} />
              </View>
              {selected.questionPaperUrl ? (
                <Text style={styles.meta}>Paper: {selected.questionPaperUrl}</Text>
              ) : null}
            </>
          ) : null}

          <View style={{ height: 16 }} />
          <SaButton label={busy ? 'Saving…' : 'Save assessment'} onPress={() => void save()} disabled={busy} />
          <View style={{ height: 40 }} />
        </ScrollView>
      )}
    </SuperAdminNativeScreen>
  );
}
