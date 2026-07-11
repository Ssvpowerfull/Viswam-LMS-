import type { LucideIcon } from "lucide-react";
import { ChevronLeft } from "lucide-react";

/** Gold back control — matches mobile SuperAdminBackBar. */
export function SuperAdminBackBar({
  onBack,
  label = "Back",
}: {
  onBack: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="mb-2 inline-flex items-center gap-1 text-[15px] font-bold"
      style={{ color: "var(--m-accent)" }}
    >
      <ChevronLeft className="h-5 w-5" />
      {label}
    </button>
  );
}

/** Pill chip row — mirrors mobile ChipRow. */
export function SaChipRow({
  items,
  selected,
  onSelect,
}: {
  items: { id: string; label: string }[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="mb-2 flex flex-wrap gap-2">
      {items.map((it) => {
        const active = it.id === selected;
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => onSelect(it.id)}
            className="rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors"
            style={{
              background: active ? "var(--m-chip-active-bg)" : "var(--m-chip-bg)",
              borderColor: active ? "var(--m-chip-active-border)" : "transparent",
              color: active ? "var(--m-chip-active-text)" : "var(--m-text-secondary)",
            }}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

/** Native select dropdown — mirrors mobile OttFilterDropdown / SaSelect. */
export function SaFilterDropdown({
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
  return (
    <div className="mb-3">
      <label
        className="mb-1 block text-[11px] font-bold uppercase tracking-wide"
        style={{ color: "var(--m-text-muted)" }}
      >
        {label}
      </label>
      <select
        className="w-full rounded-xl border px-3 py-2.5 text-sm font-semibold"
        style={{
          background: "var(--m-surface)",
          borderColor: "var(--m-border)",
          color: "var(--m-text)",
        }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export type SaRowAction = {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
};

/** Compact catalog row — mirrors mobile SaCatalogRow. */
export function SaCatalogRow({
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
  actions: SaRowAction[];
}) {
  return (
    <div
      className="mb-2 flex items-center gap-3 rounded-2xl border p-3.5"
      style={{
        background: "var(--m-surface)",
        borderColor: active ? "var(--m-chip-active-border)" : "var(--m-border)",
      }}
    >
      <div className="min-w-0 flex-1">
        {overline ? (
          <div className="mb-0.5 truncate text-xs font-bold" style={{ color: "var(--m-text-muted)" }}>
            {overline}
          </div>
        ) : null}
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
              className="flex h-9 w-9 items-center justify-center rounded-lg disabled:opacity-40"
              style={{
                background: a.danger ? "rgba(192,57,43,0.1)" : "var(--m-accent-muted)",
                color: a.danger ? "#C0392B" : "var(--m-accent)",
              }}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Segment tabs — mirrors mobile SaSegmentTabs. */
export function SaSegmentTabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; icon?: LucideIcon }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div
      className="mb-4 flex w-full max-w-full flex-wrap gap-1 rounded-2xl border p-1"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
      {tabs.map((t) => {
        const on = t.id === active;
        const Icon = t.icon;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold transition-colors"
            style={{
              background: on ? "var(--m-chip-active-bg)" : "transparent",
              color: on ? "var(--m-chip-active-text)" : "var(--m-text-muted)",
            }}
          >
            {Icon ? <Icon className="h-4 w-4" /> : null}
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** Section heading with optional count — mirrors mobile SectionTitle. */
export function SaSectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-3 mt-1 text-base font-bold" style={{ color: "var(--m-text)" }}>
      {children}
    </h3>
  );
}

type SaStatAccent = "emerald" | "navy" | "gold" | "sky";

const SA_STAT_ACCENT: Record<SaStatAccent, { value: string; iconBg: string }> = {
  emerald: { value: "#1E7B52", iconBg: "rgba(0,168,107,0.12)" },
  navy: { value: "#1A3557", iconBg: "rgba(11,31,58,0.08)" },
  gold: { value: "#b45309", iconBg: "rgba(212,175,55,0.15)" },
  sky: { value: "#0369a1", iconBg: "rgba(14,165,233,0.12)" },
};

/** Stat tile — mirrors mobile SaStatCard (icon right, equal headings, accent values). */
export function SaStatCard({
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
  accent?: SaStatAccent;
  valueSingleLine?: boolean;
}) {
  const colors = SA_STAT_ACCENT[accent];
  const valueStr = String(value);

  return (
    <div
      className="rounded-2xl border p-4"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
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

/** Page header (badge + title + subtitle) shared by mobile super-admin screens. */
export function SaPageHeader({
  title,
  subtitle,
  badge = "Super Admin",
}: {
  title: string;
  subtitle?: string;
  badge?: string;
}) {
  return (
    <div className="mb-4">
      <span
        className="inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide"
        style={{ background: "var(--m-accent-muted)", color: "var(--m-accent)" }}
      >
        {badge}
      </span>
      <h1 className="mt-2 text-[28px] font-extrabold leading-tight" style={{ color: "var(--m-text)" }}>
        {title}
      </h1>
      {subtitle ? (
        <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
          {subtitle}
        </p>
      ) : null}
    </div>
  );
}

/** Card panel — mirrors mobile SaPanel. */
export function SaPanel({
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
    <div
      className={`mb-4 rounded-2xl border p-4 ${className || ""}`}
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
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
    </div>
  );
}

/** Link tile — mirrors mobile SaLinkTile. */
export function SaLinkTile({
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
    <button
      type="button"
      onClick={onClick}
      className="mb-3 flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ background: "var(--m-accent-muted)" }}
      >
        <Icon className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
      </div>
      <div className="min-w-0 flex-1">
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

/** Form field — mirrors mobile SaField. */
export function SaField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="mb-3">
      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--m-text-muted)" }}>
        {label}
      </label>
      <input
        className="w-full rounded-xl border px-3 py-2.5 text-sm"
        style={{
          background: "var(--m-bg)",
          borderColor: "var(--m-border)",
          color: "var(--m-text)",
        }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}

/** Primary button — mirrors mobile SaButton. */
export function SaButton({
  label,
  onClick,
  loading,
  variant = "primary",
  disabled,
}: {
  label: string;
  onClick?: () => void;
  loading?: boolean;
  variant?: "primary" | "outline" | "danger";
  disabled?: boolean;
}) {
  const outline = variant === "outline";
  const danger = variant === "danger";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className="mb-2 w-full rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-50"
      style={{
        background: danger ? "#C0392B" : outline ? "transparent" : "var(--m-primary)",
        border: outline ? "1px solid var(--m-border)" : "none",
        color: danger || !outline ? "#fff" : "var(--m-text)",
      }}
    >
      {loading ? "Please wait…" : label}
    </button>
  );
}
