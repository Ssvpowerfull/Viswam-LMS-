import { abacusFetch, abacusFetchData } from './fetch';
import type {
  AbacusPortalCatalog,
  AbacusPortalProfile,
  AbacusPracticeResult,
  AbacusQuestionSet,
} from './types';

export async function fetchAbacusPortalMe(): Promise<AbacusPortalProfile> {
  return abacusFetchData<AbacusPortalProfile>('/portal/me');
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
