import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { ViswamLogo } from "@/components/brand/ViswamLogo";
import { COMPANY_NAME, POWERED_BY, PRODUCT_TAGLINE } from "@/lib/brand";
import { BarChart3, BookOpen, Shield, Sparkles } from "lucide-react";

type AuthSplitLayoutProps = {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
};

const highlights = [
  { icon: BookOpen, label: "Structured learning paths" },
  { icon: BarChart3, label: "Enterprise analytics" },
  { icon: Shield, label: "Secure multi-tenant access" },
];

export function AuthSplitLayout({ title, description, children, footer }: AuthSplitLayoutProps) {
  return (
    <div className="vd-auth-shell min-h-screen">
      <div className="vd-auth-ambient" aria-hidden>
        <div className="vd-auth-orb vd-auth-orb--gold" />
        <div className="vd-auth-orb vd-auth-orb--navy" />
      </div>

      <div className="grid min-h-screen w-full lg:grid-cols-[52%_48%]">
        {/* Brand panel */}
        <div className="relative hidden overflow-hidden bg-gradient-to-br from-[#0b1f3a] via-[#1a3557] to-[#254a73] lg:flex">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(0,168,107,0.18),transparent_55%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(212,175,55,0.14),transparent_50%)]" />
          <div className="relative z-10 flex w-full flex-col justify-between p-10 xl:p-14">
            <ViswamLogo variant="light" size="2xl" showCompany={false} chip />
            <div className="max-w-lg space-y-8">
              <div>
                <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-white/90 backdrop-blur-sm">
                  <Sparkles className="h-3.5 w-3.5 text-[#d4af5a]" />
                  {PRODUCT_TAGLINE}
                </p>
                <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white xl:text-4xl">
                  Technology-first education for modern institutions
                </h1>
                <p className="mt-4 text-base leading-relaxed text-white/75">
                  Manage schools, teachers, students, and outcomes from one trusted enterprise
                  platform.
                </p>
              </div>
              <ul className="space-y-4">
                {highlights.map(({ icon: Icon, label }) => (
                  <li key={label} className="flex items-center gap-3 text-white/90">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00a86b]/30 bg-[#00a86b]/15">
                      <Icon className="h-5 w-5 text-[#34d399]" />
                    </span>
                    <span className="text-sm font-semibold">{label}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-white/60">{POWERED_BY}</p>
              <p className="text-xs text-white/50">
                © {new Date().getFullYear()} {COMPANY_NAME}. All rights reserved.
              </p>
            </div>
          </div>
        </div>

        {/* Form panel */}
        <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.4, 0, 0.2, 1] }}
            className="vd-auth-split-form w-full max-w-md"
          >
            <div className="vd-auth-logo-mobile mb-8 lg:hidden">
              <ViswamLogo variant="dark" size="xl" showCompany={false} />
              <p className="vd-auth-tagline">{PRODUCT_TAGLINE}</p>
            </div>

            <div className="vd-auth-card">
              <header className="vd-auth-card-header">
                <h2 className="vd-auth-card-title">{title}</h2>
                <p className="vd-auth-card-desc">{description}</p>
              </header>
              {children}
            </div>

            {footer ? <div className="vd-auth-footer">{footer}</div> : null}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
