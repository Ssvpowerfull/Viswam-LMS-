/** OTT school restrictions - hide lists + named rules (mirrors web client). */

export type OttContentAccess = {
  mode?: 'all' | 'allowlist' | 'blocklist';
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

export type OttDeliveryMode = 'download' | 'stream' | 'hybrid';

export type OttRestrictionsPayload = {
  plan: string;
  status: string;
  mode?: OttDeliveryMode;
  monthlyQuotaGB?: number;
  streamingEnabled?: boolean;
  downloadsEnabled?: boolean;
  maxVideoViews?: number | null;
  features?: {
    downloads?: boolean;
    hdStreaming?: boolean;
    analytics?: boolean;
    screenProtection?: boolean;
    allowCasting?: boolean;
  };
  screenProtectionEnabled?: boolean;
  allowCastingEnabled?: boolean;
  delivery?: { webStreaming?: boolean; mobileDownloads?: boolean };
  limits?: {
    schoolMonthlyDownloadGB?: number;
    defaultStudentMonthlyDownloadGB?: number;
  };
  contentAccess?: OttContentAccess;
  rules?: OttRestrictionRule[];
};

export function newRuleId(): string {
  return `rule_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyContentAccess(): OttContentAccess {
  return {
    mode: 'blocklist',
    hiddenVideos: [],
    hiddenClasses: [],
    hiddenSubjects: [],
  };
}

export function ensureRestrictionsShape(
  raw: OttRestrictionsPayload | null,
): OttRestrictionsPayload | null {
  if (!raw) return null;
  const mode = raw.mode || 'download';
  return {
    ...raw,
    mode,
    streamingEnabled:
      raw.streamingEnabled !== undefined
        ? raw.streamingEnabled !== false
        : mode === 'stream' || mode === 'hybrid',
    downloadsEnabled:
      raw.downloadsEnabled !== undefined
        ? raw.downloadsEnabled !== false
        : mode === 'download' || mode === 'hybrid',
    maxVideoViews: raw.maxVideoViews === undefined ? 2 : raw.maxVideoViews,
    delivery: {
      ...raw.delivery,
      webStreaming: mode === 'stream' || mode === 'hybrid',
      mobileDownloads: mode === 'download' || mode === 'hybrid',
    },
    contentAccess: { ...emptyContentAccess(), ...raw.contentAccess },
    rules: Array.isArray(raw.rules) ? raw.rules : [],
    limits: { ...raw.limits, defaultStudentMonthlyDownloadGB: 0 },
  };
}

export function normalizeOttRestrictionsForSave(
  raw: OttRestrictionsPayload,
): OttRestrictionsPayload {
  const base = ensureRestrictionsShape(raw) || raw;
  const mode = base.mode || 'download';
  const gb = base.limits?.schoolMonthlyDownloadGB ?? base.monthlyQuotaGB ?? 10;
  return {
    ...base,
    mode,
    monthlyQuotaGB: gb,
    limits: { ...base.limits, schoolMonthlyDownloadGB: gb },
    streamingEnabled: mode === 'stream' || mode === 'hybrid',
    downloadsEnabled: mode === 'download' || mode === 'hybrid',
    delivery: {
      ...base.delivery,
      webStreaming: mode === 'stream' || mode === 'hybrid',
      mobileDownloads: mode === 'download' || mode === 'hybrid',
    },
  };
}

export function normalizeClassKey(c: string): string {
  const s = String(c || '')
    .trim()
    .replace(/^class\s+/i, '');
  return /^\d+$/.test(s) ? String(parseInt(s, 10)) : s.toLowerCase();
}

export function isVideoHidden(
  videoId: string,
  contentAccess: OttContentAccess | undefined,
  rules: OttRestrictionRule[] | undefined,
): boolean {
  const hidden = new Set<string>(contentAccess?.hiddenVideos?.map(String) || []);
  for (const rule of rules || []) {
    if (!rule.enabled) continue;
    rule.hiddenVideoIds?.forEach((v) => hidden.add(String(v)));
  }
  return hidden.has(String(videoId));
}

export function isClassHidden(
  classNumber: string,
  contentAccess: OttContentAccess | undefined,
  rules: OttRestrictionRule[] | undefined,
): boolean {
  const norm = normalizeClassKey(classNumber);
  const hidden = new Set((contentAccess?.hiddenClasses || []).map(normalizeClassKey));
  for (const rule of rules || []) {
    if (!rule.enabled) continue;
    rule.hiddenClassNumbers?.forEach((c) => hidden.add(normalizeClassKey(c)));
  }
  return hidden.has(norm);
}

export function toggleInList(list: string[], id: string, on: boolean): string[] {
  const set = new Set(list.map(String));
  if (on) set.add(String(id));
  else set.delete(String(id));
  return [...set];
}

export type VideoForAccess = { _id: string; title: string; classNumber?: string };

export function groupVideosByClass(
  videos: VideoForAccess[],
): { classKey: string; label: string; videos: VideoForAccess[] }[] {
  const map = new Map<string, VideoForAccess[]>();
  for (const v of videos) {
    const key = normalizeClassKey(String(v.classNumber || 'other'));
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(v);
  }
  return [...map.entries()].map(([classKey, vids]) => ({
    classKey,
    label: classKey === 'other' ? 'Other' : `Class ${classKey}`,
    videos: vids,
  }));
}
