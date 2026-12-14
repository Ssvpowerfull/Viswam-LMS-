import { loadFailed } from "@/lib/http-error";
import { apiFetch } from "@/lib/api-config";

export type PathTopicFolder = {
  _id: string;
  productCode: string;
  name: string;
  parentFolderId?: string | null;
  sortOrder?: number;
  isActive?: boolean;
};

export async function fetchPathTopicFolders(
  productCode?: string,
  options?: { includeInactive?: boolean },
): Promise<PathTopicFolder[]> {
  const params = new URLSearchParams();
  if (productCode) params.set("productCode", productCode);
  if (options?.includeInactive) params.set("includeInactive", "1");
  const q = params.toString() ? `?${params.toString()}` : "";
  const res = await apiFetch(`/api/super-admin/path-topic-folders${q}`);
  // a failed read must not look like an empty hierarchy (HUI-071)
  if (!res.ok) throw loadFailed(res, "folders");
  const json = await res.json().catch(() => ({}));
  return Array.isArray(json?.data) ? (json.data as PathTopicFolder[]) : [];
}

export async function createPathTopicFolder(payload: {
  productCode: string;
  name: string;
  parentFolderId?: string | null;
}): Promise<{ ok: boolean; data?: PathTopicFolder; message?: string }> {
  try {
    const res = await apiFetch("/api/super-admin/path-topic-folders", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail =
        json?.message ||
        (res.status === 404
          ? "Paths folders API is not available on this server — restart or update the backend."
          : `Request failed (${res.status})`);
      return { ok: false, message: detail };
    }
    return {
      ok: true,
      data: json?.data as PathTopicFolder | undefined,
      message: json?.message,
    };
  } catch {
    return { ok: false, message: "Could not reach API server. Check backend is running." };
  }
}

export async function updatePathTopicFolder(
  id: string,
  payload: { name?: string; sortOrder?: number },
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await apiFetch(`/api/super-admin/path-topic-folders/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, message: json?.message };
  } catch {
    return { ok: false, message: "Could not update folder" };
  }
}

export async function reactivatePathTopicFolder(
  id: string,
): Promise<{ ok: boolean; data?: PathTopicFolder; message?: string }> {
  try {
    const res = await apiFetch(
      `/api/super-admin/path-topic-folders/${encodeURIComponent(id)}/reactivate`,
      { method: "POST" },
    );
    const json = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      data: json?.data as PathTopicFolder | undefined,
      message: json?.message,
    };
  } catch {
    return { ok: false, message: "Could not restore folder" };
  }
}

export async function deletePathTopicFolder(id: string): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await apiFetch(`/api/super-admin/path-topic-folders/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, message: json?.message };
  } catch {
    return { ok: false, message: "Could not delete folder" };
  }
}

export async function reorderPathTopicFolders(
  productCode: string,
  parentFolderId: string | null,
  orderedIds: string[],
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await apiFetch("/api/super-admin/path-topic-folders/reorder", {
      method: "PUT",
      body: JSON.stringify({ productCode, parentFolderId, orderedIds }),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, message: json?.message };
  } catch {
    return { ok: false, message: "Could not reorder folders" };
  }
}
