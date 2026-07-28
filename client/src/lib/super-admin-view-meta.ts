import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Layers2,
  Building2,
  LibraryBig,
  CalendarDays,
  Clock,
  LineChart,
  CreditCard,
  SlidersHorizontal,
  Play,
  Shield,
  Users,
  ClipboardCheck,
  Sparkles,
  Sun,
  Image,
} from "lucide-react";
import type { SuperAdminView } from "@/lib/super-admin-views";

export type SuperAdminViewMeta = {
  title: string;
  description: string;
  icon: LucideIcon;
};

export const SUPER_ADMIN_VIEW_META: Partial<Record<SuperAdminView, SuperAdminViewMeta>> = {
  dashboard: {
    title: "Command Center",
    description: "Platform overview, products, and live performance signals.",
    icon: LayoutDashboard,
  },
  modules: {
    title: "Modules",
    description: "Open any super-admin workspace.",
    icon: LayoutDashboard,
  },
  "learning-paths": {
    title: "Learning paths",
    description: "Product → topic → assign videos from your catalog.",
    icon: LibraryBig,
  },
  products: {
    title: "Product catalog",
    description: "Define learning products schools subscribe to.",
    icon: Layers2,
  },
  admins: {
    title: "School Management",
    description: "Onboard institutions, admins, and access policies.",
    icon: Building2,
  },
  "subjects-and-content": {
    title: "Content studio",
    description: "Product curriculum, classes, subjects, uploads, and YouTube learning paths.",
    icon: LibraryBig,
  },
  "viswam-ott": {
    title: "Viswam OTT",
    description: "Upload streaming videos and manage the OTT catalog.",
    icon: Play,
  },
  "viswam-ott-access": {
    title: "OTT school access",
    description: "Hide classes and videos per school, quotas, and delivery mode.",
    icon: Shield,
  },
  subjects: {
    title: "Subjects",
    description: "Manage subject catalog and mappings.",
    icon: LibraryBig,
  },
  calendar: {
    title: "School Calendar",
    description: "Academic events, milestones, and school schedules.",
    icon: CalendarDays,
  },
  periods: {
    title: "Learning periods",
    description: "Product-wide period slots and assigned curriculum — shared by all licensed schools.",
    icon: Clock,
  },
  analytics: {
    title: "Analytics",
    description: "School performance, content usage, and platform insights.",
    icon: LineChart,
  },
  "student-analytics": {
    title: "Student analytics",
    description: "Engagement, assessments, and learner activity across the platform.",
    icon: LineChart,
  },
  subscriptions: {
    title: "Subscriptions",
    description: "Billing, plans, and revenue operations.",
    icon: CreditCard,
  },
  settings: {
    title: "System Settings",
    description: "Platform configuration and administrator shortcuts.",
    icon: SlidersHorizontal,
  },
  operators: {
    title: "Super admin team",
    description: "Create operators and assign which modules they can open.",
    icon: Users,
  },
  exams: {
    title: "Exam management",
    description: "Create platform exams, add questions, and assign by school and class.",
    icon: ClipboardCheck,
  },
  "ai-content-studio": {
    title: "AI Content Studio",
    description: "Generate premium curriculum-aligned learning content from indexed textbooks.",
    icon: Sparkles,
  },
  "daily-dose": {
    title: "Daily Dose",
    description: "Word a Day and Question of the Day for all schools.",
    icon: Sun,
  },
  "home-banners": {
    title: "Home banners",
    description: "Carousel slides on school admin and teacher home screens.",
    icon: Image,
  },
};

export const SUPER_ADMIN_NAV_ITEMS: {
  id: SuperAdminView;
  label: string;
  icon: LucideIcon;
  group?: "core" | "content" | "insights" | "system";
}[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, group: "core" },
  { id: "products", label: "Products", icon: Layers2, group: "core" },
  { id: "admins", label: "School Management", icon: Building2, group: "core" },
  { id: "subjects-and-content", label: "Content studio", icon: LibraryBig, group: "content" },
  { id: "ai-content-studio", label: "AI Content Studio", icon: Sparkles, group: "content" },
  { id: "viswam-ott", label: "Viswam OTT", icon: Play, group: "content" },
  { id: "viswam-ott-access", label: "OTT school access", icon: Shield, group: "content" },
  { id: "periods", label: "Learning periods", icon: Clock, group: "content" },
  { id: "exams", label: "Exams", icon: ClipboardCheck, group: "content" },
  { id: "calendar", label: "School Calendar", icon: CalendarDays, group: "content" },
  { id: "daily-dose", label: "Daily Dose", icon: Sun, group: "content" },
  { id: "home-banners", label: "Home banners", icon: Image, group: "content" },
  { id: "analytics", label: "Analytics", icon: LineChart, group: "insights" },
  { id: "subscriptions", label: "Subscriptions", icon: CreditCard, group: "insights" },
  { id: "operators", label: "Super admin team", icon: Users, group: "system" },
  { id: "settings", label: "Settings", icon: SlidersHorizontal, group: "system" },
];
