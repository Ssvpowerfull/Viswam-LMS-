import { API_BASE_URL, resolveLargeUploadApiBaseUrl } from "@/lib/api-config";
import { MAX_OTT_VIDEO_UPLOAD_BYTES, MAX_OTT_VIDEO_UPLOAD_GB } from "@/lib/ott/upload-limits";

export type OttVideoUploadResult =
  | { ok: true; fileUrl: string; fileSizeBytes: number }
  | { ok: false; message: string };

/** Block upload before sending when the browser cannot reach the API for large files. */
export function getOttVideoUploadPreflightError(fileSize: number): string | null {
  if (fileSize > MAX_OTT_VIDEO_UPLOAD_BYTES) {
    return `File is too large (${MAX_OTT_VIDEO_UPLOAD_GB} GB max).`;
  }
  if (typeof window === "undefined") return null;

  const uploadBase = resolveLargeUploadApiBaseUrl();
  if (window.location.protocol === "https:" && uploadBase.startsWith("http://")) {
    return (
      "Upload blocked: this HTTPS page cannot send files to an HTTP API. " +
      "Use the mobile app, or set VITE_UPLOAD_API_URL to an HTTPS API URL."
    );
  }
  return null;
}

function uploadProxyHint(uploadBase: string): string {
  if (uploadBase && uploadBase !== API_BASE_URL) return "";
  return " Large videos must upload directly to the API server (not through the web proxy).";
}

const PROXY_SAFE_CHUNK_BYTES = 3 * 1024 * 1024;

async function uploadOttVideoInChunks(
  file: File,
  token: string | null,
  onProgress?: (pct: number) => void,
): Promise<OttVideoUploadResult> {
  const uploadId = `${Date.now()}-${crypto.randomUUID().replace(/-/g, "")}`;
  const totalChunks = Math.ceil(file.size / PROXY_SAFE_CHUNK_BYTES);
  const headers: Record<string, string> = { "Content-Type": "application/octet-stream" };
  if (token) headers.Authorization = `Bearer ${token}`;

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    const start = chunkIndex * PROXY_SAFE_CHUNK_BYTES;
    const chunk = file.slice(start, Math.min(start + PROXY_SAFE_CHUNK_BYTES, file.size));
    const endpoint =
      `/api/super-admin/content/upload-chunk?uploadId=${encodeURIComponent(uploadId)}` +
      `&chunkIndex=${chunkIndex}&totalChunks=${totalChunks}`;
    const response = await fetch(endpoint, { method: "POST", headers, body: chunk });
    const body = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) {
      return { ok: false, message: String(body.message || `Upload failed (HTTP ${response.status})`) };
    }
    onProgress?.(Math.round(((chunkIndex + 1) / totalChunks) * 95));
  }

  const completeHeaders: Record<string, string> = { "Content-Type": "application/json" };
  if (token) completeHeaders.Authorization = `Bearer ${token}`;
  const completed = await fetch("/api/super-admin/content/complete-chunk-upload", {
    method: "POST",
    headers: completeHeaders,
    body: JSON.stringify({
      uploadId,
      totalChunks,
      originalName: file.name,
      mimeType: file.type || "video/mp4",
      fileSize: file.size,
    }),
  });
  const json = await completed.json().catch(() => ({})) as Record<string, unknown>;
  if (!completed.ok) {
    return { ok: false, message: String(json.message || `Upload failed (HTTP ${completed.status})`) };
  }
  const data = json.data as { fileUrl?: string } | undefined;
  const fileUrl = String(json.fileUrl || data?.fileUrl || "").trim();
  if (!fileUrl) return { ok: false, message: "Upload completed but no file URL was returned." };
  onProgress?.(100);
  return { ok: true, fileUrl, fileSizeBytes: Number(json.size) || file.size };
}

export function uploadOttVideoFile(
  file: File,
  opts?: {
    onProgress?: (pct: number) => void;
    authToken?: string;
  },
): Promise<OttVideoUploadResult> {
  const preflight = getOttVideoUploadPreflightError(file.size);
  if (preflight) {
    return Promise.resolve({ ok: false, message: preflight });
  }

  const uploadBase = resolveLargeUploadApiBaseUrl();
  const url = `${uploadBase}/api/super-admin/content/upload-file?contentType=Video`;
  const token = opts?.authToken ?? (typeof localStorage !== "undefined" ? localStorage.getItem("authToken") : null);

  // Production web uses same-origin Vercel rewrites. Keep every request below
  // the proxy body limit; direct API and desktop uploads stay single-request.
  const isDesktopApp =
    typeof window !== "undefined" && window.viswamDesktop?.isDesktopApp === true;
  if ((!uploadBase || isDesktopApp) && file.size > PROXY_SAFE_CHUNK_BYTES) {
    return uploadOttVideoInChunks(file, token, opts?.onProgress).catch((error) => ({
      ok: false,
      message: error instanceof Error ? error.message : "Network error during upload.",
    }));
  }

  const fd = new FormData();
  fd.append("file", file);
  fd.append("contentType", "Video");

  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.timeout = 60 * 60 * 1000;
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        opts?.onProgress?.(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      let json: Record<string, unknown> = {};
      try {
        json = JSON.parse(xhr.responseText || "{}") as Record<string, unknown>;
      } catch {
        json = {};
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        const msg = String(json.message || `Upload failed (HTTP ${xhr.status})`);
        resolve({ ok: false, message: msg + uploadProxyHint(uploadBase) });
        return;
      }

      const fileUrl = String(json.fileUrl || (json.data as { fileUrl?: string } | undefined)?.fileUrl || "").trim();
      if (!fileUrl) {
        resolve({
          ok: false,
          message: String(json.message || "Upload failed — server did not return a file URL") + uploadProxyHint(uploadBase),
        });
        return;
      }

      const fileSizeBytes = Number(json.size) || file.size || 0;
      opts?.onProgress?.(100);
      resolve({ ok: true, fileUrl, fileSizeBytes });
    };

    xhr.onerror = () => {
      resolve({
        ok: false,
        message: "Network error during upload." + uploadProxyHint(uploadBase),
      });
    };

    xhr.ontimeout = () => {
      resolve({
        ok: false,
        message: "Upload timed out — try again on a stable Wi‑Fi connection.",
      });
    };

    xhr.send(fd);
  });
}
