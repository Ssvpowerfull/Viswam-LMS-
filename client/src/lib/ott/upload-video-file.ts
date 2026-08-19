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
