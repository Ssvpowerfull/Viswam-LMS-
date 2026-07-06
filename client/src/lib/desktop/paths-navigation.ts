/** User-facing label for programs browse (matches mobile). */
export const MY_PROGRAMS_LABEL = "My Programs";

export function adminProgramsTabUrl(productCode?: string): string {
  const base = "/admin/dashboard?tab=learning-paths";
  const code = String(productCode || "").trim();
  return code ? `${base}&product=${encodeURIComponent(code)}` : base;
}

export function teacherProgramsTabUrl(productCode?: string): string {
  const base = "/teacher/dashboard?tab=content";
  const code = String(productCode || "").trim();
  return code ? `${base}&product=${encodeURIComponent(code)}` : base;
}
