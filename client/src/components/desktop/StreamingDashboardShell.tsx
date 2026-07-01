import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  LogOut,
  Play,
  PlayCircle,
  BarChart3,
  Lock,
  type LucideIcon,
} from "lucide-react";
import { ViswamLogo } from "@/components/brand/ViswamLogo";
import { PortalNavButton } from "@/components/portal/PortalNavButton";

type DashboardLogoSize = "sm" | "md" | "lg" | "xl" | "2xl";

const logoWidthClass: Record<DashboardLogoSize, string> = {
  sm: "max-w-[168px]",
  md: "max-w-[228px]",
  lg: "max-w-[280px]",
  xl: "max-w-[320px]",
  "2xl": "max-w-[400px]",
};

export type DashSlide = {
  id: string;
  eyebrow?: string;
  title: string;
  subtitle: string;
  gradient: string;
  icon: LucideIcon;
  ctaLabel?: string;
  onCta?: () => void;
};

export type DashTile = {
  key: string;
  name: string;
  subtitle: string;
  gradient: string;
  icon: LucideIcon;
  /** Optional poster artwork. Falls back to gradient+icon if missing or fails to load. */
  image?: string;
  locked?: boolean;
  onPress?: () => void;
};

/** Poster image overlay that quietly disappears if the file is absent (404). */
function PosterImage({
  src,
  alt,
  onFailed,
}: {
  src?: string;
  alt: string;
  onFailed?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => {
        setFailed(true);
        onFailed?.();
      }}
      className="absolute inset-0 m-auto h-full w-full object-contain p-2"
    />
  );
}

function ProgramTileCard({
  tile,
  locked,
}: {
  tile: DashTile;
  locked: boolean;
}) {
  const Icon = tile.icon;
  const [posterFailed, setPosterFailed] = useState(false);
  const showPoster = Boolean(tile.image) && !posterFailed;

  return (
    <button
      type="button"
      onClick={locked ? undefined : tile.onPress}
      disabled={locked || !tile.onPress}
      className="w-[130px] shrink-0 text-left"
      style={{ opacity: locked ? 0.45 : 1 }}
    >
      <div
        className="relative flex flex-col items-center justify-center overflow-hidden rounded-xl p-3"
        style={{
          width: 130,
          height: 188,
          background: showPoster ? "#F8F6F1" : tile.gradient,
        }}
      >
        {!showPoster ? (
          <Icon className="h-6 w-6" style={{ color: "rgba(255,255,255,0.9)" }} />
        ) : null}
        {tile.image ? (
          <PosterImage src={tile.image} alt={tile.name} onFailed={() => setPosterFailed(true)} />
        ) : null}
        {locked ? (
          <div
            className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full"
            style={{ background: "rgba(0,0,0,0.45)" }}
          >
            <Lock className="h-3 w-3 text-white" />
          </div>
        ) : null}
      </div>
      <div className="mt-2 line-clamp-2 text-[13px] font-bold" style={{ color: "var(--m-text)" }}>
        {tile.name}
      </div>
      <div className="line-clamp-2 text-[11px]" style={{ color: "var(--m-text-muted)" }}>
        {tile.subtitle}
      </div>
    </button>
  );
}

export type DashVideo = {
  id: string;
  title: string;
  thumbnailUrl?: string;
  subjectName?: string;
  productCode?: string;
  durationSeconds?: number;
  onPress?: () => void;
};

const AUTO_MS = 5500;

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function BannerCarousel({ slides }: { slides: DashSlide[] }) {
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const restart = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    if (slides.length <= 1) return;
    timer.current = setInterval(() => setActive((p) => (p + 1) % slides.length), AUTO_MS);
  }, [slides.length]);

  useEffect(() => {
    restart();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [restart]);

  if (!slides.length) return null;

  return (
    <div className="relative mt-3 overflow-hidden rounded-2xl" style={{ height: 220 }}>
      <div
        className="flex h-full transition-transform duration-500 ease-out"
        style={{ width: `${slides.length * 100}%`, transform: `translateX(-${active * (100 / slides.length)}%)` }}
      >
        {slides.map((slide) => {
          const Icon = slide.icon;
          return (
            <button
              key={slide.id}
              type="button"
              onClick={slide.onCta}
              disabled={!slide.onCta}
              className="relative flex h-full flex-col justify-end overflow-hidden p-6 text-left"
              style={{ width: `${100 / slides.length}%`, background: slide.gradient }}
            >
              <div
                className="absolute inset-0"
                style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.12), rgba(0,0,0,0.55))" }}
              />
              <div className="relative">
                {slide.eyebrow ? (
                  <div
                    className="mb-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white"
                    style={{ background: "rgba(255,255,255,0.14)", borderColor: "rgba(255,255,255,0.22)" }}
                  >
                    <Icon className="h-3 w-3" />
                    {slide.eyebrow}
                  </div>
                ) : null}
                <div className="max-w-[640px] text-2xl font-extrabold leading-tight text-white">
                  {slide.title}
                </div>
                <div className="mt-1 max-w-[560px] text-sm" style={{ color: "rgba(255,255,255,0.8)" }}>
                  {slide.subtitle}
                </div>
                {slide.ctaLabel ? (
                  <span className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-2 text-[13px] font-extrabold" style={{ color: "#0B1F3A" }}>
                    <Play className="h-3.5 w-3.5" /> {slide.ctaLabel}
                  </span>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
      {slides.length > 1 ? (
        <div className="absolute bottom-3 right-5 flex gap-1.5">
          {slides.map((s, i) => (
            <span
              key={s.id}
              className="h-1.5 rounded-full transition-all"
              style={{
                width: i === active ? 18 : 6,
                background: i === active ? "#fff" : "rgba(255,255,255,0.4)",
              }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function VideoRail({
  videos,
  loading,
  onOpenBrowse,
}: {
  videos: DashVideo[];
  loading?: boolean;
  onOpenBrowse?: () => void;
}) {
  if (!loading && !videos.length) return null;
  return (
    <section className="mt-6">
      <button type="button" onClick={onOpenBrowse} className="mb-2.5 flex w-full items-center justify-between px-1 text-left">
        <div>
          <div className="text-lg font-extrabold" style={{ color: "var(--m-text)" }}>
            Recently uploaded
          </div>
          <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
            Latest lessons from your school library
          </div>
        </div>
        <ChevronRight className="h-4 w-4" style={{ color: "var(--m-text-muted)" }} />
      </button>
      {loading ? (
        <div className="px-1 py-4 text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading…
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {videos.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={v.onPress || onOpenBrowse}
              className="w-[200px] shrink-0 text-left"
            >
              <div
                className="relative overflow-hidden rounded-xl"
                style={{ width: 200, height: 112, background: "var(--m-surface)" }}
              >
                {v.thumbnailUrl ? (
                  <img src={v.thumbnailUrl} alt={v.title} className="h-full w-full object-cover" />
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center"
                    style={{ background: "linear-gradient(135deg,#1A3557,#254A73)" }}
                  >
                    <PlayCircle className="h-8 w-8" style={{ color: "rgba(255,255,255,0.85)" }} />
                  </div>
                )}
                <div className="absolute bottom-2 left-2 flex h-7 w-7 items-center justify-center rounded-full" style={{ background: "rgba(0,0,0,0.55)" }}>
                  <Play className="h-3 w-3 text-white" />
                </div>
                {v.durationSeconds ? (
                  <div className="absolute bottom-2 right-2 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white" style={{ background: "rgba(0,0,0,0.72)" }}>
                    {formatDuration(v.durationSeconds)}
                  </div>
                ) : null}
              </div>
              <div className="mt-2 line-clamp-2 text-[13px] font-bold" style={{ color: "var(--m-text)" }}>
                {v.title || "Untitled lesson"}
              </div>
              {v.subjectName || v.productCode ? (
                <div className="truncate text-[11px]" style={{ color: "var(--m-text-muted)" }}>
                  {[v.subjectName, v.productCode].filter(Boolean).join(" · ")}
                </div>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function ProgramRail({
  title,
  subtitle,
  tiles,
  showLocked,
}: {
  title: string;
  subtitle?: string;
  tiles: DashTile[];
  showLocked?: boolean;
}) {
  if (!tiles.length) return null;
  return (
    <section className="mt-6">
      <div className="mb-2.5 flex items-center justify-between px-1">
        <div>
          <div className="text-lg font-extrabold" style={{ color: "var(--m-text)" }}>
            {title}
          </div>
          {subtitle ? (
            <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
              {subtitle}
            </div>
          ) : null}
        </div>
        <ChevronRight className="h-4 w-4" style={{ color: "var(--m-text-muted)" }} />
      </div>
      <div className="flex gap-3 overflow-x-auto pb-4 scroll-pb-4">
        {tiles.map((tile) => (
          <ProgramTileCard key={tile.key} tile={tile} locked={Boolean(showLocked && tile.locked)} />
        ))}
      </div>
    </section>
  );
}

export function StreamingDashboardShell({
  welcomeName,
  roleCaption,
  slides,
  myPrograms,
  allPrograms,
  recentVideos = [],
  recentVideosLoading,
  statsLine,
  onLogout,
  onOpenBrowse,
  onOpenAbacus,
  logoSize = "sm",
  children,
}: {
  welcomeName: string;
  roleCaption: string;
  slides: DashSlide[];
  myPrograms: DashTile[];
  allPrograms: DashTile[];
  recentVideos?: DashVideo[];
  recentVideosLoading?: boolean;
  statsLine?: string;
  onLogout: () => void;
  onOpenBrowse?: () => void;
  onOpenAbacus?: () => void;
  logoSize?: DashboardLogoSize;
  children?: React.ReactNode;
}) {
  return (
    <div className="vd-content scroll-pb-32 px-4 pb-32 pt-3 sm:px-6">
      <div className="relative flex items-center justify-between">
        <ViswamLogo
          size={logoSize}
          showCompany={false}
          variant="dark"
          className={`${logoWidthClass[logoSize]} z-[2]`}
        />
        {onOpenAbacus ? (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 z-[1] flex -translate-y-1/2 justify-center px-20">
            <div className="pointer-events-auto">
              <PortalNavButton portal="abacus" onClick={onOpenAbacus} />
            </div>
          </div>
        ) : null}
        <button
          type="button"
          onClick={onLogout}
          aria-label="Sign out"
          className="z-[2] flex h-9 w-9 items-center justify-center rounded-full border"
          style={{ background: "var(--m-surface)", borderColor: "var(--m-border)", color: "var(--m-text)" }}
        >
          <LogOut className="h-5 w-5" />
        </button>
      </div>
      <h1 className="mt-2 text-[22px] font-extrabold leading-tight" style={{ color: "var(--m-text)" }}>
        Welcome back, {welcomeName}
      </h1>
      <p className="text-[13px]" style={{ color: "var(--m-text-muted)" }}>
        {roleCaption}
      </p>

      <BannerCarousel slides={slides} />

      {statsLine ? (
        <div
          className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2.5"
          style={{ background: "var(--m-stats-strip-bg)", borderColor: "var(--m-border)" }}
        >
          <BarChart3 className="h-3.5 w-3.5" style={{ color: "var(--m-accent)" }} />
          <span className="text-[11px] font-semibold" style={{ color: "var(--m-text-muted)" }}>
            {statsLine}
          </span>
        </div>
      ) : null}

      <VideoRail videos={recentVideos} loading={recentVideosLoading} onOpenBrowse={onOpenBrowse} />
      <ProgramRail title="My Programs" tiles={myPrograms} />
      <ProgramRail title="21st Century Skills" subtitle="All programs" tiles={allPrograms} showLocked />

      {children}
    </div>
  );
}
