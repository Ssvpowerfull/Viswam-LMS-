import { useState, useEffect, useRef, useMemo } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogShell, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { UsersIcon, UserPlusIcon, EditIcon, TrashIcon, Building2, GraduationCapIcon, BookOpenIcon, SearchIcon, Loader2, XIcon, EyeIcon, Eye, EyeOff, Upload, Download, FileSpreadsheet, RotateCcw, Calculator } from "lucide-react";
import { resetSuperAdminSchoolOttQuota } from "@/lib/ott/quota-api";
import { useToast } from "@/hooks/use-toast";
import { LoadError } from "@/components/LoadError";
import { loadErrorMessage, loadFailed } from "@/lib/http-error";
import { API_BASE_URL } from "@/lib/api-config";
import { downloadSchoolCsvTemplate, uploadSchoolsCsv } from "@/lib/school-csv";
import { SchoolLocationFields } from "@/components/admin/SchoolLocationFields";
import {
  resolveDistrictValue,
  splitDistrictForEdit,
} from "@/lib/india-locations";
import { fetchProducts, getProductClassNumbers, productLabel, type Product } from "@/lib/products";
import { isOpenAccessProduct } from "@/lib/product-groups";
import {
  SchoolProductAssignmentEditor,
  newProductAssignmentRow,
  deriveProductsFromAssignments,
  normalizeAssignmentsFromApi,
  assignmentToApiPayload,
  isAssignmentRowValid,
  prepareAssignmentRowsForSave,
  type ProductAssignmentApi,
  type ProductAssignmentRow,
} from "@/components/admin/SchoolProductAssignmentEditor";
import { cn } from "@/lib/utils";
import {
  isValidSchoolCodeInput,
  sanitizeSchoolCodeInput,
  suggestSchoolCodeFromName,
  scrollSchoolFormSection,
  validateSchoolCoreFields,
} from "@/lib/school-form-validation";
import {
  SuperAdminInnerPage,
  SuperAdminToolbar,
  SuperAdminStatCard,
  SA_BTN_PRIMARY,
  SA_BTN_OUTLINE,
  SA_SCHOOL_CARD,
  SA_INPUT,
} from "@/components/super-admin/premium";
import { SchoolAbacusWorkspace } from "@/components/admin/SchoolAbacusWorkspace";
import {
  AbacusCategoryLevelFields,
  productAssignmentRowsIncludeAbacus,
} from "@/components/admin/AbacusCategoryLevelFields";
import {
  fetchAbacusCatalog,
  fetchAbacusSchoolByLmsAdmin,
  upsertAbacusSchoolForLmsAdmin,
  deleteAbacusSchool,
  type AbacusCategory,
} from "@/lib/abacus-api";

function schoolHasAbacusProduct(admin: { productCodes?: string[] }) {
  return (admin.productCodes || []).some((c) => /abacus/i.test(String(c || "")));
}

function isAbacusCatalogProduct(product?: Pick<Product, "code" | "name"> | null) {
  return /abacus/i.test(`${product?.code || ""} ${product?.name || ""}`);
}

function findAbacusProductCode(products: Product[]) {
  return products.find(isAbacusCatalogProduct)?.code || "ABACUS";
}

function buildAbacusProductAssignment(products: Product[], maxStrength = 40): ProductAssignmentApi {
  const productCode = findAbacusProductCode(products);
  const product = products.find((p) => p.code === productCode);
  const slots = getProductClassNumbers(product).length ? getProductClassNumbers(product) : ["1", "2", "3"];
  const strength = Math.max(1, Math.floor(Number(maxStrength) || 40));
  return {
    productCode,
    classesFrom: slots[0],
    classesTo: slots[slots.length - 1],
    maxStrength: strength,
    classLicenses: slots.map((classNumber) => ({
      classNumber,
      maxStrength: strength,
    })),
  };
}

function upsertAbacusAssignmentRow(
  rows: ProductAssignmentRow[],
  products: Product[],
): ProductAssignmentRow[] {
  const code = findAbacusProductCode(products);
  const product = products.find((p) => p.code === code);
  const withoutAbacus = rows.filter(
    (row) => !isAbacusCatalogProduct(products.find((p) => p.code === row.productCode)),
  );
  if (!product) {
    return withoutAbacus.length ? withoutAbacus : [newProductAssignmentRow()];
  }
  return [...withoutAbacus, newProductAssignmentRow(code, product)];
}

function stripAbacusAssignmentRows(
  rows: ProductAssignmentRow[],
  products: Product[],
): ProductAssignmentRow[] {
  return rows.filter(
    (row) => !isAbacusCatalogProduct(products.find((p) => p.code === row.productCode)),
  );
}

function defaultNonAbacusProduct(products: Product[]) {
  return (
    products.find((p) => !isAbacusCatalogProduct(p) && !isOpenAccessProduct(p)) ||
    products.find((p) => !isAbacusCatalogProduct(p)) ||
    products[0]
  );
}

function stripAbacusFromSchoolProducts<
  T extends { productCode: string },
>(productCodes: string[], primaryProductCode: string, productAssignments: T[]) {
  const productAssignmentsOut = productAssignments.filter((a) => !/abacus/i.test(a.productCode));
  const productCodesOut = productCodes.filter((c) => !/abacus/i.test(c));
  let primaryOut = primaryProductCode;
  if (primaryOut && /abacus/i.test(primaryOut)) {
    primaryOut = productCodesOut[0] || "";
  }
  return {
    productCodes: productCodesOut,
    primaryProductCode: primaryOut,
    productAssignments: productAssignmentsOut,
  };
}

/** Visible borders/background on white dialogs (muted/40 was nearly invisible). */
const SCHOOL_FORM_FIELD_CLASS =
  "border border-slate-300 bg-slate-100 text-slate-900 shadow-sm placeholder:text-slate-500 focus-visible:border-slate-400 focus-visible:ring-2 focus-visible:ring-slate-400/30";

/** Overrides default Dialog lg:max-w-2xl so school forms use full desktop width. */
const SCHOOL_DIALOG_CONTENT_CLASS =
  "flex max-h-[min(100dvh,100svh)] w-[min(96vw,42rem)] max-w-[min(96vw,42rem)] translate-x-[-50%] translate-y-[-50%] flex-col gap-0 overflow-hidden p-0 sm:max-h-[94vh] sm:w-[min(94vw,56rem)] sm:max-w-[min(94vw,56rem)] md:w-[min(92vw,64rem)] md:max-w-[min(92vw,64rem)] lg:w-[min(90vw,72rem)] lg:max-w-[min(90vw,72rem)] xl:w-[min(88vw,80rem)] xl:max-w-[min(88vw,80rem)] 2xl:w-[min(86vw,88rem)] 2xl:max-w-[min(86vw,88rem)]";

const SCHOOL_FORM_GRID_CLASS = "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3";

interface SchoolDetailsForm {
  doorNo: string;
  street: string;
  area: string;
  city: string;
  district: string;
  /** May be present on API payloads; the form also keeps state on the parent object for selects. */
  state?: string;
  medium: string;
  classesFrom: string;
  classesTo: string;
  totalStrength: string;
  schoolType: string;
}

interface Admin {
  id: string;
  schoolId?: string;
  adminUserId?: string;
  name: string;
  username: string;
  email: string;
  board?: string;
  primaryProductCode?: string;
  productCodes?: string[];
  productAssignments?: ProductAssignmentRow[];
  curriculumBoard?: string;
  isVishwamEduExclusive?: boolean;
  state?: string;
  place?: string;
  schoolName?: string;
  schoolCode?: string;
  schoolLogo?: string;
  phone?: string;
  pin?: string;
  contactPerson?: string;
  secondaryContactPerson?: string;
  secondaryContactPhone?: string;
  schoolDetails?: SchoolDetailsForm;
  permissions: string[];
  status: string;
  isActive?: boolean;
  joinDate: string;
  createdBySuperAdminUsername?: string;
  stats: {
    students: number;
    teachers: number;
    videos: number;
    assessments: number;
    exams: number;
    totalExamsTaken: number;
    averageScore: string;
    averageAccuracy: string;
  };
  analytics: {
    topStudents: Array<{
      studentName: string;
      studentEmail: string;
      totalExams: number;
      averageScore: string;
    }>;
    recentResults: Array<{
      examTitle: string;
      studentName: string;
      score: number;
      marks: string;
      completedAt: string;
    }>;
    subjectPerformance: Array<{
      subject: string;
      accuracy: string;
      averageScore: string;
      totalQuestions: number;
      correctAnswers: number;
    }>;
  };
}

const resolveLogoUrl = (logoUrl?: string): string => {
  if (!logoUrl) return "";
  if (/^https?:\/\//i.test(logoUrl)) return logoUrl;
  return `${API_BASE_URL}${logoUrl.startsWith("/") ? logoUrl : `/${logoUrl}`}`;
};

/** Phone fields: digits only, maximum 10 (Indian mobile). */
const sanitizePhoneInput = (value: string) => value.replace(/\D/g, "").slice(0, 10);

const isValidOptionalPhone = (phone: string) => {
  const digits = sanitizePhoneInput(phone);
  return digits.length === 0 || digits.length === 10;
};

/** Admin portal modules — `id` must match backend `ALLOWED_SCHOOL_PORTAL_PERMISSIONS` in superAdminValidator.js */
const SCHOOL_PORTAL_MODULE_GROUPS: {
  category: string;
  modules: { id: string; title: string; description: string }[];
}[] = [
  {
    category: "Core",
    modules: [
      {
        id: "User Management",
        title: "User management",
        description: "Students, teachers, classes, and class dashboards.",
      },
      {
        id: "Content Management",
        title: "Content management",
        description: "Subjects, curriculum content, uploads, and learning materials.",
      },
      {
        id: "Analytics",
        title: "Analytics",
        description: "Overview stats, performance metrics, and reports.",
      },
    ],
  },
  {
    category: "Teaching & learning",
    modules: [
      {
        id: "Exam Management",
        title: "Exam management",
        description: "Exam visibility, scheduling, and exam-related tools.",
      },
      {
        id: "Learning Paths",
        title: "Learning paths",
        description: "Structured learning paths and progression.",
      },
      {
        id: "School Calendar",
        title: "School calendar",
        description: "Calendar events and school schedule.",
      },
      {
        id: "Edu OTT",
        title: "Edu OTT & video",
        description: "Video library and Edu OTT content.",
      },
    ],
  },
  {
    category: "Account & billing",
    modules: [
      {
        id: "Subscriptions",
        title: "Subscriptions",
        description: "Plans, billing, and subscription management.",
      },
      {
        id: "Settings",
        title: "Settings",
        description: "School profile and portal configuration.",
      },
    ],
  },
];

const SCHOOL_PORTAL_FEATURE_IDS = SCHOOL_PORTAL_MODULE_GROUPS.flatMap((g) => g.modules.map((m) => m.id));

function isUnlimitedPortalAccess(perms: string[] | undefined): boolean {
  if (!perms || perms.length === 0) return true;
  const set = new Set(perms);
  return SCHOOL_PORTAL_FEATURE_IDS.every((f) => set.has(f));
}

function resolvePortalPermissions(
  mode: "unlimited" | "limited",
  selected: string[]
): string[] {
  if (mode === "unlimited") return [...SCHOOL_PORTAL_FEATURE_IDS];
  return SCHOOL_PORTAL_FEATURE_IDS.filter((f) => selected.includes(f));
}

function portalCheckboxId(prefix: string, moduleId: string) {
  return `${prefix}-${moduleId.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}

/** Values stored as `curriculumBoard` / non–VISWAM Prep `board` (must match backend CURRICULUM_BOARDS). */
const CURRICULUM_BOARD_CODES = ["CBSE", "STATE", "SSC", "ICSE", "IB", "CAMBRIDGE"] as const;

function isCurriculumBoardCode(b?: string): boolean {
  const u = String(b || "").toUpperCase().trim();
  return (CURRICULUM_BOARD_CODES as readonly string[]).includes(u);
}

function isVishwamEduBoardCode(b?: string): boolean {
  const code = String(b || "").toUpperCase().trim();
  return code === "VISHWAM_EDU" || code === "ASLI_EXCLUSIVE_SCHOOLS";
}

/** Curriculum dropdown value only — never the Vishwam Edu hub board code. */
function normalizeCurriculumSelection(b?: string): string {
  if (isVishwamEduBoardCode(b) || !isCurriculumBoardCode(b)) {
    return "CBSE";
  }
  return String(b).toUpperCase().trim();
}

function curriculumDisplayLabel(code?: string): string {
  const u = (code || "").toUpperCase();
  const labels: Record<string, string> = {
    CBSE: "CBSE",
    STATE: "State Board",
    SSC: "SSC / State Board",
    ICSE: "ICSE",
    IB: "IB",
    CAMBRIDGE: "Cambridge (CAIE)",
  };
  return labels[u] || code || "";
}

export default function AdminManagement({
  initialEditSchoolId = null,
  initialAddOpen = false,
  editOnly = false,
  onEmbedComplete,
}: {
  initialEditSchoolId?: string | null;
  /** When true, open the add-school dialog once data has loaded (desktop embed). */
  initialAddOpen?: boolean;
  /** When true, hide the school list and only show the edit/create dialogs. */
  editOnly?: boolean;
  /** Desktop embed: return to school list after save instead of navigating away. */
  onEmbedComplete?: () => void;
}) {
  const [, setLocation] = useLocation();
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [productsError, setProductsError] = useState("");
  const [isAddingAdmin, setIsAddingAdmin] = useState(false);
  const addAdminSubmitLock = useRef(false);
  const embedEditOpenedRef = useRef(false);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(initialAddOpen);
  const [isBulkDialogOpen, setIsBulkDialogOpen] = useState(false);
  const [bulkCsvFile, setBulkCsvFile] = useState<File | null>(null);
  const [isBulkUploading, setIsBulkUploading] = useState(false);
  const bulkCsvInputRef = useRef<HTMLInputElement>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<Admin | null>(null);
  const [isUpdatingAdmin, setIsUpdatingAdmin] = useState(false);
  const [isDeletingAdmin, setIsDeletingAdmin] = useState(false);
  const [resettingQuotaSchoolId, setResettingQuotaSchoolId] = useState<string | null>(null);
  const [abacusWorkspaceAdmin, setAbacusWorkspaceAdmin] = useState<Admin | null>(null);
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [abacusCatalog, setAbacusCatalog] = useState<AbacusCategory[]>([]);
  const [newSchoolAbacusEnabled, setNewSchoolAbacusEnabled] = useState(false);
  const [newSchoolAbacus, setNewSchoolAbacus] = useState({ category: "", level: "" });
  const [editSchoolAbacus, setEditSchoolAbacus] = useState({ category: "", level: "" });
  const [editSchoolAbacusEnabled, setEditSchoolAbacusEnabled] = useState(false);
  // True while we're confirming this school's real Abacus link status against the
  // dedicated Abacus record. Saving before this resolves must not be allowed to
  // treat a stale/default "off" guess as the admin's real intent — that's what was
  // silently deleting Abacus access on unrelated edits.
  const [editAbacusStatusLoading, setEditAbacusStatusLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const abacusCatalogProduct = useMemo(
    () => catalogProducts.find(isAbacusCatalogProduct),
    [catalogProducts],
  );
  const DEFAULT_CURRICULUM_BOARD = "CBSE";

  const emptySchoolDetails = (): SchoolDetailsForm => ({
    doorNo: '',
    street: '',
    area: '',
    city: '',
    district: '',
    medium: '',
    classesFrom: '6',
    classesTo: '10',
    totalStrength: '',
    schoolType: ''
  });

  const [newAdminCustomDistrict, setNewAdminCustomDistrict] = useState("");
  const [editAdminCustomDistrict, setEditAdminCustomDistrict] = useState("");
  const [newProductAssignments, setNewProductAssignments] = useState<ProductAssignmentRow[]>([
    newProductAssignmentRow(),
  ]);
  const [newAdmin, setNewAdmin] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
    primaryProductCode: '',
    productCodes: [] as string[],
    isVishwamEduExclusive: false,
    state: '',
    schoolName: '',
    schoolCode: '',
    schoolLogo: '',
    phone: '',
    pin: '',
    contactPerson: '',
    secondaryContactPerson: '',
    secondaryContactPhone: '',
    schoolDetails: emptySchoolDetails(),
    accessMode: 'unlimited' as 'unlimited' | 'limited',
    limitedFeatures: [...SCHOOL_PORTAL_FEATURE_IDS] as string[],
  });
  const [showNewAdminPassword, setShowNewAdminPassword] = useState(false);
  const [showEditPasswordChange, setShowEditPasswordChange] = useState(false);
  const [editNewPassword, setEditNewPassword] = useState("");
  const [showEditNewPassword, setShowEditNewPassword] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  const resetEditPasswordUi = () => {
    setShowEditPasswordChange(false);
    setEditNewPassword("");
    setShowEditNewPassword(false);
  };

  const isMutationBusy =
    isAddingAdmin || isUpdatingAdmin || isDeletingAdmin || isSavingPassword;

  const [editProductAssignments, setEditProductAssignments] = useState<ProductAssignmentRow[]>([
    newProductAssignmentRow(),
  ]);
  const [editAdmin, setEditAdmin] = useState({
    name: '',
    username: '',
    email: '',
    primaryProductCode: '',
    productCodes: [] as string[],
    isVishwamEduExclusive: false,
    state: '',
    schoolName: '',
    schoolCode: '',
    schoolLogo: '',
    phone: '',
    pin: '',
    contactPerson: '',
    secondaryContactPerson: '',
    secondaryContactPhone: '',
    schoolDetails: emptySchoolDetails(),
    isActive: true,
    accessMode: 'unlimited' as 'unlimited' | 'limited',
    limitedFeatures: [...SCHOOL_PORTAL_FEATURE_IDS] as string[],
  });
  const [isUploadingAddLogo, setIsUploadingAddLogo] = useState(false);
  const [isUploadingEditLogo, setIsUploadingEditLogo] = useState(false);
  const mapAdminState = (admin: any): Admin => {
    const sd = admin?.schoolDetails || {};
    const productAssignments = normalizeAssignmentsFromApi(
      admin?.productAssignments,
      admin?.productCodes,
      sd,
      catalogProducts,
    );
    return {
      ...admin,
      id: String(admin.id || admin._id || ""),
      schoolId: admin.schoolId ? String(admin.schoolId) : admin.schoolId,
      productAssignments,
      permissions: Array.isArray(admin.permissions) ? admin.permissions : [],
      state: admin?.state || sd?.state || admin?.place || '',
      schoolDetails: {
        doorNo: sd.doorNo || '',
        street: sd.street || '',
        area: sd.area || '',
        city: sd.city || '',
        district: sd.district || '',
        medium: sd.medium || '',
        classesFrom: sd.classesFrom || '6',
        classesTo: sd.classesTo || '10',
        totalStrength: sd.totalStrength || '',
        schoolType: sd.schoolType || ''
      }
    };
  };

  const completeAddAdminSuccess = (
    newSchoolAdminId?: string,
    description = "School added successfully",
  ) => {
    setNewAdmin({
      name: '',
      username: '',
      email: '',
      password: '',
      primaryProductCode: '',
      productCodes: [],
      isVishwamEduExclusive: false,
      state: '',
      schoolName: '',
      schoolCode: '',
      schoolLogo: '',
      phone: '',
      pin: '',
      contactPerson: '',
      secondaryContactPerson: '',
      secondaryContactPhone: '',
      schoolDetails: emptySchoolDetails(),
      accessMode: "unlimited",
      limitedFeatures: [...SCHOOL_PORTAL_FEATURE_IDS],
    });
    setNewProductAssignments(() => {
      const product = defaultNonAbacusProduct(catalogProducts);
      return product ? [newProductAssignmentRow(product.code, product)] : [newProductAssignmentRow()];
    });
    setNewAdminCustomDistrict("");
    setNewSchoolAbacusEnabled(false);
    setNewSchoolAbacus({ category: "", level: "" });
    setShowNewAdminPassword(false);
    setIsAddDialogOpen(false);
    toast({
      title: "Success",
      description,
    });
    if (editOnly) {
      onEmbedComplete?.();
    } else if (newSchoolAdminId) {
      setLocation(`/super-admin/schools/${newSchoolAdminId}`);
    }
  };

  const completeEditEmbedSuccess = (description = "School updated successfully") => {
    setIsEditDialogOpen(false);
    setEditingAdmin(null);
    resetEditPasswordUi();
    setEditSchoolAbacusEnabled(false);
    setEditSchoolAbacus({ category: "", level: "" });
    toast({
      title: "Success",
      description,
    });
    onEmbedComplete?.();
  };

  const refreshAdminsFromApi = async (token: string) => {
    const list = await fetch(`${API_BASE_URL}/api/super-admin/admins`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (Array.isArray(list)) {
      const mapped = list.map(mapAdminState);
      setAdmins(mapped);
      return mapped;
    }
    if (list?.data && Array.isArray(list.data)) {
      const mapped = list.data.map(mapAdminState);
      setAdmins(mapped);
      return mapped;
    }
    return admins;
  };

  const handleBulkCsvUpload = async () => {
    if (!bulkCsvFile) {
      toast({
        title: "No file selected",
        description: "Choose a CSV or Excel file to upload.",
        variant: "destructive",
      });
      return;
    }
    setIsBulkUploading(true);
    try {
      const result = await uploadSchoolsCsv(bulkCsvFile);
      if (!result.ok) {
        throw new Error(result.message || "Upload failed");
      }
      const token = localStorage.getItem("authToken");
      if (token) await refreshAdminsFromApi(token);
      const errCount = result.data?.errors?.length || 0;
      toast({
        title: "Bulk import complete",
        description: `Created ${result.data?.created ?? 0} of ${result.data?.totalRows ?? 0} school(s)${errCount ? ` · ${errCount} row error(s)` : ""}.`,
        variant: errCount && !result.data?.created ? "destructive" : "default",
      });
      setBulkCsvFile(null);
      if (bulkCsvInputRef.current) bulkCsvInputRef.current.value = "";
      if (!errCount || (result.data?.created ?? 0) > 0) setIsBulkDialogOpen(false);
    } catch (err) {
      toast({
        title: "Bulk import failed",
        description: err instanceof Error ? err.message : "Upload failed",
        variant: "destructive",
      });
    } finally {
      setIsBulkUploading(false);
    }
  };

  /**
   * Curriculum the school aligns to. VISWAM Prep vs normal usage is the toggle below (not a board value).
   */
  const boardOptions = [
    { value: "CBSE", label: "CBSE — Central Board of Secondary Education" },
    { value: "SSC", label: "SSC — State Board / Secondary School Certificate" },
    { value: "STATE", label: "State Board (generic)" },
    { value: "ICSE", label: "ICSE — Indian Certificate of Secondary Education" },
    { value: "IB", label: "IB — International Baccalaureate" },
    { value: "CAMBRIDGE", label: "Cambridge — CAIE / Cambridge International" },
  ];

  const normalizeCurriculumBoard = (b?: string): string => {
    const code = normalizeCurriculumSelection(b);
    return boardOptions.some((o) => o.value === code) ? code : DEFAULT_CURRICULUM_BOARD;
  };

  /** Curriculum boards for the dropdown (VISWAM Exclusive Schools is not a curriculum option). */
  const curriculumBoardOptions = boardOptions.filter(
    (o) => !isVishwamEduBoardCode(o.value)
  );

  const mediumOptions = [
    { value: 'English', label: 'English' },
    { value: 'Hindi', label: 'Hindi' },
    { value: 'Telugu', label: 'Telugu' },
    { value: 'Tamil', label: 'Tamil' },
    { value: 'Kannada', label: 'Kannada' },
    { value: 'Malayalam', label: 'Malayalam' },
    { value: 'Marathi', label: 'Marathi' },
    { value: 'Gujarati', label: 'Gujarati' },
    { value: 'Bengali', label: 'Bengali' },
    { value: 'Urdu', label: 'Urdu' },
    { value: 'Other', label: 'Other' }
  ];

  const schoolTypeOptions = [
    { value: 'Government', label: 'Government' },
    { value: 'Private', label: 'Private' },
    { value: 'Aided', label: 'Aided' },
    { value: 'International', label: 'International' },
    { value: 'Other', label: 'Other' }
  ];

  // Indian states/UT labels with short codes
  const stateOptions = [
    { value: 'Andhra Pradesh', label: 'Andhra Pradesh (AP)' },
    { value: 'Arunachal Pradesh', label: 'Arunachal Pradesh (AR)' },
    { value: 'Assam', label: 'Assam (AS)' },
    { value: 'Bihar', label: 'Bihar (BR)' },
    { value: 'Chhattisgarh', label: 'Chhattisgarh (CG)' },
    { value: 'Goa', label: 'Goa (GA)' },
    { value: 'Gujarat', label: 'Gujarat (GJ)' },
    { value: 'Haryana', label: 'Haryana (HR)' },
    { value: 'Himachal Pradesh', label: 'Himachal Pradesh (HP)' },
    { value: 'Jharkhand', label: 'Jharkhand (JH)' },
    { value: 'Karnataka', label: 'Karnataka (KA)' },
    { value: 'Kerala', label: 'Kerala (KL)' },
    { value: 'Madhya Pradesh', label: 'Madhya Pradesh (MP)' },
    { value: 'Maharashtra', label: 'Maharashtra (MH)' },
    { value: 'Manipur', label: 'Manipur (MN)' },
    { value: 'Meghalaya', label: 'Meghalaya (ML)' },
    { value: 'Mizoram', label: 'Mizoram (MZ)' },
    { value: 'Nagaland', label: 'Nagaland (NL)' },
    { value: 'Odisha', label: 'Odisha (OD)' },
    { value: 'Punjab', label: 'Punjab (PB)' },
    { value: 'Rajasthan', label: 'Rajasthan (RJ)' },
    { value: 'Sikkim', label: 'Sikkim (SK)' },
    { value: 'Tamil Nadu', label: 'Tamil Nadu (TN)' },
    { value: 'Telangana', label: 'Telangana (TS)' },
    { value: 'Tripura', label: 'Tripura (TR)' },
    { value: 'Uttar Pradesh', label: 'Uttar Pradesh (UP)' },
    { value: 'Uttarakhand', label: 'Uttarakhand (UK)' },
    { value: 'West Bengal', label: 'West Bengal (WB)' },
    { value: 'Andaman and Nicobar Islands', label: 'Andaman and Nicobar Islands (AN)' },
    { value: 'Chandigarh', label: 'Chandigarh (CH)' },
    { value: 'Dadra and Nagar Haveli and Daman and Diu', label: 'Dadra and Nagar Haveli and Daman and Diu (DN)' },
    { value: 'Delhi', label: 'Delhi (DL)' },
    { value: 'Jammu and Kashmir', label: 'Jammu and Kashmir (JK)' },
    { value: 'Ladakh', label: 'Ladakh (LA)' },
    { value: 'Lakshadweep', label: 'Lakshadweep (LD)' },
    { value: 'Puducherry', label: 'Puducherry (PY)' }
  ];
  const stateCodeToName = stateOptions.reduce<Record<string, string>>((acc, option) => {
    const codeMatch = option.label.match(/\(([A-Z]{2})\)$/);
    if (codeMatch) {
      acc[codeMatch[1]] = option.value;
    }
    return acc;
  }, {});
  const { toast } = useToast();

  const normalizeStateValue = (state?: string): string => {
    if (!state) return '';
    const normalizedState = state.trim();
    if (!normalizedState) return '';

    const exactMatch = stateOptions.find(
      (option) => option.value.toLowerCase() === normalizedState.toLowerCase()
    );
    if (exactMatch) {
      return exactMatch.value;
    }

    const mappedByCode = stateCodeToName[normalizedState.toUpperCase()];
    if (mappedByCode) {
      return mappedByCode;
    }

    const labelMatch = stateOptions.find((option) =>
      option.label.toLowerCase().includes(normalizedState.toLowerCase())
    );
    return labelMatch?.value || '';
  };

  const uploadSchoolLogo = async (file: File): Promise<string | null> => {
    const token = localStorage.getItem('authToken');
    const formData = new FormData();
    formData.append('logo', file);

    const response = await fetch(`${API_BASE_URL}/api/super-admin/admins/upload-logo`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
      body: formData
    });

    const result = await response.json();
    if (!response.ok || !result?.success || !result?.logoUrl) {
      throw new Error(result?.message || 'Failed to upload school logo');
    }

    return result.logoUrl;
  };

  // Fetch admins from API
  useEffect(() => {
    const fetchAdmins = async () => {
      setIsLoading(true);
      setLoadError("");
      try {
        const token = localStorage.getItem('authToken');
        const response = await fetch(`${API_BASE_URL}/api/super-admin/admins`, {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        });
        
        if (response.ok) {
          const data = await response.json();
          console.log('Fetched admins data:', data);
          
          // Handle both wrapped and direct array responses
          if (Array.isArray(data)) {
            setAdmins(data.map(mapAdminState));
          } else if (data.data && Array.isArray(data.data)) {
            setAdmins(data.data.map(mapAdminState));
          } else {
            throw new Error('Could not load schools: unexpected server response.');
          }
        } else {
          throw loadFailed(response, 'schools');
        }
      } catch (error) {
        console.error('Error fetching admins:', error);
        setAdmins([]);
        // shown instead of "No Schools Found" and 0 / 0 / 0, so an outage never looks like an empty platform (F-6)
        setLoadError(error instanceof Error && error.message.startsWith('Could not load') ? error.message : loadErrorMessage(error, 'schools'));
      } finally {
        setIsLoading(false);
      }
    };

    fetchAdmins();
    fetchProducts({ strict: true, includeInactive: true })
    .then((list) => {
      setProductsError("");
      return list;
    })
    .catch((err: unknown) => {
      setProductsError(loadErrorMessage(err, "products")); // shown, not read as "no products" (F-7)
      return [] as Product[];
    }).then(setCatalogProducts);
    fetchAbacusCatalog().then(setAbacusCatalog).catch(() => setAbacusCatalog([]));
  }, [reloadKey]);

  const addFormHasAbacus = useMemo(
    () =>
      newSchoolAbacusEnabled ||
      productAssignmentRowsIncludeAbacus(newProductAssignments, catalogProducts),
    [newSchoolAbacusEnabled, newProductAssignments, catalogProducts],
  );

  const editFormHasAbacus = useMemo(
    () =>
      editSchoolAbacusEnabled ||
      productAssignmentRowsIncludeAbacus(editProductAssignments, catalogProducts),
    [editSchoolAbacusEnabled, editProductAssignments, catalogProducts],
  );

  const resolveEditProductRows = () => {
    const totalStrength = editAdmin.schoolDetails.totalStrength?.trim() || "";
    return prepareAssignmentRowsForSave(
      editProductAssignments,
      catalogProducts,
      totalStrength,
    );
  };

  const resolveNewProductRows = () => {
    const totalStrength = newAdmin.schoolDetails.totalStrength?.trim() || "";
    return prepareAssignmentRowsForSave(
      newProductAssignments,
      catalogProducts,
      totalStrength,
    );
  };

  const handleAddAdmin = async () => {
    if (isAddingAdmin || addAdminSubmitLock.current) return;

    const sd = newAdmin.schoolDetails;
    const resolvedDistrict = resolveDistrictValue(sd.district, newAdminCustomDistrict);
    const rowsWithDefaults = resolveNewProductRows();
    const validAssignments = rowsWithDefaults.filter((r) =>
      isAssignmentRowValid(r, catalogProducts),
    );
    const hasAbacusRows = productAssignmentRowsIncludeAbacus(validAssignments, catalogProducts);
    const abacusActive = addFormHasAbacus;
    let productAssignments: ProductAssignmentApi[] = validAssignments
      .map(assignmentToApiPayload)
      .filter((r): r is NonNullable<ReturnType<typeof assignmentToApiPayload>> => !!r);

    const coreIssue = validateSchoolCoreFields({
      name: newAdmin.name,
      username: newAdmin.username,
      password: newAdmin.password,
      schoolName: newAdmin.schoolName,
      schoolCode: newAdmin.schoolCode,
      state: newAdmin.state,
      city: sd.city,
      district: resolvedDistrict,
      zone: sd.area,
      requirePassword: true,
    });
    if (coreIssue) {
      if (editOnly) scrollSchoolFormSection(coreIssue.section);
      toast({
        title: "Error",
        description: coreIssue.message,
        variant: "destructive",
      });
      return;
    }

    if (!abacusActive && !productAssignments.length) {
      if (editOnly) scrollSchoolFormSection("products");
      toast({
        title: "Error",
        description: editOnly
          ? "Select at least one product (IIT, EEL, or Abacus), or enable Abacus portal."
          : "Add at least one product (IIT, EEL, or Abacus), or enable Abacus portal.",
        variant: "destructive",
      });
      return;
    }

    setNewProductAssignments(rowsWithDefaults);
    let { productCodes, primaryProductCode } = deriveProductsFromAssignments(validAssignments);

    if (abacusActive && !hasAbacusRows) {
      const defaultStrength =
        productAssignments[0]?.maxStrength ||
        Number(newAdmin.schoolDetails.totalStrength) ||
        40;
      const abacusAssignment = buildAbacusProductAssignment(catalogProducts, defaultStrength);
      productAssignments = [
        ...productAssignments.filter((a) => !/abacus/i.test(a.productCode)),
        abacusAssignment,
      ];
      if (!productCodes.some((c) => /abacus/i.test(c))) {
        productCodes = [...productCodes, abacusAssignment.productCode];
      }
      if (!primaryProductCode) {
        primaryProductCode = productCodes[0] || abacusAssignment.productCode;
      }
    } else if (!abacusActive) {
      ({ productCodes, primaryProductCode, productAssignments } = stripAbacusFromSchoolProducts(
        productCodes,
        primaryProductCode,
        productAssignments,
      ));
    }

    if (
      !editOnly &&
      newAdmin.accessMode === "limited" &&
      resolvePortalPermissions("limited", newAdmin.limitedFeatures).length === 0
    ) {
      toast({
        title: "Portal access",
        description: "Select at least one module for limited access, or choose unlimited access.",
        variant: "destructive",
      });
      return;
    }

    if (!isValidOptionalPhone(newAdmin.phone) || !isValidOptionalPhone(newAdmin.secondaryContactPhone)) {
      toast({
        title: "Invalid phone number",
        description: "Primary and secondary contact numbers must be exactly 10 digits (or leave empty).",
        variant: "destructive",
      });
      return;
    }

    if (addFormHasAbacus && (!newSchoolAbacus.category || !newSchoolAbacus.level)) {
      toast({
        title: "Abacus level required",
        description: "Select Abacus category and level for this school.",
        variant: "destructive",
      });
      return;
    }

    setIsAddingAdmin(true);
    addAdminSubmitLock.current = true;
    try {
      const token = localStorage.getItem('authToken');
      
      const payload = {
        name: newAdmin.name,
        username: newAdmin.username.trim(),
        password: newAdmin.password,
        primaryProductCode,
        productCodes,
        productAssignments,
        isVishwamEduExclusive: newAdmin.isVishwamEduExclusive,
        state: newAdmin.state,
        city: sd.city?.trim() || "",
        district: resolvedDistrict,
        schoolName: newAdmin.schoolName,
        schoolCode: sanitizeSchoolCodeInput(newAdmin.schoolCode),
        schoolLogo: newAdmin.schoolLogo,
        contactPerson: newAdmin.contactPerson?.trim() || '',
        phone: sanitizePhoneInput(newAdmin.phone),
        secondaryContactPerson: newAdmin.secondaryContactPerson?.trim() || '',
        secondaryContactPhone: sanitizePhoneInput(newAdmin.secondaryContactPhone),
        pin: newAdmin.pin?.trim() || '',
        permissions: resolvePortalPermissions(newAdmin.accessMode, newAdmin.limitedFeatures),
        isActive: true,
        status: "active",
        schoolDetails: {
          ...sd,
          district: resolvedDistrict,
          state: newAdmin.state,
          totalStrength: sd.totalStrength?.trim() || "",
        }
      };
      
      console.log('Creating admin with payload:', payload);
      console.log('API URL:', `${API_BASE_URL}/api/super-admin/admins`);
      
      const response = await fetch(`${API_BASE_URL}/api/super-admin/admins`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const createdJson = await response.json().catch(() => ({}));

      if (response.ok) {
        const newSchoolAdminId =
          createdJson?.data?.id || createdJson?.data?._id || createdJson?.id;
        if (token) {
          await refreshAdminsFromApi(token);
        }
        if (addFormHasAbacus && newSchoolAdminId) {
          try {
            await upsertAbacusSchoolForLmsAdmin(newSchoolAdminId, {
              category: newSchoolAbacus.category,
              level: newSchoolAbacus.level,
            });
          } catch (abacusErr) {
            toast({
              title: "School created — Abacus setup failed",
              description:
                abacusErr instanceof Error
                  ? abacusErr.message
                  : "Open Manage school → Abacus to finish setup.",
              variant: "destructive",
            });
          }
        }
        completeAddAdminSuccess(newSchoolAdminId);
      } else {
        console.log('API Error Response:', createdJson);
        const errorMessage = createdJson.message || 'Failed to add school';
        const duplicateField = String(createdJson.duplicateField || '').toLowerCase();
        const duplicateCode =
          duplicateField === 'schoolcode' ||
          (/school code/i.test(errorMessage) &&
            (/already used/i.test(errorMessage) || /already exists/i.test(errorMessage)));
        const duplicateUsername =
          duplicateField === 'username' ||
          (/username/i.test(errorMessage) && /already/i.test(errorMessage));
        const duplicateReg =
          duplicateField === 'registrationnumber' ||
          (/registration number/i.test(errorMessage) && /already/i.test(errorMessage));

        if ((duplicateCode || duplicateUsername || duplicateReg) && token) {
          const refreshed = await refreshAdminsFromApi(token);
          const created = refreshed.find(
            (a: Admin) => a?.username?.trim().toLowerCase() === newAdmin.username.trim().toLowerCase(),
          );
          if (created?.id) {
            completeAddAdminSuccess(
              created.id,
              "School was created successfully (duplicate submit ignored).",
            );
            return;
          }
        }

        const friendlyMessage =
          duplicateField === 'username' || duplicateUsername
            ? createdJson.duplicateValue
              ? `Username "${createdJson.duplicateValue}" is already in use. Choose a different admin username.`
              : 'This admin username is already in use. Choose a different username.'
            : duplicateField === 'schoolcode' || duplicateCode
              ? createdJson.duplicateValue
                ? `School code "${createdJson.duplicateValue}" is already in use. Pick a different school code.`
                : 'This school code is already in use. Pick a different school code.'
              : duplicateField === 'registrationnumber' || duplicateReg
                ? 'Could not save school — server registration index conflict. Retry once; if it persists, update the API server.'
              : errorMessage;

        throw new Error(friendlyMessage);
      }
    } catch (error) {
      console.error('Error adding admin:', error);
      const errorMessage = error instanceof Error ? error.message : "Failed to add admin";
      
      // Check for network errors
      if (errorMessage.includes('Failed to fetch') || errorMessage.includes('ERR_NAME_NOT_RESOLVED')) {
        toast({
          title: "Network Error",
          description: "Cannot connect to the server. Please check your internet connection and ensure the backend is running.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Error",
          description: errorMessage || "Failed to add school. Please try again.",
          variant: "destructive",
        });
      }
    } finally {
      setIsAddingAdmin(false);
      addAdminSubmitLock.current = false;
    }
  };

  const handleSaveEditPassword = async () => {
    if (!editingAdmin?.id || isSavingPassword) return;

    const plainPassword = editNewPassword.trim();
    if (plainPassword.length < 6) {
      toast({
        title: "Invalid password",
        description: "New password must be at least 6 characters.",
        variant: "destructive",
      });
      return;
    }

    setIsSavingPassword(true);
    try {
      const token = localStorage.getItem("authToken");
      const response = await fetch(
        `${API_BASE_URL}/api/super-admin/admins/${editingAdmin.id}`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ password: plainPassword }),
        }
      );

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || "Failed to update password");
      }

      toast({
        title: "Password updated",
        description: "The school administrator can sign in with the new password.",
      });
      resetEditPasswordUi();
    } catch (error) {
      console.error("Save password error:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to update password",
        variant: "destructive",
      });
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleEditClick = (admin: Admin) => {
    resetEditPasswordUi();
    setEditingAdmin(admin);
    const sd = admin.schoolDetails || emptySchoolDetails();
    const perms = admin.permissions || [];
    const unlimited = isUnlimitedPortalAccess(perms);
    const primary =
      admin.primaryProductCode || admin.productCodes?.[0] || "";
    const codes =
      admin.productCodes?.length ? admin.productCodes : [primary];
    const assignmentRows = normalizeAssignmentsFromApi(
      admin.productAssignments as ProductAssignmentRow[] | undefined,
      codes,
      sd,
      catalogProducts,
    );
    setEditProductAssignments(
      assignmentRows.length ? assignmentRows : [newProductAssignmentRow()],
    );
    const exclusive =
      admin.isVishwamEduExclusive === true ||
      isVishwamEduBoardCode(admin.board) ||
      primary === "VISWAM_PREP";
    const split = splitDistrictForEdit(
      normalizeStateValue(admin.state || admin.place || sd.state),
      sd.district || '',
    );
    setEditAdminCustomDistrict(split.customDistrict);
    const loadedSchoolCode =
      admin.schoolCode && isValidSchoolCodeInput(admin.schoolCode)
        ? admin.schoolCode
        : suggestSchoolCodeFromName(admin.schoolName || '');
    setEditAdmin({
      name: admin.name || '',
      username: admin.username || '',
      email: admin.email || '',
      primaryProductCode: primary,
      productCodes: codes,
      isVishwamEduExclusive: exclusive,
      state: normalizeStateValue(admin.state || admin.place || sd.state),
      schoolName: admin.schoolName || '',
      schoolCode: loadedSchoolCode,
      schoolLogo: admin.schoolLogo || '',
      phone: sanitizePhoneInput(admin.phone || ''),
      pin: admin.pin || '',
      contactPerson: admin.contactPerson || '',
      secondaryContactPerson: admin.secondaryContactPerson || '',
      secondaryContactPhone: sanitizePhoneInput(admin.secondaryContactPhone || ''),
      schoolDetails: { ...emptySchoolDetails(), ...sd, district: split.district },
      isActive: admin.isActive !== false && admin.status !== "inactive",
      accessMode: unlimited ? "unlimited" : "limited",
      limitedFeatures: unlimited
        ? [...SCHOOL_PORTAL_FEATURE_IDS]
        : SCHOOL_PORTAL_FEATURE_IDS.filter((f) => perms.includes(f)),
    });
    setIsEditDialogOpen(true);
    const hasAbacusProduct = schoolHasAbacusProduct(admin);
    setEditSchoolAbacusEnabled(hasAbacusProduct);
    setEditAbacusStatusLoading(false);
    if (admin.id) {
      setEditAbacusStatusLoading(true);
      fetchAbacusSchoolByLmsAdmin(admin.id)
        .then((linked) => {
          if (linked?.category) {
            setEditSchoolAbacusEnabled(true);
            setEditSchoolAbacus({
              category: linked.category || "",
              level: linked.level || "",
            });
          } else if (!hasAbacusProduct) {
            setEditSchoolAbacusEnabled(false);
            setEditSchoolAbacus({ category: "", level: "" });
          }
        })
        .catch(() => {
          if (!hasAbacusProduct) {
            setEditSchoolAbacusEnabled(false);
            setEditSchoolAbacus({ category: "", level: "" });
          }
        })
        .finally(() => setEditAbacusStatusLoading(false));
    }
  };

  useEffect(() => {
    if (initialAddOpen && !isLoading) {
      setIsAddDialogOpen(true);
    }
  }, [initialAddOpen, isLoading]);

  useEffect(() => {
    if (!isAddDialogOpen || !catalogProducts.length || newSchoolAbacusEnabled) return;
    setNewProductAssignments((rows) => {
      const current = rows[0];
      if (current?.productCode?.trim() && current.classSlots.length) return rows;
      const product = defaultNonAbacusProduct(catalogProducts);
      return product ? [newProductAssignmentRow(product.code, product)] : [newProductAssignmentRow()];
    });
  }, [isAddDialogOpen, catalogProducts, newSchoolAbacusEnabled]);

  useEffect(() => {
    if (!initialEditSchoolId || embedEditOpenedRef.current) return;
    if (isLoading) return;
    if (!admins.length) {
      toast({
        title: "Could not open school editor",
        description: "Reload the school list and try again.",
        variant: "destructive",
      });
      onEmbedComplete?.();
      return;
    }
    const admin = admins.find((a) => a.id === initialEditSchoolId);
    if (admin) {
      embedEditOpenedRef.current = true;
      handleEditClick(admin);
    } else {
      toast({
        title: "Could not open school editor",
        description: "Reload the school list and try again.",
        variant: "destructive",
      });
      onEmbedComplete?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once when list loads
  }, [initialEditSchoolId, isLoading, admins]);

  const handleUpdateAdmin = async () => {
    if (isUpdatingAdmin) return;

    if (!editingAdmin?.id) {
      toast({
        title: "Error",
        description: "Invalid school ID",
        variant: "destructive",
      });
      return;
    }

    if (editAbacusStatusLoading) {
      toast({
        title: "Still checking Abacus status",
        description: "Confirming this school's Abacus setup — try Save again in a moment.",
        variant: "destructive",
      });
      return;
    }

    const esd = editAdmin.schoolDetails;
    const resolvedEditDistrict = resolveDistrictValue(esd.district, editAdminCustomDistrict);

    if (editOnly) {
      const rowsWithDefaults = resolveEditProductRows();
      const validAssignments = rowsWithDefaults.filter((r) =>
        isAssignmentRowValid(r, catalogProducts),
      );
      const hasAbacusRows = productAssignmentRowsIncludeAbacus(validAssignments, catalogProducts);
      const abacusActive = editFormHasAbacus;
      let productAssignments: ProductAssignmentApi[] = validAssignments
        .map(assignmentToApiPayload)
        .filter((r): r is NonNullable<ReturnType<typeof assignmentToApiPayload>> => !!r);

      const coreIssue = validateSchoolCoreFields({
        name: editAdmin.name,
        username: editAdmin.username,
        schoolName: editAdmin.schoolName,
        schoolCode: editAdmin.schoolCode,
        state: editAdmin.state,
        city: esd.city,
        district: resolvedEditDistrict,
        zone: esd.area,
      });
      if (coreIssue) {
        if (editOnly) scrollSchoolFormSection(coreIssue.section);
        toast({
          title: "Error",
          description: coreIssue.message,
          variant: "destructive",
        });
        return;
      }

      if (!abacusActive && !productAssignments.length) {
        scrollSchoolFormSection("products");
        toast({
          title: "Error",
          description:
            "Select at least one product (IIT, EEL, or Abacus), or enable Abacus portal.",
          variant: "destructive",
        });
        return;
      }

      if (!isValidOptionalPhone(editAdmin.phone) || !isValidOptionalPhone(editAdmin.secondaryContactPhone)) {
        toast({
          title: "Invalid phone number",
          description: "Primary and secondary contact numbers must be exactly 10 digits (or leave empty).",
          variant: "destructive",
        });
        return;
      }

      if (editFormHasAbacus && (!editSchoolAbacus.category || !editSchoolAbacus.level)) {
        toast({
          title: "Abacus level required",
          description: "Select Abacus category and level for this school.",
          variant: "destructive",
        });
        return;
      }

      setEditProductAssignments(rowsWithDefaults);
      let { productCodes, primaryProductCode } = deriveProductsFromAssignments(validAssignments);

      if (abacusActive && !hasAbacusRows) {
        const defaultStrength =
          productAssignments[0]?.maxStrength ||
          Number(editAdmin.schoolDetails.totalStrength) ||
          40;
        const abacusAssignment = buildAbacusProductAssignment(catalogProducts, defaultStrength);
        productAssignments = [
          ...productAssignments.filter((a) => !/abacus/i.test(a.productCode)),
          abacusAssignment,
        ];
        if (!productCodes.some((c) => /abacus/i.test(c))) {
          productCodes = [...productCodes, abacusAssignment.productCode];
        }
        if (!primaryProductCode) {
          primaryProductCode = productCodes[0] || abacusAssignment.productCode;
        }
      } else if (!abacusActive) {
        ({ productCodes, primaryProductCode, productAssignments } = stripAbacusFromSchoolProducts(
          productCodes,
          primaryProductCode,
          productAssignments,
        ));
      }

      setIsUpdatingAdmin(true);
      try {
        const token = localStorage.getItem("authToken");
        const response = await fetch(`${API_BASE_URL}/api/super-admin/admins/${editingAdmin.id}`, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: editAdmin.name,
            username: editAdmin.username.trim(),
            primaryProductCode,
            productCodes,
            productAssignments,
            isVishwamEduExclusive: editAdmin.isVishwamEduExclusive,
            state: editAdmin.state,
            city: esd.city?.trim() || "",
            district: resolvedEditDistrict,
            schoolName: editAdmin.schoolName,
            schoolCode: sanitizeSchoolCodeInput(editAdmin.schoolCode),
            contactPerson: editAdmin.contactPerson?.trim() || "",
            phone: sanitizePhoneInput(editAdmin.phone),
            secondaryContactPerson: editAdmin.secondaryContactPerson?.trim() || "",
            secondaryContactPhone: sanitizePhoneInput(editAdmin.secondaryContactPhone),
            pin: editAdmin.pin?.trim() || "",
            isActive: editAdmin.isActive,
            status: editAdmin.isActive ? "active" : "inactive",
            schoolDetails: {
              ...esd,
              district: resolvedEditDistrict,
              state: editAdmin.state,
              totalStrength: esd.totalStrength?.trim() || "",
            },
            ...(editNewPassword.trim() ? { password: editNewPassword.trim() } : {}),
          }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          let errorData;
          try {
            errorData = JSON.parse(errorText);
          } catch {
            errorData = { message: errorText || `Server error: ${response.status}` };
          }
          throw new Error(errorData.message || "Failed to update school");
        }

        if (!editSchoolAbacusEnabled && editingAdmin.id) {
          try {
            const linked = await fetchAbacusSchoolByLmsAdmin(editingAdmin.id);
            if (linked?.id) await deleteAbacusSchool(linked.id);
          } catch {
            /* backend revoke on product update is authoritative */
          }
        } else if (editFormHasAbacus && editingAdmin.id) {
          try {
            await upsertAbacusSchoolForLmsAdmin(editingAdmin.id, {
              category: editSchoolAbacus.category,
              level: editSchoolAbacus.level,
            });
          } catch (abacusErr) {
            toast({
              title: "School saved — Abacus setup failed",
              description:
                abacusErr instanceof Error
                  ? abacusErr.message
                  : "Open the Abacus button on this school to finish setup.",
              variant: "destructive",
            });
            completeEditEmbedSuccess("School updated — finish Abacus setup from the school menu.");
            return;
          }
        }

        completeEditEmbedSuccess();
      } catch (error) {
        console.error("Error updating admin:", error);
        toast({
          title: "Error",
          description: error instanceof Error ? error.message : "Failed to update school",
          variant: "destructive",
        });
      } finally {
        setIsUpdatingAdmin(false);
      }
      return;
    }

    const validEditAssignments = editProductAssignments.filter((r) =>
      isAssignmentRowValid(r, catalogProducts),
    );
    if (
      !editAdmin.name ||
      !editAdmin.username ||
      !validEditAssignments.length ||
      !editAdmin.state ||
      !editAdmin.schoolName ||
      !isValidSchoolCodeInput(editAdmin.schoolCode) ||
      !esd.city?.trim() ||
      !resolvedEditDistrict
    ) {
      toast({
        title: "Error",
        description:
          "Fill all required fields including school code, product licenses, city, and district.",
        variant: "destructive",
      });
      return;
    }

    const { productCodes: editCodes, primaryProductCode: editPrimary } =
      deriveProductsFromAssignments(validEditAssignments);

    let editCodesFinal = editCodes;
    let editPrimaryFinal = editPrimary;
    let editAssignmentsFinal = validEditAssignments
      .map(assignmentToApiPayload)
      .filter((r): r is NonNullable<ReturnType<typeof assignmentToApiPayload>> => !!r);

    const editHasAbacusRows = productAssignmentRowsIncludeAbacus(
      validEditAssignments,
      catalogProducts,
    );
    if (editFormHasAbacus && !editHasAbacusRows) {
      const defaultStrength =
        editAssignmentsFinal[0]?.maxStrength ||
        Number(editAdmin.schoolDetails.totalStrength) ||
        40;
      const abacusAssignment = buildAbacusProductAssignment(catalogProducts, defaultStrength);
      editAssignmentsFinal = [
        ...editAssignmentsFinal.filter((a) => !/abacus/i.test(a.productCode)),
        abacusAssignment,
      ];
      if (!editCodesFinal.some((c) => /abacus/i.test(c))) {
        editCodesFinal = [...editCodesFinal, abacusAssignment.productCode];
      }
      if (!editPrimaryFinal) {
        editPrimaryFinal = editCodesFinal[0] || abacusAssignment.productCode;
      }
    } else if (!editFormHasAbacus) {
      const stripped = stripAbacusFromSchoolProducts(
        editCodesFinal,
        editPrimaryFinal,
        editAssignmentsFinal,
      );
      editCodesFinal = stripped.productCodes;
      editPrimaryFinal = stripped.primaryProductCode;
      editAssignmentsFinal = stripped.productAssignments;
    }

    if (
      editAdmin.accessMode === "limited" &&
      resolvePortalPermissions("limited", editAdmin.limitedFeatures).length === 0
    ) {
      toast({
        title: "Portal access",
        description: "Select at least one module for limited access, or choose unlimited access.",
        variant: "destructive",
      });
      return;
    }

    if (!isValidOptionalPhone(editAdmin.phone) || !isValidOptionalPhone(editAdmin.secondaryContactPhone)) {
      toast({
        title: "Invalid phone number",
        description: "Primary and secondary contact numbers must be exactly 10 digits (or leave empty).",
        variant: "destructive",
      });
      return;
    }

    if (editFormHasAbacus && (!editSchoolAbacus.category || !editSchoolAbacus.level)) {
      toast({
        title: "Abacus level required",
        description: "Select Abacus category and level for this school.",
        variant: "destructive",
      });
      return;
    }

    setIsUpdatingAdmin(true);
    try {
      const token = localStorage.getItem('authToken');
      const response = await fetch(`${API_BASE_URL}/api/super-admin/admins/${editingAdmin.id}`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: editAdmin.name,
          username: editAdmin.username,
          primaryProductCode: editPrimaryFinal,
          productCodes: editCodesFinal,
          productAssignments: editAssignmentsFinal,
          isVishwamEduExclusive: editAdmin.isVishwamEduExclusive,
          state: editAdmin.state,
          schoolName: editAdmin.schoolName,
          schoolCode: sanitizeSchoolCodeInput(editAdmin.schoolCode),
          schoolLogo: editAdmin.schoolLogo,
          contactPerson: editAdmin.contactPerson?.trim() || '',
          phone: sanitizePhoneInput(editAdmin.phone),
          secondaryContactPerson: editAdmin.secondaryContactPerson?.trim() || '',
          secondaryContactPhone: sanitizePhoneInput(editAdmin.secondaryContactPhone),
          pin: editAdmin.pin?.trim() || '',
          schoolDetails: {
            ...esd,
            district: resolvedEditDistrict,
            state: editAdmin.state
          },
          isActive: editAdmin.isActive,
          permissions: resolvePortalPermissions(editAdmin.accessMode, editAdmin.limitedFeatures),
        }),
      });

      if (response.ok) {
        const result = await response.json();
        console.log('Update admin success:', result);

        if (editFormHasAbacus && editingAdmin.id) {
          try {
            await upsertAbacusSchoolForLmsAdmin(editingAdmin.id, {
              category: editSchoolAbacus.category,
              level: editSchoolAbacus.level,
            });
          } catch (abacusErr) {
            toast({
              title: "School saved — Abacus setup failed",
              description:
                abacusErr instanceof Error
                  ? abacusErr.message
                  : "Open the Abacus button on this school to finish setup.",
              variant: "destructive",
            });
          }
        } else if (editingAdmin.id) {
          try {
            const linked = await fetchAbacusSchoolByLmsAdmin(editingAdmin.id);
            if (linked?.id) await deleteAbacusSchool(linked.id);
          } catch {
            /* backend revoke on product update is authoritative */
          }
        }
        
        // Refresh the admins list
        const fetchResponse = await fetch(`${API_BASE_URL}/api/super-admin/admins`, {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        });
        
        if (fetchResponse.ok) {
          const fetchData = await fetchResponse.json();
          console.log('Refreshed admins data:', fetchData);
          if (Array.isArray(fetchData)) {
            setAdmins(fetchData.map(mapAdminState));
          } else if (fetchData.data && Array.isArray(fetchData.data)) {
            setAdmins(fetchData.data.map(mapAdminState));
          }
        }
        
        setIsEditDialogOpen(false);
        setEditingAdmin(null);
        // Reset edit form
        setEditAdmin({
          name: '',
          username: '',
          email: '',
          primaryProductCode: 'VISWAM_PREP',
          productCodes: ['VISWAM_PREP'],
          isVishwamEduExclusive: true,
          state: '',
          schoolName: '',
          schoolCode: '',
          schoolLogo: '',
          phone: '',
          pin: '',
          contactPerson: '',
          secondaryContactPerson: '',
          secondaryContactPhone: '',
          schoolDetails: emptySchoolDetails(),
          isActive: true,
          accessMode: "unlimited",
          limitedFeatures: [...SCHOOL_PORTAL_FEATURE_IDS],
        });
        toast({
          title: "Success",
          description: "School updated successfully",
        });
      } else {
        const errorText = await response.text();
        let errorData;
        try {
          errorData = JSON.parse(errorText);
        } catch (e) {
          errorData = { message: errorText || `Server error: ${response.status}` };
        }
        console.error('Update admin error response:', errorData);
        throw new Error(errorData.message || 'Failed to update school');
      }
    } catch (error) {
      console.error('Error updating admin:', error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to update school",
        variant: "destructive",
      });
    } finally {
      setIsUpdatingAdmin(false);
    }
  };

  const handleResetSchoolQuota = async (schoolId: string, schoolName?: string) => {
    if (!schoolId || resettingQuotaSchoolId) return;
    setResettingQuotaSchoolId(schoolId);
    try {
      const res = await resetSuperAdminSchoolOttQuota(schoolId);
      if (res.ok) {
        toast({
          title: "OTT quota reset",
          description: res.message || `Monthly download quota cleared for ${schoolName || "school"}.`,
        });
      } else {
        throw new Error(res.message || "Reset failed");
      }
    } catch (error) {
      toast({
        title: "Reset failed",
        description: error instanceof Error ? error.message : "Could not reset quota",
        variant: "destructive",
      });
    } finally {
      setResettingQuotaSchoolId(null);
    }
  };

  const handleDeleteAdmin = async (adminId: string, schoolId?: string) => {
    if (isDeletingAdmin) return;

    const deleteId = adminId || schoolId || '';
    if (!deleteId) {
      toast({
        title: "Error",
        description: "Invalid school ID",
        variant: "destructive",
      });
      return;
    }

    setIsDeletingAdmin(true);
    try {
      const token = localStorage.getItem('authToken');
      const response = await fetch(`${API_BASE_URL}/api/super-admin/admins/${deleteId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const deleteResult = await response.json();
        
        // Wait a moment to ensure database cleanup is complete
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Refresh the admins list from the server to ensure deleted admin is removed
        const fetchResponse = await fetch(`${API_BASE_URL}/api/super-admin/admins`, {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        });
        
        if (fetchResponse.ok) {
          const fetchData = await fetchResponse.json();
          if (Array.isArray(fetchData)) {
            setAdmins(fetchData.map(mapAdminState));
          } else if (fetchData.data && Array.isArray(fetchData.data)) {
            setAdmins(fetchData.data.map(mapAdminState));
          } else {
            // Fallback: filter from local state
            setAdmins((admins || []).filter(
              (a) => a?.id !== deleteId && a?.schoolId !== deleteId && a?.schoolId !== schoolId
            ));
          }
        } else {
          // Fallback: filter from local state
          setAdmins((admins || []).filter(
            (a) => a?.id !== deleteId && a?.schoolId !== deleteId && a?.schoolId !== schoolId
          ));
        }
        
        toast({
          title: "Success",
          description: "School and all associated data deleted successfully. You can now add a new school with the same username.",
        });
        
        // Dispatch custom event to notify dashboard to refresh admin summary
        window.dispatchEvent(new CustomEvent('adminDeleted'));
      } else {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Failed to delete school');
      }
    } catch (error) {
      console.error('Error deleting admin:', error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to delete school",
        variant: "destructive",
      });
    } finally {
      setIsDeletingAdmin(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-gray-600">{editOnly ? "Opening school editor…" : "Loading schools..."}</p>
        </div>
      </div>
    );
  }

  return (
    <SuperAdminInnerPage className={editOnly ? "space-y-0" : undefined}>
      {!editOnly ? (
      <SuperAdminToolbar>
        {!editOnly ? (
        <>
        <div className="relative min-w-0 flex-1 max-w-lg">
          <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            placeholder="Search schools, username, contact, product…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={cn(SA_INPUT, "pl-10")}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {searchQuery ? (
            <Button variant="outline" className={SA_BTN_OUTLINE} onClick={() => setSearchQuery("")}>
              Clear
            </Button>
          ) : null}
        <Dialog
          open={isBulkDialogOpen}
          onOpenChange={(open) => {
            setIsBulkDialogOpen(open);
            if (!open) {
              setBulkCsvFile(null);
              if (bulkCsvInputRef.current) bulkCsvInputRef.current.value = "";
            }
          }}
        >
          <DialogTrigger asChild>
            <Button variant="outline" className={SA_BTN_OUTLINE}>
              <Upload className="mr-2 h-4 w-4" />
              Bulk CSV upload
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Bulk upload schools</DialogTitle>
              <DialogDescription>
                Download the template, fill one row per school, then upload the CSV or Excel file here.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/80 p-4">
                <div className="flex items-center gap-3">
                  <FileSpreadsheet className="h-8 w-8 text-emerald-700" />
                  <div>
                    <p className="font-medium text-slate-900">CSV template</p>
                    <p className="text-sm text-slate-600">Required columns with an example row</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className={SA_BTN_OUTLINE}
                  onClick={downloadSchoolCsvTemplate}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Download
                </Button>
              </div>
              <div>
                <Label htmlFor="schools-csv-file" className="mb-2 block font-medium text-slate-700">
                  Upload filled CSV / Excel
                </Label>
                <Input
                  id="schools-csv-file"
                  ref={bulkCsvInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={(e) => setBulkCsvFile(e.target.files?.[0] ?? null)}
                />
                {bulkCsvFile ? (
                  <p className="mt-2 text-sm font-medium text-[var(--brand-navy)]">{bulkCsvFile.name}</p>
                ) : null}
              </div>
              {bulkCsvFile ? (
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className={SA_BTN_OUTLINE}
                    disabled={isBulkUploading}
                    onClick={() => {
                      setBulkCsvFile(null);
                      if (bulkCsvInputRef.current) bulkCsvInputRef.current.value = "";
                    }}
                  >
                    Clear
                  </Button>
                  <Button
                    type="button"
                    className={SA_BTN_PRIMARY}
                    disabled={isBulkUploading}
                    onClick={() => void handleBulkCsvUpload()}
                  >
                    {isBulkUploading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Uploading…
                      </>
                    ) : (
                      <>
                        <Upload className="mr-2 h-4 w-4" />
                        Upload schools
                      </>
                    )}
                  </Button>
                </div>
              ) : null}
            </div>
          </DialogContent>
        </Dialog>
        <Button className={SA_BTN_PRIMARY} type="button" onClick={() => setIsAddDialogOpen(true)}>
          <UserPlusIcon className="mr-2 h-4 w-4" />
          Add school
        </Button>
        </div>
        </>
        ) : null}
      </SuperAdminToolbar>
      ) : null}

        <DialogShell
          open={isAddDialogOpen}
          inline={editOnly}
          modal={!editOnly}
          onOpenChange={(open) => {
            setIsAddDialogOpen(open);
            if (!open) {
              setShowNewAdminPassword(false);
              if (editOnly) onEmbedComplete?.();
            }
          }}
          contentClassName={editOnly
            ? "flex max-h-none w-full max-w-none flex-col gap-0 overflow-hidden rounded-2xl border-0 bg-white p-0 shadow-none"
            : SCHOOL_DIALOG_CONTENT_CLASS}
          contentProps={{ onOpenAutoFocus: (e) => e.preventDefault() }}
        >
            <DialogHeader className="shrink-0 space-y-1 border-b px-4 sm:px-6 lg:px-8 py-4 text-left">
              <DialogTitle>{editOnly ? "New school" : "Add New School"}</DialogTitle>
              {!editOnly ? (
              <DialogDescription>
                Add administrator and school details. Fields spread across up to three columns on large screens.
              </DialogDescription>
              ) : null}
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 sm:px-6 lg:px-8 py-5 pb-8 [-webkit-overflow-scrolling:touch]">
              <p id="school-section-admin" className="mb-3 text-xs sm:text-sm font-semibold text-gray-900">Administrator</p>
              <div className={SCHOOL_FORM_GRID_CLASS}>
                <div className="space-y-1.5">
                  <Label htmlFor="name">{editOnly ? "Admin name *" : "Full Name *"}</Label>
                  <Input
                    id="name"
                    value={newAdmin.name}
                    onChange={(e) => setNewAdmin({ ...newAdmin, name: e.target.value })}
                    placeholder="School administrator full name"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="username">Username (login) *</Label>
                  <Input
                    id="username"
                    value={newAdmin.username}
                    onChange={(e) => setNewAdmin({ ...newAdmin, username: e.target.value })}
                    placeholder="Enter username"
                    className={cn(SCHOOL_FORM_FIELD_CLASS, "font-mono")}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password">Password *</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showNewAdminPassword ? "text" : "password"}
                      value={newAdmin.password}
                      onChange={(e) => setNewAdmin({ ...newAdmin, password: e.target.value })}
                      placeholder="Admin login password"
                      className={cn(SCHOOL_FORM_FIELD_CLASS, "pr-10")}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewAdminPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/40"
                      aria-label={showNewAdminPassword ? "Hide password" : "Show password"}
                      tabIndex={0}
                    >
                      {showNewAdminPassword ? (
                        <EyeOff className="h-3 w-3 sm:h-4 sm:w-4" />
                      ) : (
                        <Eye className="h-3 w-3 sm:h-4 sm:w-4" />
                      )}
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="contactPerson">Primary contact name</Label>
                  <Input
                    id="contactPerson"
                    value={newAdmin.contactPerson}
                    onChange={(e) => setNewAdmin({ ...newAdmin, contactPerson: e.target.value })}
                    placeholder="Primary contact name"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="phone">Primary contact number</Label>
                  <Input
                    id="phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    value={newAdmin.phone}
                    onChange={(e) =>
                      setNewAdmin({ ...newAdmin, phone: sanitizePhoneInput(e.target.value) })
                    }
                    placeholder="10-digit mobile number"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="secondaryContactPerson">Secondary contact name</Label>
                  <Input
                    id="secondaryContactPerson"
                    value={newAdmin.secondaryContactPerson}
                    onChange={(e) => setNewAdmin({ ...newAdmin, secondaryContactPerson: e.target.value })}
                    placeholder="Alternate contact person"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="secondaryContactPhone">Secondary contact number</Label>
                  <Input
                    id="secondaryContactPhone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    value={newAdmin.secondaryContactPhone}
                    onChange={(e) =>
                      setNewAdmin({
                        ...newAdmin,
                        secondaryContactPhone: sanitizePhoneInput(e.target.value),
                      })
                    }
                    placeholder="10-digit mobile number"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
              </div>

              <p id="school-section-school" className="mb-3 mt-8 text-xs sm:text-sm font-semibold text-gray-900">School information</p>
              <div className={SCHOOL_FORM_GRID_CLASS}>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="schoolName">School name *</Label>
                  <Input
                    id="schoolName"
                    value={newAdmin.schoolName}
                    onChange={(e) => setNewAdmin({ ...newAdmin, schoolName: e.target.value })}
                    placeholder="School name"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="schoolCode">School code *</Label>
                  <Input
                    id="schoolCode"
                    value={newAdmin.schoolCode}
                    onChange={(e) =>
                      setNewAdmin({
                        ...newAdmin,
                        schoolCode: sanitizeSchoolCodeInput(e.target.value),
                      })
                    }
                    placeholder="e.g. ABC_HIGH_SCHOOL"
                    className={SCHOOL_FORM_FIELD_CLASS}
                    autoComplete="off"
                  />
                  {!editOnly ? (
                    <p className="text-[10px] text-slate-500">
                      Unique ID — letters, numbers, underscores (min. 2 characters).
                    </p>
                  ) : null}
                </div>
                <SchoolLocationFields
                  idPrefix="add-"
                  anchorId="school-section-location"
                  fieldClass={SCHOOL_FORM_FIELD_CLASS}
                  stateOptions={stateOptions}
                  state={newAdmin.state}
                  onStateChange={(value) =>
                    setNewAdmin((prev) => ({
                      ...prev,
                      state: value,
                      schoolDetails: { ...prev.schoolDetails, state: value },
                    }))
                  }
                  district={newAdmin.schoolDetails.district}
                  onDistrictChange={(value) =>
                    setNewAdmin((prev) => ({
                      ...prev,
                      schoolDetails: { ...prev.schoolDetails, district: value },
                    }))
                  }
                  customDistrict={newAdminCustomDistrict}
                  onCustomDistrictChange={setNewAdminCustomDistrict}
                  city={newAdmin.schoolDetails.city}
                  onCityChange={(value) =>
                    setNewAdmin((prev) => ({
                      ...prev,
                      schoolDetails: { ...prev.schoolDetails, city: value },
                    }))
                  }
                />
              </div>

              <p className="mb-3 mt-8 text-xs sm:text-sm font-semibold text-gray-900">Address (optional)</p>
              <div className={SCHOOL_FORM_GRID_CLASS}>
                <div className="space-y-1.5">
                  <Label htmlFor="doorNo">Door / plot no.</Label>
                  <Input
                    id="doorNo"
                    value={newAdmin.schoolDetails.doorNo}
                    onChange={(e) =>
                      setNewAdmin({
                        ...newAdmin,
                        schoolDetails: { ...newAdmin.schoolDetails, doorNo: e.target.value }
                      })
                    }
                    placeholder="Door / plot no."
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="street">Street</Label>
                  <Input
                    id="street"
                    value={newAdmin.schoolDetails.street}
                    onChange={(e) =>
                      setNewAdmin({
                        ...newAdmin,
                        schoolDetails: { ...newAdmin.schoolDetails, street: e.target.value }
                      })
                    }
                    placeholder="Street"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="area">Zone *</Label>
                  <Input
                    id="area"
                    value={newAdmin.schoolDetails.area}
                    onChange={(e) =>
                      setNewAdmin({
                        ...newAdmin,
                        schoolDetails: { ...newAdmin.schoolDetails, area: e.target.value }
                      })
                    }
                    placeholder="School zone, e.g. Kukatpally"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pin">Pincode</Label>
                  <Input
                    id="pin"
                    value={newAdmin.pin}
                    onChange={(e) => setNewAdmin({ ...newAdmin, pin: e.target.value })}
                    placeholder="Pincode"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="medium">Medium</Label>
                  <Select
                    value={newAdmin.schoolDetails.medium || undefined}
                    onValueChange={(value) =>
                      setNewAdmin({
                        ...newAdmin,
                        schoolDetails: { ...newAdmin.schoolDetails, medium: value }
                      })
                    }
                  >
                    <SelectTrigger id="medium" className={SCHOOL_FORM_FIELD_CLASS}>
                      <SelectValue placeholder="Select medium" />
                    </SelectTrigger>
                    <SelectContent>
                      {mediumOptions.map((m) => (
                        <SelectItem key={m.value} value={m.value}>
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="classesFrom">Classes from</Label>
                  <Input
                    id="classesFrom"
                    value={newAdmin.schoolDetails.classesFrom}
                    onChange={(e) =>
                      setNewAdmin({
                        ...newAdmin,
                        schoolDetails: { ...newAdmin.schoolDetails, classesFrom: e.target.value }
                      })
                    }
                    placeholder="e.g. 6"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="classesTo">Classes to</Label>
                  <Input
                    id="classesTo"
                    value={newAdmin.schoolDetails.classesTo}
                    onChange={(e) =>
                      setNewAdmin({
                        ...newAdmin,
                        schoolDetails: { ...newAdmin.schoolDetails, classesTo: e.target.value }
                      })
                    }
                    placeholder="e.g. 10"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="schoolType">School type</Label>
                  <Select
                    value={newAdmin.schoolDetails.schoolType || undefined}
                    onValueChange={(value) =>
                      setNewAdmin({
                        ...newAdmin,
                        schoolDetails: { ...newAdmin.schoolDetails, schoolType: value }
                      })
                    }
                  >
                    <SelectTrigger id="schoolType" className={SCHOOL_FORM_FIELD_CLASS}>
                      <SelectValue placeholder="Select school type" />
                    </SelectTrigger>
                    <SelectContent>
                      {schoolTypeOptions.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="mt-8 md:col-span-2 lg:col-span-3 rounded-xl border border-amber-200/80 bg-amber-50/60 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-900">Abacus portal</p>
                      <p className="text-xs text-slate-600">
                        Enable for Abacus schools, or pick <strong>Abacus</strong> from Products below.
                        Teachers and students sign in with their LMS usernames.
                      </p>
                      {abacusCatalogProduct ? (
                        <p className="text-xs text-amber-900">
                          Catalog: <strong>{abacusCatalogProduct.name}</strong> ({abacusCatalogProduct.code})
                        </p>
                      ) : (
                        <p className="text-xs text-amber-800">
                          No Abacus product in catalog — create one in Products (name or code should include &quot;Abacus&quot;).
                        </p>
                      )}
                    </div>
                    <Switch
                      checked={newSchoolAbacusEnabled}
                      onCheckedChange={(checked) => {
                        setNewSchoolAbacusEnabled(checked);
                        if (checked) {
                          setNewProductAssignments((rows) =>
                            upsertAbacusAssignmentRow(rows, catalogProducts),
                          );
                        } else {
                          const remaining = stripAbacusAssignmentRows(
                            newProductAssignments,
                            catalogProducts,
                          );
                          const product = defaultNonAbacusProduct(catalogProducts);
                          setNewProductAssignments(
                            remaining.length
                              ? remaining
                              : product
                                ? [newProductAssignmentRow(product.code, product)]
                                : [newProductAssignmentRow()],
                          );
                          setNewSchoolAbacus({ category: "", level: "" });
                        }
                      }}
                      aria-label="Toggle Abacus portal"
                    />
                  </div>
                  {addFormHasAbacus ? (
                    <div className="mt-4">
                      <AbacusCategoryLevelFields
                        catalog={abacusCatalog}
                        category={newSchoolAbacus.category}
                        level={newSchoolAbacus.level}
                        onCategoryChange={(value) =>
                          setNewSchoolAbacus((prev) => ({ ...prev, category: value, level: "" }))
                        }
                        onLevelChange={(value) =>
                          setNewSchoolAbacus((prev) => ({ ...prev, level: value }))
                        }
                        fieldClass={SCHOOL_FORM_FIELD_CLASS}
                        levelLabel="Level (ceiling)"
                      />
                    </div>
                  ) : null}
                </div>

                {catalogProducts.length > 0 ? (
                  <div id="school-section-products" className="mt-8">
                    <p className="mb-1 text-xs sm:text-sm font-semibold text-gray-900">
                      {addFormHasAbacus && !productAssignmentRowsIncludeAbacus(newProductAssignments, catalogProducts)
                        ? "Book products (optional)"
                        : "Products & student strength *"}
                    </p>
                    {addFormHasAbacus &&
                    !productAssignmentRowsIncludeAbacus(newProductAssignments, catalogProducts) ? (
                      <p className="mb-3 text-xs text-slate-600">
                        Abacus portal is enabled — add IIT / EEL only if this school also uses those books.
                      </p>
                    ) : (
                      <p className="mb-3 text-xs text-slate-600">
                        Choose IIT, EEL, Abacus, or any product from your catalog.
                      </p>
                    )}
                    <SchoolProductAssignmentEditor
                    rows={newProductAssignments}
                    onChange={(rows) => {
                      setNewProductAssignments(rows);
                      const hasAbacus = productAssignmentRowsIncludeAbacus(rows, catalogProducts);
                      if (hasAbacus) {
                        setNewSchoolAbacusEnabled(true);
                      } else if (newSchoolAbacusEnabled) {
                        setNewSchoolAbacusEnabled(false);
                        setNewSchoolAbacus({ category: "", level: "" });
                      }
                      const { productCodes, primaryProductCode } =
                        deriveProductsFromAssignments(rows);
                      const p = catalogProducts.find((x) => x.code === primaryProductCode);
                      setNewAdmin((prev) => ({
                        ...prev,
                        productCodes,
                        primaryProductCode,
                        isVishwamEduExclusive: !!p?.isPremium,
                      }));
                    }}
                    catalogProducts={catalogProducts}
                    fieldClass={SCHOOL_FORM_FIELD_CLASS}
                    defaultMaxStrength={newAdmin.schoolDetails.totalStrength}
                    onDefaultMaxStrengthChange={(value) =>
                      setNewAdmin((prev) => ({
                        ...prev,
                        schoolDetails: { ...prev.schoolDetails, totalStrength: value },
                      }))
                    }
                  />
                  </div>
                ) : (
                  <p className="mt-8 text-sm text-amber-700">
                    Add products in the Product catalog before creating a school.
                  </p>
                )}

              {!editOnly ? (
                <div className="space-y-1.5 md:col-span-2 lg:col-span-3 mt-8">
                  <Label htmlFor="schoolLogo">School Logo</Label>
                  <Input
                    id="schoolLogo"
                    type="file"
                    accept="image/*"
                    className={cn(
                      SCHOOL_FORM_FIELD_CLASS,
                      "cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-orange-50 file:px-3 file:py-1.5 file:text-xs sm:text-sm file:font-medium file:text-orange-700 hover:file:bg-orange-100"
                    )}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setIsUploadingAddLogo(true);
                      try {
                        const logoUrl = await uploadSchoolLogo(file);
                        if (logoUrl) {
                          setNewAdmin({ ...newAdmin, schoolLogo: logoUrl });
                        }
                      } catch (error) {
                        toast({
                          title: "Logo upload failed",
                          description: error instanceof Error ? error.message : "Unable to upload school logo",
                          variant: "destructive",
                        });
                      } finally {
                        setIsUploadingAddLogo(false);
                        e.target.value = "";
                      }
                    }}
                  />
                  {isUploadingAddLogo && (
                    <p className="text-xs text-gray-500">Uploading logo...</p>
                  )}
                  {newAdmin.schoolLogo && (
                    <div className="mt-2 flex items-center gap-3 rounded-md border border-slate-300 bg-slate-50 p-2">
                      <img
                        src={resolveLogoUrl(newAdmin.schoolLogo)}
                        alt="School logo preview"
                        className="h-10 w-10 shrink-0 rounded border object-cover"
                      />
                      <p className="min-w-0 flex-1 truncate text-xs text-gray-600">{newAdmin.schoolLogo}</p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 sm:h-7 sm:w-7 lg:h-8 lg:w-8 shrink-0 text-slate-600 hover:bg-red-50 hover:text-red-600"
                        onClick={() => setNewAdmin({ ...newAdmin, schoolLogo: "" })}
                        aria-label="Remove school logo"
                      >
                        <XIcon className="h-3 w-3 sm:h-4 sm:w-4" />
                      </Button>
                    </div>
                  )}
                </div>
              ) : null}

              {!editOnly ? (
              <>
              <p className="mb-3 mt-8 text-xs sm:text-sm font-semibold text-gray-900">Admin portal access</p>
              <div className="rounded-lg border border-slate-200 bg-slate-50/90 px-4 py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm text-gray-800">Limited vs unlimited</p>
                    <p className="text-xs text-gray-600">
                      Unlimited turns on every admin portal module. Limited lets you choose which modules this school can use.
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span
                      className={cn(
                        "text-xs sm:text-sm",
                        newAdmin.accessMode === "limited" ? "font-semibold text-gray-900" : "text-gray-500"
                      )}
                    >
                      Limited
                    </span>
                    <Switch
                      checked={newAdmin.accessMode === "unlimited"}
                      onCheckedChange={(checked) =>
                        setNewAdmin({
                          ...newAdmin,
                          accessMode: checked ? "unlimited" : "limited",
                          limitedFeatures: checked
                            ? [...SCHOOL_PORTAL_FEATURE_IDS]
                            : newAdmin.limitedFeatures.length > 0
                              ? newAdmin.limitedFeatures
                              : [...SCHOOL_PORTAL_FEATURE_IDS],
                        })
                      }
                      aria-label="Toggle unlimited portal access"
                    />
                    <span
                      className={cn(
                        "text-xs sm:text-sm",
                        newAdmin.accessMode === "unlimited" ? "font-semibold text-orange-800" : "text-gray-500"
                      )}
                    >
                      Unlimited
                    </span>
                  </div>
                </div>
                {newAdmin.accessMode === "limited" && (
                  <div className="mt-4 border-t border-slate-200/80 pt-4 space-y-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs font-medium text-gray-700">Modules for this school</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() =>
                            setNewAdmin({ ...newAdmin, limitedFeatures: [...SCHOOL_PORTAL_FEATURE_IDS] })
                          }
                        >
                          Select all
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => setNewAdmin({ ...newAdmin, limitedFeatures: [] })}
                        >
                          Clear all
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-5">
                      {SCHOOL_PORTAL_MODULE_GROUPS.map((group) => (
                        <div key={group.category}>
                          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            {group.category}
                          </p>
                          <div className="grid gap-2 grid-cols-1 lg:grid-cols-2">
                            {group.modules.map((mod) => {
                              const cid = portalCheckboxId("add-portal", mod.id);
                              return (
                                <div
                                  key={mod.id}
                                  className="flex gap-3 rounded-lg border border-slate-200/90 bg-white p-3 shadow-sm"
                                >
                                  <Checkbox
                                    id={cid}
                                    className="mt-0.5 shrink-0"
                                    checked={newAdmin.limitedFeatures.includes(mod.id)}
                                    onCheckedChange={(c) => {
                                      const on = c === true;
                                      const next = new Set(newAdmin.limitedFeatures);
                                      if (on) next.add(mod.id);
                                      else next.delete(mod.id);
                                      setNewAdmin({
                                        ...newAdmin,
                                        limitedFeatures: Array.from(next),
                                      });
                                    }}
                                  />
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <Label htmlFor={cid} className="cursor-pointer text-xs sm:text-sm font-medium text-slate-900">
                                      {mod.title}
                                    </Label>
                                    <p className="text-xs leading-snug text-slate-600">{mod.description}</p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              </>
              ) : null}
            </div>
            <div className="flex shrink-0 justify-end gap-3 border-t bg-background px-4 sm:px-6 lg:px-8 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <Button
                variant="outline"
                onClick={() => {
                  setIsAddDialogOpen(false);
                  if (editOnly) onEmbedComplete?.();
                }}
              >
                Cancel
              </Button>
              <Button onClick={handleAddAdmin} disabled={isAddingAdmin}>
                {isAddingAdmin ? (editOnly ? "Saving..." : "Adding...") : editOnly ? "Save school" : "Add School"}
              </Button>
            </div>
        </DialogShell>

        {/* Edit Admin Dialog */}
        <DialogShell
          open={isEditDialogOpen}
          inline={editOnly}
          modal={!editOnly}
          onOpenChange={(open) => {
            setIsEditDialogOpen(open);
            if (!open) {
              setEditingAdmin(null);
              resetEditPasswordUi();
              if (editOnly) onEmbedComplete?.();
            }
          }}
          contentClassName={editOnly
            ? "flex max-h-none w-full max-w-none flex-col gap-0 overflow-hidden rounded-2xl border-0 bg-white p-0 shadow-none"
            : SCHOOL_DIALOG_CONTENT_CLASS}
          contentProps={{ onOpenAutoFocus: (e) => e.preventDefault() }}
        >
            <DialogHeader className="shrink-0 space-y-1 border-b px-4 sm:px-6 lg:px-8 py-4 text-left">
              <DialogTitle>{editOnly ? "Edit school" : "Edit School"}</DialogTitle>
              {!editOnly ? (
              <DialogDescription>
                Update administrator and school details. On desktop this panel uses a wide layout so fields are easier to read.
              </DialogDescription>
              ) : null}
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain px-4 sm:px-6 lg:px-8 py-5 pb-8 [-webkit-overflow-scrolling:touch]">
              <p id="school-section-admin" className="mb-3 text-xs sm:text-sm font-semibold text-gray-900">Administrator</p>
              <div className={SCHOOL_FORM_GRID_CLASS}>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-name">{editOnly ? "Admin name *" : "Full Name *"}</Label>
                  <Input
                    id="edit-name"
                    value={editAdmin.name}
                    onChange={(e) => setEditAdmin({ ...editAdmin, name: e.target.value })}
                    placeholder="School administrator full name"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-username">Username (login) *</Label>
                  <Input
                    id="edit-username"
                    value={editAdmin.username}
                    onChange={(e) => setEditAdmin({ ...editAdmin, username: e.target.value })}
                    placeholder="Enter username"
                    className={cn(SCHOOL_FORM_FIELD_CLASS, "font-mono")}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1.5 lg:col-span-1">
                  {editOnly ? (
                    <>
                      <Label htmlFor="edit-embed-password">New password (optional)</Label>
                      <div className="relative">
                        <Input
                          id="edit-embed-password"
                          type={showEditNewPassword ? "text" : "password"}
                          value={editNewPassword}
                          onChange={(e) => setEditNewPassword(e.target.value)}
                          placeholder="Leave blank to keep current password"
                          className={cn(SCHOOL_FORM_FIELD_CLASS, "pr-10")}
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditNewPassword((prev) => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/40"
                          aria-label={showEditNewPassword ? "Hide password" : "Show password"}
                        >
                          {showEditNewPassword ? (
                            <EyeOff className="h-3 w-3 sm:h-4 sm:w-4" />
                          ) : (
                            <Eye className="h-3 w-3 sm:h-4 sm:w-4" />
                          )}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                  <Label htmlFor="edit-password-mask">Password</Label>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input
                      id="edit-password-mask"
                      type="password"
                      value="••••••••"
                      readOnly
                      disabled
                      className={cn(SCHOOL_FORM_FIELD_CLASS, "sm:flex-1")}
                      autoComplete="off"
                      aria-label="Current password is hidden"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="shrink-0"
                      onClick={() => {
                        if (showEditPasswordChange) {
                          resetEditPasswordUi();
                        } else {
                          setShowEditPasswordChange(true);
                        }
                      }}
                    >
                      {showEditPasswordChange ? "Cancel" : "Change password"}
                    </Button>
                  </div>
                  {showEditPasswordChange && (
                    <div className="mt-2 space-y-2 rounded-md border border-slate-200 bg-slate-50/80 p-3">
                      <Label htmlFor="edit-new-password">New password</Label>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <div className="relative sm:flex-1">
                          <Input
                            id="edit-new-password"
                            type={showEditNewPassword ? "text" : "password"}
                            value={editNewPassword}
                            onChange={(e) => setEditNewPassword(e.target.value)}
                            placeholder="At least 6 characters"
                            className={cn(SCHOOL_FORM_FIELD_CLASS, "pr-10")}
                            autoComplete="new-password"
                          />
                          <button
                            type="button"
                            onClick={() => setShowEditNewPassword((prev) => !prev)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/40"
                            aria-label={showEditNewPassword ? "Hide password" : "Show password"}
                          >
                            {showEditNewPassword ? (
                              <EyeOff className="h-3 w-3 sm:h-4 sm:w-4" />
                            ) : (
                              <Eye className="h-3 w-3 sm:h-4 sm:w-4" />
                            )}
                          </button>
                        </div>
                        <Button
                          type="button"
                          onClick={handleSaveEditPassword}
                          disabled={isSavingPassword || !editNewPassword.trim()}
                        >
                          {isSavingPassword ? "Saving..." : "Save password"}
                        </Button>
                      </div>
                    </div>
                  )}
                    </>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-contactPerson">Primary contact name</Label>
                  <Input
                    id="edit-contactPerson"
                    value={editAdmin.contactPerson}
                    onChange={(e) => setEditAdmin({ ...editAdmin, contactPerson: e.target.value })}
                    placeholder="Primary contact name"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-phone">Primary contact number</Label>
                  <Input
                    id="edit-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    value={editAdmin.phone}
                    onChange={(e) =>
                      setEditAdmin({ ...editAdmin, phone: sanitizePhoneInput(e.target.value) })
                    }
                    placeholder="10-digit mobile number"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-secondaryContactPerson">Secondary contact name</Label>
                  <Input
                    id="edit-secondaryContactPerson"
                    value={editAdmin.secondaryContactPerson}
                    onChange={(e) => setEditAdmin({ ...editAdmin, secondaryContactPerson: e.target.value })}
                    placeholder="Alternate contact person"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-secondaryContactPhone">Secondary contact number</Label>
                  <Input
                    id="edit-secondaryContactPhone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    value={editAdmin.secondaryContactPhone}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        secondaryContactPhone: sanitizePhoneInput(e.target.value),
                      })
                    }
                    placeholder="10-digit mobile number"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                {!editOnly ? (
                <div className="flex items-end space-x-2 pb-2 md:col-span-2 lg:col-span-3">
                  <input
                    type="checkbox"
                    id="edit-isActive"
                    checked={editAdmin.isActive}
                    onChange={(e) => setEditAdmin({ ...editAdmin, isActive: e.target.checked })}
                    className="rounded"
                  />
                  <Label htmlFor="edit-isActive" className="cursor-pointer">
                    Active Account
                  </Label>
                </div>
                ) : null}
              </div>

              {editOnly ? (
                <>
              <p id="school-section-school" className="mb-3 mt-8 text-xs sm:text-sm font-semibold text-gray-900">School information</p>
              <div className={SCHOOL_FORM_GRID_CLASS}>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="edit-schoolName">School name *</Label>
                  <Input
                    id="edit-schoolName"
                    value={editAdmin.schoolName}
                    onChange={(e) => setEditAdmin({ ...editAdmin, schoolName: e.target.value })}
                    placeholder="School name"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-schoolCode">School code *</Label>
                  <Input
                    id="edit-schoolCode"
                    value={editAdmin.schoolCode}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolCode: sanitizeSchoolCodeInput(e.target.value),
                      })
                    }
                    placeholder="e.g. ABC_HIGH_SCHOOL"
                    className={SCHOOL_FORM_FIELD_CLASS}
                    autoComplete="off"
                  />
                </div>
                <SchoolLocationFields
                  idPrefix="edit-"
                  anchorId="school-section-location"
                  fieldClass={SCHOOL_FORM_FIELD_CLASS}
                  stateOptions={stateOptions}
                  state={editAdmin.state}
                  onStateChange={(value) =>
                    setEditAdmin((prev) => ({
                      ...prev,
                      state: value,
                      schoolDetails: { ...prev.schoolDetails, state: value },
                    }))
                  }
                  district={editAdmin.schoolDetails.district}
                  onDistrictChange={(value) =>
                    setEditAdmin((prev) => ({
                      ...prev,
                      schoolDetails: { ...prev.schoolDetails, district: value },
                    }))
                  }
                  customDistrict={editAdminCustomDistrict}
                  onCustomDistrictChange={setEditAdminCustomDistrict}
                  city={editAdmin.schoolDetails.city}
                  onCityChange={(value) =>
                    setEditAdmin((prev) => ({
                      ...prev,
                      schoolDetails: { ...prev.schoolDetails, city: value },
                    }))
                  }
                />
              </div>

              <p className="mb-3 mt-8 text-xs sm:text-sm font-semibold text-gray-900">Address (optional)</p>
              <div className={SCHOOL_FORM_GRID_CLASS}>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-doorNo">Door / plot no.</Label>
                  <Input
                    id="edit-doorNo"
                    value={editAdmin.schoolDetails.doorNo}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, doorNo: e.target.value },
                      })
                    }
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-street">Street</Label>
                  <Input
                    id="edit-street"
                    value={editAdmin.schoolDetails.street}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, street: e.target.value },
                      })
                    }
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-area">Zone *</Label>
                  <Input
                    id="edit-area"
                    value={editAdmin.schoolDetails.area}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, area: e.target.value },
                      })
                    }
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-pin">Pincode</Label>
                  <Input
                    id="edit-pin"
                    value={editAdmin.pin}
                    onChange={(e) => setEditAdmin({ ...editAdmin, pin: e.target.value })}
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-medium">Medium</Label>
                  <Select
                    value={editAdmin.schoolDetails.medium || undefined}
                    onValueChange={(value) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, medium: value },
                      })
                    }
                  >
                    <SelectTrigger id="edit-medium" className={SCHOOL_FORM_FIELD_CLASS}>
                      <SelectValue placeholder="Select medium" />
                    </SelectTrigger>
                    <SelectContent>
                      {mediumOptions.map((m) => (
                        <SelectItem key={m.value} value={m.value}>
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-classesFrom">Classes from</Label>
                  <Input
                    id="edit-classesFrom"
                    value={editAdmin.schoolDetails.classesFrom}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, classesFrom: e.target.value },
                      })
                    }
                    placeholder="e.g. 6"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-classesTo">Classes to</Label>
                  <Input
                    id="edit-classesTo"
                    value={editAdmin.schoolDetails.classesTo}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, classesTo: e.target.value },
                      })
                    }
                    placeholder="e.g. 10"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-schoolType">School type</Label>
                  <Select
                    value={editAdmin.schoolDetails.schoolType || undefined}
                    onValueChange={(value) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, schoolType: value },
                      })
                    }
                  >
                    <SelectTrigger id="edit-schoolType" className={SCHOOL_FORM_FIELD_CLASS}>
                      <SelectValue placeholder="Select school type" />
                    </SelectTrigger>
                    <SelectContent>
                      {schoolTypeOptions.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="mt-8 md:col-span-2 lg:col-span-3 rounded-xl border border-amber-200/80 bg-amber-50/60 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900">Abacus portal</p>
                    <p className="text-xs text-slate-600">
                      Enable for Abacus schools, or pick <strong>Abacus</strong> from Products below.
                      Teachers and students sign in with their LMS usernames.
                    </p>
                    {abacusCatalogProduct ? (
                      <p className="text-xs text-amber-900">
                        Catalog: <strong>{abacusCatalogProduct.name}</strong> ({abacusCatalogProduct.code})
                      </p>
                    ) : (
                      <p className="text-xs text-amber-800">
                        No Abacus product in catalog — create one in Products (name or code should include &quot;Abacus&quot;).
                      </p>
                    )}
                  </div>
                  <Switch
                    checked={editSchoolAbacusEnabled}
                    onCheckedChange={(checked) => {
                      setEditSchoolAbacusEnabled(checked);
                      if (checked) {
                        setEditProductAssignments((rows) =>
                          upsertAbacusAssignmentRow(rows, catalogProducts),
                        );
                      } else {
                        const remaining = stripAbacusAssignmentRows(
                          editProductAssignments,
                          catalogProducts,
                        );
                        const product = defaultNonAbacusProduct(catalogProducts);
                        setEditProductAssignments(
                          remaining.length
                            ? remaining
                            : product
                              ? [newProductAssignmentRow(product.code, product)]
                              : [newProductAssignmentRow()],
                        );
                        setEditSchoolAbacus({ category: "", level: "" });
                      }
                    }}
                    aria-label="Toggle Abacus portal"
                  />
                </div>
                {editFormHasAbacus ? (
                  <div className="mt-4">
                    <AbacusCategoryLevelFields
                      catalog={abacusCatalog}
                      category={editSchoolAbacus.category}
                      level={editSchoolAbacus.level}
                      onCategoryChange={(value) =>
                        setEditSchoolAbacus((prev) => ({ ...prev, category: value, level: "" }))
                      }
                      onLevelChange={(value) =>
                        setEditSchoolAbacus((prev) => ({ ...prev, level: value }))
                      }
                      fieldClass={SCHOOL_FORM_FIELD_CLASS}
                      levelLabel="Level (ceiling)"
                    />
                  </div>
                ) : null}
              </div>

              {catalogProducts.length > 0 ? (
                <div id="school-section-products" className="mt-8">
                  <p className="mb-1 text-xs sm:text-sm font-semibold text-gray-900">
                    {editFormHasAbacus &&
                    !productAssignmentRowsIncludeAbacus(editProductAssignments, catalogProducts)
                      ? "Book products (optional)"
                      : "Products & student strength *"}
                  </p>
                  {editFormHasAbacus &&
                  !productAssignmentRowsIncludeAbacus(editProductAssignments, catalogProducts) ? (
                    <p className="mb-3 text-xs text-slate-600">
                      Abacus portal is enabled — add IIT / EEL only if this school also uses those books.
                    </p>
                  ) : (
                    <p className="mb-3 text-xs text-slate-600">
                      Choose IIT, EEL, Abacus, or any product from your catalog.
                    </p>
                  )}
                  <SchoolProductAssignmentEditor
                    rows={editProductAssignments}
                    onChange={(rows) => {
                      setEditProductAssignments(rows);
                      const hasAbacus = productAssignmentRowsIncludeAbacus(rows, catalogProducts);
                      if (hasAbacus) {
                        setEditSchoolAbacusEnabled(true);
                      } else if (editSchoolAbacusEnabled) {
                        setEditSchoolAbacusEnabled(false);
                        setEditSchoolAbacus({ category: "", level: "" });
                      }
                      const { productCodes, primaryProductCode } = deriveProductsFromAssignments(rows);
                      const p = catalogProducts.find((x) => x.code === primaryProductCode);
                      setEditAdmin((prev) => ({
                        ...prev,
                        productCodes,
                        primaryProductCode,
                        isVishwamEduExclusive: !!p?.isPremium,
                      }));
                    }}
                    catalogProducts={catalogProducts}
                    fieldClass={SCHOOL_FORM_FIELD_CLASS}
                    defaultMaxStrength={editAdmin.schoolDetails.totalStrength}
                    onDefaultMaxStrengthChange={(value) =>
                      setEditAdmin((prev) => ({
                        ...prev,
                        schoolDetails: { ...prev.schoolDetails, totalStrength: value },
                      }))
                    }
                  />
                </div>
              ) : (
                <p className="mt-8 text-sm text-amber-700">
                  Add products in the Product catalog before editing school licenses.
                </p>
              )}

              <div className="mt-8 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/90 px-4 py-3">
                <Label htmlFor="edit-embed-isActive" className="cursor-pointer text-sm font-medium">
                  School active
                </Label>
                <Switch
                  id="edit-embed-isActive"
                  checked={editAdmin.isActive}
                  onCheckedChange={(checked) => setEditAdmin({ ...editAdmin, isActive: checked })}
                />
              </div>
                </>
              ) : (
                <>
              <p className="mb-3 mt-8 text-xs sm:text-sm font-semibold text-gray-900">School Information</p>
              <div className={SCHOOL_FORM_GRID_CLASS}>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="edit-schoolName">School Name *</Label>
                  <Input
                    id="edit-schoolName"
                    value={editAdmin.schoolName}
                    onChange={(e) => setEditAdmin({ ...editAdmin, schoolName: e.target.value })}
                    placeholder="School name"
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-schoolCode">School Code *</Label>
                  <Input
                    id="edit-schoolCode"
                    value={editAdmin.schoolCode}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolCode: sanitizeSchoolCodeInput(e.target.value),
                      })
                    }
                    placeholder="e.g. ABC_HIGH_SCHOOL"
                    className={SCHOOL_FORM_FIELD_CLASS}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-doorNo">Door No</Label>
                  <Input
                    id="edit-doorNo"
                    value={editAdmin.schoolDetails.doorNo}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, doorNo: e.target.value }
                      })
                    }
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-street">Street</Label>
                  <Input
                    id="edit-street"
                    value={editAdmin.schoolDetails.street}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, street: e.target.value }
                      })
                    }
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-area">Zone *</Label>
                  <Input
                    id="edit-area"
                    value={editAdmin.schoolDetails.area}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, area: e.target.value }
                      })
                    }
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <SchoolLocationFields
                  idPrefix="edit-"
                  anchorId="school-section-location"
                  fieldClass={SCHOOL_FORM_FIELD_CLASS}
                  stateOptions={stateOptions}
                  state={editAdmin.state}
                  onStateChange={(value) =>
                    setEditAdmin((prev) => ({
                      ...prev,
                      state: value,
                      schoolDetails: { ...prev.schoolDetails, state: value },
                    }))
                  }
                  district={editAdmin.schoolDetails.district}
                  onDistrictChange={(value) =>
                    setEditAdmin((prev) => ({
                      ...prev,
                      schoolDetails: { ...prev.schoolDetails, district: value },
                    }))
                  }
                  customDistrict={editAdminCustomDistrict}
                  onCustomDistrictChange={setEditAdminCustomDistrict}
                  city={editAdmin.schoolDetails.city}
                  onCityChange={(value) =>
                    setEditAdmin((prev) => ({
                      ...prev,
                      schoolDetails: { ...prev.schoolDetails, city: value },
                    }))
                  }
                />
                <div className="space-y-1.5">
                  <Label htmlFor="edit-pin">Pincode</Label>
                  <Input
                    id="edit-pin"
                    value={editAdmin.pin}
                    onChange={(e) => setEditAdmin({ ...editAdmin, pin: e.target.value })}
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                {catalogProducts.length > 0 ? (
                  <>
                    <p className="text-sm text-slate-600 sm:col-span-2">
                      Assign products for this school. Include <strong>ABACUS</strong> to enable the
                      Abacus portal — teachers and students sign in with their normal LMS usernames.
                    </p>
                    <SchoolProductAssignmentEditor
                    rows={editProductAssignments}
                    onChange={(rows) => {
                      setEditProductAssignments(rows);
                      const { productCodes, primaryProductCode } =
                        deriveProductsFromAssignments(rows);
                      const p = catalogProducts.find((x) => x.code === primaryProductCode);
                      setEditAdmin((prev) => ({
                        ...prev,
                        productCodes,
                        primaryProductCode,
                        isVishwamEduExclusive: !!p?.isPremium,
                      }));
                    }}
                    catalogProducts={catalogProducts}
                    fieldClass={SCHOOL_FORM_FIELD_CLASS}
                  />
                  {editFormHasAbacus ? (
                    <div className="sm:col-span-2 rounded-xl border border-amber-200/80 bg-amber-50/60 p-4">
                      <p className="text-sm font-semibold text-slate-900">Abacus school level</p>
                      <p className="mt-1 text-xs text-slate-600">
                        Highest category and level for this school. Teachers and students can have their
                        own levels at or below this ceiling.
                      </p>
                      <div className="mt-4">
                        <AbacusCategoryLevelFields
                          catalog={abacusCatalog}
                          category={editSchoolAbacus.category}
                          level={editSchoolAbacus.level}
                          onCategoryChange={(value) =>
                            setEditSchoolAbacus((prev) => ({ ...prev, category: value, level: "" }))
                          }
                          onLevelChange={(value) =>
                            setEditSchoolAbacus((prev) => ({ ...prev, level: value }))
                          }
                          fieldClass={SCHOOL_FORM_FIELD_CLASS}
                          levelLabel="Level (ceiling)"
                        />
                      </div>
                    </div>
                  ) : null}
                  </>
                ) : null}
                <div className="space-y-1.5">
                  <Label htmlFor="edit-medium">Medium</Label>
                  <Select
                    value={editAdmin.schoolDetails.medium || undefined}
                    onValueChange={(value) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, medium: value }
                      })
                    }
                  >
                    <SelectTrigger id="edit-medium" className={SCHOOL_FORM_FIELD_CLASS}>
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent>
                      {mediumOptions.map((m) => (
                        <SelectItem key={m.value} value={m.value}>
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-classesFrom">Classes From</Label>
                  <Input
                    id="edit-classesFrom"
                    value={editAdmin.schoolDetails.classesFrom}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, classesFrom: e.target.value }
                      })
                    }
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-classesTo">Classes To</Label>
                  <Input
                    id="edit-classesTo"
                    value={editAdmin.schoolDetails.classesTo}
                    onChange={(e) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, classesTo: e.target.value }
                      })
                    }
                    className={SCHOOL_FORM_FIELD_CLASS}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-schoolType">School Type</Label>
                  <Select
                    value={editAdmin.schoolDetails.schoolType || undefined}
                    onValueChange={(value) =>
                      setEditAdmin({
                        ...editAdmin,
                        schoolDetails: { ...editAdmin.schoolDetails, schoolType: value }
                      })
                    }
                  >
                    <SelectTrigger id="edit-schoolType" className={SCHOOL_FORM_FIELD_CLASS}>
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent>
                      {schoolTypeOptions.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 md:col-span-2 lg:col-span-3">
                  <Label htmlFor="edit-schoolLogo">School Logo</Label>
                  <Input
                    id="edit-schoolLogo"
                    type="file"
                    accept="image/*"
                    className={cn(
                      SCHOOL_FORM_FIELD_CLASS,
                      "cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-orange-50 file:px-3 file:py-1.5 file:text-xs sm:text-sm file:font-medium file:text-orange-700 hover:file:bg-orange-100"
                    )}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setIsUploadingEditLogo(true);
                      try {
                        const logoUrl = await uploadSchoolLogo(file);
                        if (logoUrl) {
                          setEditAdmin({ ...editAdmin, schoolLogo: logoUrl });
                        }
                      } catch (error) {
                        toast({
                          title: "Logo upload failed",
                          description: error instanceof Error ? error.message : "Unable to upload school logo",
                          variant: "destructive",
                        });
                      } finally {
                        setIsUploadingEditLogo(false);
                        e.target.value = "";
                      }
                    }}
                  />
                  {isUploadingEditLogo && (
                    <p className="text-xs text-gray-500">Uploading logo...</p>
                  )}
                  {editAdmin.schoolLogo && (
                    <div className="mt-2 flex items-center gap-3 rounded-md border border-slate-300 bg-slate-50 p-2">
                      <img
                        src={resolveLogoUrl(editAdmin.schoolLogo)}
                        alt="School logo preview"
                        className="h-10 w-10 shrink-0 rounded border object-cover"
                      />
                      <p className="min-w-0 flex-1 truncate text-xs text-gray-600">{editAdmin.schoolLogo}</p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 sm:h-7 sm:w-7 lg:h-8 lg:w-8 shrink-0 text-slate-600 hover:bg-red-50 hover:text-red-600"
                        onClick={() => setEditAdmin({ ...editAdmin, schoolLogo: "" })}
                        aria-label="Remove school logo"
                      >
                        <XIcon className="h-3 w-3 sm:h-4 sm:w-4" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
                </>
              )}

              {!editOnly ? (
              <>
              <p className="mb-3 mt-8 text-xs sm:text-sm font-semibold text-gray-900">Admin portal access</p>
              <div className="rounded-lg border border-slate-200 bg-slate-50/90 px-4 py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm text-gray-800">Limited vs unlimited</p>
                    <p className="text-xs text-gray-600">
                      Unlimited turns on every admin portal module. Limited lets you choose which modules this school can use.
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span
                      className={cn(
                        "text-xs sm:text-sm",
                        editAdmin.accessMode === "limited" ? "font-semibold text-gray-900" : "text-gray-500"
                      )}
                    >
                      Limited
                    </span>
                    <Switch
                      checked={editAdmin.accessMode === "unlimited"}
                      onCheckedChange={(checked) =>
                        setEditAdmin({
                          ...editAdmin,
                          accessMode: checked ? "unlimited" : "limited",
                          limitedFeatures: checked
                            ? [...SCHOOL_PORTAL_FEATURE_IDS]
                            : editAdmin.limitedFeatures.length > 0
                              ? editAdmin.limitedFeatures
                              : [...SCHOOL_PORTAL_FEATURE_IDS],
                        })
                      }
                      aria-label="Toggle unlimited portal access"
                    />
                    <span
                      className={cn(
                        "text-xs sm:text-sm",
                        editAdmin.accessMode === "unlimited" ? "font-semibold text-orange-800" : "text-gray-500"
                      )}
                    >
                      Unlimited
                    </span>
                  </div>
                </div>
                {editAdmin.accessMode === "limited" && (
                  <div className="mt-4 border-t border-slate-200/80 pt-4 space-y-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs font-medium text-gray-700">Modules for this school</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() =>
                            setEditAdmin({ ...editAdmin, limitedFeatures: [...SCHOOL_PORTAL_FEATURE_IDS] })
                          }
                        >
                          Select all
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => setEditAdmin({ ...editAdmin, limitedFeatures: [] })}
                        >
                          Clear all
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-5">
                      {SCHOOL_PORTAL_MODULE_GROUPS.map((group) => (
                        <div key={group.category}>
                          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            {group.category}
                          </p>
                          <div className="grid gap-2 grid-cols-1 lg:grid-cols-2">
                            {group.modules.map((mod) => {
                              const cid = portalCheckboxId("edit-portal", mod.id);
                              return (
                                <div
                                  key={mod.id}
                                  className="flex gap-3 rounded-lg border border-slate-200/90 bg-white p-3 shadow-sm"
                                >
                                  <Checkbox
                                    id={cid}
                                    className="mt-0.5 shrink-0"
                                    checked={editAdmin.limitedFeatures.includes(mod.id)}
                                    onCheckedChange={(c) => {
                                      const on = c === true;
                                      const next = new Set(editAdmin.limitedFeatures);
                                      if (on) next.add(mod.id);
                                      else next.delete(mod.id);
                                      setEditAdmin({
                                        ...editAdmin,
                                        limitedFeatures: Array.from(next),
                                      });
                                    }}
                                  />
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <Label htmlFor={cid} className="cursor-pointer text-xs sm:text-sm font-medium text-slate-900">
                                      {mod.title}
                                    </Label>
                                    <p className="text-xs leading-snug text-slate-600">{mod.description}</p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              </>
              ) : null}
            </div>
            <div className="flex shrink-0 justify-end gap-3 border-t bg-background px-4 sm:px-6 lg:px-8 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <Button
                variant="outline"
                onClick={() => {
                  setIsEditDialogOpen(false);
                  setEditingAdmin(null);
                  resetEditPasswordUi();
                  if (editOnly) onEmbedComplete?.();
                }}
              >
                Cancel
              </Button>
              <Button onClick={handleUpdateAdmin} disabled={isUpdatingAdmin || editAbacusStatusLoading}>
                {isUpdatingAdmin
                  ? editOnly
                    ? "Saving..."
                    : "Updating..."
                  : editAbacusStatusLoading
                    ? "Checking Abacus status..."
                    : editOnly
                      ? "Save school"
                      : "Update School"}
              </Button>
            </div>
        </DialogShell>

      {!editOnly && loadError ? (
        <LoadError message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : !editOnly ? (
      <>
      {productsError ? <LoadError message={productsError} onRetry={() => setReloadKey((k) => k + 1)} /> : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SuperAdminStatCard label="Total schools" value={admins?.length || 0} icon={Building2} accent="gold" />
        <SuperAdminStatCard
          label="Total students"
          value={admins?.reduce((sum, admin) => sum + (admin?.stats?.students || 0), 0) || 0}
          icon={UsersIcon}
          accent="emerald"
        />
        <SuperAdminStatCard
          label="Total teachers"
          value={admins?.reduce((sum, admin) => sum + (admin?.stats?.teachers || 0), 0) || 0}
          icon={GraduationCapIcon}
          accent="sky"
        />
      </div>

      {/* Admins List */}
      {(() => {
        // Filter admins based on search query
        const filteredAdmins = admins?.filter((admin) => {
          if (!searchQuery) return true;
          const query = searchQuery.toLowerCase();
          const searchBlob = [
            admin.schoolName,
            admin.schoolCode,
            admin.name,
            admin.username,
            admin.email,
            admin.state,
            admin.board,
            admin.curriculumBoard,
            curriculumDisplayLabel(admin.curriculumBoard),
            admin.isVishwamEduExclusive ? "vishwam edu" : "",
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return searchBlob.includes(query);
        });

        return (
          <>
            {filteredAdmins && filteredAdmins.length > 0 ? (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:p-4 lg:p-6 items-stretch">
                {filteredAdmins.map((admin) => (
          <Card key={admin?.id || Math.random().toString()} className={SA_SCHOOL_CARD}>
            <CardHeader className="flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start space-x-3 min-w-0 flex-1">
                  <div className="h-12 w-12 shrink-0 rounded-xl border border-orange-200 bg-white p-1.5 shadow-sm flex items-center justify-center overflow-hidden">
                    {admin?.schoolLogo ? (
                      <img
                        src={resolveLogoUrl(admin.schoolLogo)}
                        alt={`${admin?.schoolName || 'School'} logo`}
                        className="h-full w-full object-contain"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <Building2 className="h-4 w-4 sm:h-5 sm:w-5 text-orange-600" strokeWidth={2} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <CardTitle className="text-sm sm:text-base sm:text-lg leading-tight break-words">
                      {admin?.schoolName || admin?.name || 'Unknown School'}
                    </CardTitle>
                    {admin?.name && admin?.schoolName && (
                      <p className="text-xs sm:text-sm text-gray-600 break-words leading-snug">Contact: {admin.name}</p>
                    )}
                    {!admin?.schoolName && (
                    <p className="text-xs sm:text-sm text-gray-600 break-all leading-snug font-mono">{admin?.username || 'No username'}</p>
                    )}
                    {admin?.schoolCode ? (
                      <p className="text-xs font-mono text-slate-500 mt-0.5">{admin.schoolCode}</p>
                    ) : null}
                    {admin?.createdBySuperAdminUsername ? (
                      <p className="text-xs text-emerald-700 font-medium mt-0.5">
                        Added by {admin.createdBySuperAdminUsername}
                      </p>
                    ) : null}
                    {admin?.schoolName && (
                      <p className="text-xs sm:text-sm text-gray-500 break-all leading-snug font-mono">{admin?.username || 'No username'}</p>
                    )}
                    <div className="mt-1 flex flex-wrap gap-1">
                      {isUnlimitedPortalAccess(admin.permissions) ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-200 bg-emerald-50 text-xs text-emerald-900 break-all max-w-full"
                        >
                          Full portal access
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="border-amber-200 bg-amber-50 text-xs text-amber-950 break-all max-w-full"
                        >
                          Limited access
                        </Badge>
                      )}
                      {(admin.productAssignments?.length
                        ? admin.productAssignments
                        : (admin.productCodes || []).map((code) => ({
                            productCode: code,
                            classesFrom: admin.schoolDetails?.classesFrom,
                            classesTo: admin.schoolDetails?.classesTo,
                            maxStrength: admin.schoolDetails?.totalStrength,
                          }))
                      ).slice(0, 3).map((a, i) => (
                        <Badge key={`${a.productCode}-${i}`} variant="outline" className="text-xs break-all max-w-full">
                          {productLabel(a.productCode, catalogProducts)}
                          {a.classesFrom && a.classesTo
                            ? ` · ${a.classesFrom}–${a.classesTo}`
                            : ""}
                          {a.maxStrength ? ` · ${a.maxStrength}/class` : ""}
                        </Badge>
                      ))}
                      {(admin.productAssignments?.length || admin.productCodes?.length || 0) > 3 ? (
                        <Badge variant="outline" className="text-xs">
                          +more
                        </Badge>
                      ) : null}
                      {admin?.state && (
                        <Badge variant="outline" className="text-xs break-all max-w-full">
                          {admin.state}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                <Badge className="shrink-0" variant={(admin?.status || 'inactive') === 'active' ? 'default' : 'secondary'}>
                  {admin?.status || 'inactive'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="mt-auto">
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Students - Orange gradient */}
                  <div className="sa-school-stat text-center p-3">
                    <UsersIcon className="mx-auto mb-2 h-5 w-5 text-[var(--brand-emerald-strong)]" />
                    <p className="text-xl font-bold text-slate-900">{admin?.stats?.students || 0}</p>
                    <p className="text-xs text-slate-500">Students</p>
                  </div>
                  <div className="sa-school-stat text-center p-3">
                    <GraduationCapIcon className="mx-auto mb-2 h-5 w-5 text-[var(--brand-navy)]" />
                    <p className="text-xl font-bold text-slate-900">{admin?.stats?.teachers || 0}</p>
                    <p className="text-xs text-slate-500">Teachers</p>
                  </div>
                </div>
                
                <div className="flex justify-between items-center pt-4 border-t">
                  <span className="text-xs sm:text-sm text-gray-500">
                    Added: {admin?.joinDate ? new Date(admin.joinDate).toLocaleDateString() : 'Unknown'}
                  </span>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => admin?.id && setLocation(`/super-admin/schools/${admin.id}`)}
                      className="hover:bg-emerald-50 hover:text-emerald-900 border-emerald-200"
                      title="Manage students, teachers, and classes"
                    >
                      <UsersIcon className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                      Manage school
                    </Button>
                    {schoolHasAbacusProduct(admin) && admin?.id ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setAbacusWorkspaceAdmin(admin)}
                        className="hover:bg-amber-50 hover:text-amber-900 border-amber-200"
                        title="Abacus level, teachers, and students"
                      >
                        <Calculator className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                        Abacus
                      </Button>
                    ) : null}
                    {admin?.schoolId ? (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            size="sm"
                            variant="outline"
                            className="hover:bg-amber-50 hover:text-amber-900 border-amber-200"
                            title="Reset OTT monthly download quota"
                            disabled={resettingQuotaSchoolId === admin.schoolId}
                          >
                            {resettingQuotaSchoolId === admin.schoolId ? (
                              <Loader2 className="h-3 w-3 sm:h-4 sm:w-4 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3 w-3 sm:h-4 sm:w-4" />
                            )}
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Reset OTT quota?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Clears all counted OTT downloads for{" "}
                              <strong>{admin.schoolName || admin.name || "this school"}</strong> for the
                              current calendar month. Users can download again within their personal GB
                              limits. This cannot be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              className="bg-amber-600 hover:bg-amber-700"
                              onClick={() => void handleResetSchoolQuota(admin.schoolId!, admin.schoolName)}
                            >
                              Yes, reset quota
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    ) : null}
                    <Button 
                      size="sm" 
                      variant="outline"
                      onClick={() => handleEditClick(admin)}
                      className="hover:bg-orange-50 hover:text-orange-900"
                    >
                      <EditIcon className="h-3 w-3 sm:h-4 sm:w-4" />
                    </Button>
                    <Button 
                      size="sm" 
                      variant="destructive" 
                      onClick={() => handleDeleteAdmin(admin?.id || '', admin?.schoolId)}
                    >
                      <TrashIcon className="h-3 w-3 sm:h-4 sm:w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
            ) : searchQuery ? (
              <Card>
                <CardContent className="p-12 text-center">
                  <SearchIcon className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-2">No Schools Found</h3>
                  <p className="text-gray-600 mb-4">No schools match your search query "{searchQuery}"</p>
                  <Button variant="outline" onClick={() => setSearchQuery('')}>
                    Clear Search
                  </Button>
                </CardContent>
              </Card>
            ) : null}
          </>
        );
      })()}

      {(!admins || admins.length === 0) && !searchQuery && (
        <Card>
          <CardContent className="p-12 text-center">
            <Building2 className="h-12 w-12 text-gray-400 mx-auto mb-4" strokeWidth={1.5} />
            <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-2">No Schools Found</h3>
            <p className="text-gray-600 mb-4">Get started by adding your first school</p>
            <Button onClick={() => setIsAddDialogOpen(true)}>
              <UserPlusIcon className="h-3 w-3 sm:h-4 sm:w-4 mr-2" />
              Add First School
            </Button>
          </CardContent>
        </Card>
      )}

      </>
      ) : !isEditDialogOpen && !isAddDialogOpen ? (
        <div className="py-16 text-center text-sm text-slate-600">
          {initialAddOpen ? "Loading add school form…" : "Opening school editor…"}
        </div>
      ) : null}

      {isMutationBusy && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="flex flex-col items-center gap-3 rounded-lg border bg-background px-10 py-4 sm:py-6 lg:py-8 shadow-lg">
            <Loader2 className="h-10 w-10 animate-spin text-primary" aria-hidden />
            <p className="text-xs sm:text-sm text-muted-foreground">
              {isAddingAdmin
                ? "Adding school…"
                : isUpdatingAdmin
                  ? "Updating school…"
                  : isDeletingAdmin
                    ? "Deleting school…"
                    : "Loading…"}
            </p>
          </div>
        </div>
      )}
      <SchoolAbacusWorkspace
        open={!!abacusWorkspaceAdmin}
        onOpenChange={(open) => {
          if (!open) setAbacusWorkspaceAdmin(null);
        }}
        lmsAdmin={
          abacusWorkspaceAdmin?.id
            ? {
                id: abacusWorkspaceAdmin.id,
                schoolName: abacusWorkspaceAdmin.schoolName,
                schoolCode: abacusWorkspaceAdmin.schoolCode,
              }
            : null
        }
      />
    </SuperAdminInnerPage>
  );
}
