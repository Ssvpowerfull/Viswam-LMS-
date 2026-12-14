import { useCallback, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import type { EduOTTVideoCardItem } from "@/components/eduott/EduOTTVideoCard";
import { isYoutubeContent } from "@/lib/learning-path-content";
import { resolveMediaUrl } from "@/lib/media-url";
import { releaseRadixDialogLock } from "@/lib/radix-dialog-lock";
import {
  fetchOttCatalogPreview,
  getOttCatalogMediaSource,
  hasOttCatalogPlayableSource,
  type CatalogRow,
} from "@/lib/super-admin/content-catalog";
import {
  pickOttCatalogStreamPlaybackUrl,
  resolveOttCatalogFilePlaybackUrl,
} from "@/lib/ott-catalog-playback";

export type OttCatalogPreviewRow = Pick<
  CatalogRow,
  "_id" | "title" | "fileUrl" | "downloadUrl" | "streamVideoId" | "fileUrls"
>;

export type OttStreamPreviewState = {
  title: string;
  playbackUrl: string;
};

function pickStreamPlaybackUrl(data: {
  playbackUrl: string;
  hlsUrl?: string | null;
  mp4Url?: string | null;
  nativePlaybackUrl?: string | null;
}): string {
  return pickOttCatalogStreamPlaybackUrl(data);
}

function rowToPlayerItem(row: OttCatalogPreviewRow, source: string): EduOTTVideoCardItem {
  const title = row.title || "Video";
  // Keep same-origin /api proxy paths as-is — resolveMediaUrl must not rewrite them to the VPS.
  const playback = resolveMediaUrl(source) || source;
  return {
    _id: row._id,
    id: row._id,
    title,
    fileUrl: playback,
    videoUrl: playback,
  };
}

/** Super-admin OTT catalog preview — resolves Bunny stream + file URLs via preview API. */
export function useOttCatalogPreview() {
  const { toast } = useToast();
  const [previewVideo, setPreviewVideo] = useState<EduOTTVideoCardItem | null>(null);
  const [streamPlayer, setStreamPlayer] = useState<OttStreamPreviewState | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const closePreview = useCallback(() => {
    setPreviewVideo(null);
    setStreamPlayer(null);
    setPreviewLoading(false);
    releaseRadixDialogLock();
  }, []);

  const openPreview = useCallback(
    async (row: OttCatalogPreviewRow) => {
      if (!hasOttCatalogPlayableSource(row)) {
        toast({
          title: "No preview",
          description: "This video has no playable file or stream yet. Try Sync after upload.",
          variant: "destructive",
        });
        return;
      }

      const title = row.title || "Video";

      setPreviewLoading(true);
      setPreviewVideo(null);
      setStreamPlayer(null);
      releaseRadixDialogLock();

      try {
        const api = await fetchOttCatalogPreview(row._id);
        if (api.code === "STREAM_NOT_READY") {
          toast({ title: "Video not ready yet", description: api.message, variant: "destructive" });
          return;
        }
        if (api.ok && api.data?.mode === "stream" && api.data.playbackUrl) {
          setStreamPlayer({
            title,
            playbackUrl: pickStreamPlaybackUrl(api.data),
          });
          return;
        }
        if (api.ok && api.data?.mode === "file" && api.data.playbackSource) {
          setPreviewVideo(
            rowToPlayerItem(
              row,
              resolveOttCatalogFilePlaybackUrl(api.data.playbackSource, title),
            ),
          );
          return;
        }

        const localSource = getOttCatalogMediaSource(row);
        if (!localSource) {
          toast({
            title: "Preview unavailable",
            description:
              api.message ||
              "No video file is linked to this catalog item. Re-sync or re-upload if needed.",
            variant: "destructive",
          });
          return;
        }

        if (isYoutubeContent({ fileUrl: localSource })) {
          toast({
            title: "Cannot preview",
            description: "OTT catalog uses uploaded files — YouTube links cannot be previewed here.",
            variant: "destructive",
          });
          return;
        }

        setPreviewVideo(rowToPlayerItem(row, resolveOttCatalogFilePlaybackUrl(localSource, title)));
      } catch (err) {
        toast({
          title: "Preview failed",
          description: err instanceof Error ? err.message : "Try again in a moment.",
          variant: "destructive",
        });
      } finally {
        setPreviewLoading(false);
        releaseRadixDialogLock();
      }
    },
    [toast],
  );

  const previewShellOpen = previewLoading || Boolean(previewVideo) || Boolean(streamPlayer);

  return {
    previewVideo,
    streamPlayer,
    previewLoading,
    previewShellOpen,
    openPreview,
    closePreview,
    setPreviewVideo,
  };
}
