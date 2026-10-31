import { useEffect, useState } from 'react';
import { teacherGetOmrRoster, teacherImportOmrRoster, type OmrRosterData } from '@/lib/omr-api';

export function TeacherOmrRosterUpload() {
  const [roster, setRoster] = useState<OmrRosterData | null>(null);
  const [preview, setPreview] = useState<OmrRosterData | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { void teacherGetOmrRoster().then(setRoster).catch(e => setMessage(e.message)); }, []);
  async function choose(next: File | undefined) {
    setPreview(null); setFile(null); setMessage('');
    if (!next) return;
    if (next.size > 5 * 1024 * 1024) { setMessage('Choose a file smaller than 5 MB.'); return; }
    setBusy(true);
    try { const data = await teacherImportOmrRoster(next, true, ''); setPreview(data); setState(data.state); setFile(next); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not read file'); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!file || !state.trim()) return;
    setBusy(true); setMessage('');
    try {
      const result = await teacherImportOmrRoster(file, false, state);
      setRoster(await teacherGetOmrRoster()); setPreview(null); setFile(null);
      setMessage(`Saved ${result.count} students. Updated names on ${result.updatedResults} OMR results.`);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save roster'); }
    finally { setBusy(false); }
  }
  return <section className="rounded-xl border p-4 mb-4 space-y-3" aria-label="OMR student list">
    <h2 className="font-semibold">Upload student names</h2>
    <p className="text-sm">Upload your school’s Excel or CSV list with roll numbers, student names and classes. Re-upload corrected rows to update names. Other students are kept.</p>
    {roster && <p className="text-sm">{roster.schoolName} · {roster.students.length} students · {roster.state || 'State not set'}</p>}
    <input aria-label="School student list Excel or CSV" type="file" accept=".xlsx,.xls,.csv" disabled={busy}
      onChange={e => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
    {busy && <p role="status">Reading or saving student list…</p>}
    {message && <p role="status" className="whitespace-pre-wrap text-sm">{message}</p>}
    {preview && <>
      <p className="font-medium">{preview.count} students found in {file?.name}</p>
      <p className="text-sm">School in file: {preview.schoolName}. Importing into: {preview.linkedSchoolName}.</p>
      <label className="block text-sm">School state
        <input aria-label="School state" value={state} onChange={e => setState(e.target.value)} disabled={busy}
          className="block border rounded p-2 w-full bg-transparent" placeholder="e.g. Telangana" />
      </label>
      <div className="overflow-auto max-h-64"><table className="w-full text-sm"><thead><tr>
        <th className="text-left p-2">Roll number</th><th className="text-left p-2">Student name</th><th className="text-left p-2">Class</th><th className="text-left p-2">Section</th>
      </tr></thead><tbody>{preview.students.map(s => <tr key={`${s.classNumber}:${s.section || ''}:${s.rollNumber}`}>
        <td className="p-2">{s.rollNumber}</td><td className="p-2">{s.studentName}</td><td className="p-2">{s.classNumber}</td><td className="p-2">{s.section || '—'}</td>
      </tr>)}</tbody></table></div>
      <p className="text-xs">Preview shows up to 20 students. All {preview.count} will be imported.</p>
      <button className="rounded bg-blue-700 text-white px-4 py-2 disabled:opacity-50" disabled={busy || !state.trim()} onClick={() => void save()}>Save student list</button>
      <button className="px-4 py-2" disabled={busy} onClick={() => { setPreview(null); setFile(null); }}>Cancel</button>
    </>}
  </section>;
}
