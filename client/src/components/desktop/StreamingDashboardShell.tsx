import { isDesktopApp } from "@/lib/is-desktop-app";
import { cn } from "@/lib/utils";
import { getMediaBaseUrl } from "@/lib/api-config";
import { CENTURY_SKILLS_LABEL } from "@/lib/desktop/dashboard-tiles";
import { toSameOriginUploadPath } from "@/lib/media-url";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Play,
  Lock,
  type LucideIcon,
} from "lucide-react";
import { PortalNavButton } from "@/components/portal/PortalNavButton";
import {
  VdPage,
  VdTopBar,
  VdWelcomeHeader,
  VdSectionTitle,
} from "@/components/desktop/ui/premium";

type DashboardLogoSize = "sm" | "md" | "lg" | "xl" | "2xl";

export type DashSlide = {
  id: string;
  eyebrow?: string;
  title: string;
  subtitle: string;
  gradient: string;
  bannerImageUrl?: string;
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
  /** Static catalog poster used when uploaded poster fails to load. */
  fallbackImage?: string;
  locked?: boolean;
  onPress?: () => void;
};

/** Poster image — on desktop, fetch+blob avoids Electron cross-origin img blocks. */
function PosterImage({
  src,
  alt,
  onFailed,
}: {
  src?: string;
  alt: string;
  onFailed?: () => void;
}) {
  const [displaySrc, setDisplaySrc] = useState<string | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const blobRef = useRef<string | null>(null);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setDisplaySrc(undefined);
      return;
    }

    const desktop = isDesktopApp() || import.meta.env.VITE_DESKTOP_BUILD === "true";
    const revoke = () => {
      if (blobRef.current) {
        URL.revokeObjectURL(blobRef.current);
        blobRef.current = null;
      }
    };

    if (!desktop || src.startsWith("/products/") || src.startsWith("blob:")) {
      revoke();
      setDisplaySrc(src);
      return revoke;
    }

    let cancelled = false;
    revoke();
    setDisplaySrc(undefined);

    fetch(src, { mode: "cors", credentials: "omit" })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        const objectUrl = URL.createObjectURL(blob);
        blobRef.current = objectUrl;
        setDisplaySrc(objectUrl);
      })
      .catch(() => {
        if (cancelled) return;
        setDisplaySrc(src);
      });

    return () => {
      cancelled = true;
      revoke();
    };
  }, [src]);

  if (!displaySrc || failed) return null;

  const handleError = () => {
    const uploadPath = toSameOriginUploadPath(displaySrc);
    const mediaOrigin = getMediaBaseUrl();
    if (
      displaySrc.startsWith("http") &&
      uploadPath.startsWith("/uploads/") &&
      mediaOrigin &&
      !displaySrc.startsWith(mediaOrigin)
    ) {
      setDisplaySrc(`${mediaOrigin}${uploadPath}`);
      return;
    }
    setFailed(true);
    onFailed?.();
  };

  return (
    <img
      key={displaySrc}
      src={displaySrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={handleError}
      className="absolute inset-0 m-auto h-full w-full object-contain p-2"
    />
  );
}

function ProgramTileCard({
  tile,
  locked,
  onPress,
}: {
  tile: DashTile;
  locked: boolean;
  onPress?: () => void;
}) {
  const Icon = tile.icon;
  const [posterSrc, setPosterSrc] = useState(tile.image);
  const [posterFailed, setPosterFailed] = useState(false);

  useEffect(() => {
    setPosterFailed(false);
    setPosterSrc(tile.image);
  }, [tile.image, tile.fallbackImage]);

  const handlePosterFailed = () => {
    if (tile.fallbackImage && posterSrc !== tile.fallbackImage) {
      setPosterSrc(tile.fallbackImage);
      return;
    }
    setPosterFailed(true);
  };

  const showPoster = Boolean(posterSrc) && !posterFailed;

  return (
    <button
      type="button"
      onClick={locked ? undefined : onPress || tile.onPress}
      disabled={locked || !(onPress || tile.onPress)}
      className="vd-program-tile"
      style={{ opacity: locked ? 0.45 : 1 }}
    >
      <div
        className="vd-program-poster"
        style={{ background: tile.gradient }}
      >
        {!showPoster ? (
          <Icon className="relative z-[1] h-7 w-7" style={{ color: "rgba(255,255,255,0.9)" }} />
        ) : null}
        {posterSrc ? (
          <PosterImage src={posterSrc} alt={tile.name} onFailed={handlePosterFailed} />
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
      <div className="vd-program-tile-title">{tile.name}</div>
      <div className="vd-program-tile-sub">{tile.subtitle}</div>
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
    <div className="vd-banner-carousel">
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
              className="relative flex h-full flex-col justify-end overflow-hidden p-4 text-left"
              style={{ width: `${100 / slides.length}%`, background: slide.gradient }}
            >
              {slide.bannerImageUrl ? (
                <img
                  src={slide.bannerImageUrl}
                  alt=""
                  className="absolute inset-0 h-full w-full object-contain object-center"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              ) : null}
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
                <div className="max-w-[640px] text-xl font-extrabold leading-tight text-white">
                  {slide.title}
                </div>
                <div className="mt-1 max-w-[560px] text-sm" style={{ color: "rgba(255,255,255,0.8)" }}>
                  {slide.subtitle}
                </div>
                {slide.ctaLabel ? (
                  <span className="vd-on-dark-cta mt-3 inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-[13px] font-extrabold">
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

function ProgramTileSkeleton() {
  return (
    <div className="vd-program-tile animate-pulse">
      <div className="vd-program-poster" style={{ background: "var(--m-border)" }} />
      <div className="vd-program-tile-title">
        <span className="mt-1 block h-3 rounded" style={{ background: "var(--m-border)" }} />
      </div>
      <div className="vd-program-tile-sub">
        <span className="mt-1 block h-2 w-3/4 rounded" style={{ background: "var(--m-border)" }} />
      </div>
    </div>
  );
}

function ProgramRail({
  title,
  subtitle,
  tiles,
  showLocked,
  onPressHeader,
  onPressProduct,
  loading = false,
}: {
  title: string;
  subtitle?: string;
  tiles: DashTile[];
  showLocked?: boolean;
  onPressHeader?: () => void;
  onPressProduct?: (tile: DashTile) => void;
  loading?: boolean;
}) {
  if (!tiles.length && !loading) return null;

  return (
    <section className="mt-6">
      <div className="mb-2.5 px-1">
        {onPressHeader ? (
          <button
            type="button"
            onClick={onPressHeader}
            className="flex w-full items-center justify-between text-left"
          >
            <VdSectionTitle subtitle={subtitle}>{title}</VdSectionTitle>
            <ChevronRight className="h-4 w-4 shrink-0" style={{ color: "var(--m-text-muted)" }} />
          </button>
        ) : (
          <VdSectionTitle subtitle={subtitle}>{title}</VdSectionTitle>
        )}
      </div>
      <div className="vd-program-rail">
        {loading && !tiles.length
          ? Array.from({ length: 4 }, (_, i) => <ProgramTileSkeleton key={`sk-${i}`} />)
          : tiles.map((tile) => (
          <ProgramTileCard
            key={`${tile.key}:${tile.image || "none"}`}
            tile={tile}
            locked={Boolean(showLocked && tile.locked)}
            onPress={onPressProduct ? () => onPressProduct(tile) : tile.onPress}
          />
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
  vocationalCourses,
  edutalks,
  centurySkillsPrograms,
  centurySkillsSubtitle,
  onLogout,
  onOpenAbacus,
  onOpenPaths,
  logoSize = "sm",
  embedded = false,
  loadingPrograms = false,
  children,
}: {
  welcomeName: string;
  roleCaption: string;
  slides: DashSlide[];
  myPrograms: DashTile[];
  /** Open-access Vocational Courses — separate from My Programs. */
  vocationalCourses?: DashTile[];
  /** Open-access Edutalks — separate from My Programs. */
  edutalks?: DashTile[];
  /** Admin — platform catalog programs not licensed for this school. */
  centurySkillsPrograms?: DashTile[];
  centurySkillsSubtitle?: string;
  onLogout: () => void;
  onOpenAbacus?: () => void;
  onOpenPaths?: () => void;
  logoSize?: DashboardLogoSize;
  /** Hide top logo/logout when nested inside PremiumDashboardShell */
  embedded?: boolean;
  /** Show placeholder tiles while program list is loading */
  loadingPrograms?: boolean;
  children?: React.ReactNode;
}) {
  const openBrowse = onOpenPaths || (() => {});
  const handleProductPress = (tile: DashTile) => {
    if (tile.onPress) {
      tile.onPress();
      return;
    }
    openBrowse();
  };

  return (
    <VdPage
      noPad={embedded}
      className={cn(embedded && "pb-8 pt-0", !isDesktopApp() && "vd-streaming-web")}
    >
      {!embedded ? (
        <VdTopBar
          logoSize={logoSize}
          onLogout={onLogout}
          center={onOpenAbacus ? <PortalNavButton portal="abacus" onClick={onOpenAbacus} /> : undefined}
        />
      ) : null}
      <VdWelcomeHeader
        name={welcomeName}
        caption={roleCaption}
        className={embedded ? "" : "mt-2"}
      />

      <BannerCarousel slides={slides} />

      {children}

      <ProgramRail
        title="My Programs"
        tiles={myPrograms}
        onPressHeader={onOpenPaths}
        onPressProduct={handleProductPress}
        loading={loadingPrograms}
      />
      {centurySkillsPrograms?.length ? (
        <ProgramRail
          title={CENTURY_SKILLS_LABEL}
          subtitle={centurySkillsSubtitle}
          tiles={centurySkillsPrograms}
          showLocked
        />
      ) : null}
      {vocationalCourses?.length ? (
        <ProgramRail
          title="Vocational Courses"
          tiles={vocationalCourses}
          onPressProduct={handleProductPress}
        />
      ) : null}
      {edutalks?.length ? (
        <ProgramRail
          title="Edutalks"
          tiles={edutalks}
          onPressProduct={handleProductPress}
        />
      ) : null}
    </VdPage>
  );
}
