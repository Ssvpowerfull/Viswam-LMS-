import { apiFetch } from '@/src/lib/api';

export async function changeOwnPassword(
  oldPassword: string,
  newPassword: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await apiFetch('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ oldPassword, newPassword }),
  });
  return { ok: res.ok, message: res.message };
}
