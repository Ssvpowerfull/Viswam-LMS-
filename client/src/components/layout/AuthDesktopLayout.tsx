import type { ReactNode } from "react";
import { ViswamLogo } from "@/components/brand/ViswamLogo";
import { COMPANY_NAME, PRODUCT_TAGLINE } from "@/lib/brand";
import { resolveDesktopDark } from "@/lib/desktop-app-shell";
import { BarChart3, BookOpen, Shield, Sparkles } from "lucide-react";

const FEATURES = [
  { icon: BookOpen, label: "Structured learning paths & programs" },
  { icon: BarChart3, label: "Real-time progress & analytics" },
  { icon: Shield, label: "Secure institutional access" },
];

/** Premium login shell for the Windows desktop (.exe) app. */
export function AuthDesktopLayout({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const dark = resolveDesktopDark();

  return (
    <div className="vd-auth-shell vd-auth-shell--desktop">
      <div className="vd-auth-ambient" aria-hidden>
        <div className="vd-auth-orb vd-auth-orb--gold" />
        <div className="vd-auth-orb vd-auth-orb--navy" />
        <div className="vd-auth-orb vd-auth-orb--emerald" />
      </div>

      <div className="vd-auth-grid">
        <aside className="vd-auth-brand">
          <ViswamLogo
            variant={dark ? "light" : "dark"}
            size="2xl"
            showCompany={false}
            chip={dark}
          />
          <div>
            <span className="vd-auth-brand-badge">
              <Sparkles className="h-3.5 w-3.5" />
              {PRODUCT_TAGLINE}
            </span>
            <h1 className="vd-auth-brand-title mt-4">
              Technology-first education for modern institutions
            </h1>
            <p className="vd-auth-brand-subtitle">
              Manage schools, teachers, students, and learning outcomes from one trusted
              enterprise platform.
            </p>
          </div>
          <ul className="vd-auth-features">
            {FEATURES.map(({ icon: Icon, label }) => (
              <li key={label} className="vd-auth-feature">
                <span className="vd-auth-feature-icon">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="vd-auth-feature-label">{label}</span>
              </li>
            ))}
          </ul>
        </aside>

        <main className="vd-auth-main">
          <div className="vd-auth-logo-mobile">
            <ViswamLogo
              variant={dark ? "light" : "dark"}
              size="xl"
              showCompany={false}
              chip={dark}
            />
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

          <p className="vd-auth-copyright">
            © {new Date().getFullYear()} {COMPANY_NAME}
          </p>
        </main>
      </div>
    </div>
  );
}
