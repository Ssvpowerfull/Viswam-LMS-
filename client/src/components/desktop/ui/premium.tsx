import type { LucideIcon } from "lucide-react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { ViswamLogo } from "@/components/brand/ViswamLogo";
import { formatWelcomeGreeting } from "@/lib/time-greeting";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/* ── Layout ─────────────────────────────────────────────────────────── */

export function VdPage({
  children,
  className,
  noPad,
}: {
  children: React.ReactNode;
  className?: string;
  noPad?: boolean;
}) {
  return (
    <div
      className={cn(
        "vd-content vd-page scroll-pb-32",
        noPad ? "px-0" : "px-5 pb-32 pt-4 sm:px-8 lg:px-10 xl:px-12",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function VdBadge({
  children,
  variant = "accent",
  className,
}: {
  children: React.ReactNode;
  variant?: "accent" | "primary" | "muted";
  className?: string;
}) {
  return (
    <span className={cn("vd-badge", `vd-badge--${variant}`, className)}>
      {children}
    </span>
  );
}

export function VdPageHeader({
  title,
  subtitle,
  badge,
  size = "lg",
  className,
}: {
  title: string;
  subtitle?: string;
  badge?: string;
  size?: "md" | "lg";
  className?: string;
}) {
  return (
    <header className={cn("vd-page-header", size === "md" && "vd-page-header--md", className)}>
      {badge ? <VdBadge>{badge}</VdBadge> : null}
      <h1 className="vd-page-title">{title}</h1>
      {subtitle ? <p className="vd-page-subtitle">{subtitle}</p> : null}
    </header>
  );
}

export function VdSectionTitle({
  children,
  subtitle,
  action,
  className,
}: {
  children: React.ReactNode;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("vd-section-head", className)}>
      <div className="min-w-0">
        <h2 className="vd-section-title">{children}</h2>
        {subtitle ? <p className="vd-section-subtitle">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function VdWelcomeHeader({
  name,
  caption,
  className,
}: {
  name: string;
  caption: string;
  className?: string;
}) {
  return (
    <div className={cn("vd-welcome", className)}>
      <h1 className="vd-welcome-title">{formatWelcomeGreeting(name)}</h1>
      <p className="vd-welcome-caption">{caption}</p>
    </div>
  );
}

export function VdTopBar({
  onLogout,
  actions,
  logoSize = "sm",
  center,
}: {
  onLogout?: () => void;
  actions?: React.ReactNode;
  logoSize?: "sm" | "md" | "lg" | "xl" | "2xl";
  center?: React.ReactNode;
}) {
  const logoWidth: Record<string, string> = {
    sm: "max-w-[168px]",
    md: "max-w-[228px]",
    lg: "max-w-[280px]",
    xl: "max-w-[320px]",
    "2xl": "max-w-[400px]",
  };

  return (
    <div className="vd-topbar">
      <ViswamLogo
        size={logoSize}
        showCompany={false}
        variant="dark"
        chip
        className={cn(logoWidth[logoSize], "z-[2]")}
      />
      {center ? (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-[1] flex -translate-y-1/2 justify-center px-20">
          <div className="pointer-events-auto">{center}</div>
        </div>
      ) : null}
      <div className="z-[2] flex items-center gap-2">
        {actions}
        {onLogout ? (
          <VdIconButton label="Sign out" onClick={onLogout} icon="logout" />
        ) : null}
      </div>
    </div>
  );
}

/* ── Surfaces ───────────────────────────────────────────────────────── */

export function VdSurface({
  children,
  className,
  variant = "default",
  padding = true,
  pressable,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  variant?: "default" | "glass" | "elevated";
  padding?: boolean;
  pressable?: boolean;
  onClick?: () => void;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "vd-surface",
        variant !== "default" && `vd-surface--${variant}`,
        padding && "vd-surface--padded",
        pressable && "vd-pressable",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function VdHero({
  children,
  gradient = "navy",
  className,
}: {
  children: React.ReactNode;
  gradient?: "navy" | "purple" | "emerald";
  className?: string;
}) {
  return (
    <div className={cn("vd-hero", `vd-hero--${gradient}`, className)}>
      <div className="vd-hero-glow" aria-hidden />
      {children}
    </div>
  );
}

export function VdPanel({
  title,
  subtitle,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <VdSurface className={cn("mb-4", className)}>
      <div className="mb-3">
        <div className="font-bold" style={{ color: "var(--m-text)" }}>
          {title}
        </div>
        {subtitle ? (
          <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
            {subtitle}
          </div>
        ) : null}
      </div>
      {children}
    </VdSurface>
  );
}

/* ── Interactive ────────────────────────────────────────────────────── */

type VdIconButtonIcon = "logout" | LucideIcon;

export function VdIconButton({
  label,
  onClick,
  icon,
  disabled,
  className,
}: {
  label: string;
  onClick?: () => void;
  icon: VdIconButtonIcon;
  disabled?: boolean;
  className?: string;
}) {
  const Icon = icon === "logout" ? null : icon;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn("vd-icon-btn", disabled && "opacity-50", className)}
    >
      {icon === "logout" ? (
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      ) : Icon ? (
        <Icon className="h-4 w-4" />
      ) : null}
    </button>
  );
}

export function VdButton({
  label,
  onClick,
  loading,
  variant = "primary",
  disabled,
  className,
  type = "button",
}: {
  label: string;
  onClick?: () => void;
  loading?: boolean;
  variant?: "primary" | "outline" | "danger" | "ghost" | "accent";
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={cn("vd-btn", `vd-btn--${variant}`, className)}
    >
      {loading ? "Please wait…" : label}
    </button>
  );
}

export function VdChipRow({
  items,
  selected,
  onSelect,
}: {
  items: { id: string; label: string }[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="vd-chip-row">
      {items.map((it) => {
        const active = it.id === selected;
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => onSelect(it.id)}
            className={cn("vd-chip", active && "vd-chip--active")}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

export function VdBackBar({
  onBack,
  label = "Back",
}: {
  onBack: () => void;
  label?: string;
}) {
  return (
    <button type="button" onClick={onBack} className="vd-back-bar">
      <ChevronLeft className="h-5 w-5" />
      {label}
    </button>
  );
}

/* ── Data display ───────────────────────────────────────────────────── */

type VdStatAccent = "emerald" | "navy" | "gold" | "sky";

/** Theme tokens from mobile-app.css — brighten automatically in dark mode. */
const STAT_ACCENT: Record<VdStatAccent, { value: string; iconBg: string }> = {
  emerald: { value: "var(--m-stat-emerald)", iconBg: "var(--m-stat-emerald-bg)" },
  navy: { value: "var(--m-stat-navy)", iconBg: "var(--m-stat-navy-bg)" },
  gold: { value: "var(--m-stat-gold)", iconBg: "var(--m-stat-gold-bg)" },
  sky: { value: "var(--m-stat-sky)", iconBg: "var(--m-stat-sky-bg)" },
};

export function VdStatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "navy",
  valueSingleLine = false,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  accent?: VdStatAccent;
  valueSingleLine?: boolean;
}) {
  const colors = STAT_ACCENT[accent];
  const valueStr = String(value);

  return (
    <div className="vd-stat-card">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div
            className="text-xs font-bold uppercase tracking-wide"
            style={{
              color: "var(--m-text-muted)",
              lineHeight: "15px",
              letterSpacing: "0.35px",
              minHeight: valueSingleLine ? 30 : undefined,
            }}
          >
            {label}
          </div>
          <div
            className="mt-1 font-bold"
            style={{
              color: colors.value,
              fontSize: valueSingleLine ? 21 : 24,
              lineHeight: valueSingleLine ? "25px" : "28px",
            }}
          >
            {valueStr}
          </div>
          {hint ? (
            <div
              className="mt-1.5 text-[13px] leading-snug"
              style={{
                color: "var(--m-text-muted)",
                minHeight: valueSingleLine ? 34 : undefined,
              }}
            >
              {hint}
            </div>
          ) : null}
        </div>
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ background: colors.iconBg }}
        >
          <Icon className="h-5 w-5" style={{ color: colors.value }} />
        </div>
      </div>
    </div>
  );
}

export function VdStatsStrip({
  items,
  className,
}: {
  items: { label: string; value: string | number }[];
  className?: string;
}) {
  return (
    <div className={cn("vd-stats-strip", className)}>
      {items.map((item, i) => (
        <div key={item.label} className="flex flex-1 items-stretch">
          {i > 0 ? <div className="vd-stats-strip-divider" /> : null}
          <div className="vd-stats-strip-item">
            <span className="vd-stats-strip-value">{item.value}</span>
            <span className="vd-stats-strip-label">{item.label}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export function VdActionTile({
  title,
  subtitle,
  icon: Icon,
  onClick,
  accent = "default",
}: {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  onClick?: () => void;
  accent?: "default" | "ai" | "ott" | "emerald";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("vd-action-tile vd-pressable", `vd-action-tile--${accent}`)}
    >
      <div className={cn("vd-action-tile-icon", `vd-action-tile-icon--${accent}`)}>
        <Icon className="h-5 w-5" />
      </div>
      <span className="font-bold leading-snug" style={{ color: "var(--m-text)" }}>
        {title}
      </span>
      {subtitle ? (
        <span className="mt-0.5 text-xs" style={{ color: "var(--m-text-muted)" }}>
          {subtitle}
        </span>
      ) : null}
    </button>
  );
}

export function VdListRow({
  title,
  overline,
  subtitle,
  icon: Icon,
  onClick,
  trailing,
  active,
}: {
  title: string;
  overline?: string;
  subtitle?: string;
  icon?: LucideIcon;
  onClick?: () => void;
  trailing?: React.ReactNode;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn("vd-list-row vd-pressable", active && "vd-list-row--active")}
    >
      {Icon ? (
        <span className="vd-list-row-icon">
          <Icon className="h-5 w-5" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1 text-left">
        {overline ? <span className="vd-list-row-overline">{overline}</span> : null}
        <span className="block truncate font-bold" style={{ color: "var(--m-text)" }}>
          {title}
        </span>
        {subtitle ? (
          <span className="block truncate text-xs" style={{ color: "var(--m-text-muted)" }}>
            {subtitle}
          </span>
        ) : null}
      </span>
      {trailing ?? (onClick ? <ChevronRight className="h-5 w-5 shrink-0 vd-list-row-chevron" /> : null)}
    </button>
  );
}

export function VdLinkTile({
  title,
  subtitle,
  icon: Icon,
  onClick,
}: {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  onClick?: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="vd-link-tile vd-pressable">
      <div className="vd-link-tile-icon">
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1 text-left">
        <div className="font-bold" style={{ color: "var(--m-text)" }}>
          {title}
        </div>
        {subtitle ? (
          <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
            {subtitle}
          </div>
        ) : null}
      </div>
    </button>
  );
}

/* ── Feedback ───────────────────────────────────────────────────────── */

export function VdLoading({ className }: { className?: string }) {
  return (
    <div className={cn("flex justify-center py-24", className)}>
      <div className="vd-spinner" role="status" aria-label="Loading" />
    </div>
  );
}

export function VdEmptyState({
  icon: Icon,
  message,
  action,
  className,
}: {
  icon: LucideIcon;
  message: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("vd-empty-state", className)}>
      <Icon className="h-8 w-8" />
      <p>{message}</p>
      {action}
    </div>
  );
}

/* ── Forms ──────────────────────────────────────────────────────────── */

export function VdField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <div className="mb-3">
      <label className="vd-field-label">{label}</label>
      <input
        className="vd-field-input"
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}

export function VdFilterDropdown({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const selectedLabel = options.find((o) => o.value === value)?.label ?? value;

  return (
    <div className="mb-3">
      <label className="vd-field-label">{label}</label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          className="vd-field-input h-auto min-h-0 font-semibold shadow-none focus:ring-0 focus:ring-offset-0 [&>span]:line-clamp-1"
          aria-label={label}
        >
          <SelectValue placeholder={selectedLabel}>{selectedLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent
          className="z-[200] max-h-72 border-[var(--m-border)] bg-[var(--m-surface)] text-[var(--m-text)] shadow-lg"
          position="popper"
          side="bottom"
          sideOffset={6}
          collisionPadding={16}
        >
          {options.map((o) => (
            <SelectItem
              key={o.value}
              value={o.value}
              className="cursor-pointer text-[var(--m-text)] focus:bg-[var(--m-primary)] focus:text-white data-[highlighted]:bg-[var(--m-primary)] data-[highlighted]:text-white"
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function VdSegmentTabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; icon?: LucideIcon }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="vd-segment-tabs">
      {tabs.map((t) => {
        const on = t.id === active;
        const Icon = t.icon;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={cn("vd-segment-tab", on && "vd-segment-tab--active")}
          >
            {Icon ? <Icon className="h-4 w-4" /> : null}
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export type VdRowAction = {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
};

export function VdCatalogRow({
  title,
  overline,
  subtitle,
  active,
  actions,
}: {
  title: string;
  overline?: string;
  subtitle?: string;
  active?: boolean;
  actions: VdRowAction[];
}) {
  return (
    <div className={cn("vd-catalog-row", active && "vd-list-row--active")}>
      <div className="min-w-0 flex-1">
        {overline ? <div className="vd-list-row-overline">{overline}</div> : null}
        <div className="truncate font-bold" style={{ color: "var(--m-text)" }}>
          {title}
        </div>
        {subtitle ? (
          <div className="truncate text-xs" style={{ color: "var(--m-text-muted)" }}>
            {subtitle}
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {actions.map((a) => {
          const Icon = a.icon;
          return (
            <button
              key={a.label}
              type="button"
              title={a.label}
              aria-label={a.label}
              onClick={a.onClick}
              disabled={a.disabled}
              className={cn("vd-row-action", a.danger && "vd-row-action--danger")}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
