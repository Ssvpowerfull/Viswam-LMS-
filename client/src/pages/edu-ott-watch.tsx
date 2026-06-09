import { useRoute } from "wouter";
import { OttWatchFromLink } from "@/components/ott/OttWatchFromLink";

export default function EduOTTWatchPage() {
  const [, params] = useRoute("/edu-ott/watch/:id");
  const contentId = params?.id ? decodeURIComponent(params.id) : "";
  if (!contentId) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-600">
        Video not found.
      </div>
    );
  }
  return <OttWatchFromLink contentId={contentId} />;
}
