export const sanitizeSchoolCodeInput = (value: string) =>
  value
    .toUpperCase()
    .replace(/\s+/g, "_")
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);

export const isValidSchoolCodeInput = (code: string) => {
  const c = sanitizeSchoolCodeInput(code);
  return c.length >= 2 && /^[A-Z][A-Z0-9_-]*$/.test(c);
};

export const suggestSchoolCodeFromName = (schoolName: string) =>
  sanitizeSchoolCodeInput(schoolName.replace(/[^a-zA-Z0-9\s_-]/g, ""));

export type SchoolCoreFields = {
  name?: string;
  username?: string;
  password?: string;
  schoolName?: string;
  schoolCode?: string;
  state?: string;
  city?: string;
  district?: string;
  zone?: string;
  requirePassword?: boolean;
};

export type SchoolValidationIssue = {
  message: string;
  section: "admin" | "school" | "location";
};

export function validateSchoolCoreFields(
  fields: SchoolCoreFields,
): SchoolValidationIssue | null {
  if (!fields.name?.trim()) {
    return { message: "Admin name is required.", section: "admin" };
  }
  if (!fields.username?.trim()) {
    return { message: "Username (login) is required.", section: "admin" };
  }
  if (fields.requirePassword && !fields.password?.trim()) {
    return { message: "Password is required for a new school.", section: "admin" };
  }
  if (!fields.schoolName?.trim()) {
    return { message: "School name is required.", section: "school" };
  }
  if (!fields.schoolCode?.trim()) {
    return { message: "School code is required (e.g. ABC_HIGH_SCHOOL).", section: "school" };
  }
  if (!isValidSchoolCodeInput(fields.schoolCode)) {
    return {
      message:
        "School code must be at least 2 characters and start with a letter (e.g. ABC_HIGH_SCHOOL).",
      section: "school",
    };
  }
  if (!fields.state?.trim() || !fields.district?.trim() || !fields.city?.trim() || !fields.zone?.trim()) {
    return {
      message: "Fill in State, District, City, and Zone under Location (required).",
      section: "location",
    };
  }
  return null;
}

export function scrollSchoolFormSection(
  section: SchoolValidationIssue["section"] | "products",
) {
  const id =
    section === "admin"
      ? "school-section-admin"
      : section === "school"
        ? "school-section-school"
        : section === "location"
          ? "school-section-location"
          : "school-section-products";
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}
