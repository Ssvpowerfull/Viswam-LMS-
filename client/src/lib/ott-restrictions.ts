/** OTT school restrictions — hide lists + named rules (shared web + mobile). */

export type OttContentAccess = {
  mode?: "all" | "allowlist" | "blocklist";
  videos?: string[];
  classes?: string[];
  subjects?: string[];
  hiddenVideos?: string[];
  hiddenClasses?: string[];
  hiddenSubjects?: string[];
};

export type OttRestrictionRule = {
  id: string;
  name: string;
  enabled: boolean;
  hiddenVideoIds: string[];
  hiddenClassNumbers: string[];
  hiddenSubjectIds: string[];
};

export type OttStudentDownloadQuota = {
  userId: string;
  monthlyDownloadGB: number;
  label?: string;
};

export type OttDeliveryMode = "download" | "stream" | "hybrid";

export type OttRestrictionsPayload = {
  plan: string;
  status: string;
  mode?: OttDeliveryMode;
  monthlyQuotaGB?: number;
  streamingEnabled?: boolean;
  downloadsEnabled?: boolean;
  /** null = unlimited streaming views per video */
  maxVideoViews?: number | null;
  suspended?: boolean;
  limits?: Record<string, number> & {
    schoolMonthlyDownloadGB?: number;
    defaultStudentMonthlyDownloadGB?: number;
    quotaResetDayOfMonth?: number;
  };
  delivery?: { webStreaming?: boolean; mobileDownloads?: boolean };
  features?: {
    downloads?: boolean;
    hdStreaming?: boolean;
    analytics?: boolean;
    /** Block screenshots and recording in mobile OTT */
    screenProtection?: boolean;
    /** Independent school casting permission */
    allowCasting?: boolean;
  };
  screenProtectionEnabled?: boolean;
  allowCastingEnabled?: boolean;
  streaming?: { maxQuality?: string };
  contentAccess?: OttContentAccess;
  rules?: OttRestrictionRule[];
  studentDownloadQuotas?: OttStudentDownloadQuota[];
};

export function newRuleId(): string {
  return `rule_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyContentAccess(): OttContentAccess {
  return {
    mode: "blocklist",
    hiddenVideos: [],
    hiddenClasses: [],
    hiddenSubjects: [],
    videos: [],
    classes: [],
    subjects: [],
  };
}

export function ensureRestrictionsShape(raw: OttRestrictionsPayload | null): OttRestrictionsPayload | null {
  if (!raw) return null;
  const mode = raw.mode || "download";
  return {
    ...raw,
    mode,
    streamingEnabled:
      raw.streamingEnabled !== undefined
        ? raw.streamingEnabled !== false
        : mode === "stream" || mode === "hybrid",
    downloadsEnabled:
      raw.downloadsEnabled !== undefined
        ? raw.downloadsEnabled !== false
        : mode === "download" || mode === "hybrid",
    maxVideoViews: raw.maxVideoViews === undefined ? 2 : raw.maxVideoViews,
    delivery: {
      ...raw.delivery,
      webStreaming: mode === "stream" || mode === "hybrid",
      mobileDownloads: mode === "download" || mode === "hybrid",
    },
    studentDownloadQuotas: Array.isArray(raw.studentDownloadQuotas) ? raw.studentDownloadQuotas : [],
    contentAccess: {
      ...emptyContentAccess(),
      ...raw.contentAccess,
      hiddenVideos: [...(raw.contentAccess?.hiddenVideos || [])],
      hiddenClasses: [...(raw.contentAccess?.hiddenClasses || [])],
      hiddenSubjects: [...(raw.contentAccess?.hiddenSubjects || [])],
    },
    rules: Array.isArray(raw.rules) ? raw.rules.map((r) => ({ ...r, enabled: r.enabled !== false })) : [],
  };
}

/** Persist school OTT policy (mode, quotas, hide rules). */
export function normalizeOttRestrictionsForSave(
  raw: OttRestrictionsPayload,
): OttRestrictionsPayload {
  const base = ensureRestrictionsShape(raw) || raw;
  const mode = base.mode || "download";
  const gb = base.limits?.schoolMonthlyDownloadGB ?? base.monthlyQuotaGB ?? 10;
  return {
    ...base,
    mode,
    monthlyQuotaGB: gb,
    limits: {
      ...base.limits,
      schoolMonthlyDownloadGB: gb,
      defaultStudentMonthlyDownloadGB: 0,
    },
    studentDownloadQuotas: [],
    streamingEnabled: mode === "stream" || mode === "hybrid",
    downloadsEnabled: mode === "download" || mode === "hybrid",
    delivery: {
      ...base.delivery,
      webStreaming: mode === "stream" || mode === "hybrid",
      mobileDownloads: mode === "download" || mode === "hybrid",
    },
  };
}

export function isVideoHidden(
  videoId: string,
  contentAccess: OttContentAccess | undefined,
  rules: OttRestrictionRule[] | undefined,
): boolean {
  const id = String(videoId);
  const hidden = new Set<string>(contentAccess?.hiddenVideos?.map(String) || []);
  for (const rule of rules || []) {
    if (!rule.enabled) continue;
    rule.hiddenVideoIds?.forEach((v) => hidden.add(String(v)));
  }
  return hidden.has(id);
}

export function isClassHidden(
  classNumber: string,
  contentAccess: OttContentAccess | undefined,
  rules: OttRestrictionRule[] | undefined,
): boolean {
  const norm = normalizeClassKey(classNumber);
  if (!norm) return false;
  const hidden = new Set((contentAccess?.hiddenClasses || []).map(normalizeClassKey));
  for (const rule of rules || []) {
    if (!rule.enabled) continue;
    rule.hiddenClassNumbers?.forEach((c) => hidden.add(normalizeClassKey(c)));
  }
  return hidden.has(norm);
}

export function normalizeClassKey(c: string): string {
  if (c == null) return "";
  const s = String(c).trim().replace(/^class\s+/i, "");
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  return s;
}

export function toggleInList(list: string[], id: string, on: boolean): string[] {
  const set = new Set(list.map(String));
  if (on) set.add(String(id));
  else set.delete(String(id));
  return Array.from(set);
}

export type VideoForAccess = {
  _id: string;
  title: string;
  classNumber?: string;
  subject?: { _id?: string; name?: string };
};

export function groupVideosByClass(videos: VideoForAccess[]): { classKey: string; label: string; videos: VideoForAccess[] }[] {
  const map = new Map<string, VideoForAccess[]>();
  for (const v of videos) {
    const key = normalizeClassKey(String(v.classNumber || "other"));
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(v);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => {
      const na = Number(a);
      const nb = Number(b);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      return a.localeCompare(b);
    })
    .map(([classKey, vids]) => ({
      classKey,
      label: classKey === "other" ? "Other" : `Class ${classKey}`,
      videos: vids,
    }));
}
