import { loadFailed } from '@/src/lib/http-error';
import { saFetch } from './fetch';

export type OttQuotaResetRequest = {
  _id: string;
  schoolId: string;
  schoolName: string;
  monthKey: string;
  status: 'pending' | 'approved' | 'rejected';
  message?: string;
  requestedByRole: 'admin' | 'teacher';
  requestedByName?: string;
  requestedByEmail?: string;
  reviewedAt?: string | null;
  reviewNote?: string;
  createdAt?: string;
};

export async function fetchSuperAdminQuotaResetRequests(
  status: 'pending' | 'approved' | 'rejected' | 'all' = 'pending',
): Promise<OttQuotaResetRequest[]> {
  const res = await saFetch<OttQuotaResetRequest[]>(
    `/api/super-admin/ott/quota-reset-requests?status=${encodeURIComponent(status)}`,
  );
  // a failed read must not read as "No pending requests" (HUI-097)
  if (!res.ok) throw loadFailed(res, 'quota requests');
  return Array.isArray(res.data) ? res.data : [];
}

export async function approveSuperAdminQuotaResetRequest(
  requestId: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/ott/quota-reset-requests/${requestId}/approve`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return { ok: res.ok, message: res.message };
}

export async function rejectSuperAdminQuotaResetRequest(
  requestId: string,
  reviewNote?: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/ott/quota-reset-requests/${requestId}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reviewNote: reviewNote || '' }),
  });
  return { ok: res.ok, message: res.message };
}
