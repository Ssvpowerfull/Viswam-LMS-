import { useMemo } from "react";
import { ChevronRight, Download, Film, PlayCircle, CloudDownload } from "lucide-react";
import { Link } from "wouter";
import type { TeacherOttVideo } from "@/lib/ott/quota-api";

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function OttPreviewCard({ video, href }: { video: TeacherOttVideo; href: string }) {
  return (
    <Link href={href} className="w-[148px] shrink-0 text-left">
      <div
        className="relative overflow-hidden rounded-lg"
        style={{ width: 148, height: 83, background: "var(--m-surface)" }}
      >
        {video.thumbnailUrl ? (
          <img src={video.thumbnailUrl} alt={video.title} className="h-full w-full object-cover" />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center"
            style={{ background: "linear-gradient(135deg,#1A3557,#254A73)" }}
          >
            <PlayCircle className="h-8 w-8" style={{ color: "rgba(255,255,255,0.85)" }} />
          </div>
        )}
        {video.durationSeconds ? (
          <div
            className="absolute bottom-1.5 right-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
            style={{ background: "rgba(0,0,0,0.72)" }}
          >
            {formatDuration(video.durationSeconds)}
          </div>
        ) : null}
        <div
          className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white"
          style={{ background: "rgba(11,31,58,0.85)" }}
        >
          <Download className="h-2.5 w-2.5" />
          Offline
        </div>
      </div>
      <div className="mt-2 line-clamp-2 text-[13px] font-bold" style={{ color: "var(--m-text)" }}>
        {video.chapter?.trim() ? (
          <div className="mb-0.5 line-clamp-1 text-[11px] font-bold" style={{ color: "var(--m-text-muted)" }}>
            {video.chapter.trim()}
          </div>
        ) : null}
        {video.title}
      </div>
      {video.subjectName ? (
        <div className="truncate text-[11px]" style={{ color: "var(--m-text-muted)" }}>
          {video.subjectName}
        </div>
      ) : null}
    </Link>
  );
}

/** OTT preview rail on student home — parity with native mobile dashboard. */
export function StudentDashboardOttSection({
  videos,
  loading,
  subtitle = "Download lessons to watch offline on this device",
}: {
  videos: TeacherOttVideo[];
  loading?: boolean;
  subtitle?: string;
}) {
  const featured = videos[0] ?? null;
  const previews = useMemo(() => videos.slice(0, 8), [videos]);
  const ottHref = "/edu-ott";
  const ctaLabel = loading
    ? "Loading videos…"
    : videos.length
      ? "Open Viswam OTT"
      : "Explore Viswam OTT";

  return (
    <section className="mt-8 pt-2">
      <div className="mb-1.5 flex items-center justify-between px-1">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--m-accent)" }} />
          <h2 className="truncate text-lg font-extrabold" style={{ color: "var(--m-text)" }}>
            Viswam OTT
          </h2>
        </div>
        <Link href={ottHref} className="flex shrink-0 items-center gap-0.5 text-[13px] font-bold" style={{ color: "var(--m-accent)" }}>
          Browse all
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <p className="mb-2 px-1 text-[13px]" style={{ color: "var(--m-text-muted)" }}>
        {subtitle}
      </p>

      <Link href={ottHref}>
        <div
          className="relative overflow-hidden rounded-2xl p-5"
          style={{
            minHeight: 148,
            background: "linear-gradient(135deg, #0B1F3A 0%, #153456 50%, #1e4a7a 100%)",
          }}
        >
          <div
            className="mb-2 inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-wide"
            style={{
              background: "rgba(0,168,107,0.2)",
              borderColor: "rgba(0,168,107,0.35)",
              color: "rgba(167,243,208,0.95)",
            }}
          >
            <Film className="h-3 w-3" />
            Mobile learning library
          </div>
          <h3 className="max-w-[85%] text-lg font-extrabold leading-snug text-white">
            {featured ? featured.title : "Your class videos are here"}
          </h3>
          <p className="mt-1.5 max-w-[85%] text-[13px] leading-snug" style={{ color: "rgba(255,255,255,0.75)" }}>
            {featured?.subjectName
              ? `${featured.subjectName}${featured.classLabel ? ` · ${featured.classLabel}` : ""}`
              : "Stream-free — save videos and watch anytime"}
          </p>
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-[13px] font-bold" style={{ color: "#0B1F3A" }}>
            <Download className="h-4 w-4" />
            {ctaLabel}
          </span>
          <PlayCircle
            className="pointer-events-none absolute bottom-3 right-3 h-14 w-14"
            style={{ color: "rgba(255,255,255,0.12)" }}
          />
        </div>
      </Link>

      {previews.length > 0 ? (
        <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
          {previews.map((video) => (
            <OttPreviewCard key={video.id || video._id} video={video} href={ottHref} />
          ))}
        </div>
      ) : !loading ? (
        <div
          className="mt-2 flex flex-col items-center gap-2 rounded-xl border p-6 text-center"
          style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
        >
          <CloudDownload className="h-7 w-7" style={{ color: "var(--m-text-muted)" }} />
          <p className="text-[15px] font-bold" style={{ color: "var(--m-text)" }}>
            No OTT videos yet
          </p>
          <p className="text-[13px]" style={{ color: "var(--m-text-muted)" }}>
            Your school will add lessons here when they are ready
          </p>
        </div>
      ) : null}
    </section>
  );
}
