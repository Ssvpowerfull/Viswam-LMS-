import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-xs sm:text-sm font-semibold ring-offset-background transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--brand-navy)] text-white hover:bg-[var(--brand-navy-hover)] shadow-sm",
        destructive:
          "bg-red-600 text-white border border-red-600 hover:bg-red-700 hover:border-red-700 shadow-sm",
        outline:
          "border border-[var(--border)] bg-card text-[var(--text-primary)] hover:bg-muted",
        secondary:
          "bg-[var(--brand-emerald-strong)] text-white hover:bg-[var(--brand-emerald-strong-hover)] shadow-sm",
        premium:
          "bg-[var(--brand-gold)] text-[var(--brand-navy)] hover:brightness-95 shadow-sm",
        ghost: "text-[var(--text-primary)] hover:bg-muted",
        link: "text-[var(--brand-navy)] underline-offset-4 hover:underline",
      },
      size: {
        default: "h-8 px-3 text-xs sm:h-9 sm:px-4 sm:text-sm lg:h-10 lg:px-6 lg:text-sm py-2",
        sm: "h-7 px-2 text-xs sm:h-8 sm:px-3 rounded-md",
        lg: "h-9 px-4 text-sm sm:h-11 sm:px-8 sm:text-base rounded-md",
        icon: "h-8 w-8 sm:h-9 sm:w-9 lg:h-10 lg:w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size }), className)}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
