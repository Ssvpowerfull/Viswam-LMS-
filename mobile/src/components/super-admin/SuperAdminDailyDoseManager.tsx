import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { SaButton, SaField, SaMessage } from '@/src/components/super-admin/form-ui';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import { API_BASE_URL, getToken } from '@/src/lib/api';
import { pickSpreadsheetFile, uploadMultipartFile } from '@/src/lib/upload-csv-native';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';
import {
  addDoseDays,
  DAILY_DOSE_ADVANCE_DAYS,
  deleteDailyDoseEntry,
  listDailyDoseEntries,
  saveDailyDoseEntry,
  todayDateKey,
  type DailyDoseDetailField,
  type DailyDoseEntry,
} from '@/src/lib/daily-dose-api';
import { colors, radius, spacing } from '@/src/theme';

type Tab = 'word' | 'question';

export function SuperAdminDailyDoseManager() {
  const [tab, setTab] = useState<Tab>('word');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');
  const [entries, setEntries] = useState<DailyDoseEntry[]>([]);
  const [publishDate, setPublishDate] = useState(todayDateKey());
  const [heading, setHeading] = useState('');
  const [word, setWord] = useState('');
  const [detailFields, setDetailFields] = useState<DailyDoseDetailField[]>([{ label: '', details: '' }]);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [thinkSeconds, setThinkSeconds] = useState('30');
  const [isActive, setIsActive] = useState(true);

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    let rows: DailyDoseEntry[];
    try {
      rows = await listDailyDoseEntries(tab);
    } catch (err) {
      setLoadError(loadErrorMessage(err, 'Daily Dose entries'));
      setLoading(false);
      return;
    }
    setLoadError('');
    setEntries(rows);
    const hit = rows.find((r) => r.publishDate === publishDate);
    if (tab === 'word') {
      setHeading(hit?.heading || '');
      setWord(hit?.word || '');
      setDetailFields(hit?.detailFields?.length ? hit.detailFields : [{ label: '', details: '' }]);
      setIsActive(hit ? hit.isActive : true);
    }
    if (tab === 'question') {
      setQuestion(hit?.question || '');
      setAnswer(hit?.answer || '');
      setThinkSeconds(String(hit?.thinkSeconds ?? 30));
      setIsActive(hit ? hit.isActive : true);
    }
    setLoading(false);
  }, [tab, publishDate]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    setMsg('');
    const payload =
      tab === 'word'
        ? {
            type: 'word' as const,
            publishDate,
            heading,
            word,
            detailFields: detailFields.filter((f) => f.label.trim()),
            isActive,
          }
        : {
            type: 'question' as const,
            publishDate,
            question,
            answer,
            thinkSeconds: Number(thinkSeconds) || 30,
            isActive,
          };
    try {
      await saveDailyDoseEntry(payload);
      setMsg(`Scheduled. Publishes on ${publishDate}.`);
      void load();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'Could not save entry');
    } finally {
      setSaving(false);
    }
  };

  const downloadTemplate = async () => {
    setMsg('');
    try {
      const token = await getToken();
      const res = await fetch(`${API_BASE_URL}/api/super-admin/daily-dose/csv-template?type=${tab}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`Could not download template (HTTP ${res.status})`);
      await saveCsvToDevice(`daily-dose-${tab}-template.csv`, await res.text(), 'Save template', 'share');
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'Could not download template');
    }
  };

  const uploadCsv = async () => {
    const file = await pickSpreadsheetFile();
    if (!file) return;
    setUploading(true);
    setMsg('');
    try {
      const res = await uploadMultipartFile(`/api/super-admin/daily-dose/upload-csv?type=${tab}`, file);
      if (!res.ok) {
        setMsg(res.message || 'Could not import CSV');
        return;
      }
      setMsg(res.message || 'CSV imported');
      void load();
    } catch {
      setMsg('CSV upload failed');
    } finally {
      setUploading(false);
    }
  };

  if (loading) return <LoadingView label="Loading Daily Dose…" />;

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.seg}>
        {(['word', 'question'] as const).map((id) => (
          <Pressable
            key={id}
            style={[styles.segBtn, tab === id && styles.segBtnOn]}
            onPress={() => setTab(id)}
          >
            <Text style={[styles.segText, tab === id && styles.segTextOn]}>
              {id === 'word' ? 'Word a Day' : 'Question of the Day'}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.csvRow}>
        <SaButton label="Download CSV template" onPress={downloadTemplate} variant="outline" />
        <SaButton
          label={uploading ? 'Uploading…' : 'Upload next 15 days'}
          onPress={() => void uploadCsv()}
          disabled={uploading}
        />
      </View>
      <Text style={styles.csvHint}>
        Upload up to 15 days. Use a publish_date column (YYYY-MM-DD), or leave it blank to fill the next open days. Each item publishes automatically on its date.
      </Text>

      <SaPanel title={tab === 'word' ? 'Word a Day' : 'Question of the Day'}>
        <SaField
          label={`Publish date (today through ${addDoseDays(todayDateKey(), DAILY_DOSE_ADVANCE_DAYS - 1)})`}
          value={publishDate}
          onChangeText={setPublishDate}
          placeholder="YYYY-MM-DD"
          autoCapitalize="none"
        />
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Publish on this date</Text>
          <Switch value={isActive} onValueChange={setIsActive} trackColor={{ false: colors.border, true: colors.emerald }} />
        </View>

        {tab === 'word' ? (
          <>
            <SaField label="Heading" value={heading} onChangeText={setHeading} placeholder="Daily vocabulary" />
            <SaField label="Word" value={word} onChangeText={setWord} placeholder="Today's word" />
            <Text style={styles.sectionLabel}>Detail fields</Text>
            {detailFields.map((field, index) => (
              <View key={index} style={styles.fieldRow}>
                <SaField
                  label="Subheading"
                  value={field.label}
                  onChangeText={(label) => {
                    const next = [...detailFields];
                    next[index] = { ...next[index], label };
                    setDetailFields(next);
                  }}
                  placeholder="Meaning"
                />
                <SaField
                  label="Details"
                  value={field.details}
                  onChangeText={(details) => {
                    const next = [...detailFields];
                    next[index] = { ...next[index], details };
                    setDetailFields(next);
                  }}
                  multiline
                />
                <Pressable
                  disabled={detailFields.length <= 1}
                  onPress={() => setDetailFields(detailFields.filter((_, i) => i !== index))}
                >
                  <Text style={styles.remove}>Remove field</Text>
                </Pressable>
              </View>
            ))}
            <Pressable
              style={styles.addBtn}
              onPress={() => setDetailFields([...detailFields, { label: '', details: '' }])}
            >
              <Ionicons name="add" size={16} color={colors.emeraldDark} />
              <Text style={styles.addText}>Add field</Text>
            </Pressable>
          </>
        ) : (
          <>
            <SaField
              label="Think time (seconds)"
              value={thinkSeconds}
              onChangeText={setThinkSeconds}
              keyboardType="number-pad"
            />
            <SaField label="Question" value={question} onChangeText={setQuestion} multiline />
            <SaField label="Answer (after timer)" value={answer} onChangeText={setAnswer} multiline />
          </>
        )}

        <SaButton label={saving ? 'Saving…' : 'Save'} onPress={() => void save()} loading={saving} />
        <SaMessage text={msg} type={msg.includes('Could') ? 'error' : 'info'} />
      </SaPanel>

      <SaPanel title="Next 15 days">
        {loadError ? <LoadErrorView message={loadError} onRetry={() => void load()} /> : null}
        {[...entries]
          .filter((row) => row.publishDate >= todayDateKey() && row.publishDate <= addDoseDays(todayDateKey(), DAILY_DOSE_ADVANCE_DAYS - 1))
          .sort((a, b) => a.publishDate.localeCompare(b.publishDate))
          .map((row) => (
          <View key={row.id} style={styles.recentRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.recentTitle}>
                {row.type} · {row.publishDate}
                {row.publishDate === todayDateKey() ? ' · Live' : ' · Scheduled'}
              </Text>
              <Text style={styles.recentSub} numberOfLines={1}>
                {row.type === 'word' ? row.word : row.question}
              </Text>
            </View>
            <Pressable onPress={() => void deleteDailyDoseEntry(row.id).then(load)}>
              <Text style={styles.remove}>Delete</Text>
            </Pressable>
          </View>
        ))}
      </SaPanel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xl, gap: spacing.md },
  csvRow: { gap: spacing.sm },
  csvHint: { fontSize: 11, color: colors.textMuted },
  seg: { flexDirection: 'row', gap: 8 },
  segBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  segBtnOn: { backgroundColor: colors.emerald, borderColor: colors.emerald },
  segText: { fontSize: 12, fontWeight: '700', color: colors.textMuted, textAlign: 'center' },
  segTextOn: { color: '#fff' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  switchLabel: { fontWeight: '600', color: colors.navy },
  sectionLabel: { fontWeight: '800', color: colors.navy, marginBottom: spacing.xs },
  fieldRow: { marginBottom: spacing.sm },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing.sm },
  addText: { color: colors.emeraldDark, fontWeight: '700' },
  remove: { color: colors.danger, fontWeight: '600', marginTop: 4 },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  recentTitle: { fontWeight: '700', color: colors.navy },
  recentSub: { color: colors.textMuted, fontSize: 12 },
});
