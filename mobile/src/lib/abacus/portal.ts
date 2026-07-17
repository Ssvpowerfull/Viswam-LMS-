import { abacusFetch, abacusFetchData } from './fetch';
import type {
  AbacusPortalCatalog,
  AbacusPortalProfile,
  AbacusPracticeResult,
  AbacusQuestionSet,
} from './types';

const PORTAL_PROFILE_TTL_MS = 90_000;
let portalProfileMem: { at: number; data: AbacusPortalProfile } | null = null;
let portalProfileInflight: Promise<AbacusPortalProfile> | null = null;

export function getCachedAbacusPortalProfile(): AbacusPortalProfile | undefined {
  if (!portalProfileMem) return undefined;
  if (Date.now() - portalProfileMem.at > PORTAL_PROFILE_TTL_MS) return undefined;
  return portalProfileMem.data;
}

export function invalidateAbacusPortalProfileCache(): void {
  portalProfileMem = null;
  portalProfileInflight = null;
}

export async function fetchAbacusPortalMe(opts?: {
  refresh?: boolean;
}): Promise<AbacusPortalProfile> {
  if (!opts?.refresh) {
    const cached = getCachedAbacusPortalProfile();
    if (cached) return cached;
    if (portalProfileInflight) return portalProfileInflight;
  }

  const run = async () => {
    const data = await abacusFetchData<AbacusPortalProfile>('/portal/me');
    portalProfileMem = { at: Date.now(), data };
    return data;
  };

  if (opts?.refresh) return run();

  const promise = run().finally(() => {
    portalProfileInflight = null;
  });
  portalProfileInflight = promise;
  return promise;
}

export async function fetchAbacusPortalCatalog(): Promise<AbacusPortalCatalog> {
  return abacusFetchData<AbacusPortalCatalog>('/portal/catalog');
}

export async function fetchAbacusPracticeResults(): Promise<AbacusPracticeResult[]> {
  const rows = await abacusFetchData<AbacusPracticeResult[]>('/portal/results');
  return rows || [];
}

export async function generateAbacusQuestionSet(body: {
  category: string;
  level: string;
  mode?: string;
  count?: number;
}): Promise<AbacusQuestionSet> {
  return abacusFetchData<AbacusQuestionSet>('/portal/questions/generate', {
    method: 'POST',
    body: JSON.stringify(body),
  });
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
  return abacusFetchData<{ id: string }>('/portal/results', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function changeAbacusPassword(oldPassword: string, newPassword: string) {
  const res = await abacusFetch('/portal/change-password', {
    method: 'POST',
    body: JSON.stringify({ oldPassword, newPassword }),
  });
  return { ok: res.ok, message: res.message };
}
