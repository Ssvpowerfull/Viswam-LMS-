import { saFetch } from './fetch';

export type SuperAdminOperator = {
  id: string;
  username: string;
  fullName: string;
  isActive: boolean;
  isSuperAdminOwner: boolean;
  superAdminModules: string[] | null;
  createdBySuperAdminUsername?: string | null;
  lastLogin?: string | null;
};

export async function fetchSuperAdminOperators(): Promise<{
  operators: SuperAdminOperator[];
  moduleIds: string[];
}> {
  const res = await saFetch<{ operators?: SuperAdminOperator[]; moduleIds?: string[] }>(
    '/api/super-admin/operators',
  );
  const body = res.data;
  return {
    operators: Array.isArray(body?.operators) ? body.operators : [],
    moduleIds: Array.isArray(body?.moduleIds) ? body.moduleIds : [],
  };
}

export async function createSuperAdminOperator(payload: {
  username: string;
  fullName?: string;
  password: string;
  superAdminModules: string[];
}): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch('/api/super-admin/operators', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function updateSuperAdminOperator(
  id: string,
  payload: { fullName?: string; isActive?: boolean; superAdminModules?: string[] },
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/operators/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function resetSuperAdminOperatorPassword(
  id: string,
  password: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(
    `/api/super-admin/operators/${encodeURIComponent(id)}/reset-password`,
    {
      method: 'POST',
      body: JSON.stringify({ password }),
    },
  );
  return { ok: res.ok, message: res.message };
}
