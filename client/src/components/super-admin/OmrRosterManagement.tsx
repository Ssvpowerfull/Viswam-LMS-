import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { saListOmrRosters, saGetOmrRoster, saUpdateOmrRoster, saDeleteOmrRoster, saImportOmrRoster,
  type ManagedOmrRoster, type OmrRosterSummary, type OmrRosterStudent } from '@/lib/omr-api';

const fields: { key: keyof OmrRosterStudent; label: string }[] = [
  { key: 'rollNumber', label: 'Roll number' }, { key: 'studentName', label: 'Student name' },
  { key: 'classNumber', label: 'Class' }, { key: 'section', label: 'Section' }, { key: 'programme', label: 'Programme' },
];
const date = (value?: string) => value ? new Date(value).toLocaleString() : 'Unknown';
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Could not manage uploaded list';

export function OmrRosterManagement() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<OmrRosterSummary[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<ManagedOmrRoster | null>(null);
  const [draft, setDraft] = useState<ManagedOmrRoster | null>(null);
  const [editing, setEditing] = useState(false);
  const [studentPage, setStudentPage] = useState(0);
  const [studentSearch, setStudentSearch] = useState('');
  const [replacement, setReplacement] = useState<{ file: File; preview: ManagedOmrRoster } | null>(null);
  const [deleting, setDeleting] = useState<OmrRosterSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function refresh() {
    setBusy(true); setMessage('');
    try { setRows(await saListOmrRosters()); setPage(0); }
    catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  useEffect(() => { if (open) void refresh(); }, [open]);
  function accept(roster: ManagedOmrRoster) {
    setSelected(roster); setDraft(roster); setEditing(false); setReplacement(null);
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
      accept(result); setMessage('Saved. The updated list is available in the school’s teacher logins.');
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  async function choose(file?: File) {
    if (!file || !selected) return;
    if (file.size > 5 * 1024 * 1024) { setMessage('Choose a file smaller than 5 MB.'); return; }
    setBusy(true); setMessage(''); setReplacement(null);
    try {
      const preview = await saImportOmrRoster(selected.schoolAdminId, file, true, '', selected.version, selected.revision);
      setReplacement({ file, preview }); setEditing(false); setDraft(selected);
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!deleting) return;
    setBusy(true); setMessage('');
    try {
      await saDeleteOmrRoster(deleting.schoolAdminId, deleting.version, deleting.revision);
      setRows(previous => previous.filter(row => row.schoolAdminId !== deleting.schoolAdminId));
      setSelected(null); setDraft(null); setDeleting(null); setReplacement(null); setPage(0);
      setMessage('Uploaded list deleted from all logins. Its imported names have been removed from OMR results.');
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  function changeStudent(index: number, key: keyof OmrRosterStudent, value: string) {
    setDraft(current => current ? { ...current, students: current.students.map((row, i) => i === index ? { ...row, [key]: value } : row) } : current);
  }
  const filtered = rows.filter(row => `${row.schoolName} ${row.linkedSchoolName} ${row.schoolCode} ${row.uploadedByName} ${row.sourceFileName}`.toLowerCase().includes(search.toLowerCase()));
  const studentRows = (draft?.students || []).map((student, index) => ({ student, index }))
    .filter(({ student }) => Object.values(student).join(' ').toLowerCase().includes(studentSearch.toLowerCase()));
  const notice = message && <p role="status" className="whitespace-pre-wrap text-sm">{message}</p>;
  return <section className="rounded-xl border bg-white p-4 space-y-3">
    <div className="flex flex-wrap justify-between items-center gap-3">
      <div><h3 className="font-semibold text-lg">Teacher Excel uploads</h3><p className="text-sm text-slate-500">View and manage the latest uploaded student list for every school.</p></div>
      <Button variant="outline" disabled={busy} onClick={() => setOpen(value => !value)}>{open ? 'Hide uploaded lists' : 'Manage uploaded lists'}</Button>
    </div>
    {!selected && !deleting && notice}
    {open && <>
      <div className="flex gap-2"><Input aria-label="Search uploaded lists" placeholder="Search school, teacher or file" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} />
        <Button variant="outline" disabled={busy} onClick={() => void refresh()}>{busy ? 'Loading…' : 'Refresh'}</Button></div>
      <p className="text-sm">{filtered.length} uploaded lists</p>
      {!busy && !filtered.length && <p className="text-sm text-slate-500">No uploaded lists found.</p>}
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left">
        <th className="p-2">School</th><th className="p-2">Uploaded by / file</th><th className="p-2">Students</th><th className="p-2">Last updated</th><th className="p-2">Actions</th>
      </tr></thead><tbody>{filtered.slice(page * 20, page * 20 + 20).map(row => <tr key={row.schoolAdminId} className="border-t">
        <td className="p-2 font-medium">{row.linkedSchoolName}<div className="text-xs text-slate-500">{row.schoolCode}</div></td>
        <td className="p-2">{row.uploadedByName}<div className="text-xs text-slate-500">{row.sourceFileName || 'Earlier upload (filename unavailable)'}</div></td>
        <td className="p-2">{row.count}</td><td className="p-2">{date(row.updatedAt)}</td>
        <td className="p-2"><div className="flex gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => void view(row)}>View / modify</Button>
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => { setMessage(''); setDeleting(row); }}>Delete</Button></div></td>
      </tr>)}</tbody></table></div>
      {filtered.length > 20 && <div className="flex items-center gap-3"><Button variant="outline" disabled={page === 0 || busy} onClick={() => setPage(page - 1)}>Previous</Button>
        <span>Page {page + 1} of {Math.ceil(filtered.length / 20)}</span><Button variant="outline" disabled={(page + 1) * 20 >= filtered.length || busy} onClick={() => setPage(page + 1)}>Next</Button></div>}
    </>}
    <Dialog open={!!selected} onOpenChange={value => { if (!value && !busy) { setSelected(null); setDraft(null); setReplacement(null); setMessage(''); } }}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{selected?.linkedSchoolName} — uploaded student list</DialogTitle>
          <DialogDescription>Changes update the shared list used by all teacher logins for this school.</DialogDescription></DialogHeader>
        {notice}
        {draft && <>
          <p className="text-sm">Uploaded by {draft.uploadedByName} · {date(draft.uploadedAt)}<br />Last modified by {draft.updatedByName} · {date(draft.updatedAt)}</p>
          <p className="text-sm">{draft.sourceFileName || 'Earlier upload (filename unavailable)'} · {draft.students.length} students</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void view(draft)}>Reload latest list</Button>
            {!editing && !replacement && <Button disabled={busy} onClick={() => setEditing(true)}>Modify records</Button>}
            <Button variant="destructive" disabled={busy} onClick={() => { setMessage(''); setDeleting(selected); }}>Delete uploaded list</Button>
          </div>
          {!editing && <label className="block text-sm font-medium">Replace with Excel / CSV (maximum 5 MB)
            <input className="block mt-2" aria-label="Replace uploaded Excel list" type="file" accept=".xlsx,.xls,.csv" disabled={busy}
              onChange={event => { void choose(event.target.files?.[0]); event.target.value = ''; }} /></label>}
          {replacement ? <div className="rounded-lg border p-3 space-y-3">
            <p className="font-medium">{replacement.file.name}: {replacement.preview.count} students will replace this school’s entire list.</p>
            <label className="block text-sm">School state<Input value={replacement.preview.state} disabled={busy} onChange={event => setReplacement({ ...replacement, preview: { ...replacement.preview, state: event.target.value } })} /></label>
            <p className="text-xs">Preview of the first 20 students:</p>
            {replacement.preview.students.map(row => <p className="text-sm" key={`${row.classNumber}:${row.section}:${row.rollNumber}`}>{row.rollNumber} — {row.studentName} · Class {row.classNumber} {row.section}</p>)}
            <Button disabled={busy || !replacement.preview.state.trim()} onClick={() => void save()}>{busy ? 'Saving…' : 'Replace student list'}</Button>
            <Button variant="outline" disabled={busy} onClick={() => setReplacement(null)}>Cancel replacement</Button>
          </div> : <>
            {editing && <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">School name in file<Input value={draft.schoolName} disabled={busy} onChange={event => setDraft({ ...draft, schoolName: event.target.value })} /></label>
              <label className="text-sm">School state<Input value={draft.state} disabled={busy} onChange={event => setDraft({ ...draft, state: event.target.value })} /></label>
            </div>}
            <Input aria-label="Search students in uploaded list" placeholder="Search student, roll number or class" value={studentSearch} onChange={event => { setStudentSearch(event.target.value); setStudentPage(0); }} />
            <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{fields.map(field => <th className="p-2 text-left" key={field.key}>{field.label}</th>)}{editing && <th>Remove</th>}</tr></thead>
              <tbody>{studentRows.slice(studentPage * 50, studentPage * 50 + 50).map(({ student, index }) => <tr className="border-t" key={index}>
                {fields.map(field => <td className="p-2" key={field.key}>{editing ? <Input aria-label={`${field.label}, row ${index + 1}`} value={student[field.key]} disabled={busy} onChange={event => changeStudent(index, field.key, event.target.value)} /> : student[field.key] || '—'}</td>)}
                {editing && <td><Button size="sm" variant="outline" disabled={busy} aria-label={`Remove row ${index + 1}`} onClick={() => { setDraft({ ...draft, students: draft.students.filter((_, i) => i !== index) }); setStudentPage(0); }}>Remove</Button></td>}
              </tr>)}</tbody></table></div>
            <div className="flex gap-3 items-center"><Button variant="outline" disabled={studentPage === 0} onClick={() => setStudentPage(studentPage - 1)}>Previous</Button>
              <span className="text-sm">Page {studentPage + 1} of {Math.max(1, Math.ceil(studentRows.length / 50))} · {studentRows.length} students</span>
              <Button variant="outline" disabled={(studentPage + 1) * 50 >= studentRows.length} onClick={() => setStudentPage(studentPage + 1)}>Next</Button></div>
            {editing && <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={busy || draft.students.length >= 10000} onClick={() => { setDraft({ ...draft, students: [...draft.students, { rollNumber: '', studentName: '', classNumber: '', section: '', programme: '' }] }); setStudentSearch(''); setStudentPage(Math.floor(draft.students.length / 50)); }}>Add student</Button>
              <Button disabled={busy || !draft.students.length || !draft.state.trim()} onClick={() => void save()}>{busy ? 'Saving…' : 'Save changes'}</Button>
              <Button variant="outline" disabled={busy} onClick={() => { setDraft(selected); setEditing(false); }}>Cancel changes</Button>
            </div>}
          </>}
        </>}
      </DialogContent>
    </Dialog>
    <Dialog open={!!deleting} onOpenChange={value => { if (!value && !busy) setDeleting(null); }}>
      <DialogContent><DialogHeader><DialogTitle>Delete uploaded list for {deleting?.linkedSchoolName}?</DialogTitle>
        <DialogDescription>This removes all {deleting?.count} uploaded students from every login for this school and removes imported names from OMR results. Exam marks and student login accounts remain.</DialogDescription></DialogHeader>
        {notice}<div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setDeleting(null)}>Cancel</Button>
          <Button variant="destructive" disabled={busy} onClick={() => void remove()}>{busy ? 'Deleting…' : 'Delete everywhere'}</Button></div>
      </DialogContent>
    </Dialog>
  </section>;
}
