import { API_BASE_URL } from "@/lib/api-config";
import { getAuthToken } from "@/lib/auth-utils";

export type SuperAdminOperator = {
  id: string;
  username: string;
  fullName: string;
  isActive: boolean;
  isSuperAdminOwner: boolean;
  superAdminModules: string[] | null;
  createdBySuperAdminUsername?: string | null;
};

function authHeaders(): HeadersInit {
  const token = getAuthToken();
  return {
    Authorization: `Bearer ${token || ""}`,
    "Content-Type": "application/json",
  };
}

export async function updateSuperAdminOperator(
  id: string,
  payload: { fullName?: string; isActive?: boolean; superAdminModules?: string[] },
): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch(`${API_BASE_URL}/api/super-admin/operators/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, message: json.message };
}

export async function deleteSuperAdminOperator(
  id: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch(`${API_BASE_URL}/api/super-admin/operators/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, message: json.message };
}
