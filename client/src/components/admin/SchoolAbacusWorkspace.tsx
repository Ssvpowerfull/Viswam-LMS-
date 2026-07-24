import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ArrowLeft, Calculator, Loader2, Pencil, Plus, Trash2, Upload, Users } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { SA_BTN_PRIMARY, SA_BTN_OUTLINE, SA_INPUT } from '@/components/super-admin/premium';
import {
  type AbacusCategory,
  type AbacusSchool,
  type AbacusStudent,
  type AbacusTeacher,
  abacusDisplayUsername,
  createAbacusStudent,
  createAbacusTeacher,
  deleteAbacusStudent,
  deleteAbacusTeacher,
  fetchAbacusCatalog,
  fetchAbacusSchoolByLmsAdmin,
  fetchAbacusStudents,
  fetchAbacusTeachers,
  fetchNextAbacusUsername,
  isValidOptionalAbacusLogin,
  normalizeAbacusLoginId,
  previewNextAbacusUsernameLocal,
  updateAbacusSchool,
  upsertAbacusSchoolForLmsAdmin,
  updateAbacusStudent,
  updateAbacusTeacher,
  uploadAbacusStudentsCsv,
  uploadAbacusTeachersCsv,
} from '@/lib/abacus-api';
import { AbacusCategoryLevelFields } from '@/components/admin/AbacusCategoryLevelFields';
import { AbacusAssignStudentsDialog } from '@/components/admin/AbacusAssignStudentsDialog';

const FIELD = `${SA_INPUT} border-slate-300 bg-white`;

type LmsSchoolRef = {
  id: string;
  schoolName?: string;
  schoolCode?: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lmsAdmin: LmsSchoolRef | null;
};

function CategoryLevelPick({
  catalog,
  category,
  level,
  onCategoryChange,
  onLevelChange,
}: {
  catalog: AbacusCategory[];
  category: string;
  level: string;
  onCategoryChange: (v: string) => void;
  onLevelChange: (v: string) => void;
}) {
  return (
    <AbacusCategoryLevelFields
      catalog={catalog}
      category={category}
      level={level}
      onCategoryChange={onCategoryChange}
      onLevelChange={onLevelChange}
      fieldClass={FIELD}
      levelLabel="Level (ceiling)"
    />
  );
}

export function SchoolAbacusWorkspace({ open, onOpenChange, lmsAdmin }: Props) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [catalog, setCatalog] = useState<AbacusCategory[]>([]);
  const [school, setSchool] = useState<AbacusSchool | null>(null);
  const [teachers, setTeachers] = useState<AbacusTeacher[]>([]);
  const [students, setStudents] = useState<AbacusStudent[]>([]);
  const [tab, setTab] = useState('teachers');
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState('');

  const [personOpen, setPersonOpen] = useState(false);
  const [personKind, setPersonKind] = useState<'teacher' | 'student'>('teacher');
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null);
  const [personForm, setPersonForm] = useState({
    fullName: '',
    username: '',
    password: '',
    className: '',
    category: '',
    level: '',
    suggestedUsername: '',
  });

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignTeacher, setAssignTeacher] = useState<AbacusTeacher | null>(null);

  const loadSchool = useCallback(async () => {
    if (!lmsAdmin?.id) return;
    setLoading(true);
    try {
      const [cat, linked] = await Promise.all([
        fetchAbacusCatalog(),
        fetchAbacusSchoolByLmsAdmin(lmsAdmin.id),
      ]);
      setCatalog(cat);
      setSchool(linked);
      setCategory(linked?.category || '');
      setLevel(linked?.level || '');
      if (linked?.id) {
        const [t, s] = await Promise.all([
          fetchAbacusTeachers(linked.id),
          fetchAbacusStudents(linked.id),
        ]);
        setTeachers(t);
        setStudents(s);
      } else {
        setTeachers([]);
        setStudents([]);
      }
    } catch (e: unknown) {
      toast({
        title: 'Failed to load Abacus',
        description: e instanceof Error ? e.message : 'Error',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [lmsAdmin?.id, toast]);

  useEffect(() => {
    if (open && lmsAdmin?.id) void loadSchool();
  }, [open, lmsAdmin?.id, loadSchool]);

  const saveSchoolProfile = async () => {
    if (!lmsAdmin?.id || !category || !level) {
      toast({ title: 'Category and level required', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const saved = school
        ? await updateAbacusSchool(school.id, { category, level })
        : await upsertAbacusSchoolForLmsAdmin(lmsAdmin.id, { category, level });
      setSchool(saved);
      toast({
        title: school ? 'Abacus settings saved' : 'Abacus profile created',
        description: `${saved.category} · ${saved.level}`,
      });
      await loadSchool();
    } catch (e: unknown) {
      toast({
        title: 'Save failed',
        description: e instanceof Error ? e.message : 'Error',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const openAddPerson = async (kind: 'teacher' | 'student') => {
    if (!school) return;
    setPersonKind(kind);
    setEditingPersonId(null);
    const people = kind === 'teacher' ? teachers : students;
    const suggested = previewNextAbacusUsernameLocal(kind, people, school);
    try {
      const fromApi = await fetchNextAbacusUsername(school.id, kind);
      setPersonForm({
        fullName: '',
        username: fromApi || suggested,
        password: '',
        className: '',
        category: school.category || category,
        level: school.level || level,
        suggestedUsername: fromApi || suggested,
      });
    } catch {
      setPersonForm({
        fullName: '',
        username: suggested,
        password: '',
        className: '',
        category: school.category || category,
        level: school.level || level,
        suggestedUsername: suggested,
      });
    }
    setPersonOpen(true);
  };

  const openEditPerson = (kind: 'teacher' | 'student', row: AbacusTeacher | AbacusStudent) => {
    setPersonKind(kind);
    setEditingPersonId(row.id);
    setPersonForm({
      fullName: row.fullName,
      username: abacusDisplayUsername(row),
      password: '',
      className: 'className' in row ? row.className || '' : '',
      category: row.category,
      level: row.level,
      suggestedUsername: abacusDisplayUsername(row),
    });
    setPersonOpen(true);
  };

  const savePerson = async () => {
    if (!school) return;
    const loginRaw = personForm.username.trim();
    if (!personForm.fullName.trim()) {
      toast({ title: 'Name is required', variant: 'destructive' });
      return;
    }
    if (!editingPersonId && (!loginRaw || !isValidOptionalAbacusLogin(loginRaw))) {
      toast({ title: 'Valid username required', variant: 'destructive' });
      return;
    }
    if (!editingPersonId && personForm.password.trim().length < 6) {
      toast({ title: 'Password min 6 characters', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const body: Record<string, string> = {
        fullName: personForm.fullName.trim(),
        category: personForm.category,
        level: personForm.level,
      };
      if (personForm.password.trim()) body.password = personForm.password.trim();
      if (loginRaw) body.username = normalizeAbacusLoginId(loginRaw);

      if (personKind === 'teacher') {
        if (editingPersonId) await updateAbacusTeacher(editingPersonId, body);
        else await createAbacusTeacher(school.id, body);
      } else {
        body.className = personForm.className.trim();
        if (editingPersonId) await updateAbacusStudent(editingPersonId, body);
        else await createAbacusStudent(school.id, body);
      }
      setPersonOpen(false);
      toast({ title: editingPersonId ? 'Updated' : 'Added' });
      await loadSchool();
    } catch (e: unknown) {
      toast({
        title: 'Save failed',
        description: e instanceof Error ? e.message : 'Error',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const removePerson = async (kind: 'teacher' | 'student', id: string) => {
    if (!window.confirm(`Remove this ${kind}?`)) return;
    try {
      if (kind === 'teacher') await deleteAbacusTeacher(id);
      else await deleteAbacusStudent(id);
      toast({ title: 'Removed' });
      await loadSchool();
    } catch (e: unknown) {
      toast({
        title: 'Delete failed',
        description: e instanceof Error ? e.message : 'Error',
        variant: 'destructive',
      });
    }
  };

  const onCsv = async (kind: 'teacher' | 'student', file: File) => {
    if (!school) return;
    try {
      const result =
        kind === 'teacher'
          ? await uploadAbacusTeachersCsv(school.id, file)
          : await uploadAbacusStudentsCsv(school.id, file);
      toast({
        title: 'CSV imported',
        description: `${result.created} created${result.errors?.length ? `, ${result.errors.length} errors` : ''}`,
      });
      await loadSchool();
    } catch (e: unknown) {
      toast({
        title: 'Upload failed',
        description: e instanceof Error ? e.message : 'Error',
        variant: 'destructive',
      });
    }
  };

  const openAssignStudents = (teacher: AbacusTeacher) => {
    setAssignTeacher(teacher);
    setAssignOpen(true);
  };

  if (!lmsAdmin) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] w-[min(96vw,56rem)] max-w-[min(96vw,56rem)] flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-slate-200 px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Calculator className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-left">Abacus — {lmsAdmin.schoolName || 'School'}</DialogTitle>
              <DialogDescription className="text-left">
                Abacus roster and level ceiling for this LMS school
                {lmsAdmin.schoolCode ? ` · ${lmsAdmin.schoolCode}` : ''}. LMS teachers/students can
                also sign in with their normal usernames when ABACUS is assigned.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              Loading Abacus profile…
            </div>
          ) : (
            <div className="space-y-6">
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4">
                <p className="text-sm font-semibold text-slate-900">School Abacus level</p>
                <p className="mt-1 text-xs text-slate-600">
                  Highest category and level for this school. Practice access includes all lower levels.
                </p>
                <div className="mt-4">
                  <CategoryLevelPick
                    catalog={catalog}
                    category={category}
                    level={level}
                    onCategoryChange={setCategory}
                    onLevelChange={setLevel}
                  />
                </div>
                <Button
                  type="button"
                  className={`${SA_BTN_PRIMARY} mt-4`}
                  disabled={saving || !category || !level}
                  onClick={() => void saveSchoolProfile()}
                >
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {school ? 'Save Abacus settings' : 'Create Abacus profile'}
                </Button>
              </div>

              {school ? (
                <Tabs value={tab} onValueChange={setTab}>
                  <TabsList>
                    <TabsTrigger value="teachers">Teachers ({teachers.length})</TabsTrigger>
                    <TabsTrigger value="students">Students ({students.length})</TabsTrigger>
                  </TabsList>
                  <TabsContent value="teachers" className="mt-4 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" className={SA_BTN_PRIMARY} onClick={() => void openAddPerson('teacher')}>
                        <Plus className="mr-1 h-4 w-4" />
                        Add teacher
                      </Button>
                      <label className="inline-flex">
                        <input
                          type="file"
                          accept=".csv"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void onCsv('teacher', f);
                            e.target.value = '';
                          }}
                        />
                        <Button type="button" size="sm" variant="outline" className={SA_BTN_OUTLINE} asChild>
                          <span>
                            <Upload className="mr-1 h-4 w-4" />
                            Upload CSV
                          </span>
                        </Button>
                      </label>
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="min-w-full text-sm">
                        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Name</th>
                            <th className="px-3 py-2">Login</th>
                            <th className="px-3 py-2">Level</th>
                            <th className="px-3 py-2" />
                          </tr>
                        </thead>
                        <tbody>
                          {teachers.map((t) => (
                            <tr key={t.id} className="border-t border-slate-100">
                              <td className="px-3 py-2">{t.fullName}</td>
                              <td className="px-3 py-2 font-mono text-xs">{abacusDisplayUsername(t)}</td>
                              <td className="px-3 py-2">
                                <Badge variant="outline">
                                  {t.category} · {t.level}
                                </Badge>
                              </td>
                              <td className="px-3 py-2 text-right">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="mr-1 h-8 border-emerald-200 text-xs text-emerald-800 hover:bg-emerald-50"
                                  title="Assign students"
                                  onClick={() => openAssignStudents(t)}
                                >
                                  <Users className="mr-1 h-3.5 w-3.5" />
                                  Students
                                </Button>
                                <Button type="button" size="icon" variant="ghost" onClick={() => openEditPerson('teacher', t)}>
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button type="button" size="icon" variant="ghost" onClick={() => void removePerson('teacher', t.id)}>
                                  <Trash2 className="h-4 w-4 text-red-600" />
                                </Button>
                              </td>
                            </tr>
                          ))}
                          {!teachers.length ? (
                            <tr>
                              <td colSpan={4} className="px-3 py-8 text-center text-slate-500">
                                No Abacus teachers yet.
                              </td>
                            </tr>
                          ) : null}
                        </tbody>
                      </table>
                    </div>
                  </TabsContent>
                  <TabsContent value="students" className="mt-4 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" className={SA_BTN_PRIMARY} onClick={() => void openAddPerson('student')}>
                        <Plus className="mr-1 h-4 w-4" />
                        Add student
                      </Button>
                      <label className="inline-flex">
                        <input
                          type="file"
                          accept=".csv"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void onCsv('student', f);
                            e.target.value = '';
                          }}
                        />
                        <Button type="button" size="sm" variant="outline" className={SA_BTN_OUTLINE} asChild>
                          <span>
                            <Upload className="mr-1 h-4 w-4" />
                            Upload CSV
                          </span>
                        </Button>
                      </label>
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="min-w-full text-sm">
                        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                          <tr>
                            <th className="px-3 py-2">Name</th>
                            <th className="px-3 py-2">Login</th>
                            <th className="px-3 py-2">Class</th>
                            <th className="px-3 py-2">Level</th>
                            <th className="px-3 py-2">Teacher</th>
                            <th className="px-3 py-2" />
                          </tr>
                        </thead>
                        <tbody>
                          {students.map((s) => (
                            <tr key={s.id} className="border-t border-slate-100">
                              <td className="px-3 py-2">{s.fullName}</td>
                              <td className="px-3 py-2 font-mono text-xs">{abacusDisplayUsername(s)}</td>
                              <td className="px-3 py-2">{s.className || '—'}</td>
                              <td className="px-3 py-2">
                                <Badge variant="outline">
                                  {s.category} · {s.level}
                                </Badge>
                              </td>
                              <td className="px-3 py-2 text-slate-600">
                                {s.teacherName || (s.teacherId ? 'Assigned' : '—')}
                              </td>
                              <td className="px-3 py-2 text-right">
                                <Button type="button" size="icon" variant="ghost" onClick={() => openEditPerson('student', s)}>
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button type="button" size="icon" variant="ghost" onClick={() => void removePerson('student', s.id)}>
                                  <Trash2 className="h-4 w-4 text-red-600" />
                                </Button>
                              </td>
                            </tr>
                          ))}
                          {!students.length ? (
                            <tr>
                              <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                                No Abacus students yet.
                              </td>
                            </tr>
                          ) : null}
                        </tbody>
                      </table>
                    </div>
                  </TabsContent>
                </Tabs>
              ) : (
                <p className="text-sm text-slate-600">
                  Set category and level above, then click <strong>Create Abacus profile</strong> to
                  manage teachers and students.
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="border-t border-slate-200 px-6 py-3">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <ArrowLeft className="mr-1 h-4 w-4" />
            Close
          </Button>
        </DialogFooter>

        <Dialog open={personOpen} onOpenChange={setPersonOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingPersonId ? 'Edit' : 'Add'} Abacus {personKind}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-2">
                <Label>Name</Label>
                <Input
                  className={FIELD}
                  value={personForm.fullName}
                  onChange={(e) => setPersonForm((f) => ({ ...f, fullName: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Username (login)</Label>
                <Input
                  className={`${FIELD} font-mono`}
                  value={personForm.username}
                  onChange={(e) => setPersonForm((f) => ({ ...f, username: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label>Password{editingPersonId ? ' (leave blank to keep)' : ''}</Label>
                <Input
                  className={FIELD}
                  type="password"
                  value={personForm.password}
                  onChange={(e) => setPersonForm((f) => ({ ...f, password: e.target.value }))}
                />
              </div>
              {personKind === 'student' ? (
                <div className="space-y-2">
                  <Label>Class label</Label>
                  <Input
                    className={FIELD}
                    value={personForm.className}
                    onChange={(e) => setPersonForm((f) => ({ ...f, className: e.target.value }))}
                  />
                </div>
              ) : null}
              <CategoryLevelPick
                catalog={catalog}
                category={personForm.category}
                level={personForm.level}
                onCategoryChange={(v) => setPersonForm((f) => ({ ...f, category: v, level: '' }))}
                onLevelChange={(v) => setPersonForm((f) => ({ ...f, level: v }))}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setPersonOpen(false)}>
                Cancel
              </Button>
              <Button className={SA_BTN_PRIMARY} disabled={saving} onClick={() => void savePerson()}>
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AbacusAssignStudentsDialog
          open={assignOpen}
          onOpenChange={(next) => {
            setAssignOpen(next);
            if (!next) setAssignTeacher(null);
          }}
          abacusTeacherId={assignTeacher?.id || null}
          teacherName={assignTeacher?.fullName}
          teacherCeilingLabel={
            assignTeacher ? `${assignTeacher.category} · ${assignTeacher.level}` : undefined
          }
          onSaved={() => void loadSchool()}
        />
      </DialogContent>
    </Dialog>
  );
}
