import { apiFetch } from "@/lib/api-config";

export type PathTopicFolder = {
  _id: string;
  productCode: string;
  name: string;
  parentFolderId?: string | null;
  sortOrder?: number;
};

export async function fetchPathTopicFolders(productCode?: string): Promise<PathTopicFolder[]> {
  try {
    const q = productCode ? `?productCode=${encodeURIComponent(productCode)}` : "";
    const res = await apiFetch(`/api/super-admin/path-topic-folders${q}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return [];
    return Array.isArray(json?.data) ? (json.data as PathTopicFolder[]) : [];
  } catch {
    return [];
  }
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
  orderedIds: string[],
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await apiFetch("/api/super-admin/path-topic-folders/reorder", {
      method: "PUT",
      body: JSON.stringify({ orderedIds }),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, message: json?.message };
  } catch {
    return { ok: false, message: "Could not reorder folders" };
  }
}
