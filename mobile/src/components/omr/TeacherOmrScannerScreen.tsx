import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '@/src/lib/auth';
import {
  fetchTeacherDashboard,
  type TeacherDashboardData,
  type TeacherProductScope,
} from '@/src/lib/teacher-api';
import {
  teacherListOmrAssessments,
  teacherSubmitOmrSheets,
  type OmrAssessment,
} from '@/src/lib/omr-api';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

type Step = 'program' | 'class' | 'section' | 'assessment' | 'scan';

type CapturedSheet = {
  id: string;
  uri: string;
  capturedAt: string;
};

/** Teacher OMR hub: Program → Class → Section → Assessment → Scan (no bottom-nav entry). */
export function TeacherOmrScannerScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { colors, isDark } = useAppAppearance();

  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState<TeacherDashboardData | null>(null);
  const [step, setStep] = useState<Step>('program');
  const [productCode, setProductCode] = useState<string | null>(null);
  const [classNumber, setClassNumber] = useState<string | null>(null);
  const [section, setSection] = useState<string | null>(null);
  const [assessmentId, setAssessmentId] = useState<string | null>(null);
  const [assessments, setAssessments] = useState<OmrAssessment[]>([]);
  const [assessmentsLoading, setAssessmentsLoading] = useState(false);
  const [sheets, setSheets] = useState<CapturedSheet[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTeacherDashboard();
      setDashboard(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const products = useMemo(() => {
    const scope: TeacherProductScope | null | undefined = dashboard?.productScope;
    return (scope?.products || []).map((p) => ({
      code: p.productCode,
      name: p.productName || p.productCode,
      classes: Array.from(
        new Set(
          (p.slots || [])
            .map((s) => String(s.classNumber || '').trim())
            .filter(Boolean),
        ),
      ).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b)),
    }));
  }, [dashboard]);

  const selectedProduct = products.find((p) => p.code === productCode) || null;

  const classOptions = useMemo(() => {
    if (selectedProduct?.classes.length) return selectedProduct.classes;
    const fromAssigned = Array.from(
      new Set(
        (dashboard?.assignedClasses || [])
          .map((c) => String(c.classNumber || '').trim())
          .filter(Boolean),
      ),
    ).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
    return fromAssigned;
  }, [dashboard, selectedProduct]);

  const sectionOptions = useMemo(() => {
    const rows = (dashboard?.assignedClasses || []).filter((c) => {
      if (classNumber && String(c.classNumber || '') !== classNumber) return false;
      return true;
    });
    const fromAssigned = Array.from(
      new Set(rows.map((c) => String(c.section || '').trim().toUpperCase()).filter(Boolean)),
    ).sort();
    return fromAssigned.length ? fromAssigned : ['A', 'B', 'C'];
  }, [classNumber, dashboard]);

  const selectedAssessment = assessments.find((a) => a.id === assessmentId) || null;

  useEffect(() => {
    if (step !== 'assessment' || !productCode || !classNumber) return;
    let cancelled = false;
    setAssessmentsLoading(true);
    void teacherListOmrAssessments({
      productCode,
      classNumber,
      section: section || undefined,
    })
      .then((list) => {
        if (!cancelled) setAssessments(list);
      })
      .catch(() => {
        if (!cancelled) setAssessments([]);
      })
      .finally(() => {
        if (!cancelled) setAssessmentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, productCode, classNumber, section]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: layout.screenPadding,
          paddingTop: spacing['2'],
          paddingBottom: spacing['3'],
        },
        backBtn: {
          width: 40,
          height: 40,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        },
        headerText: { flex: 1, gap: 2 },
        title: { color: colors.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
        subtitle: { color: colors.textMuted, fontSize: 13 },
        body: {
          paddingHorizontal: layout.screenPadding,
          paddingBottom: spacing['10'],
          gap: spacing['3'],
        },
        crumb: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 6,
          marginBottom: spacing['1'],
        },
        crumbChip: {
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 999,
          backgroundColor: colors.chipBg,
          borderWidth: 1,
          borderColor: colors.border,
        },
        crumbChipText: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
        sectionLabel: {
          color: colors.textMuted,
          fontSize: 12,
          fontWeight: '700',
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          marginTop: spacing['2'],
        },
        card: {
          borderRadius: 14,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
        },
        cardPressed: { opacity: 0.75 },
        cardIcon: {
          width: 40,
          height: 40,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.accentMuted,
        },
        cardText: { flex: 1, gap: 2 },
        cardTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
        cardSub: { color: colors.textMuted, fontSize: 12 },
        empty: {
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          padding: 20,
          gap: 8,
        },
        emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
        emptySub: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
        scanHero: {
          borderRadius: 18,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: isDark ? '#121826' : colors.surfaceElevated,
          padding: 20,
          gap: 14,
          alignItems: 'center',
        },
        scanOrb: {
          width: 72,
          height: 72,
          borderRadius: 24,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.accentMuted,
        },
        scanTitle: { color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
        scanSub: { color: colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
        primaryBtn: {
          marginTop: 4,
          minHeight: 48,
          borderRadius: 14,
          backgroundColor: colors.accent,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 18,
          flexDirection: 'row',
          gap: 8,
          alignSelf: 'stretch',
        },
        primaryBtnText: { color: '#0B1220', fontSize: 15, fontWeight: '800' },
        secondaryBtn: {
          minHeight: 44,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 14,
          flexDirection: 'row',
          gap: 8,
        },
        secondaryBtnText: { color: colors.text, fontSize: 14, fontWeight: '700' },
        sheetRow: {
          flexDirection: 'row',
          gap: 12,
          alignItems: 'center',
          paddingVertical: 10,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        thumb: { width: 56, height: 72, borderRadius: 8, backgroundColor: colors.chipBg },
        sheetMeta: { flex: 1, gap: 2 },
        sheetTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
        sheetSub: { color: colors.textMuted, fontSize: 12 },
        actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
        dangerText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
      }),
    [colors, isDark],
  );

  const crumbParts = [
    selectedProduct?.name,
    classNumber ? `Class ${classNumber}` : null,
    section ? `Sec ${section}` : null,
    selectedAssessment?.name,
  ].filter(Boolean) as string[];

  const goBackStep = () => {
    if (step === 'scan') {
      setStep('assessment');
      return;
    }
    if (step === 'assessment') {
      setAssessmentId(null);
      setStep('section');
      return;
    }
    if (step === 'section') {
      setSection(null);
      setStep('class');
      return;
    }
    if (step === 'class') {
      setClassNumber(null);
      setStep('program');
      return;
    }
    router.back();
  };

  const captureSheet = async () => {
    setCapturing(true);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera needed', 'Allow camera access to scan OMR sheets.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        quality: 0.85,
        allowsEditing: false,
        exif: false,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      const uri = result.assets[0].uri;
      setSheets((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${prev.length + 1}`,
          uri,
          capturedAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setCapturing(false);
    }
  };

  const removeSheet = (id: string) => {
    setSheets((prev) => prev.filter((s) => s.id !== id));
  };

  const submitSheets = async () => {
    if (!sheets.length) {
      Alert.alert('No sheets', 'Capture at least one OMR sheet before submitting.');
      return;
    }
    if (!assessmentId || assessmentId === 'demo') {
      Alert.alert(
        'No assessment selected',
        'Ask Super Admin to publish an OMR assessment for this program and class first.',
      );
      return;
    }
    setSubmitting(true);
    try {
      const result = await teacherSubmitOmrSheets({
        assessmentId,
        uris: sheets.map((s) => s.uri),
        classNumber: classNumber || undefined,
        section: section || undefined,
      });
      Alert.alert(
        'Submitted',
        `${result.sheets.length} sheet(s) uploaded for grading.`,
        [
          {
            text: 'Done',
            onPress: () => {
              setSheets([]);
              router.back();
            },
          },
        ],
      );
    } catch (e) {
      Alert.alert('Submit failed', e instanceof Error ? e.message : 'Could not upload sheets');
    } finally {
      setSubmitting(false);
    }
  };

  const renderChoice = (
    key: string,
    title: string,
    subtitle: string,
    icon: keyof typeof Ionicons.glyphMap,
    onPress: () => void,
  ) => (
    <Pressable
      key={key}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardIcon}>
        <Ionicons name={icon} size={20} color={colors.accent} />
      </View>
      <View style={styles.cardText}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardSub}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={goBackStep} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.title}>OMR Scanner</Text>
          <Text style={styles.subtitle}>
            {user?.schoolName ? `${user.schoolName} · ` : ''}
            {step === 'program'
              ? 'Choose program'
              : step === 'class'
                ? 'Choose class'
                : step === 'section'
                  ? 'Choose section'
                  : step === 'assessment'
                    ? 'Choose assessment'
                    : 'Scan answer sheets'}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          {crumbParts.length ? (
            <View style={styles.crumb}>
              {crumbParts.map((part) => (
                <View key={part} style={styles.crumbChip}>
                  <Text style={styles.crumbChipText}>{part}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {step === 'program' ? (
            <>
              <Text style={styles.sectionLabel}>Your programs</Text>
              {products.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>No licensed programs</Text>
                  <Text style={styles.emptySub}>
                    Ask your school admin to assign a program before scanning OMR sheets.
                  </Text>
                </View>
              ) : (
                products.map((p) =>
                  renderChoice(p.code, p.name, `${p.classes.length || 'All'} classes`, 'library-outline', () => {
                    setProductCode(p.code);
                    setClassNumber(null);
                    setSection(null);
                    setAssessmentId(null);
                    setStep('class');
                  }),
                )
              )}
            </>
          ) : null}

          {step === 'class' ? (
            <>
              <Text style={styles.sectionLabel}>Class</Text>
              {classOptions.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>No classes mapped</Text>
                  <Text style={styles.emptySub}>
                    Your account does not have class slots for this program yet.
                  </Text>
                </View>
              ) : (
                classOptions.map((c) =>
                  renderChoice(c, `Class ${c}`, selectedProduct?.name || 'Program', 'people-outline', () => {
                    setClassNumber(c);
                    setSection(null);
                    setAssessmentId(null);
                    setStep('section');
                  }),
                )
              )}
            </>
          ) : null}

          {step === 'section' ? (
            <>
              <Text style={styles.sectionLabel}>Section</Text>
              {sectionOptions.map((s) =>
                renderChoice(s, `Section ${s}`, `Class ${classNumber}`, 'grid-outline', () => {
                  setSection(s);
                  setAssessmentId(null);
                  setStep('assessment');
                }),
              )}
            </>
          ) : null}

          {step === 'assessment' ? (
            <>
              <Text style={styles.sectionLabel}>Assessments</Text>
              {assessmentsLoading ? (
                <ActivityIndicator color={colors.accent} />
              ) : assessments.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>No assessments published yet</Text>
                  <Text style={styles.emptySub}>
                    Super Admin must create and publish an OMR assessment for this program and class,
                    then assign your school.
                  </Text>
                </View>
              ) : (
                <>
                  {assessments.map((a) =>
                    renderChoice(
                      a.id,
                      a.name,
                      `${a.totalQuestions} Q · ${a.totalMarks} marks`,
                      'document-text-outline',
                      () => {
                        setAssessmentId(a.id);
                        setStep('scan');
                      },
                    ),
                  )}
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => router.push('/teacher/omr-results')}
                  >
                    <Ionicons name="trophy-outline" size={18} color={colors.accent} />
                    <Text style={styles.secondaryBtnText}>View results</Text>
                  </Pressable>
                </>
              )}
            </>
          ) : null}

          {step === 'scan' ? (
            <>
              <View style={styles.scanHero}>
                <View style={styles.scanOrb}>
                  <Ionicons name="scan" size={32} color={colors.accent} />
                </View>
                <Text style={styles.scanTitle}>Scan OMR sheets</Text>
                <Text style={styles.scanSub}>
                  Hold the sheet flat, fill the frame, and capture one sheet at a time — like a
                  document scanner.
                </Text>
                <Pressable
                  style={styles.primaryBtn}
                  onPress={() => void captureSheet()}
                  disabled={capturing}
                >
                  {capturing ? (
                    <ActivityIndicator color="#0B1220" />
                  ) : (
                    <>
                      <Ionicons name="camera" size={20} color="#0B1220" />
                      <Text style={styles.primaryBtnText}>
                        {sheets.length ? 'Capture next sheet' : 'Start scan'}
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>

              <Text style={styles.sectionLabel}>
                Captured · {sheets.length} sheet{sheets.length === 1 ? '' : 's'}
              </Text>
              {sheets.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptySub}>No sheets yet. Start scan to add the first one.</Text>
                </View>
              ) : (
                <FlatList
                  data={sheets}
                  keyExtractor={(item) => item.id}
                  scrollEnabled={false}
                  renderItem={({ item, index }) => (
                    <View style={styles.sheetRow}>
                      <Image source={{ uri: item.uri }} style={styles.thumb} />
                      <View style={styles.sheetMeta}>
                        <Text style={styles.sheetTitle}>Sheet {index + 1}</Text>
                        <Text style={styles.sheetSub}>
                          {new Date(item.capturedAt).toLocaleTimeString()}
                        </Text>
                      </View>
                      <Pressable onPress={() => removeSheet(item.id)}>
                        <Text style={styles.dangerText}>Remove</Text>
                      </Pressable>
                    </View>
                  )}
                />
              )}

              <View style={styles.actions}>
                <Pressable
                  style={[styles.secondaryBtn, { flex: 1 }]}
                  onPress={() => void captureSheet()}
                  disabled={capturing}
                >
                  <Text style={styles.secondaryBtnText}>Add sheet</Text>
                </Pressable>
                <Pressable
                  style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]}
                  onPress={() => void submitSheets()}
                  disabled={submitting || sheets.length === 0}
                >
                  {submitting ? (
                    <ActivityIndicator color="#0B1220" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Submit</Text>
                  )}
                </Pressable>
              </View>
            </>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
