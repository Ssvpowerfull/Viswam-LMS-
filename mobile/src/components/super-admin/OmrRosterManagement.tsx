import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { saListOmrRosters, saGetOmrRoster, saUpdateOmrRoster, saDeleteOmrRoster, saImportOmrRoster,
  type ManagedOmrRoster, type OmrRosterSummary, type OmrRosterStudent } from '@/src/lib/omr-api';

const fields: { key: keyof OmrRosterStudent; label: string }[] = [
  { key: 'rollNumber', label: 'Roll number' }, { key: 'studentName', label: 'Student name' },
  { key: 'classNumber', label: 'Class' }, { key: 'section', label: 'Section' }, { key: 'programme', label: 'Programme' },
];
const date = (value?: string) => value ? new Date(value).toLocaleString() : 'Unknown';
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Could not manage uploaded list';

export function OmrRosterManagement() {
  const { colors } = useAppAppearance();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<OmrRosterSummary[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<ManagedOmrRoster | null>(null);
  const [draft, setDraft] = useState<ManagedOmrRoster | null>(null);
  const [editing, setEditing] = useState(false);
  const [studentPage, setStudentPage] = useState(0);
  const [studentSearch, setStudentSearch] = useState('');
  const [replacement, setReplacement] = useState<{ file: DocumentPicker.DocumentPickerAsset; preview: ManagedOmrRoster } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const textStyle = { color: colors.text };
  const boxStyle = { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, gap: 10 };
  const button = (label: string, onPress: () => void, disabled = false, danger = false) => <Pressable accessibilityRole="button"
    disabled={busy || disabled} onPress={onPress} style={{ padding: 12, borderRadius: 8, backgroundColor: danger ? '#b91c1c' : colors.accent, opacity: busy || disabled ? 0.5 : 1 }}>
    <Text style={{ color: '#fff', fontWeight: '700' }}>{label}</Text></Pressable>;
  const field = (label: string, value: string, onChangeText: (value: string) => void) => <View style={{ gap: 4 }}>
    <Text style={textStyle}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} editable={!busy}
      style={{ color: colors.text, borderColor: colors.border, borderWidth: 1, borderRadius: 8, padding: 10 }} /></View>;
  async function refresh() {
    setBusy(true); setMessage('');
    try { setRows(await saListOmrRosters()); setPage(0); }
    catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (open) void refresh(); }, [open]);
  function accept(roster: ManagedOmrRoster) {
    setSelected(roster); setDraft(roster); setEditing(false); setReplacement(null); setDeleting(false);
    setRows(previous => previous.map(row => row.schoolAdminId === roster.schoolAdminId ? roster : row));
    setStudentPage(0); setStudentSearch('');
  }
  async function view(row: OmrRosterSummary) {
    setBusy(true); setMessage('');
    try { accept(await saGetOmrRoster(row.schoolAdminId)); }
    catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!draft) return;
    setBusy(true); setMessage('');
    try {
      const result = replacement
        ? await saImportOmrRoster(draft.schoolAdminId, replacement.file, false, replacement.preview.state, replacement.preview.version, replacement.preview.revision)
        : await saUpdateOmrRoster(draft);
      accept(result); setMessage('Saved. Teacher logins now use the updated list.');
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  async function choose() {
    if (!selected) return;
    setMessage('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/csv'], copyToCacheDirectory: true });
      if (picked.canceled) return;
      const file = picked.assets[0];
      if (file.size && file.size > 5 * 1024 * 1024) throw new Error('Choose a file smaller than 5 MB.');
      setBusy(true); setReplacement(null);
      const preview = await saImportOmrRoster(selected.schoolAdminId, file, true, '', selected.version, selected.revision);
      setReplacement({ file, preview }); setEditing(false); setDraft(selected);
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!selected) return;
    setBusy(true); setMessage('');
    try {
      await saDeleteOmrRoster(selected.schoolAdminId, selected.version, selected.revision);
      setRows(previous => previous.filter(row => row.schoolAdminId !== selected.schoolAdminId));
      setSelected(null); setDraft(null); setDeleting(false); setReplacement(null); setPage(0);
      setMessage('Uploaded list deleted from all logins. Its imported names have been removed from OMR results.');
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  function close() { if (!busy) { setSelected(null); setDraft(null); setReplacement(null); setDeleting(false); setMessage(''); } }
  const filtered = rows.filter(row => `${row.schoolName} ${row.linkedSchoolName} ${row.schoolCode} ${row.uploadedByName} ${row.sourceFileName}`.toLowerCase().includes(search.toLowerCase()));
  const studentRows = (draft?.students || []).map((student, index) => ({ student, index }))
    .filter(({ student }) => Object.values(student).join(' ').toLowerCase().includes(studentSearch.toLowerCase()));
  const notice = !!message && <Text accessibilityLiveRegion="polite" style={textStyle}>{message}</Text>;
  return <View style={{ ...boxStyle, marginVertical: 12 }}>
    <Text style={{ ...textStyle, fontSize: 18, fontWeight: '700' }}>Teacher Excel uploads</Text>
    <Text style={textStyle}>Manage the latest student list uploaded for every school.</Text>
    {button(open ? 'Hide uploaded lists' : 'Manage uploaded lists', () => setOpen(value => !value))}
    {!selected && notice}
    {busy && !selected && <ActivityIndicator color={colors.accent} />}
    {open && <>
      {field('Search school, teacher or file', search, value => { setSearch(value); setPage(0); })}
      {button('Refresh lists', () => void refresh())}
      <Text style={textStyle}>{filtered.length} uploaded lists</Text>
      {filtered.slice(page * 20, page * 20 + 20).map(row => <View key={row.schoolAdminId} style={boxStyle}>
        <Text style={{ ...textStyle, fontWeight: '700' }}>{row.linkedSchoolName} {row.schoolCode}</Text>
        <Text style={textStyle}>Uploaded by {row.uploadedByName} · {row.count} students</Text>
        <Text style={textStyle}>{row.sourceFileName || 'Earlier upload (filename unavailable)'}</Text>
        <Text style={textStyle}>Updated {date(row.updatedAt)}</Text>
        {button('View / modify / delete', () => void view(row))}
      </View>)}
      {filtered.length > 20 && <View style={{ gap: 8 }}>
        {button('Previous schools', () => setPage(page - 1), page === 0)}
        <Text style={textStyle}>Page {page + 1} of {Math.ceil(filtered.length / 20)}</Text>
        {button('Next schools', () => setPage(page + 1), (page + 1) * 20 >= filtered.length)}
      </View>}
    </>}
    <Modal visible={!!selected} animationType="slide" onRequestClose={close} presentationStyle="pageSheet">
      <ScrollView style={{ backgroundColor: colors.surface }} contentContainerStyle={{ padding: 20, paddingTop: 48, paddingBottom: 48, gap: 12 }} keyboardShouldPersistTaps="handled">
        {button('Close uploaded list', close)}
        <Text style={{ ...textStyle, fontSize: 20, fontWeight: '700' }}>{selected?.linkedSchoolName}</Text>
        {notice}{busy && <ActivityIndicator color={colors.accent} />}
        {draft && <>
          <Text style={textStyle}>Uploaded by {draft.uploadedByName} · {date(draft.uploadedAt)}</Text>
          <Text style={textStyle}>Last modified by {draft.updatedByName} · {date(draft.updatedAt)}</Text>
          <Text style={textStyle}>{draft.sourceFileName || 'Earlier upload (filename unavailable)'} · {draft.students.length} students</Text>
          {deleting ? <View style={boxStyle}>
            <Text style={{ ...textStyle, fontWeight: '700' }}>Delete this school’s uploaded list everywhere?</Text>
            <Text style={textStyle}>All {selected?.count} uploaded students will be removed from every login for this school. Imported names will be removed from OMR results. Exam marks and student login accounts remain.</Text>
            {button('Delete everywhere', () => void remove(), false, true)}
            {button('Cancel deletion', () => setDeleting(false))}
          </View> : <>
            {button('Reload latest list', () => void view(draft))}
            {!editing && !replacement && button('Modify records', () => setEditing(true))}
            {!editing && button('Replace with Excel / CSV', () => void choose())}
            {button('Delete uploaded list', () => { setMessage(''); setDeleting(true); }, false, true)}
            {replacement ? <View style={boxStyle}>
              <Text style={{ ...textStyle, fontWeight: '700' }}>{replacement.file.name}: {replacement.preview.count} students will replace this school’s entire list.</Text>
              {field('School state', replacement.preview.state, value => setReplacement({ ...replacement, preview: { ...replacement.preview, state: value } }))}
              <Text style={textStyle}>Preview of the first 20 students:</Text>
              {replacement.preview.students.map(row => <Text key={`${row.classNumber}:${row.section}:${row.rollNumber}`} style={textStyle}>{row.rollNumber} — {row.studentName} · Class {row.classNumber} {row.section}</Text>)}
              {button('Replace student list', () => void save(), !replacement.preview.state.trim())}
              {button('Cancel replacement', () => setReplacement(null))}
            </View> : <>
              {editing && <>
                {field('School name in file', draft.schoolName, value => setDraft({ ...draft, schoolName: value }))}
                {field('School state', draft.state, value => setDraft({ ...draft, state: value }))}
              </>}
              {field('Search student, roll number or class', studentSearch, value => { setStudentSearch(value); setStudentPage(0); })}
              {studentRows.slice(studentPage * 10, studentPage * 10 + 10).map(({ student, index }) => <View key={index} style={boxStyle}>
                {editing ? <>
                  {fields.map(item => <View key={item.key}>{field(item.label, student[item.key], value => setDraft(current => current ? { ...current,
                    students: current.students.map((row, i) => i === index ? { ...row, [item.key]: value } : row) } : current))}</View>)}
                  {button('Remove student', () => { setDraft({ ...draft, students: draft.students.filter((_, i) => i !== index) }); setStudentPage(0); })}
                </> : <>
                  <Text style={{ ...textStyle, fontWeight: '700' }}>{student.rollNumber} — {student.studentName}</Text>
                  <Text style={textStyle}>Class {student.classNumber} {student.section} · {student.programme}</Text>
                </>}
              </View>)}
              <Text style={textStyle}>Page {studentPage + 1} of {Math.max(1, Math.ceil(studentRows.length / 10))} · {studentRows.length} students</Text>
              {button('Previous students', () => setStudentPage(studentPage - 1), studentPage === 0)}
              {button('Next students', () => setStudentPage(studentPage + 1), (studentPage + 1) * 10 >= studentRows.length)}
              {editing && <>
                {button('Add student', () => { setDraft({ ...draft, students: [...draft.students, { rollNumber: '', studentName: '', classNumber: '', section: '', programme: '' }] }); setStudentSearch(''); setStudentPage(Math.floor(draft.students.length / 10)); }, draft.students.length >= 10000)}
                {button('Save changes', () => void save(), !draft.students.length || !draft.state.trim())}
                {button('Cancel changes', () => { setDraft(selected); setEditing(false); })}
              </>}
            </>}
          </>}
        </>}
      </ScrollView>
    </Modal>
  </View>;
}
