export type OttProvisionPayload = {
  status?: string;
  downloadUrl?: string;
  streamVideoId?: string;
  warnings?: string[];
};

export type OttProvisionCreateOutcome =
  | { kind: "ready"; title: string; description: string }
  | { kind: "processing"; title: string; description: string }
  | { kind: "pending"; title: string; description: string };

export type OttUploadBannerMeta = {
  videoTitle: string;
  classNumber: string;
  productName: string;
  subject: string;
  sizeLabel?: string;
  scheduled?: boolean;
};

export type OttUploadBanner = {
  headline: string;
  body: string;
  tone: "ready" | "processing" | "pending";
  showSyncHint: boolean;
};

/** Single source of truth for post-upload banner copy (web + desktop OTT studio). */
export function ottUploadBannerFromOutcome(
  outcome: OttProvisionCreateOutcome,
  meta: OttUploadBannerMeta,
): OttUploadBanner {
  const title = meta.videoTitle.trim() || "Video";
  if (meta.scheduled) {
    return {
      headline: "Video added to OTT catalog",
      body: `${title} was saved with a publish schedule — students will see it only in the scheduled window.`,
      tone: "processing",
      showSyncHint: false,
    };
  }

  switch (outcome.kind) {
    case "ready":
      return {
        headline: outcome.title,
        body: meta.classNumber
          ? `${title} is live for students in Class ${meta.classNumber}.`
          : outcome.description,
        tone: "ready",
        showSyncHint: false,
      };
    case "processing":
      return {
        headline: "Video saved to OTT catalog",
        body: `${title} is in the catalog. Cloud streaming setup continues in the background — open Catalog and refresh in about a minute, or tap Sync.`,
        tone: "processing",
        showSyncHint: true,
      };
    case "pending":
      return {
        headline: "Video saved — finish publishing",
        body: outcome.description,
        tone: "pending",
        showSyncHint: true,
      };
  }
}

/** Interpret POST channel-content provision block (async cloud publish). */
export function interpretOttProvisionOnCreate(
  provision: OttProvisionPayload | null | undefined,
  videoTitle: string,
): OttProvisionCreateOutcome {
  const title = videoTitle.trim() || "Video";

  if (provision?.status === "processing") {
    return {
      kind: "processing",
      title: "Video saved to OTT catalog",
      description: `${title} is in the catalog. Cloud streaming setup continues in the background — open Catalog and refresh in about a minute, or tap Sync.`,
    };
  }

  const streamOk = Boolean(provision?.streamVideoId);
  const downloadOk = Boolean(provision?.downloadUrl);
  if (streamOk || downloadOk) {
    return {
      kind: "ready",
      title: "Video added to OTT catalog",
      description: `${title} is ready for ${streamOk && downloadOk ? "download and streaming" : streamOk ? "streaming" : "download"}.`,
    };
  }

  const warnings = (provision?.warnings || []).filter(Boolean);
  if (warnings.length) {
    return {
      kind: "pending",
      title: "Video saved — finish publishing",
      description: `${title} was saved. Open Catalog and tap Sync — ${warnings[0]}`,
    };
  }

  return {
    kind: "ready",
    title: "Video added to OTT catalog",
    description: `${title} was saved to the catalog.`,
  };
}

export function ottDeliverySubtitle(row: {
  downloadUrl?: string;
  streamVideoId?: string;
}): string {
  const dl = Boolean(row.downloadUrl);
  const st = Boolean(row.streamVideoId);
  if (dl && st) return "Ready · download + stream";
  if (st) return "Stream ready · download pending";
  if (dl) return "Download ready · stream pending";
  return "Publishing to cloud… tap Sync if this stays";
}

export function interpretOttProvisionSync(
  provision: OttProvisionPayload | null | undefined,
): { ok: boolean; title: string; description: string } {
  const streamOk = Boolean(provision?.streamVideoId);
  const downloadOk = Boolean(provision?.downloadUrl);
  const warnings = (provision?.warnings || []).filter(Boolean).join(" · ");

  if (streamOk && downloadOk) {
    return {
      ok: true,
      title: "Video published",
      description: "Ready for download and streaming.",
    };
  }
  if (streamOk || downloadOk) {
    return {
      ok: true,
      title: streamOk ? "Streaming enabled" : "Download enabled",
      description: warnings || "Partial publish — check server cloud settings.",
    };
  }
  return {
    ok: false,
    title: "Publish incomplete",
    description: warnings || "Check Bunny Stream and DigitalOcean Spaces in server .env.",
  };
}
