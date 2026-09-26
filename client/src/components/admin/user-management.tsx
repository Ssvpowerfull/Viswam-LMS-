import { useState, useEffect, useRef, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { API_BASE_URL } from '@/lib/api-config';
import { schoolAdminApiUrl } from '@/lib/school-admin-api';
import { downloadStudentCsvTemplate, uploadStudentsCsv } from '@/lib/student-csv';
import {
  bulkStudentAction,
  downloadGeneratedStudentsCsv,
  generateStudentLogins,
  type GenerationMode,
} from '@/lib/student-generate';
import { fetchAdminProductWorkspace, fetchClassCapacity, productLabel, classLicensedInAssignment } from '@/lib/products';
import type { Product, SchoolProductAssignment } from '@/lib/products';
import { TeacherProductAssignmentEditor, teacherRowsFromApi, teacherAssignmentsToApi, type TeacherProductRow, type TeacherProductApi } from './TeacherProductAssignmentEditor';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  AdminPageShell,
  AdminStatGrid,
  AdminPanel,
  adminPremiumAccentBtn,
  adminPremiumOutlineBtn,
} from '@/components/admin/admin-ui';
import {
  SWS_FIELD,
  SWS_STUDENT_CARD,
  SWS_AVATAR,
  SWS_DIALOG,
  SWS_DIALOG_FORM,
  SWS_SEGMENT_ACTIVE,
  SWS_SEGMENT_IDLE,
} from '@/components/admin/school-workspace-styles';
import { SuperAdminEmptyState } from '@/components/super-admin/premium';
import {
  AbacusCategoryLevelFields,
  schoolProductCodesIncludeAbacus,
  isAbacusProductRef,
} from '@/components/admin/AbacusCategoryLevelFields';
import { AbacusAccessPanel } from '@/components/admin/AbacusAccessPanel';
import {
  fetchAbacusCatalog,
  fetchAbacusSchoolByLmsAdmin,
  fetchAbacusStudents,
  type AbacusCategory,
  type AbacusSchool,
} from '@/lib/abacus-api';

const STUDENT_FORM_FIELD_CLASS = SWS_FIELD;
import { 
  Users, 
  Plus, 
  Search, 
  Trash2, 
  Upload, 
  Download, 
  UserPlus,
  FileSpreadsheet,
  CheckCircle,
  XCircle,
  Mail,
  Phone,
  Eye,
  EyeOff,
  Calendar,
  GraduationCap,
  BookOpen,
  TrendingUp,
  Loader2,
  Edit,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  KeyRound,
  Zap,
  Printer,
} from 'lucide-react';
interface Student {
  studentProductAssignments?: TeacherProductApi[];
  licensedProductCode?: string;
  id: string;
  name: string;
  username: string;
  email: string;
  classNumber: string;
  /** Section from linked class (CSV / manual add), e.g. A, B */
  section?: string;
  rollNumber?: string;
  phone?: string;
  status: 'active' | 'inactive';
  createdAt: string;
  lastLogin?: string;
  assignedClass?: string;
  registrationNumber?: string;
  firstLogin?: boolean;
  profileCompleted?: boolean;
  temporaryPassword?: boolean;
  generatedAt?: string | null;
}

const normalizeClassNumberForDisplay = (value: unknown): string => {
  const raw = String(value ?? '').trim();
  if (!raw) return 'N/A';
  // Repair corrupted values like "-7", "Class -7", "-7A" that should be positive.
  return raw
    .replace(/^class\s*-\s*(\d+)/i, 'Class $1')
    .replace(/^-([0-9]+)([A-Za-z]?)$/, '$1$2');
};

type UserManagementProps = {
  schoolAdminId?: string;
  /** Desktop native shell — match mobile school workspace layout. */
  mobileParity?: boolean;
};

const UserManagement = ({ schoolAdminId, mobileParity = false }: UserManagementProps = {}) => {
  const adminApi = (path: string) => schoolAdminApiUrl(path, schoolAdminId);
  const { toast } = useToast();
  const [students, setStudents] = useState<Student[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [isDeleteAllDialogOpen, setIsDeleteAllDialogOpen] = useState(false);
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [selectedSectionFilter, setSelectedSectionFilter] = useState<string>('all');
  const [studentViewMode, setStudentViewMode] = useState<'all' | 'class-wise'>('all');
  const [collapsedClasses, setCollapsedClasses] = useState<Record<string, boolean>>({});
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [deleteAllConfirmStep, setDeleteAllConfirmStep] = useState(1);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [schoolProducts, setSchoolProducts] = useState<Product[]>([]);
  const [productWorkspace, setProductWorkspace] = useState<{
    admin?: { productCodes?: string[]; primaryProductCode?: string; productAssignments?: SchoolProductAssignment[] };
    products?: Product[];
  } | null>(null);
  const [newProductRows, setNewProductRows] = useState<TeacherProductRow[]>([]);
  const [editProductRows, setEditProductRows] = useState<TeacherProductRow[]>([]);
  const schoolAssignments = productWorkspace?.admin?.productAssignments || [];
  const [abacusCatalog, setAbacusCatalog] = useState<AbacusCategory[]>([]);
  const [abacusSchool, setAbacusSchool] = useState<AbacusSchool | null>(null);
  const [capacityHint, setCapacityHint] = useState('');
  const [enrollmentBlocked, setEnrollmentBlocked] = useState<'unlicensed' | 'full' | null>(null);
  const [newStudent, setNewStudent] = useState({
    name: '',
    username: '',
    email: '',
    classNumber: '',
    section: 'A',
    rollNumber: '',
    phone: '',
    password: '',
    productCode: '',
    abacusEnabled: false,
    abacusCategory: '',
    abacusLevel: '',
  });
  const [showNewStudentPassword, setShowNewStudentPassword] = useState(false);
  const [isAssignClassDialogOpen, setIsAssignClassDialogOpen] = useState(false);
  const [selectedStudentForClass, setSelectedStudentForClass] = useState<Student | null>(null);
  const [availableClasses, setAvailableClasses] = useState<any[]>([]);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedStudentForEdit, setSelectedStudentForEdit] = useState<Student | null>(null);
  const [editStudent, setEditStudent] = useState({
    name: '',
    username: '',
    email: '',
    classNumber: '',
    rollNumber: '',
    phone: '',
    isActive: true,
    abacusEnabled: false,
    hadAbacusProfile: false,
    abacusCategory: '',
    abacusLevel: '',
    abacusPassword: '',
  });
  const [genClassNumber, setGenClassNumber] = useState('');
  const [genMode, setGenMode] = useState<GenerationMode>('count');
  const [genCount, setGenCount] = useState(15);
  const [genAbacusCategory, setGenAbacusCategory] = useState('');
  const [genAbacusLevel, setGenAbacusLevel] = useState('');
  const [genCapacityRemaining, setGenCapacityRemaining] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  const genClassOptions = useMemo(() => {
    return availableClasses.map((c) => ({
      id: String(c._id || c.id),
      label: `Class ${c.classNumber}${c.section ? `-${c.section}` : ''}`,
      classNumber: String(c.classNumber || '').trim(),
      section: String(c.section || 'A').trim() || 'A',
      productCode: c.productCode,
    }));
  }, [availableClasses]);

  const genClassNumberOptions = useMemo(() => {
    const nums = Array.from(new Set(genClassOptions.map((c) => c.classNumber).filter(Boolean)));
    return nums.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [genClassOptions]);

  const genClassId = useMemo(() => {
    if (!genClassNumber) return '';
    const match = genClassOptions.find((c) => c.classNumber === genClassNumber);
    return match?.id || '';
  }, [genClassNumber, genClassOptions]);



  useEffect(() => {
    if (isAddDialogOpen) setNewProductRows(teacherRowsFromApi(undefined, productWorkspace?.admin?.productAssignments || [], schoolProducts));
  }, [isAddDialogOpen, productWorkspace, schoolProducts]);

  useEffect(() => {
    const rows = teacherAssignmentsToApi(newProductRows);
    const code = rows.find((r) => r.classLicenses.some((s) => s.classNumber === newStudent.classNumber.trim()))?.productCode || rows[0]?.productCode || '';
    setNewStudent((s) => s.productCode === code ? s : { ...s, productCode: code });
  }, [newProductRows, newStudent.classNumber]);

  useEffect(() => {
    fetchStudents();
    fetchClasses();
    fetchAdminProductWorkspace(schoolAdminId).then((w) => {
      setProductWorkspace(w);
      if (w?.products?.length) {
        setSchoolProducts(w.products);
        const code = w.admin.primaryProductCode || w.products[0].code;
        setNewStudent((s) => ({ ...s, productCode: s.productCode || code }));
      }
    });
    if (!schoolAdminId) {
      setAbacusCatalog([]);
      setAbacusSchool(null);
      return;
    }
    Promise.all([fetchAbacusCatalog(), fetchAbacusSchoolByLmsAdmin(schoolAdminId)])
      .then(([catalog, linked]) => {
        setAbacusCatalog(catalog);
        setAbacusSchool(linked);
        if (linked?.category) {
          setGenAbacusCategory((prev) => prev || linked.category || '');
        }
        if (linked?.level) {
          setGenAbacusLevel((prev) => prev || linked.level || '');
        }
      })
      .catch(() => {
        setAbacusCatalog([]);
        setAbacusSchool(null);
      });
  }, [schoolAdminId]);

  useEffect(() => {
    if (!schoolAdminId) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') fetchStudents();
    };
    document.addEventListener('visibilitychange', onVisible);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') fetchStudents();
    }, 30000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(interval);
    };
  }, [schoolAdminId]);

  useEffect(() => {
    if (!genClassId || !schoolAdminId) {
      setGenCapacityRemaining(null);
      return;
    }
    const classItem = availableClasses.find((c) => String(c._id || c.id) === genClassId);
    const productCode =
      classItem?.productCode ||
      productWorkspace?.admin?.primaryProductCode ||
      schoolProducts[0]?.code;
    if (!productCode) return;
    fetchClassCapacity(genClassId, productCode, schoolAdminId).then((cap) => {
      setGenCapacityRemaining(typeof cap?.remaining === 'number' ? cap.remaining : null);
    });
  }, [genClassId, schoolAdminId, availableClasses, productWorkspace, schoolProducts]);

  const schoolHasAbacus = useMemo(() => {
    const codes = [
      ...schoolProducts.map((p) => p.code),
      ...(productWorkspace?.admin?.productCodes || []),
    ];
    return schoolProductCodesIncludeAbacus(codes, schoolProducts);
  }, [schoolProducts, productWorkspace]);

  const newStudentUsesAbacusProduct = useMemo(
    () => isAbacusProductRef(newStudent.productCode, schoolProducts),
    [newStudent.productCode, schoolProducts],
  );

  useEffect(() => {
    if (!isAddDialogOpen) {
      setCapacityHint('');
      setEnrollmentBlocked(null);
      return;
    }
    const cn = newStudent.classNumber?.trim();
    const productCode = newStudent.productCode?.trim();
    if (!cn || !productCode) {
      setCapacityHint('');
      setEnrollmentBlocked(null);
      return;
    }

    const assignments = productWorkspace?.admin?.productAssignments || [];
    const assignment = assignments.find(
      (a) =>
        String(a.productCode || '').toUpperCase() === productCode.toUpperCase() &&
        classLicensedInAssignment(a, cn),
    );
    if (assignments.length && !assignment) {
      const isAbacus = isAbacusProductRef(productCode, schoolProducts);
      setCapacityHint(
        isAbacus
          ? `Level ${cn} is outside the licensed Abacus range for this school. Use a licensed level (e.g. 1, 2, 3) or contact platform admin.`
          : 'This class is outside the licensed range for the selected book. Contact platform admin.',
      );
      setEnrollmentBlocked('unlicensed');
      return;
    }

    const match = availableClasses.find((c) => String(c.classNumber) === cn);
    const classId = match?._id || match?.id;
    if (!classId) {
      setCapacityHint(
        'Class will be created on save. Ensure super admin licensed this class range for the selected product.',
      );
      setEnrollmentBlocked(null);
      return;
    }
    let cancelled = false;
    fetchClassCapacity(String(classId), productCode, schoolAdminId).then((cap) => {
      if (cancelled) return;
      if (!cap) {
        setCapacityHint('');
        setEnrollmentBlocked(null);
        return;
      }
      if (!cap.licensed) {
        const isAbacus = isAbacusProductRef(productCode, schoolProducts);
        setCapacityHint(
          isAbacus
            ? `Level ${cn} is outside the licensed Abacus range for this school. Use a licensed level or contact platform admin.`
            : 'This class is outside the licensed range for the selected book. Contact platform admin.',
        );
        setEnrollmentBlocked('unlicensed');
      } else if (cap.isFull) {
        setCapacityHint(
          `Student limit reached for this class (${cap.currentCount}/${cap.maxStrength} students).`,
        );
        setEnrollmentBlocked('full');
      } else {
        setCapacityHint(
          `${cap.remaining} of ${cap.maxStrength} students remaining in this class.`,
        );
        setEnrollmentBlocked(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    isAddDialogOpen,
    newStudent.classNumber,
    newStudent.productCode,
    availableClasses,
    productWorkspace,
    schoolProducts,
    schoolAdminId,
  ]);

  const fetchClasses = async () => {
    try {
      const token = localStorage.getItem('authToken');
      const response = await fetch(`${adminApi('')}/classes`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      
      if (response.ok) {
        const data = await response.json();
        setAvailableClasses(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error('Failed to fetch classes:', error);
    }
  };

  const fetchStudents = async () => {
    try {
      const token = localStorage.getItem('authToken');
      const response = await fetch(`${adminApi('')}/students`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const responseData = await response.json();
      
      // Backend returns { success: true, data: [...] } format
      const data = responseData.data || responseData;
      
      // Check if data is an array
      if (!Array.isArray(data)) {
        console.error('Expected array but got:', responseData);
        throw new Error('Invalid data format received from server');
      }
      
      // Map backend data to frontend format
      const mappedStudents = data.map((user: any) => ({
        studentProductAssignments: user.studentProductAssignments,
        licensedProductCode: user.licensedProductCode,
        id: user._id || user.id,
        name: user.fullName || user.name || 'Unknown Student',
        username: user.username || '',
        email: user.email || '',
        classNumber: normalizeClassNumberForDisplay(user.classNumber),
        section:
          user.assignedClass?.section ||
          (typeof user.assignedClass === 'object' ? user.assignedClass?.section : '') ||
          '',
        rollNumber: user.rollNumber || '',
        phone: user.phone || '',
        status: (user.isActive ? 'active' : 'inactive') as 'active' | 'inactive',
        createdAt: user.createdAt || new Date().toISOString(),
        lastLogin: user.lastLogin || null,
        assignedClass: user.assignedClass?._id || user.assignedClass || null,
        registrationNumber: user.registrationNumber || '',
        firstLogin: user.firstLogin === true,
        profileCompleted: user.profileCompleted === true,
        temporaryPassword: user.temporaryPassword === true,
        generatedAt: user.generatedAt || null,
      }));
      
      setStudents(mappedStudents);
    } catch (error) {
      console.error('Failed to fetch students:', error);
      setStudents([]);
      toast({ title: 'Could not load students', description: 'Refresh and try again.', variant: 'destructive' });
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const productAssignments = teacherAssignmentsToApi(newProductRows);
    if (!productAssignments.length) {
      toast({ title: 'Assign a product', description: 'Select at least one product and class/level for this student.', variant: 'destructive' });
      return;
    }
    
    // Validate required fields
    if (!newStudent.name || !newStudent.username || !newStudent.classNumber) {
      alert('Please fill in Full Name, Username, and Class Number.');
      return;
    }
    if (!newStudent.password.trim() || newStudent.password.trim().length < 6) {
      alert('Password is required and must be at least 6 characters.');
      return;
    }
    if (schoolHasAbacus && newStudent.abacusEnabled && (!newStudent.abacusCategory || !newStudent.abacusLevel)) {
      alert('Select Abacus category and level when Abacus access is on.');
      return;
    }
    if (enrollmentBlocked === 'unlicensed' || enrollmentBlocked === 'full') {
      alert(capacityHint || 'Cannot add student with the current class and product selection.');
      return;
    }

    try {
        const token = localStorage.getItem('authToken');
        const response = await fetch(`${adminApi('')}/students`, {
          method: 'POST',
          headers: { 
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json' 
          },
        body: JSON.stringify({
          fullName: newStudent.name.trim(),
          username: newStudent.username.trim(),
          ...(newStudent.email.trim()
            ? { email: newStudent.email.trim().toLowerCase() }
            : {}),
          classNumber: newStudent.classNumber.trim(),
          section: 'A',
          ...(newStudent.rollNumber.trim() ? { rollNumber: newStudent.rollNumber.trim() } : {}),
          phone: newStudent.phone.trim(),
          password: newStudent.password.trim(),
          productCode: newStudent.productCode,
          productAssignments,
          ...(schoolHasAbacus
            ? {
                abacusEnabled: newStudent.abacusEnabled,
                ...(newStudent.abacusEnabled
                  ? { category: newStudent.abacusCategory, level: newStudent.abacusLevel }
                  : {}),
              }
            : {}),
        })
      });

      let responseData;
      try {
        responseData = await response.json();
      } catch (jsonError) {
        const text = await response.text();
        console.error('Failed to parse JSON response:', text);
        alert(`Failed to add student: Server returned invalid response. Status: ${response.status}`);
        return;
      }
      
      if (response.ok && (responseData.success === true || responseData.success === undefined)) {
        const createdClassNumber = newStudent.classNumber.trim();
        // Reset form and close dialog
        setNewStudent({
          name: '',
          username: '',
          email: '',
          classNumber: '',
          section: 'A',
          rollNumber: '',
          phone: '',
          password: '',
          productCode: schoolProducts[0]?.code || '',
          abacusEnabled: false,
          abacusCategory: abacusSchool?.category || '',
          abacusLevel: abacusSchool?.level || '',
        });
        setShowNewStudentPassword(false);
        setIsAddDialogOpen(false);
        setStudentViewMode('all');
        if (createdClassNumber) {
          setCollapsedClasses((prev) => ({ ...prev, [createdClassNumber]: false }));
        }
        fetchStudents();
        fetchClasses();
        alert('Student added successfully with the password you entered.');
      } else {
        const errorMsg = responseData.message || responseData.error || 'Unknown error occurred';
        console.error('Error response:', responseData);
        alert(`Failed to add student: ${errorMsg}`);
      }
    } catch (error: any) {
      console.error('Failed to add student:', error);
      const errorMsg = error.message || 'Network error. Please check your connection and try again.';
      alert(`Failed to add student: ${errorMsg}`);
    }
  };

  const handleCSVUpload = async (file: File) => {
    if (isUploading) return;

    setIsUploading(true);
    try {
      const result = await uploadStudentsCsv(file, schoolAdminId);
      if (!result.ok) {
        throw new Error(result.message || 'Upload failed');
      }

      setIsUploadDialogOpen(false);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      fetchStudents();
      fetchClasses();

      const data = result.data;
      let description =
        data?.message ||
        `Created ${data?.createdUsers?.length || 0} student(s) with the passwords from your CSV.`;

      if (data?.classesCreated && data.classesCreated > 0) {
        description += ` Linked ${data.classesCreated} class section(s).`;
      }

      if (data?.errors && data.errors.length > 0) {
        description += `\n\nSome errors occurred:\n${data.errors.slice(0, 5).join('\n')}${data.errors.length > 5 ? `\n...and ${data.errors.length - 5} more` : ''}`;
      }

      toast({
        title: 'CSV upload complete',
        description,
      });
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : 'Network error. Please try again.';
      toast({
        title: 'CSV upload failed',
        description: errorMsg,
        variant: 'destructive',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleGenerateStudentLogins = async () => {
    if (!genClassId) {
      toast({ title: 'Select a class', description: 'Choose a class before generating.', variant: 'destructive' });
      return;
    }
    if (genMode === 'count' && (!genCount || genCount < 1)) {
      toast({ title: 'Invalid count', description: 'Enter at least 1 student.', variant: 'destructive' });
      return;
    }
    if (schoolHasAbacus && (!genAbacusCategory || !genAbacusLevel)) {
      toast({
        title: 'Abacus level required',
        description: 'Select Abacus category and level for generated students.',
        variant: 'destructive',
      });
      return;
    }
    setIsGenerating(true);
    try {
      const result = await generateStudentLogins({
        schoolAdminId,
        classId: genClassId,
        generationMode: genMode,
        count: genMode === 'count' ? genCount : undefined,
        ...(schoolHasAbacus
          ? {
              abacusEnabled: true,
              category: genAbacusCategory,
              level: genAbacusLevel,
            }
          : {}),
      });
      if (!result.ok || !result.data) {
        throw new Error(result.message || 'Generation failed');
      }
      downloadGeneratedStudentsCsv(result.data.csv);
      toast({ title: `${result.data.count} Student Accounts Generated Successfully` });
      setTimeout(() => toast({ title: 'CSV Download Started' }), 400);
      setTimeout(() => toast({ title: 'Accounts Ready' }), 800);
      fetchStudents();
      fetchClasses();
    } catch (error: unknown) {
      toast({
        title: 'Generation failed',
        description: error instanceof Error ? error.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const runBulkAction = async (
    action: Parameters<typeof bulkStudentAction>[0],
    successTitle: string,
  ) => {
    if (!selectedStudentIds.length) {
      toast({ title: 'No students selected', variant: 'destructive' });
      return;
    }
    setBulkLoading(true);
    try {
      const result = await bulkStudentAction(action, selectedStudentIds, schoolAdminId);
      if (!result.ok) throw new Error(result.message || 'Action failed');
      if (result.data?.csv) downloadGeneratedStudentsCsv(result.data.csv);
      toast({ title: successTitle });
      setSelectedStudentIds([]);
      fetchStudents();
    } catch (error: unknown) {
      toast({
        title: 'Action failed',
        description: error instanceof Error ? error.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setBulkLoading(false);
    }
  };

  const handlePrintCredentials = () => {
    if (!selectedStudentIds.length) {
      toast({ title: 'No students selected', variant: 'destructive' });
      return;
    }
    window.print();
  };

  const toggleStudentSelection = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  useEffect(() => {
    if (!schoolAdminId || genClassNumberOptions.length === 0) return;
    if (!genClassNumber || !genClassNumberOptions.includes(genClassNumber)) {
      setGenClassNumber(genClassNumberOptions[0]);
    }
  }, [schoolAdminId, genClassNumberOptions, genClassNumber]);

  const handleResetStudentPassword = async (studentId: string, studentName: string) => {
    const password = window.prompt(
      `Set a new password for ${studentName} (min 6 characters):`,
    );
    if (!password) return;
    if (password.trim().length < 6) {
      toast({
        title: 'Password too short',
        description: 'Use at least 6 characters.',
        variant: 'destructive',
      });
      return;
    }
    try {
      const response = await fetch(adminApi(`/students/${studentId}/reset-password`), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('authToken')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        toast({
          title: 'Password reset',
          description: `${studentName} can log in with the new password.`,
        });
      } else {
        toast({
          title: 'Reset failed',
          description: data.message || 'Could not reset password',
          variant: 'destructive',
        });
      }
    } catch {
      toast({
        title: 'Reset failed',
        description: 'Network error. Try again.',
        variant: 'destructive',
      });
    }
  };

  const handleDeleteStudent = async (studentId: string, studentName: string) => {
    if (window.confirm(`Are you sure you want to delete ${studentName}? This action cannot be undone.`)) {
      try {
        const response = await fetch(`${adminApi('')}/students/${studentId}`, {
          method: 'DELETE',
          headers: { 
            'Authorization': `Bearer ${localStorage.getItem('authToken')}`,
            'Content-Type': 'application/json' 
          }
        });

        if (response.ok) {
          fetchStudents();
          alert(`${studentName} has been deleted successfully.`);
        } else {
          const errorData = await response.json();
          alert(`Failed to delete student: ${errorData.message || 'Unknown error'}`);
        }
      } catch (error) {
        console.error('Failed to delete student:', error);
        alert('Failed to delete student. Please try again.');
      }
    }
  };

  const handleEditStudent = async (student: Student) => {
    setSelectedStudentForEdit(student);
    const assignments = student.studentProductAssignments ?? (student.licensedProductCode ? [{
      productCode: student.licensedProductCode,
      classLicenses: [{ classNumber: student.classNumber, subjects: [] }],
    }] : []);
    setEditProductRows(teacherRowsFromApi(assignments, schoolAssignments, schoolProducts));

    let abacusCategory = abacusSchool?.category || '';
    let abacusLevel = abacusSchool?.level || '';
    let abacusEnabled = false;
    let hadAbacusProfile = false;
    if (abacusSchool?.id && student.username) {
      try {
        const abacusStudents = await fetchAbacusStudents(abacusSchool.id);
        const bare = student.username.trim().toLowerCase();
        const match = abacusStudents.find((row) => {
          const u = String(row.username || '').trim().toLowerCase();
          const e = String(row.email || '').trim().toLowerCase();
          return bare === u || bare === e || e.replace(/@abacus\.com$/, '') === bare;
        });
        if (match) {
          abacusEnabled = true;
          hadAbacusProfile = true;
          abacusCategory = match.category || abacusCategory;
          abacusLevel = match.level || abacusLevel;
        }
      } catch {
        /* keep school defaults */
      }
    }

    setEditStudent({
      name: student.name || '',
      username: student.username || '',
      email: student.email || '',
      classNumber: student.classNumber || '',
      rollNumber: student.rollNumber || '',
      phone: student.phone || '',
      isActive: student.status === 'active',
      abacusEnabled,
      hadAbacusProfile,
      abacusCategory,
      abacusLevel,
      abacusPassword: '',
    });
    setIsEditDialogOpen(true);
  };

  const handleUpdateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!selectedStudentForEdit) return;
    
    if (!editStudent.name) {
      toast({
        title: 'Error',
        description: 'Please fill in the student full name.',
        variant: 'destructive'
      });
      return;
    }

    if (schoolHasAbacus && editStudent.abacusEnabled && (!editStudent.abacusCategory || !editStudent.abacusLevel)) {
      toast({
        title: 'Abacus level required',
        description: 'Select Abacus category and level when Abacus access is on.',
        variant: 'destructive',
      });
      return;
    }
    
    try {
      const token = localStorage.getItem('authToken');
      const response = await fetch(`${adminApi('')}/students/${selectedStudentForEdit.id}`, {
        method: 'PUT',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json' 
        },
        body: JSON.stringify({
          fullName: editStudent.name.trim(),
          productAssignments: teacherAssignmentsToApi(editProductRows),
          classNumber: editStudent.classNumber.trim(),
          rollNumber: editStudent.rollNumber.trim(),
          phone: editStudent.phone.trim(),
          isActive: editStudent.isActive,
          ...(schoolHasAbacus
            ? {
                abacusEnabled: editStudent.abacusEnabled,
                ...(editStudent.abacusEnabled
                  ? {
                      category: editStudent.abacusCategory,
                      level: editStudent.abacusLevel,
                      ...(editStudent.abacusPassword.trim().length >= 6
                        ? { password: editStudent.abacusPassword.trim() }
                        : {}),
                    }
                  : {}),
              }
            : {}),
        })
      });

      const responseData = await response.json();
      
      if (response.ok && responseData.success) {
        setIsEditDialogOpen(false);
        setSelectedStudentForEdit(null);
        fetchStudents();
        toast({
          title: 'Success',
          description: 'Student details updated successfully!',
        });
      } else {
        toast({
          title: 'Error',
          description: responseData.message || 'Failed to update student',
          variant: 'destructive'
        });
      }
    } catch (error: any) {
      console.error('Failed to update student:', error);
      toast({
        title: 'Error',
        description: error.message || 'Failed to update student. Please try again.',
        variant: 'destructive'
      });
    }
  };


  const handleDeleteAllStudents = async () => {
    try {
      const token = localStorage.getItem('authToken');
      const deleteAllUrl = schoolAdminId
        ? adminApi('/students/delete-all')
        : `${API_BASE_URL}/api/admin/users/delete-all`;
      const response = await fetch(deleteAllUrl, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        setStudents([]);
        setIsDeleteAllDialogOpen(false);
        setDeleteAllConfirmStep(1);
        alert('All students have been deleted successfully!');
      } else {
        const errorData = await response.json();
        alert(`Failed to delete all students: ${errorData.message || 'Unknown error'}`);
      }
    } catch (error) {
      console.error('Failed to delete all students:', error);
      alert('Failed to delete all students. Please try again.');
    }
  };

  const resetDeleteAllDialog = () => {
    setDeleteAllConfirmStep(1);
    setIsDeleteAllDialogOpen(false);
  };

  const formatSectionLabel = (sectionRaw: string) => {
    const s = String(sectionRaw || '')
      .trim()
      .toUpperCase()
      .replace(/^SECTION\s*/i, '');
    if (!s) return '';
    const letter = s.match(/^[A-Z]$/) ? s : s.charAt(0);
    return letter ? `Section ${letter}` : '';
  };

  const getClassSectionMeta = (student: Pick<Student, 'classNumber' | 'section'>) => {
    const raw = (student.classNumber || '').trim();
    const sectionLabel = formatSectionLabel(student.section || '');

    if (!raw || raw === 'N/A') {
      return {
        classKey: 'Unassigned',
        sectionKey: sectionLabel || 'Unassigned',
      };
    }

    if (sectionLabel) {
      const numOnly = raw.match(/^(\d+)$/)?.[1];
      if (numOnly) {
        return { classKey: numOnly, sectionKey: sectionLabel };
      }
      const labeledNum = raw.match(/class[-\s]*(\d+)/i)?.[1];
      if (labeledNum) {
        return { classKey: labeledNum, sectionKey: sectionLabel };
      }
      return { classKey: raw, sectionKey: sectionLabel };
    }

    const compact = raw.replace(/\s+/g, '');
    const compactMatch = compact.match(/^(\d+)([A-Za-z])$/);
    if (compactMatch) {
      return {
        classKey: compactMatch[1],
        sectionKey: `Section ${compactMatch[2].toUpperCase()}`,
      };
    }

    const labeledMatch = raw.match(/class[-\s]*(\d+)\s*([A-Za-z])?/i);
    if (labeledMatch) {
      return {
        classKey: labeledMatch[1],
        sectionKey: labeledMatch[2]
          ? `Section ${labeledMatch[2].toUpperCase()}`
          : 'Section A',
      };
    }

    const digitsOnly = raw.match(/^(\d+)$/)?.[1];
    if (digitsOnly) {
      return { classKey: digitsOnly, sectionKey: 'Section A' };
    }

    return { classKey: raw, sectionKey: 'Section A' };
  };

  const getClassSortValue = (label: string) => {
    const match = label.match(/(\d+)/);
    return match ? parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
  };

  const sortByClassLabel = (a: string, b: string) => {
    const numDiff = getClassSortValue(a) - getClassSortValue(b);
    if (numDiff !== 0) return numDiff;
    return a.localeCompare(b);
  };

  // Get all unique classes/sections from students
  const allClasses = Array.from(
    new Set(students.map((s) => getClassSectionMeta(s).classKey))
  ).sort(sortByClassLabel);

  const sectionsByClass = allClasses.reduce<Record<string, string[]>>((acc, classKey) => {
    const sections = Array.from(
      new Set(
        students
          .filter((s) => getClassSectionMeta(s).classKey === classKey)
          .map((s) => getClassSectionMeta(s).sectionKey)
      )
    ).sort();
    acc[classKey] = sections;
    return acc;
  }, {});

  const availableSectionsForClass = selectedClassFilter === 'all'
    ? []
    : (sectionsByClass[selectedClassFilter] || []);

  const filteredStudents = students.filter(student => {
    // Search filter
    const matchesSearch = 
      (student.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (student.username || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (student.email || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (student.classNumber || '').includes(searchTerm);
    
    // Class filter
    const { classKey, sectionKey } = getClassSectionMeta(student);
    const matchesClass = selectedClassFilter === 'all' || classKey === selectedClassFilter;
    return matchesSearch && matchesClass;
  });

  const classSectionGroups = filteredStudents.reduce<Record<string, Record<string, Student[]>>>((acc, student) => {
    const { classKey, sectionKey } = getClassSectionMeta(student);
    if (!acc[classKey]) acc[classKey] = {};
    if (!acc[classKey][sectionKey]) acc[classKey][sectionKey] = [];
    acc[classKey][sectionKey].push(student);
    return acc;
  }, {});

  const sectionClassGroups = filteredStudents.reduce<Record<string, Record<string, Student[]>>>((acc, student) => {
    const { classKey, sectionKey } = getClassSectionMeta(student);
    if (!acc[sectionKey]) acc[sectionKey] = {};
    if (!acc[sectionKey][classKey]) acc[sectionKey][classKey] = [];
    acc[sectionKey][classKey].push(student);
    return acc;
  }, {});

  const toggleClassCollapse = (classKey: string) => {
    setCollapsedClasses((prev) => ({ ...prev, [classKey]: !(prev[classKey] ?? true) }));
  };

  const toggleSectionCollapse = (scopeKey: string) => {
    setCollapsedSections((prev) => ({ ...prev, [scopeKey]: !(prev[scopeKey] ?? true) }));
  };

  const renderStudentCard = (student: Student, indexKey: string | number) => {
    if (mobileParity) {
      const isActive = (student.status || 'inactive') === 'active';
      return (
        <div
          key={student.id}
          className="rounded-xl border border-emerald-100/80 bg-white p-4 shadow-sm"
        >
          <h4 className="font-semibold text-[var(--brand-navy)] text-sm">
            {student.name || 'Unknown Student'}
          </h4>
          <p className="text-xs text-slate-600 mt-1 font-mono">{student.username || student.email || '—'}</p>
          <p className="text-xs text-slate-500 mt-1">
            Class {student.classNumber || '—'} · {isActive ? 'Active' : 'Inactive'}
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 rounded-lg text-xs"
              onClick={() => handleEditStudent(student)}
            >
              <Edit className="h-3.5 w-3.5 mr-1" />
              Edit / Products
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 rounded-lg text-xs"
              onClick={() => handleResetStudentPassword(student.id, student.name || 'Student')}
            >
              <KeyRound className="h-3.5 w-3.5 mr-1" />
              Reset
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 rounded-lg text-xs border-red-200 text-red-700 hover:bg-red-50"
              onClick={() => handleDeleteStudent(student.id, student.name || 'Student')}
            >
              <Trash2 className="h-3.5 w-3.5 mr-1" />
              Delete
            </Button>
          </div>
        </div>
      );
    }

    return (
    <motion.div
      key={student.id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: typeof indexKey === 'number' ? 0.03 * indexKey : 0 }}
      className={SWS_STUDENT_CARD}
    >
      <div className="flex items-start justify-between gap-2 mb-3 min-w-0">
        <div className="flex items-center space-x-3 min-w-0 flex-1">
          {student.generatedAt ? (
            <input
              type="checkbox"
              className="h-4 w-4 shrink-0 accent-emerald-600"
              checked={selectedStudentIds.includes(student.id)}
              onChange={() => toggleStudentSelection(student.id)}
              aria-label={`Select ${student.name}`}
            />
          ) : null}
          <div className="relative">
            <div className={cn(SWS_AVATAR, 'text-xs sm:text-sm')}>
              {(student.name || 'U').charAt(0).toUpperCase()}
            </div>
            <div className={`absolute -bottom-1 -right-1 w-3 h-3 sm:w-4 sm:h-4 rounded-full border-2 border-white ${
              (student.status || 'inactive') === 'active' ? 'bg-green-500' : 'bg-gray-400'
            }`} />
          </div>
          <div className="min-w-0">
            <h4 className="font-semibold text-[var(--brand-navy)] text-xs sm:text-sm leading-tight truncate">
              {student.name || 'Unknown Student'}
            </h4>
            <p className="text-slate-600 text-xs truncate font-mono">{student.username || student.email || 'No username'}</p>
            {student.rollNumber ? (
              <p className="text-slate-500 text-[10px] truncate font-mono mt-0.5">Roll No: {student.rollNumber}</p>
            ) : null}
            {student.registrationNumber ? (
              <p className="text-slate-500 text-[10px] truncate font-mono mt-0.5">{student.registrationNumber}</p>
            ) : null}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] whitespace-nowrap">
            {student.classNumber || 'N/A'}{student.section ? `-${student.section}` : ''}
          </Badge>
          {student.generatedAt ? (
            <Badge variant="outline" className="text-[10px] border-violet-200 text-violet-800 bg-violet-50">
              Generated
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-3">
        <Badge
          variant="outline"
          className={cn(
            'text-[10px]',
            student.profileCompleted
              ? 'border-emerald-200 text-emerald-800 bg-emerald-50'
              : 'border-amber-200 text-amber-800 bg-amber-50',
          )}
        >
          {student.profileCompleted ? 'Profile Completed' : 'Pending Profile'}
        </Badge>
        <Badge
          variant="outline"
          className={cn(
            'text-[10px]',
            student.temporaryPassword
              ? 'border-orange-200 text-orange-800 bg-orange-50'
              : 'border-slate-200 text-slate-700 bg-slate-50',
          )}
        >
          {student.temporaryPassword ? 'Temporary Password' : 'Permanent Password'}
        </Badge>
        <Badge variant="outline" className="text-[10px]">
          First Login: {student.firstLogin ? 'Yes' : 'No'}
        </Badge>
        <Badge
          variant="outline"
          className={cn(
            'text-[10px]',
            student.status === 'active'
              ? 'border-emerald-200 text-emerald-800'
              : 'border-red-200 text-red-700',
          )}
        >
          {student.status === 'active' ? 'Active' : 'Disabled'}
        </Badge>
      </div>

      <div className="space-y-1.5 mb-3">
        {student.phone && (
          <div className="flex items-center text-xs text-slate-600">
            <Phone className="w-3.5 h-3.5 mr-2 text-emerald-600" />
            <span className="truncate">{student.phone}</span>
          </div>
        )}
        <div className="flex items-center text-xs text-slate-600">
          <Calendar className="w-3.5 h-3.5 mr-2 text-emerald-600" />
          <span className="truncate">Last login: {student.lastLogin ? new Date(student.lastLogin).toLocaleDateString() : 'Never'}</span>
        </div>
      </div>

      <div className="pt-3 border-t border-emerald-100 w-full min-w-0 overflow-hidden">
        <div className="flex flex-col gap-2 min-w-0 sm:flex-row sm:items-center sm:justify-between board:flex-row board:items-center board:justify-start board:gap-2 board:flex-wrap uhd:flex-nowrap uhd:max-w-full">
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            className="text-emerald-700 hover:text-[var(--brand-navy)] hover:bg-emerald-50 rounded-lg h-9 w-9 sm:h-10 sm:w-10 p-0"
            onClick={() => handleEditStudent(student)}
            title="Edit details and assign products"
          >
            <Edit className="w-4 h-4 sm:w-5 sm:h-5" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-amber-800 hover:bg-amber-50 rounded-lg h-9 w-9 sm:h-10 sm:w-10 p-0"
            onClick={() => handleResetStudentPassword(student.id, student.name || 'Student')}
            title="Reset password"
          >
            <KeyRound className="w-4 h-4 sm:w-5 sm:h-5" />
          </Button>
          <Button
            variant="destructive"
            size="sm"
            className="rounded-lg h-9 w-9 sm:h-10 sm:w-10 p-0"
            onClick={() => handleDeleteStudent(student.id, student.name || 'Unknown Student')}
            title="Delete"
          >
            <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </Button>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full sm:w-auto shrink-0 text-emerald-800 hover:text-[var(--brand-navy)] border-emerald-200 hover:bg-emerald-50 rounded-xl h-9 text-xs sm:text-sm whitespace-nowrap board:w-auto"
          onClick={() => {
            setSelectedStudentForClass(student);
            setIsAssignClassDialogOpen(true);
          }}
        >
          <GraduationCap className="w-4 h-4 sm:w-5 sm:h-5 mr-1.5 shrink-0" />
          Assign Class
        </Button>
        </div>
      </div>
    </motion.div>
    );
  };

  return (
    <AdminPageShell
      variant="premium"
      title="Students"
      embedded={mobileParity}
      description={
        mobileParity
          ? undefined
          : 'Add students to licensed classes. Enrollment limits follow your assigned product capacity.'
      }
    >
      {!mobileParity ? (
      <AdminStatGrid
        variant="premium"
        stats={[
          { label: 'Total', value: students.length, icon: Users },
          { label: 'Active', value: students.filter((s) => s.status === 'active').length, icon: CheckCircle },
          { label: 'Classes', value: new Set(students.map((s) => s.classNumber).filter(Boolean)).size, icon: GraduationCap },
        ]}
      />
      ) : null}

        <AdminPanel variant="premium">
          <div className="space-y-4">
            {schoolAdminId ? (
            <Card className="border-emerald-200/80 bg-gradient-to-br from-emerald-50/50 to-white shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-base sm:text-lg text-[var(--brand-navy)] flex items-center gap-2">
                  <Zap className="h-5 w-5 text-emerald-600" />
                  Quick Student Login Generator
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label>Class</Label>
                    <Select value={genClassNumber} onValueChange={setGenClassNumber}>
                      <SelectTrigger className={cn(SWS_FIELD, 'h-10')}>
                        <SelectValue placeholder="Select class" />
                      </SelectTrigger>
                      <SelectContent>
                        {genClassNumberOptions.map((num) => (
                          <SelectItem key={num} value={num}>
                            Class {num}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Generation Mode</Label>
                    <Select value={genMode} onValueChange={(v) => setGenMode(v as GenerationMode)}>
                      <SelectTrigger className={cn(SWS_FIELD, 'h-10')}>
                        <SelectValue placeholder="Select mode" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="count">Generate by Count</SelectItem>
                        <SelectItem value="section">Generate by Section</SelectItem>
                        <SelectItem value="entire_class">Generate Entire Class</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {genMode === 'count' ? (
                    <div className="space-y-2">
                      <Label>Number of Students</Label>
                      <Input
                        type="number"
                        min={1}
                        max={genCapacityRemaining ?? undefined}
                        value={genCount}
                        onChange={(e) => setGenCount(Math.max(1, parseInt(e.target.value, 10) || 1))}
                        className={cn(SWS_FIELD, 'h-10')}
                      />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Label>Students to generate</Label>
                      <p className="text-sm text-slate-600 h-10 flex items-center">
                        {genCapacityRemaining != null
                          ? `${genCapacityRemaining} remaining slot(s)`
                          : 'Select a class to see capacity'}
                      </p>
                    </div>
                  )}
                </div>
                {genCapacityRemaining != null ? (
                  <p className="text-xs text-slate-500">
                    Licensed capacity: {genCapacityRemaining} slot(s) remaining for this class.
                  </p>
                ) : null}
                {schoolHasAbacus ? (
                  <div className="rounded-lg border border-emerald-100 bg-white/70 p-3 space-y-3">
                    <p className="text-sm font-medium text-slate-700">
                      Abacus level for all generated students
                    </p>
                    <AbacusCategoryLevelFields
                      catalog={abacusCatalog}
                      category={genAbacusCategory}
                      level={genAbacusLevel}
                      onCategoryChange={setGenAbacusCategory}
                      onLevelChange={setGenAbacusLevel}
                      fieldClass={cn(SWS_FIELD, 'h-10')}
                      levelLabel="Level (ceiling)"
                    />
                  </div>
                ) : null}
                <Button
                  type="button"
                  className={cn(adminPremiumAccentBtn, 'h-10')}
                  disabled={
                    isGenerating ||
                    !genClassId ||
                    (schoolHasAbacus && (!genAbacusCategory || !genAbacusLevel))
                  }
                  onClick={handleGenerateStudentLogins}
                >
                  {isGenerating ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Zap className="h-4 w-4 mr-2" />
                  )}
                  Generate Student Logins
                </Button>
              </CardContent>
            </Card>
            ) : null}

            {!mobileParity && schoolAdminId && selectedStudentIds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                <span className="text-sm font-medium text-slate-700 mr-2">
                  {selectedStudentIds.length} selected
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={bulkLoading}
                  onClick={() => runBulkAction('download-credentials', 'Credentials downloaded')}
                >
                  <Download className="h-4 w-4 mr-1" />
                  Download Credentials
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={bulkLoading}
                  onClick={() => runBulkAction('reset-temporary-password', 'Temporary passwords reset')}
                >
                  <KeyRound className="h-4 w-4 mr-1" />
                  Reset Temp Password
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={bulkLoading}
                  onClick={() => runBulkAction('disable', 'Accounts disabled')}
                >
                  Disable
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={bulkLoading}
                  onClick={() => runBulkAction('enable', 'Accounts enabled')}
                >
                  Enable
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={bulkLoading}
                  onClick={() => {
                    if (window.confirm('Delete selected generated accounts? This cannot be undone.')) {
                      runBulkAction('delete-generated', 'Generated accounts deleted');
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4 mr-1" />
                  Delete Generated
                </Button>
                <Button size="sm" variant="outline" onClick={handlePrintCredentials}>
                  <Printer className="h-4 w-4 mr-1" />
                  Print
                </Button>
              </div>
            ) : null}

            <div ref={printRef} className="hidden print:block">
              {students
                .filter((s) => selectedStudentIds.includes(s.id))
                .map((s) => (
                  <div key={s.id} className="mb-4 border p-4 break-inside-avoid">
                    <p className="font-bold">{s.name}</p>
                    <p>Reg: {s.registrationNumber || '—'}</p>
                    <p>Username: {s.username}</p>
                    <p>Class: {s.classNumber}{s.section ? `-${s.section}` : ''}</p>
                  </div>
                ))}
            </div>

            {!mobileParity ? (
            <div className="flex flex-col xl:flex-row xl:items-center gap-4">
              <div className="flex flex-1 flex-wrap items-center gap-3">
                <Select value={selectedClassFilter} onValueChange={setSelectedClassFilter}>
                  <SelectTrigger className={cn('w-full sm:w-[200px] h-10', SWS_FIELD)}>
                    <SelectValue placeholder="All classes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All classes</SelectItem>
                    {allClasses.map((classNum) => (
                      <SelectItem key={classNum} value={classNum}>
                        {classNum}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

              </div>

              <div className="relative w-full xl:w-[360px] xl:ml-auto">
                <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-500 w-4 h-4 sm:w-5 sm:h-5" />
                <Input
                  placeholder="Search students by name, username, or class..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className={cn('h-10 pl-10', SWS_FIELD)}
                />
              </div>
            </div>
            ) : null}

            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              {!mobileParity ? (
              <div className="sws-segment inline-flex flex-wrap p-1">
                {(
                  [
                    { id: 'all' as const, label: 'All students' },
                    { id: 'class-wise' as const, label: 'By class' },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStudentViewMode(id)}
                    className={cn(
                      'px-3 py-1.5 text-sm font-semibold transition-all',
                      studentViewMode === id ? SWS_SEGMENT_ACTIVE : SWS_SEGMENT_IDLE,
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              ) : null}

              <div className={cn('flex flex-wrap items-center gap-2', mobileParity && 'w-full flex-col sm:flex-row')}>
            <Dialog open={isUploadDialogOpen} onOpenChange={setIsUploadDialogOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" className={cn(adminPremiumOutlineBtn, 'h-10')}>
                  <Upload className="w-4 h-4 mr-2" />
                  Bulk CSV upload
                </Button>
              </DialogTrigger>
                <DialogContent className={cn(SWS_DIALOG, 'max-w-lg')}>
                  <DialogHeader>
                    <DialogTitle className="text-lg sm:text-xl font-semibold text-[var(--brand-navy)]">
                      Bulk upload students
                    </DialogTitle>
                    <DialogDescription className="text-slate-600">
                      Download the template, fill one row per student, then upload the CSV or Excel file here.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/80 p-4">
                      <div className="flex items-center gap-3">
                        <FileSpreadsheet className="h-8 w-8 text-emerald-700" />
                        <div>
                          <p className="font-medium text-slate-900">CSV template</p>
                          <p className="text-sm text-slate-600">
                            name, username, password, classnumber, section, productcode (+ optional phone, email, rollnumber)
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="border-emerald-200 text-slate-600 hover:bg-emerald-50/80"
                        onClick={downloadStudentCsvTemplate}
                      >
                        <Download className="mr-2 h-4 w-4" />
                        Download
                      </Button>
                    </div>
                    <div>
                      <Label htmlFor="students-csv-file" className="mb-2 block font-medium text-slate-700">
                        Upload filled CSV / Excel
                      </Label>
                      <Input
                        id="students-csv-file"
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,.xlsx,.xls"
                        onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                      />
                      {selectedFile ? (
                        <p className="mt-2 text-sm font-medium text-[var(--brand-navy)]">{selectedFile.name}</p>
                      ) : null}
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setIsUploadDialogOpen(false);
                          setSelectedFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="border-emerald-200 text-slate-600 hover:bg-emerald-50/80"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        onClick={() => {
                          if (selectedFile && !isUploading) {
                            handleCSVUpload(selectedFile);
                          }
                        }}
                        disabled={!selectedFile || isUploading}
                        className="bg-gradient-to-r from-emerald-500 to-[var(--brand-emerald)] hover:opacity-95 text-white disabled:opacity-50"
                      >
                        {isUploading ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Uploading…
                          </>
                        ) : (
                          <>
                            <Upload className="mr-2 h-4 w-4" />
                            Upload students
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                </DialogContent>
          </Dialog>
          
          <Dialog
            open={isAddDialogOpen}
            onOpenChange={(open) => {
              setIsAddDialogOpen(open);
              if (open) {
                setNewStudent((prev) => ({
                  ...prev,
                  abacusEnabled: false,
                  abacusCategory: prev.abacusCategory || abacusSchool?.category || '',
                  abacusLevel: prev.abacusLevel || abacusSchool?.level || '',
                }));
              }
            }}
          >
          <DialogTrigger asChild>
            <Button className={cn(adminPremiumAccentBtn, 'h-10')}>
              <UserPlus className="w-4 h-4 mr-2" />
              Add student
            </Button>
          </DialogTrigger>
                <DialogContent className={cn(SWS_DIALOG_FORM)}>
                  <DialogHeader className="shrink-0 border-b border-emerald-100/80 px-4 pb-3 pt-4 sm:px-6 sm:pt-6">
                    <DialogTitle className="text-lg sm:text-xl font-semibold text-[var(--brand-navy)]">Add New Student</DialogTitle>
                    <DialogDescription className="text-slate-600">
                      Add a student with class and their own login password (min 6 characters).
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleAddStudent} className="flex min-h-0 flex-1 flex-col">
                    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3 sm:space-y-4 sm:px-6 sm:py-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="name" className="text-xs sm:text-sm font-medium text-slate-800">
                          Full Name <span className="text-red-500">*</span>
                        </Label>
                  <Input
                    id="name"
                    value={newStudent.name}
                    onChange={(e) => setNewStudent({ ...newStudent, name: e.target.value })}
                    className={cn(STUDENT_FORM_FIELD_CLASS, 'rounded-xl')}
                    required
                  />
                </div>
                      <div className="space-y-2">
                        <Label htmlFor="username" className="text-xs sm:text-sm font-medium text-slate-800">
                          Username <span className="text-red-500">*</span>
                        </Label>
                  <Input
                    id="username"
                    value={newStudent.username}
                    onChange={(e) => setNewStudent({ ...newStudent, username: e.target.value })}
                    placeholder="Enter username"
                    className={cn(STUDENT_FORM_FIELD_CLASS, 'rounded-xl font-mono')}
                    required
                    autoComplete="off"
                  />
                </div>
                      <div className="space-y-2">
                        <Label htmlFor="email" className="text-xs sm:text-sm font-medium text-slate-800">
                          Email <span className="text-slate-500">(optional)</span>
                        </Label>
                  <Input
                    id="email"
                    type="email"
                    value={newStudent.email}
                    onChange={(e) => setNewStudent({ ...newStudent, email: e.target.value })}
                    className={cn(STUDENT_FORM_FIELD_CLASS, 'rounded-xl')}
                  />
                </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="classNumber" className="text-xs sm:text-sm font-medium text-slate-800">
                          {newStudentUsesAbacusProduct ? 'Abacus level' : 'Class Number'}{' '}
                          <span className="text-red-500">*</span>
                        </Label>
                  <Input
                    id="classNumber"
                    value={newStudent.classNumber}
                    onChange={(e) => setNewStudent({ ...newStudent, classNumber: e.target.value })}
                    className={cn(STUDENT_FORM_FIELD_CLASS, 'rounded-xl')}
                    required
                    placeholder={newStudentUsesAbacusProduct ? 'e.g. 1, 2, 3 (licensed level)' : 'e.g. 7, 8, 10'}
                  />
                </div>
                      <div className="space-y-2">
                        <Label htmlFor="rollNumber" className="text-xs sm:text-sm font-medium text-slate-800">
                          Roll Number <span className="text-slate-500">(optional)</span>
                        </Label>
                  <Input
                    id="rollNumber"
                    value={newStudent.rollNumber}
                    onChange={(e) => setNewStudent({ ...newStudent, rollNumber: e.target.value })}
                    className={cn(STUDENT_FORM_FIELD_CLASS, 'rounded-xl')}
                    placeholder="e.g. 101"
                  />
                </div>
                    </div>
                    {schoolProducts.length > 0 ? (
                      <div className="space-y-2">
                        <Label className="text-xs sm:text-sm font-medium text-slate-800">
                          Assigned products <span className="text-red-500">*</span>
                        </Label>
                        <p className="text-sm text-slate-600">Select the products, classes/levels, and subjects/categories this student can access.</p>
                        <TeacherProductAssignmentEditor rows={newProductRows} onChange={setNewProductRows} catalogProducts={schoolProducts} schoolAssignments={schoolAssignments} />
                        {capacityHint ? (
                          <p
                            className={cn(
                              'text-xs',
                              enrollmentBlocked ? 'text-red-700 font-medium' : 'text-amber-800',
                            )}
                          >
                            {capacityHint}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    {schoolHasAbacus ? (
                      <AbacusAccessPanel
                        enabled={newStudent.abacusEnabled}
                        onEnabledChange={(on) =>
                          setNewStudent((prev) => ({ ...prev, abacusEnabled: on }))
                        }
                        catalog={abacusCatalog}
                        category={newStudent.abacusCategory}
                        level={newStudent.abacusLevel}
                        onCategoryChange={(value) =>
                          setNewStudent((prev) => ({
                            ...prev,
                            abacusCategory: value,
                            abacusLevel: '',
                          }))
                        }
                        onLevelChange={(value) =>
                          setNewStudent((prev) => ({ ...prev, abacusLevel: value }))
                        }
                        fieldClass={cn(STUDENT_FORM_FIELD_CLASS, 'rounded-xl')}
                        levelLabel="Level (ceiling)"
                      />
                    ) : null}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="phone" className="text-xs sm:text-sm font-medium text-slate-800">Phone (Optional)</Label>
                  <Input
                    id="phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={newStudent.phone}
                    onChange={(e) =>
                      setNewStudent({
                        ...newStudent,
                        phone: e.target.value.replace(/\D/g, '').slice(0, 10),
                      })
                    }
                    className={cn(STUDENT_FORM_FIELD_CLASS, 'rounded-xl')}
                    placeholder="10-digit mobile"
                  />
                </div>
                      <div className="space-y-2">
                        <Label htmlFor="password" className="text-xs sm:text-sm font-medium text-slate-800">
                          Password <span className="text-red-500">*</span>
                        </Label>
                        <div className="relative">
                          <Input
                            id="password"
                            type={showNewStudentPassword ? 'text' : 'password'}
                            value={newStudent.password}
                            onChange={(e) => setNewStudent({ ...newStudent, password: e.target.value })}
                            className={cn(STUDENT_FORM_FIELD_CLASS, 'rounded-xl pr-10')}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            placeholder="Min 6 characters"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewStudentPassword((p) => !p)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-emerald-700 hover:text-[var(--brand-navy)]"
                            aria-label={showNewStudentPassword ? 'Hide password' : 'Show password'}
                          >
                            {showNewStudentPassword ? (
                              <EyeOff className="h-3 w-3 sm:h-4 sm:w-4" />
                            ) : (
                              <Eye className="h-3 w-3 sm:h-4 sm:w-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                    </div>
                    <div className="flex shrink-0 justify-end space-x-3 border-t border-emerald-100/80 bg-white/95 px-4 py-3 sm:px-6 sm:py-4">
                      <Button 
                        type="button" 
                        variant="outline" 
                        onClick={() => setIsAddDialogOpen(false)}
                        className="rounded-xl border-emerald-200 text-slate-800 hover:bg-emerald-50/80 backdrop-blur-sm"
                      >
                    Cancel
                  </Button>
                      <Button 
                        type="submit"
                        disabled={!!enrollmentBlocked}
                        className="bg-gradient-to-r from-emerald-500 to-[var(--brand-emerald)] hover:opacity-95 rounded-xl backdrop-blur-sm disabled:opacity-50"
                      >
                  Add Student
                </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
            
            {!mobileParity && students.length > 0 ? (
            <Dialog open={isDeleteAllDialogOpen} onOpenChange={setIsDeleteAllDialogOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="destructive"
                  className="h-10"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete all
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md bg-white/80 border-red-200 backdrop-blur-xl">
                <DialogHeader>
                  <DialogTitle className="text-lg sm:text-xl font-semibold text-red-900">
                    {deleteAllConfirmStep === 1 ? 'Delete All Students' : 'Final Confirmation'}
                  </DialogTitle>
                  <DialogDescription className="text-red-700">
                    {deleteAllConfirmStep === 1 
                      ? 'This action will permanently delete ALL students from the system. This cannot be undone.'
                      : 'Are you absolutely sure you want to delete ALL students? This is your final warning.'
                    }
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  {deleteAllConfirmStep === 1 ? (
                    <>
                      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                        <div className="flex items-center space-x-2 text-red-800">
                          <XCircle className="w-4 h-4 sm:w-5 sm:h-5" />
                          <span className="font-medium">Warning: This will delete {students.length} students</span>
                        </div>
                      </div>
                      <div className="flex justify-end space-x-3">
                        <Button 
                          type="button" 
                          variant="outline" 
                          onClick={resetDeleteAllDialog}
                          className="rounded-xl border-red-200 text-red-800 hover:bg-red-50 backdrop-blur-sm"
                        >
                          Cancel
                        </Button>
                        <Button 
                          type="button"
                          onClick={() => setDeleteAllConfirmStep(2)}
                          className="bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 rounded-xl backdrop-blur-sm"
                        >
                          Continue
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="bg-red-100 border-2 border-red-300 rounded-lg p-4">
                        <div className="flex items-center space-x-2 text-red-900">
                          <XCircle className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6" />
                          <span className="font-bold">FINAL WARNING</span>
                        </div>
                        <p className="text-red-800 mt-2">
                          You are about to permanently delete ALL {students.length} students. 
                          This action cannot be undone and will remove all student data from the system.
                        </p>
                      </div>
                      <div className="flex justify-end space-x-3">
                        <Button 
                          type="button" 
                          variant="outline" 
                          onClick={() => setDeleteAllConfirmStep(1)}
                          className="rounded-xl border-red-200 text-red-800 hover:bg-red-50 backdrop-blur-sm"
                        >
                          Go Back
                        </Button>
                        <Button 
                          type="button"
                          onClick={handleDeleteAllStudents}
                          className="bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 rounded-xl backdrop-blur-sm"
                        >
                          <Trash2 className="w-3 h-3 sm:w-4 sm:h-4 mr-2" />
                          DELETE ALL STUDENTS
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </DialogContent>
            </Dialog>
            ) : null}

          </div>
        </div>
          </div>
        </AdminPanel>

        <AdminPanel variant="premium" className={mobileParity ? undefined : 'p-0 overflow-hidden'}>
          {!mobileParity ? (
          <div className="sws-panel-header px-4 py-4 sm:px-6">
            <h3 className="text-lg font-bold text-[var(--brand-navy)]">Student list</h3>
            <p className="text-sm text-slate-600 mt-0.5">
              {filteredStudents.length} {filteredStudents.length === 1 ? 'student' : 'students'}
              {searchTerm.trim() ? ' matching your search' : ''}
            </p>
          </div>
          ) : (
          <div className="px-1 pb-2">
            <h3 className="text-base font-bold text-[var(--brand-navy)]">Students</h3>
            <p className="text-sm text-slate-600 mt-0.5">Add students with class and login — same as mobile.</p>
          </div>
          )}
        
          {filteredStudents.length > 0 ? (
            <div className={cn(
              mobileParity ? 'space-y-3' : 'p-3 sm:p-4 lg:p-6 space-y-3 sm:space-y-4 lg:space-y-6',
            )}>
              {(mobileParity || studentViewMode === 'all') && (
                <div className={cn(
                  mobileParity
                    ? 'space-y-3'
                    : 'grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 board:grid-cols-4 uhd:grid-cols-5 gap-4 [&>*]:min-w-0',
                )}>
                  {filteredStudents.map((student, index) => renderStudentCard(student, index))}
                </div>
              )}

              {!mobileParity && studentViewMode === 'class-wise' && (
                <div className="space-y-4">
                  {Object.keys(classSectionGroups).sort(sortByClassLabel).map((classKey) => {
                    const isClassCollapsed = collapsedClasses[classKey] ?? false;
                    return (
                      <div key={classKey} className="rounded-xl border border-emerald-200 bg-white/70 shadow-sm">
                        <button
                          type="button"
                          onClick={() => toggleClassCollapse(classKey)}
                          className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-emerald-50/80/70 rounded-xl"
                        >
                          <div className="flex items-center gap-2">
                            {isClassCollapsed ? <ChevronRight className="w-3 h-3 sm:w-4 sm:h-4 text-slate-600" /> : <ChevronDown className="w-3 h-3 sm:w-4 sm:h-4 text-slate-600" />}
                            <span className="font-semibold text-[var(--brand-navy)]">
                              Class {classKey}
                            </span>
                          </div>
                          <Badge className="bg-emerald-50 text-slate-600 border border-emerald-200">
                            {Object.values(classSectionGroups[classKey]).flat().length} students
                          </Badge>
                        </button>

                        {!isClassCollapsed && (
                          <div className="px-4 pb-4">
                            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 board:grid-cols-4 uhd:grid-cols-5 gap-4 [&>*]:min-w-0">
                              {Object.values(classSectionGroups[classKey])
                                .flat()
                                .map((student, idx) => renderStudentCard(student, `${classKey}-${idx}`))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

            </div>
          ) : (
            <SuperAdminEmptyState
              icon={Users}
              title="No students yet"
              description="Try adjusting your search or add the first student for this school."
              action={
                <Button onClick={() => setIsAddDialogOpen(true)} className={adminPremiumAccentBtn}>
                  <UserPlus className="w-4 h-4 mr-2" />
                  Add first student
                </Button>
              }
            />
          )}
        </AdminPanel>

      {/* Assign Class Dialog */}
      <Dialog open={isAssignClassDialogOpen} onOpenChange={setIsAssignClassDialogOpen}>
        <DialogContent className={cn(SWS_DIALOG, 'max-w-md')}>
          <DialogHeader>
            <DialogTitle className="text-lg sm:text-xl font-semibold text-[var(--brand-navy)]">Assign Class to Student</DialogTitle>
            <DialogDescription className="text-slate-600">
              {selectedStudentForClass && `Assign a class to ${selectedStudentForClass.name}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {availableClasses.length === 0 ? (
              <div className="text-center py-4 sm:py-6 lg:py-8">
                <GraduationCap className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-600">No classes available. Please create a class first.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {availableClasses.map((classItem) => (
                  <div
                    key={classItem.id}
                    className={`p-3 rounded-lg border cursor-pointer transition-all ${
                      selectedStudentForClass?.assignedClass === classItem.id
                        ? 'bg-emerald-50 border-emerald-400 border-2'
                        : 'bg-white border-emerald-200 hover:border-emerald-300 hover:bg-emerald-50/80'
                    }`}
                    onClick={async () => {
                      if (selectedStudentForClass) {
                        try {
                          const token = localStorage.getItem('authToken');
                          const response = await fetch(`${adminApi('')}/students/${selectedStudentForClass.id}/assign-class`, {
                            method: 'POST',
                            headers: {
                              'Authorization': `Bearer ${token}`,
                              'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({ classId: classItem.id })
                          });

                          const responseData = await response.json();

                          if (response.ok && responseData.success !== false) {
                            setIsAssignClassDialogOpen(false);
                            setSelectedStudentForClass(null);
                            fetchStudents();
                            alert('Class assigned successfully!');
                          } else {
                            alert(`Failed to assign class: ${responseData.message || 'Unknown error'}`);
                          }
                        } catch (error) {
                          console.error('Failed to assign class:', error);
                          alert('Failed to assign class. Please try again.');
                        }
                      }
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[var(--brand-navy)]">{classItem.name}</p>
                        {classItem.description && (
                          <p className="text-xs sm:text-sm text-emerald-700">{classItem.description}</p>
                        )}
                        <p className="text-xs text-slate-500 mt-1">
                          {classItem.studentCount || 0} students
                        </p>
                      </div>
                      {selectedStudentForClass?.assignedClass === classItem.id && (
                        <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-700" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end pt-4 border-t border-emerald-200">
              <Button
                variant="outline"
                onClick={() => {
                  setIsAssignClassDialogOpen(false);
                  setSelectedStudentForClass(null);
                }}
                className="border-emerald-200 text-slate-600 hover:bg-emerald-50/80"
              >
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Student Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className={cn(SWS_DIALOG_FORM, 'max-w-3xl')}>
          <DialogHeader className="shrink-0 border-b border-emerald-100/80 px-4 pb-3 pt-4 sm:px-6 sm:pt-6">
            <DialogTitle className="text-lg sm:text-xl font-semibold text-[var(--brand-navy)]">Edit Student &amp; Assign Products</DialogTitle>
            <DialogDescription className="text-slate-600">
              {selectedStudentForEdit && `Update information for ${selectedStudentForEdit.name}`}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateStudent} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6 sm:py-4">
            <section className="space-y-3">
              <Label>Assigned products</Label>
              <p className="text-sm text-slate-600">This student can access only the selected products, classes/levels, and subjects/categories. Remove all assignments to revoke product access.</p>
              <TeacherProductAssignmentEditor rows={editProductRows} onChange={setEditProductRows} catalogProducts={schoolProducts} schoolAssignments={schoolAssignments} />
            </section>
            <div className="space-y-2">
              <Label htmlFor="edit-name" className="text-[var(--brand-navy)]">Full Name *</Label>
              <Input
                id="edit-name"
                value={editStudent.name}
                onChange={(e) => setEditStudent({ ...editStudent, name: e.target.value })}
                placeholder="Enter full name"
                required
                className="border-emerald-200 focus:border-emerald-400"
              />
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="edit-username" className="text-[var(--brand-navy)]">Username (login)</Label>
              <Input
                id="edit-username"
                value={editStudent.username}
                readOnly
                disabled
                className="border-emerald-200 bg-gray-100 font-mono"
              />
              <p className="text-xs text-emerald-700">Username cannot be changed here</p>
            </div>
            {editStudent.email ? (
              <div className="space-y-2">
                <Label htmlFor="edit-email" className="text-[var(--brand-navy)]">Contact email</Label>
                <Input
                  id="edit-email"
                  type="email"
                  value={editStudent.email}
                  readOnly
                  disabled
                  className="border-emerald-200 bg-gray-100"
                />
              </div>
            ) : null}
            
            <div className="space-y-2">
              <Label htmlFor="edit-classNumber" className="text-[var(--brand-navy)]">Class Number</Label>
              <Input
                id="edit-classNumber"
                value={editStudent.classNumber}
                onChange={(e) => setEditStudent({ ...editStudent, classNumber: e.target.value })}
                placeholder="Enter class number (e.g., 10, 11, 12)"
                className="border-emerald-200 focus:border-emerald-400"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-rollNumber" className="text-[var(--brand-navy)]">Roll Number</Label>
              <Input
                id="edit-rollNumber"
                value={editStudent.rollNumber}
                onChange={(e) => setEditStudent({ ...editStudent, rollNumber: e.target.value })}
                placeholder="Enter roll number (used to match scanned OMR sheets)"
                className="border-emerald-200 focus:border-emerald-400"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-phone" className="text-[var(--brand-navy)]">Phone Number</Label>
              <Input
                id="edit-phone"
                type="tel"
                value={editStudent.phone}
                onChange={(e) => setEditStudent({ ...editStudent, phone: e.target.value })}
                placeholder="Enter phone number"
                className="border-emerald-200 focus:border-emerald-400"
              />
            </div>
            
            {schoolHasAbacus ? (
              <>
                {editStudent.abacusEnabled && !editStudent.hadAbacusProfile ? (
                  <p className="text-xs text-slate-600 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2">
                    This student does not have Abacus access yet. Enter a new password (min 6
                    characters) below to create it, or save to sync using their existing LMS password.
                  </p>
                ) : null}
                <AbacusAccessPanel
                  enabled={editStudent.abacusEnabled}
                  onEnabledChange={(on) =>
                    setEditStudent((prev) => ({ ...prev, abacusEnabled: on }))
                  }
                  catalog={abacusCatalog}
                  category={editStudent.abacusCategory}
                  level={editStudent.abacusLevel}
                  onCategoryChange={(value) =>
                    setEditStudent((prev) => ({
                      ...prev,
                      abacusCategory: value,
                      abacusLevel: '',
                    }))
                  }
                  onLevelChange={(value) =>
                    setEditStudent((prev) => ({ ...prev, abacusLevel: value }))
                  }
                  fieldClass={cn(STUDENT_FORM_FIELD_CLASS, 'rounded-xl')}
                        levelLabel="Level (ceiling)"
                />
                <div className="space-y-2">
                  <Label htmlFor="edit-abacus-password" className="text-[var(--brand-navy)]">
                    Password (only if Abacus access not set yet)
                  </Label>
                  <Input
                    id="edit-abacus-password"
                    type="password"
                    value={editStudent.abacusPassword}
                    onChange={(e) =>
                      setEditStudent({ ...editStudent, abacusPassword: e.target.value })
                    }
                    placeholder="Min 6 characters — leave blank if already linked"
                    className="border-emerald-200 focus:border-emerald-400"
                  />
                </div>
              </>
            ) : null}

            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="edit-isActive"
                checked={editStudent.isActive}
                onChange={(e) => setEditStudent({ ...editStudent, isActive: e.target.checked })}
                className="rounded border-emerald-200"
              />
              <Label htmlFor="edit-isActive" className="text-[var(--brand-navy)] cursor-pointer">
                Active Account
              </Label>
            </div>
            
            </div>
            
            <div className="flex shrink-0 justify-end space-x-2 border-t border-emerald-100/80 bg-white/95 px-4 py-3 sm:px-6 sm:py-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsEditDialogOpen(false);
                  setSelectedStudentForEdit(null);
                }}
                className="border-emerald-200 text-slate-600 hover:bg-emerald-50/80"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-gradient-to-r from-emerald-500 to-[var(--brand-emerald)] hover:opacity-95 text-white"
              >
                Update Student
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

    </AdminPageShell>
  );
};

export default UserManagement;
