export type AbacusCategory = {
  name: string;
  levels: string[];
};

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
  eligible?: boolean;
  ineligibleReason?: string;
};

export type AbacusPortalCatalogLevel = {
  level_name: string;
  Dropdown_names?: string;
  rank: number;
};

export type AbacusPortalCatalogCategory = {
  category: string;
  levels: AbacusPortalCatalogLevel[];
};

export type AbacusPortalCatalog = {
  userRank: number;
  categories: AbacusPortalCatalogCategory[];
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
