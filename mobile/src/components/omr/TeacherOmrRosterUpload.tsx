import { useCallback, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { teacherGetOmrRoster, teacherImportOmrRoster, type OmrRosterData } from '@/src/lib/omr-api';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

export function TeacherOmrRosterUpload({ onLoad }: { onLoad?: (data: OmrRosterData) => void }) {
  const { colors } = useAppAppearance();
  const [roster, setRoster] = useState<OmrRosterData | null>(null);
  const [preview, setPreview] = useState<OmrRosterData | null>(null);
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useFocusEffect(useCallback(() => {
    if (busy) return;
    let active = true;
    const refresh = () => {
      if (AppState.currentState !== 'active') return;
      void teacherGetOmrRoster().then(data => { if (active) { setRoster(data); onLoad?.(data); } })
        .catch(error => { if (active) setMessage(error.message); });
    };
    refresh();
    const timer = setInterval(refresh, 15000);
    const subscription = AppState.addEventListener('change', refresh);
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [onLoad, busy]));
  async function choose() {
    const picked = await DocumentPicker.getDocumentAsync({ type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/csv', 'text/comma-separated-values'], copyToCacheDirectory: true });
    if (picked.canceled) return;
    const next = picked.assets[0];
    setPreview(null); setFile(null); setMessage('');
    if (next.size && next.size > 5 * 1024 * 1024) { setMessage('Choose a file smaller than 5 MB.'); return; }
    setBusy(true);
    try { const data = await teacherImportOmrRoster(next, true, ''); setPreview(data); setState(data.state); setFile(next); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not read file'); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!file || !state.trim()) return;
    setBusy(true); setMessage('');
    try {
      const result = await teacherImportOmrRoster(file, false, state, preview?.version, preview?.revision);
      setRoster(result); onLoad?.(result); setPreview(null); setFile(null);
      const resultMessage = result.updatedResults === undefined
        ? 'Names on OMR results will refresh when viewed.'
        : `Updated names on ${result.updatedResults} OMR results.`;
      setMessage(`Student list replaced with ${result.totalStudents} students from this file. ${resultMessage}`);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save roster'); }
    finally { setBusy(false); }
  }
  const button = (title: string, action: () => void, disabled = false) => <Pressable accessibilityRole="button" disabled={busy || disabled}
    onPress={action} style={{ padding: 12, borderRadius: 10, backgroundColor: colors.accent, opacity: busy || disabled ? 0.5 : 1 }}>
    <Text style={{ color: '#fff', fontWeight: '700' }}>{title}</Text></Pressable>;
  return <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, gap: 10 }}>
    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Upload student names</Text>
    <Text style={{ color: colors.textMuted }}>Upload your school’s complete Excel or CSV list with roll numbers, names and classes. Saving a new file replaces the previous student list for your school. Include every student you want to keep.</Text>
    {roster && <Text style={{ color: colors.text }}>{roster.schoolName} · {roster.students.length} students · {roster.state || 'State not set'}</Text>}
    {button('Choose Excel / CSV', () => { void choose().catch(e => setMessage(String(e))); })}
    {busy && <ActivityIndicator color={colors.accent} />}
    {!!message && <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{message}</Text>}
    {preview && <>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{preview.count} students found · {file?.name}</Text>
      <Text style={{ color: colors.textMuted }}>School in file: {preview.schoolName}. Importing into: {preview.linkedSchoolName}.</Text>
      <Text style={{ color: colors.text }}>School state</Text>
      <TextInput accessibilityLabel="School state" value={state} onChangeText={setState} editable={!busy} placeholder="e.g. Telangana" placeholderTextColor={colors.textMuted}
        style={{ color: colors.text, borderColor: colors.border, borderWidth: 1, borderRadius: 8, padding: 10 }} />
      {preview.students.map(s => <Text key={`${s.classNumber}:${s.section || ''}:${s.rollNumber}`} style={{ color: colors.text }}>{s.rollNumber} — {s.studentName} · Class {s.classNumber}{s.section ? ` ${s.section}` : ''}</Text>)}
      <Text style={{ color: colors.textMuted }}>Showing up to 20 students. All {preview.count} students from this file will replace the previous list.</Text>
      {button('Save student list', () => void save(), !state.trim())}
      {button('Cancel', () => { setPreview(null); setFile(null); })}
    </>}
  </View>;
}
