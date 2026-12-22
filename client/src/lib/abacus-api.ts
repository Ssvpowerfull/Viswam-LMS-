import { ABACUS_API_BASE_URL } from '@/lib/api-config';
import { isAbacusPortalSession } from '@/lib/abacus-auth';
import { getUser } from '@/lib/auth-utils';
import { isLmsAbacusEmbed } from '@/lib/product-access';

export type AbacusCategory = {
  name: string;
  levels: string[];
};

const INVALID_CATALOG_LEVELS = new Set(['l1']);

/** Drop mistaken levels (category names reused as levels, legacy L1). */
export function sanitizeAbacusCatalog(categories: AbacusCategory[]): AbacusCategory[] {
  const categoryNames = new Set(
    categories.map((c) => c.name.trim().toLowerCase()).filter(Boolean),
  );
  return categories.map((c) => ({
    name: c.name,
    levels: (c.levels || []).filter((level) => {
      const norm = level.trim();
      if (!norm) return false;
      const lower = norm.toLowerCase();
      return !categoryNames.has(lower) && !INVALID_CATALOG_LEVELS.has(lower);
    }),
  }));
}

export type AbacusSchool = {
  id: string;
  name: string;
  schoolCode: string;
  contactPerson: string;
  phone: string;
  place: string;
  pin: string;
  schoolDetails: Record<string, string>;
  notes: string;
  category?: string;
  level?: string;
  lmsAdminId?: string;
  isActive: boolean;
  stats?: { teachers: number; students: number };
};

export type CreateAbacusSchoolInput = {
  name: string;
  schoolCode: string;
  category: string;
  level: string;
  username?: string;
  password: string;
};

export type CreateAbacusSchoolResult = AbacusSchool & {
  teacherLogin?: { username: string; email: string };
};

export type UpdateAbacusSchoolInput = {
  name?: string;
  category?: string;
  level?: string;
  contactPerson?: string;
  phone?: string;
  place?: string;
  pin?: string;
  notes?: string;
};

export type AbacusTeacher = {
  id: string;
  fullName: string;
  username?: string;
  email: string;
  phone: string;
  category: string;
  level: string;
  schoolId: string;
};

export type AbacusStudent = {
  id: string;
  fullName: string;
  username?: string;
  email: string;
  className: string;
  category: string;
  level: string;
  schoolId: string;
  teacherId?: string | null;
  teacherName?: string;
};

export type AbacusTeacherStudentCandidate = {
  id: string;
  fullName: string;
  username?: string;
  email: string;
  className: string;
  category: string;
  level: string;
  assigned: boolean;
  teacherId?: string | null;
  teacherName?: string;
  /** False when student level is above the teacher ceiling. */
  eligible?: boolean;
  ineligibleReason?: string;
};

function authHeaders(): HeadersInit {
  const token = localStorage.getItem('authToken');
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/** Empty base = same-origin `/api` (desktop exe proxy, Vercel production). */
function abacusApiUrl(apiPrefix: string, path: string): string {
  const base = ABACUS_API_BASE_URL.replace(/\/$/, '');
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const full = `${apiPrefix}${normalized}`;
  return base ? `${base}${full}` : full;
}

async function abacusPortalFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = localStorage.getItem('authToken');
  const lmsEmbed = isLmsAbacusEmbed(getUser());
  if (!token || (!isAbacusPortalSession() && !lmsEmbed)) {
    throw new Error('Abacus portal session required');
  }
  const res = await fetch(abacusApiUrl('/api', path), {
    ...init,
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(json.message || `Abacus API error (${res.status})`);
  }
  return json as T;
}

export type AbacusTeacherDashboard = {
  teacher: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    category: string;
    level: string;
    userRank?: number;
    accessSummary?: string;
  };
  school: { id: string; name: string; schoolCode: string; place: string } | null;
  students: Array<{
    id: string;
    fullName: string;
    email: string;
    className: string;
    category: string;
    level: string;
  }>;
  stats: { students: number };
};

export type AbacusStudentDashboard = {
  student: {
    id: string;
    fullName: string;
    email: string;
    className: string;
    category: string;
    level: string;
    userRank?: number;
    accessSummary?: string;
  };
  school: { id: string; name: string; schoolCode: string; place: string } | null;
};

export type AbacusPracticeResult = {
  id: string;
  username?: string;
  studentId?: string;
  studentName?: string;
  mode: string;
  category: string;
  level_name: string;
  level_rank: number;
  score: number;
  total: number;
  time_taken: number | null;
  created_at: string;
  question_set_id?: string | null;
};

export type AbacusQuestionItem = {
  index: number;
  type: string;
  numbers: Array<number | string>;
  ops: string[];
  total: number;
};

export type AbacusQuestionSet = {
  id: string;
  category: string;
  levelName: string;
  levelRank: number;
  mode: string;
  questions: AbacusQuestionItem[];
  createdAt: string;
  resultId?: string | null;
};

export type AbacusPortalProfile = {
  user: {
    id: string;
    fullName: string;
    email: string;
    role: string;
    category: string;
    level: string;
    className?: string;
    phone?: string;
    userRank?: number;
    accessSummary?: string;
    isSchoolLogin?: boolean;
  };
  school: { id: string; name: string; schoolCode: string; place?: string } | null;
  student: {
    id: string;
    username: string;
    name: string;
    email: string;
    category: string;
    level: string;
    rank: number;
    accessSummary?: string;
    role: string;
  };
  students?: Array<{
    id: string;
    fullName: string;
    email: string;
    username?: string;
    className: string;
    category: string;
    level: string;
    teacherId?: string | null;
    assigned?: boolean;
    practice?: {
      totalAttempts: number;
      assessments: number;
      avgScore: number;
      latestScore: number | null;
      latestTotal: number | null;
      latestMode: string | null;
      latestAt: string | null;
      results?: AbacusPracticeResult[];
    };
  }>;
  teachers?: Array<{
    id: string;
    fullName: string;
    email: string;
    username?: string;
    category: string;
    level: string;
  }>;
  stats?: { students: number; teachers?: number; assignedStudents?: number };
};

export type AbacusPortalCatalogLevel = {
  level_name: string;
  level_rank: number;
  Dropdown_names?: string;
};

export type AbacusPortalCatalogCategory = {
  category: string;
  levels: AbacusPortalCatalogLevel[];
};

export type AbacusPortalCatalog = {
  categories: AbacusPortalCatalogCategory[];
};

export async function fetchAbacusPortalMe(): Promise<AbacusPortalProfile> {
  const json = await abacusPortalFetch<{ data: AbacusPortalProfile }>('/portal/me');
  return json.data;
}

export async function fetchAbacusPortalCatalog(): Promise<AbacusPortalCatalog> {
  const json = await abacusPortalFetch<{ data: AbacusPortalCatalog }>('/portal/catalog');
  return json.data;
}

export async function fetchAbacusPracticeResults(options?: {
  roster?: boolean;
  studentId?: string;
}): Promise<AbacusPracticeResult[]> {
  const params = new URLSearchParams();
  if (options?.roster) params.set('roster', '1');
  if (options?.studentId) params.set('studentId', options.studentId);
  const qs = params.toString();
  const json = await abacusPortalFetch<{ data: AbacusPracticeResult[] }>(
    `/portal/results${qs ? `?${qs}` : ''}`,
  );
  return json.data || [];
}

export async function saveAbacusPracticeResult(body: {
  mode: string;
  category: string;
  level_name: string;
  level_rank: number;
  score: number;
  total: number;
  time_taken?: number | null;
  question_set_id?: string;
}): Promise<{ id: string }> {
  const json = await abacusPortalFetch<{ data: { id: string } }>('/portal/results', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return json.data;
}

export async function fetchAbacusTeacherDashboard(): Promise<AbacusTeacherDashboard> {
  const json = await abacusPortalFetch<{ data: AbacusTeacherDashboard }>('/portal/teacher/dashboard');
  return json.data;
}

export async function fetchAbacusStudentDashboard(): Promise<AbacusStudentDashboard> {
  const json = await abacusPortalFetch<{ data: AbacusStudentDashboard }>('/portal/student/dashboard');
  return json.data;
}

export async function generateAbacusQuestionSet(body: {
  category: string;
  level: string;
  mode?: string;
  count?: number;
}): Promise<AbacusQuestionSet> {
  const json = await abacusPortalFetch<{ data: AbacusQuestionSet }>('/portal/questions/generate', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return json.data;
}

export async function fetchAbacusQuestionSet(id: string): Promise<AbacusQuestionSet> {
  const json = await abacusPortalFetch<{ data: AbacusQuestionSet }>(`/portal/questions/${id}`);
  return json.data;
}

async function abacusFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(abacusApiUrl('/api/abacus', path), {
    ...init,
    headers: {
      ...authHeaders(),
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...init?.headers,
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(json.message || `Abacus API error (${res.status})`);
  }
  return json as T;
}

const ABACUS_STUDENT_LOGIN = /abs\d{5}$/i;
const ABACUS_TEACHER_LOGIN = /abstech\d{3}$/i;

/** Bare Abacus username (strips legacy @abacus.com). */
export function normalizeAbacusLoginId(login: string): string {
  const t = String(login || '').trim().toLowerCase();
  if (!t) return '';
  const at = t.indexOf('@');
  if (at < 0) return t;
  const local = t.slice(0, at);
  const domain = t.slice(at + 1);
  if (domain === 'abacus.com') return local;
  return t;
}

/** Empty or bare login id (4–40 letters/numbers); accepts legacy user@abacus.com. */
export function isValidOptionalAbacusLogin(raw: string): boolean {
  const id = normalizeAbacusLoginId(raw);
  return id.length === 0 || /^[a-z0-9]{4,40}$/.test(id);
}

/** True for generated Abacus usernames (no school email addresses). */
export function isAbacusLogin(login: string): boolean {
  const raw = String(login || '').trim();
  if (!raw) return false;
  if (raw.includes('@') && !/@abacus\.com$/i.test(raw)) return false;
  const bare = normalizeAbacusLoginId(raw).replace(/[^a-z0-9]/gi, '');
  return ABACUS_STUDENT_LOGIN.test(bare) || ABACUS_TEACHER_LOGIN.test(bare);
}

/** Generated Abacus usernames or legacy @abacus.com — try Abacus API before LMS. */
export function shouldPreferAbacusLogin(login: string): boolean {
  const raw = String(login || '').trim();
  if (/@abacus\.com$/i.test(raw)) return true;
  return isAbacusLogin(login);
}

/** After LMS rejects login, try Abacus for bare usernames (incl. legacy @abacus.com). */
export function shouldTryAbacusAfterLmsFailure(login: string): boolean {
  const raw = String(login || '').trim();
  if (!raw) return false;
  if (raw.includes('@') && !/@abacus\.com$/i.test(raw)) return false;
  return true;
}

/** Login via standalone Abacus backend. */
export async function abacusLogin(loginId: string, password: string) {
  const id = normalizeAbacusLoginId(loginId);
  const pwd = String(password || '').trim();
  if (!id || !pwd) {
    throw new Error('Username and password are required');
  }
  const res = await fetch(abacusApiUrl('/api', '/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ username: id, email: id, password: pwd }),
  });
  const data = await res.json().catch(() => ({} as { message?: string }));
  if (!res.ok) {
    const msg = data.message || 'Login failed';
    if (msg === 'Email and password are required' || msg === 'User not found') {
      throw new Error(
        'Login failed. Check your username and password, or contact your administrator.',
      );
    }
    if (msg === 'Invalid credentials') {
      throw new Error(
        'Invalid username or password. Use the exact Abacus username from Abacus Management and the password set when the account was created.',
      );
    }
    throw new Error(msg);
  }
  return data as { success: boolean; token: string; user: Record<string, unknown> };
}

export function isAbacusEmail(email: string): boolean {
  return isAbacusLogin(email);
}

export async function fetchAbacusCatalog(): Promise<AbacusCategory[]> {
  const json = await abacusFetch<{ data: AbacusCategory[] }>('/catalog');
  return sanitizeAbacusCatalog(json.data || []);
}

export async function addAbacusCategory(name: string): Promise<AbacusCategory[]> {
  const json = await abacusFetch<{ data: AbacusCategory[] }>('/catalog/categories', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return sanitizeAbacusCatalog(json.data || []);
}

export async function addAbacusLevel(category: string, level: string): Promise<AbacusCategory[]> {
  const json = await abacusFetch<{ data: AbacusCategory[] }>('/catalog/levels', {
    method: 'POST',
    body: JSON.stringify({ category, level }),
  });
  return sanitizeAbacusCatalog(json.data || []);
}

export async function fetchAbacusSchools(): Promise<AbacusSchool[]> {
  const json = await abacusFetch<{ data: AbacusSchool[] }>('/schools');
  return json.data || [];
}

export async function fetchAbacusSchool(id: string): Promise<AbacusSchool> {
  const json = await abacusFetch<{ data: AbacusSchool }>(`/schools/${id}`);
  return json.data;
}

export async function fetchAbacusSchoolByLmsAdmin(lmsAdminId: string): Promise<AbacusSchool | null> {
  const json = await abacusFetch<{ data: AbacusSchool | null }>(
    `/schools/by-lms-admin/${encodeURIComponent(lmsAdminId)}`,
  );
  return json.data ?? null;
}

export async function upsertAbacusSchoolForLmsAdmin(
  lmsAdminId: string,
  body: { category: string; level: string },
): Promise<AbacusSchool> {
  const json = await abacusFetch<{ data: AbacusSchool }>(
    `/schools/by-lms-admin/${encodeURIComponent(lmsAdminId)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
  return json.data;
}

export async function fetchPreviewSchoolLoginUsername(
  name: string,
  schoolCode: string,
  role: 'teacher' | 'student' = 'teacher',
): Promise<string> {
  const params = new URLSearchParams({
    name: name.trim(),
    schoolCode: schoolCode.trim().toUpperCase(),
    role,
  });
  const json = await abacusFetch<{ data?: { username?: string } }>(
    `/preview-login-username?${params.toString()}`,
  );
  const username = String(json.data?.username || '').trim();
  if (!username) throw new Error('Username preview unavailable');
  return username;
}

export async function createAbacusSchool(body: CreateAbacusSchoolInput): Promise<CreateAbacusSchoolResult> {
  const payload = { ...body };
  if (!payload.username?.trim()) delete payload.username;
  const json = await abacusFetch<{ data: CreateAbacusSchoolResult }>('/schools', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return json.data;
}

export async function updateAbacusSchool(
  id: string,
  body: UpdateAbacusSchoolInput,
): Promise<AbacusSchool> {
  const json = await abacusFetch<{ data: AbacusSchool }>(`/schools/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  return json.data;
}

export async function deleteAbacusSchool(id: string): Promise<void> {
  await abacusFetch(`/schools/${id}`, { method: 'DELETE' });
}

export async function fetchAbacusTeachers(schoolId: string): Promise<AbacusTeacher[]> {
  const json = await abacusFetch<{ data: AbacusTeacher[] }>(`/schools/${schoolId}/teachers`);
  return json.data || [];
}

export async function createAbacusTeacher(
  schoolId: string,
  body: Record<string, string>,
): Promise<AbacusTeacher> {
  const json = await abacusFetch<{ data: AbacusTeacher }>(`/schools/${schoolId}/teachers`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return json.data;
}

export async function updateAbacusTeacher(
  id: string,
  body: Record<string, string>,
): Promise<AbacusTeacher> {
  const json = await abacusFetch<{ data: AbacusTeacher }>(`/teachers/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  return json.data;
}

export async function uploadAbacusTeachersCsv(
  schoolId: string,
  file: File,
): Promise<{ created: number; errors: string[] }> {
  const form = new FormData();
  form.append('file', file);
  const json = await abacusFetch<{ data: { created: number; errors: string[] } }>(
    `/schools/${schoolId}/teachers/csv`,
    { method: 'POST', body: form },
  );
  return json.data;
}

export async function deleteAbacusTeacher(id: string): Promise<void> {
  await abacusFetch(`/teachers/${id}`, { method: 'DELETE' });
}

export async function fetchAbacusTeacherStudents(
  teacherId: string,
): Promise<AbacusTeacherStudentCandidate[]> {
  const json = await abacusFetch<{ data: AbacusTeacherStudentCandidate[] }>(
    `/teachers/${teacherId}/students`,
  );
  return json.data || [];
}

export async function assignAbacusStudentsToTeacher(
  teacherId: string,
  studentIds: string[],
): Promise<AbacusStudent[]> {
  const json = await abacusFetch<{ data: AbacusStudent[] }>(`/teachers/${teacherId}/students`, {
    method: 'PUT',
    body: JSON.stringify({ studentIds }),
  });
  return json.data || [];
}

export async function fetchAbacusStudents(schoolId: string): Promise<AbacusStudent[]> {
  const json = await abacusFetch<{ data: AbacusStudent[] }>(`/schools/${schoolId}/students`);
  return json.data || [];
}

export async function createAbacusStudent(
  schoolId: string,
  body: Record<string, string>,
): Promise<AbacusStudent> {
  const json = await abacusFetch<{ data: AbacusStudent }>(`/schools/${schoolId}/students`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return json.data;
}

export async function updateAbacusStudent(
  id: string,
  body: Record<string, string>,
): Promise<AbacusStudent> {
  const json = await abacusFetch<{ data: AbacusStudent }>(`/students/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  return json.data;
}

export async function uploadAbacusStudentsCsv(
  schoolId: string,
  file: File,
): Promise<{ created: number; errors: string[] }> {
  const form = new FormData();
  form.append('file', file);
  const json = await abacusFetch<{ data: { created: number; errors: string[] } }>(
    `/schools/${schoolId}/students/csv`,
    { method: 'POST', body: form },
  );
  return json.data;
}

export async function deleteAbacusStudent(id: string): Promise<void> {
  await abacusFetch(`/students/${id}`, { method: 'DELETE' });
}

export function abacusDisplayUsername(person: { username?: string; email?: string }): string {
  if (person.username) return person.username;
  return normalizeAbacusLoginId(String(person.email || '')) || String(person.email || '').trim();
}

/** Match LMS teacher login to an Abacus teacher roster row. */
export function matchAbacusTeacherByLmsLogin(
  abacusTeachers: AbacusTeacher[],
  lmsTeacher: { username?: string; email?: string },
): AbacusTeacher | null {
  const keys = new Set(
    [lmsTeacher.username, lmsTeacher.email]
      .map((v) => normalizeAbacusLoginId(String(v || '')))
      .filter(Boolean),
  );
  if (!keys.size) return null;
  return (
    abacusTeachers.find((t) => {
      const u = normalizeAbacusLoginId(String(t.username || ''));
      const e = normalizeAbacusLoginId(String(t.email || ''));
      return (u && keys.has(u)) || (e && keys.has(e));
    }) || null
  );
}

/** First 4 letters of school name (uppercase). */
export function getSchoolLetterPrefix(school?: {
  name?: string;
  schoolCode?: string;
} | null): string {
  const name = String(school?.name || '').trim();
  const code = String(school?.schoolCode || '').trim();
  const fromName = name.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (fromName.length >= 4) return fromName.slice(0, 4);
  const fromCode = code.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (fromCode.length >= 4) return fromCode.slice(0, 4);
  return `${fromName}${fromCode}`.slice(0, 4).padEnd(4, 'X');
}

export function getStudentUsernameBase(school?: {
  name?: string;
  schoolCode?: string;
} | null): string {
  return `${getSchoolLetterPrefix(school)}ABS`;
}

export function getTeacherUsernameBase(school?: {
  name?: string;
  schoolCode?: string;
} | null): string {
  return `${getSchoolLetterPrefix(school)}ABStech`;
}

/** Local preview — {SCHOOL4}ABS + digits, or {SCHOOL4}ABStech + digits for teachers. */
export function previewNextAbacusUsernameLocal(
  role: 'student' | 'teacher',
  people: Array<{ username?: string; email?: string }> = [],
  school?: { name?: string; schoolCode?: string } | null,
): string {
  if (role === 'teacher') {
    const base = getTeacherUsernameBase(school);
    const re = new RegExp(`^${base}(\\d{3})$`, 'i');
    let max = 0;
    for (const p of people) {
      const u = abacusDisplayUsername(p);
      const m = u.match(re);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    }
    return `${base}${String(max + 1).padStart(3, '0')}`;
  }
  const base = getStudentUsernameBase(school);
  const re = new RegExp(`^${base}(\\d{5})$`, 'i');
  let max = 0;
  for (const p of people) {
    const u = abacusDisplayUsername(p);
    const m = u.match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${base}${String(max + 1).padStart(5, '0')}`;
}

export async function fetchNextAbacusUsername(
  schoolId: string,
  role: 'student' | 'teacher',
): Promise<string> {
  const json = await abacusFetch<{ data?: { username?: string } }>(
    `/schools/${schoolId}/next-username?role=${role}`,
  );
  const username = String(json.data?.username || '').trim();
  if (!username) throw new Error('Username preview unavailable');
  return username;
}

export const ABACUS_CSV_TEACHER_HEADERS = 'name,password,phone,category,level';
export const ABACUS_CSV_STUDENT_HEADERS = 'name,password,class,category,level';
