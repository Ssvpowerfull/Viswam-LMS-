import { cn } from "@/lib/utils";
import { PRODUCT_NAME, PRODUCT_TAGLINE } from "@/lib/brand";

type ViswamLogoProps = {
  className?: string;
  subtitle?: string;
  variant?: "light" | "dark";
  size?: "sm" | "md" | "lg" | "xl" | "2xl";
  showCompany?: boolean;
  /** Full horizontal wordmark only (default). */
  iconOnly?: boolean;
};

const sizeMap = {
  sm: "h-12",
  md: "h-16",
  lg: "h-24",
  xl: "h-28",
  "2xl": "h-44",
};

export function ViswamLogo({
  className,
  subtitle,
  variant = "light",
  size = "md",
  showCompany = true,
  iconOnly = false,
}: ViswamLogoProps) {
  const subLine = subtitle ?? (showCompany ? PRODUCT_TAGLINE : undefined);
  const subClass = variant === "light" ? "text-white/75" : "text-[var(--text-secondary)]";

  return (
    <div className={cn("flex flex-col items-start min-w-0", className)}>
      <img
        src="/skillhour.jpeg"
        alt={PRODUCT_NAME}
        className={cn(sizeMap[size], "w-auto max-w-full object-contain object-left")}
      />
      {!iconOnly && subLine ? (
        <p className={cn("text-xs font-medium mt-1 truncate max-w-full", subClass)}>{subLine}</p>
      ) : null}
    </div>
  );
}

export default ViswamLogo;
