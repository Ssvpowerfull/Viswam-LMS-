import { cn } from "@/lib/utils";
import { PRODUCT_NAME, PRODUCT_TAGLINE } from "@/lib/brand";

type ViswamLogoProps = {
  className?: string;
  subtitle?: string;
  variant?: "light" | "dark";
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
  showCompany?: boolean;
  /** Full horizontal wordmark only (default). */
  iconOnly?: boolean;
  /**
   * White curved chip behind the mark — matches mobile dark-mode header
   * (`logoChip` / `logoChipDark`) so the orange curve reads clearly.
   */
  chip?: boolean;
};

/** Match mobile asset aspect (791×315). */
const LOGO_ASPECT = 791 / 315;

const sizeMap = {
  xs: "h-7",
  sm: "h-10",
  md: "h-[3.25rem]",
  lg: "h-[4.5rem]",
  xl: "h-[5.5rem]",
  "2xl": "h-28",
};

const chipPadMap = {
  xs: "px-2 py-0.5",
  sm: "px-2.5 py-1",
  md: "px-3 py-1",
  lg: "px-3.5 py-1.5",
  xl: "px-4 py-1.5",
  "2xl": "px-5 py-2",
};

export function ViswamLogo({
  className,
  subtitle,
  variant = "light",
  size = "md",
  showCompany = true,
  iconOnly = false,
  chip = false,
}: ViswamLogoProps) {
  const subLine = subtitle ?? (showCompany ? PRODUCT_TAGLINE : undefined);
  const subClass = variant === "light" ? "text-white/75" : "text-[var(--text-secondary)]";

  const mark = (
    <img
      src="/skillhour.png"
      alt={PRODUCT_NAME}
      className={cn(
        sizeMap[size],
        "w-auto max-w-full object-contain object-left",
        chip && "vd-logo-chip__img",
      )}
      style={chip ? { aspectRatio: String(LOGO_ASPECT) } : undefined}
    />
  );

  return (
    <div className={cn("flex flex-col items-start min-w-0", className)}>
      {chip ? (
        <div className={cn("vd-logo-chip", chipPadMap[size])}>{mark}</div>
      ) : (
        mark
      )}
      {!iconOnly && subLine ? (
        <p className={cn("text-xs font-medium mt-1 truncate max-w-full", subClass)}>{subLine}</p>
      ) : null}
    </div>
  );
}

export default ViswamLogo;
