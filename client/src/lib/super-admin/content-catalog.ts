import { apiFetch } from "@/lib/api-config";

export type CatalogChannel = "ott" | "learning_path" | "curriculum";

export type CatalogRow = {
  _id: string;
  id?: string;
  title?: string;
  chapter?: string;
  classNumber?: string | number;
  productCode?: string;
  subjectName?: string;
  subject?: string | { _id?: string; name?: string; classNumber?: string; productCode?: string };
  contentChannel?: string;
  catalogOrder?: number;
  createdAt?: string;
  topic?: string;
  pathTopicFolderId?: string;
  maxStreamQuality?: string;
  size?: number;
  fileUrl?: string;
  downloadUrl?: string;
  streamVideoId?: string;
  fileUrls?: string[];
  fileSizeBytes?: number;
  type?: string;
};

/** Prefer uploaded file path for inline preview (parity with mobile OTT Studio). */
export function getOttCatalogMediaSource(item: {
  fileUrl?: string;
  downloadUrl?: string;
  fileUrls?: string[];
}): string {
  const fromArray =
    Array.isArray(item.fileUrls) && item.fileUrls.length
      ? String(item.fileUrls[0] || "").trim()
      : "";
  return (item.fileUrl || fromArray || item.downloadUrl || "").trim();
}

export function hasOttCatalogPlayableSource(item: {
  fileUrl?: string;
  downloadUrl?: string;
  fileUrls?: string[];
  streamVideoId?: string;
}): boolean {
  return Boolean(getOttCatalogMediaSource(item) || String(item.streamVideoId || "").trim());
}

export type OttCatalogPreviewPayload =
  | {
      mode: "stream";
      title: string;
      contentId: string;
      playbackUrl: string;
      hlsUrl?: string | null;
      mp4Url?: string | null;
      mp4Urls?: string[] | null;
      nativePlaybackUrl?: string | null;
      streamVideoId?: string;
    }
  | {
      mode: "file";
      title: string;
      contentId: string;
      fileUrl: string;
      downloadUrl: string;
      playbackSource: string;
    };

export async function fetchOttCatalogPreview(contentId: string): Promise<{
  ok: boolean;
  data?: OttCatalogPreviewPayload;
  message?: string;
  code?: string;
}> {
  try {
    const res = await apiFetch(
      `/api/super-admin/ott/content/${encodeURIComponent(contentId)}/preview`,
    );
    const json = await res.json().catch(() => ({}));
    const data = json?.data as OttCatalogPreviewPayload | undefined;
    return {
      ok: res.ok && !!data,
      data,
      message: json?.message || (res.ok ? undefined : "Preview unavailable"),
      code: json?.code,
    };
  } catch {
    return { ok: false, message: "Preview request failed" };
  }
}

export async function fetchChannelContent(
  channel: CatalogChannel,
): Promise<{ rows: CatalogRow[]; error?: string }> {
  try {
    const res = await apiFetch(`/api/super-admin/curriculum/channel-content?channel=${channel}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const message =
        String(json?.message || "").trim() ||
        `Could not load ${channel} catalog (${res.status})`;
      console.warn("[fetchChannelContent]", channel, message);
      return { rows: [], error: message };
    }
    const rows = (json?.data as CatalogRow[]) || [];
    return {
      rows: rows.map((r) => ({ ...r, _id: String(r._id || r.id || "") })),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error";
    console.warn("[fetchChannelContent]", channel, message);
    return { rows: [], error: message };
  }
}

export async function createChannelContent(
  payload: {
    contentChannel: CatalogChannel;
    productCode: string;
    subjectId?: string;
    classNumber?: string;
    pathTopicFolderId?: string;
    chapter?: string;
    title: string;
    fileUrl: string;
    size?: number;
    maxStreamQuality?: string;
    catalogOrder?: number;
    publishSchedule?: import("@/lib/ott-publish-schedule").OttPublishSchedule;
  },
): Promise<{
  ok: boolean;
  message?: string;
  data?: CatalogRow;
  provision?: import("@/lib/ott-provision").OttProvisionPayload;
}> {
  try {
    const res = await apiFetch("/api/super-admin/curriculum/channel-content", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      message: json?.message,
      data: json?.data as CatalogRow | undefined,
      provision: json?.provision as import("@/lib/ott-provision").OttProvisionPayload | undefined,
    };
  } catch {
    return { ok: false, message: "Create failed" };
  }
}

export async function updateChannelContentTitle(
  id: string,
  title: string,
  chapter?: string,
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await apiFetch(`/api/super-admin/curriculum/channel-content/${id}`, {
      method: "PUT",
      body: JSON.stringify({ title, chapter: chapter ?? "" }),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, message: json?.message };
  } catch {
    return { ok: false, message: "Update failed" };
  }
}

export async function updateChannelContent(
  id: string,
  payload: {
    title?: string;
    chapter?: string;
    subjectId?: string;
    classNumber?: string;
    productCode?: string;
    pathTopicFolderId?: string;
    catalogOrder?: number;
    publishSchedule?: import("@/lib/ott-publish-schedule").OttPublishSchedule;
  },
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await apiFetch(`/api/super-admin/curriculum/channel-content/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, message: json?.message };
  } catch {
    return { ok: false, message: "Update failed" };
  }
}

export async function reorderChannelContent(
  orderedIds: string[],
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await apiFetch("/api/super-admin/curriculum/channel-content/reorder", {
      method: "PUT",
      body: JSON.stringify({ orderedIds }),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, message: json?.message };
  } catch {
    return { ok: false, message: "Reorder failed" };
  }
}

export async function assignContentToTopic(
  contentId: string,
  payload: {
    productCode: string;
    pathTopicFolderId: string;
    catalogOrder?: number;
  },
): Promise<{ ok: boolean; message?: string }> {
  return updateChannelContent(contentId, payload);
}

export async function unassignContentFromTopicFolder(
  contentId: string,
): Promise<{ ok: boolean; message?: string }> {
  return updateChannelContent(contentId, { pathTopicFolderId: "" });
}

export async function provisionOttCatalogVideo(
  contentId: string,
): Promise<{
  ok: boolean;
  message?: string;
  provision?: import("@/lib/ott-provision").OttProvisionPayload;
}> {
  const id = String(contentId || "").trim();
  if (!id) return { ok: false, message: "Invalid video" };
  try {
    const res = await apiFetch(`/api/super-admin/ott/content/${encodeURIComponent(id)}/provision`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    const json = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      message: json?.message,
      provision: json?.provision as import("@/lib/ott-provision").OttProvisionPayload | undefined,
    };
  } catch {
    return { ok: false, message: "Sync failed" };
  }
}

export async function deleteChannelContent(
  id: string,
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await apiFetch(`/api/super-admin/curriculum/channel-content/${id}`, {
      method: "DELETE",
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, message: json?.message };
  } catch {
    return { ok: false, message: "Delete failed" };
  }
}
