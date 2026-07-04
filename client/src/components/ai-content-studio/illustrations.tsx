import type { FC } from "react";
import { motion } from "framer-motion";

type IllustProps = { className?: string };

export function BrainIllustration({ className = "w-24 h-24" }: IllustProps) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <defs>
        <linearGradient id="brain-g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="54" fill="url(#brain-g)" opacity="0.15" />
      <path
        d="M45 35c-8 4-14 14-12 26 2 14 14 22 27 22s25-8 27-22c2-12-4-22-12-26-6-3-14-2-20 0-6-2-14-3-20 0z"
        fill="url(#brain-g)"
      />
      <path d="M52 48c3 6 13 6 16 0M68 58c2 5 10 5 12 0" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function RocketIllustration({ className = "w-24 h-24" }: IllustProps) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <defs>
        <linearGradient id="rocket-g" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#f97316" />
          <stop offset="100%" stopColor="#fb7185" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="54" fill="url(#rocket-g)" opacity="0.12" />
      <path d="M60 20l8 32-8 48-8-48z" fill="url(#rocket-g)" />
      <path d="M44 68l-12 16 8-4 4 12 16-24" fill="#fcd34d" />
      <circle cx="60" cy="44" r="6" fill="#fff" opacity="0.9" />
    </svg>
  );
}

export function TargetIllustration({ className = "w-24 h-24" }: IllustProps) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <circle cx="60" cy="60" r="50" fill="#14b8a6" opacity="0.12" />
      {[40, 28, 16].map((r, i) => (
        <circle key={r} cx="60" cy="60" r={r} fill="none" stroke={["#14b8a6", "#2dd4bf", "#5eead4"][i]} strokeWidth="4" />
      ))}
      <circle cx="60" cy="60" r="6" fill="#0d9488" />
    </svg>
  );
}

export function BooksIllustration({ className = "w-24 h-24" }: IllustProps) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <rect x="28" y="30" width="22" height="60" rx="3" fill="#818cf8" />
      <rect x="48" y="24" width="22" height="66" rx="3" fill="#6366f1" />
      <rect x="68" y="34" width="22" height="56" rx="3" fill="#a78bfa" />
    </svg>
  );
}

export function MicroscopeIllustration({ className = "w-24 h-24" }: IllustProps) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <circle cx="60" cy="60" r="50" fill="#38bdf8" opacity="0.12" />
      <path d="M50 88h20M60 88V52M60 52c12 0 20-8 20-18S72 16 60 16 40 24 40 34s8 18 20 18" stroke="#0284c7" strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx="60" cy="34" r="8" fill="#0ea5e9" />
    </svg>
  );
}

export function DnaIllustration({ className = "w-24 h-24" }: IllustProps) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <path d="M40 20c20 20 20 60 0 80M80 20c-20 20-20 60 0 80" stroke="#c084fc" strokeWidth="5" fill="none" />
      {[30, 50, 70, 90].map((y) => (
        <line key={y} x1="42" y1={y} x2="78" y2={y} stroke="#a855f7" strokeWidth="3" />
      ))}
    </svg>
  );
}

export function EarthIllustration({ className = "w-24 h-24" }: IllustProps) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <circle cx="60" cy="60" r="44" fill="#22c55e" opacity="0.2" />
      <circle cx="60" cy="60" r="44" fill="#3b82f6" />
      <path d="M20 60c16-8 32-8 48 0s32 8 48 0M60 16c-4 16-4 32 0 48s4 32 0 48" stroke="#86efac" strokeWidth="4" fill="none" />
    </svg>
  );
}

export function HistoryIllustration({ className = "w-24 h-24" }: IllustProps) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <circle cx="60" cy="60" r="44" fill="#f59e0b" opacity="0.15" />
      <circle cx="60" cy="60" r="40" stroke="#d97706" strokeWidth="4" fill="none" />
      <path d="M60 32v28l18 10" stroke="#b45309" strokeWidth="5" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function LightbulbIllustration({ className = "w-24 h-24" }: IllustProps) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <circle cx="60" cy="60" r="50" fill="#fbbf24" opacity="0.15" />
      <path d="M60 20c-14 0-24 12-24 26 0 10 6 18 12 24v10h24V70c6-6 12-14 12-24 0-14-10-26-24-26z" fill="#f59e0b" />
      <rect x="48" y="88" width="24" height="8" rx="2" fill="#d97706" />
    </svg>
  );
}

const MAP: Record<string, FC<IllustProps>> = {
  brain: BrainIllustration,
  rocket: RocketIllustration,
  target: TargetIllustration,
  books: BooksIllustration,
  microscope: MicroscopeIllustration,
  dna: DnaIllustration,
  earth: EarthIllustration,
  history: HistoryIllustration,
  lightbulb: LightbulbIllustration,
};

export function ToolIllustration({ name, className }: { name: string; className?: string }) {
  const Comp = MAP[name] || BrainIllustration;
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={{ scale: 1.05, rotate: 2 }}
      transition={{ type: "spring", stiffness: 260, damping: 18 }}
    >
      <Comp className={className} />
    </motion.div>
  );
}

export function StudioHeroArt({ className = "w-40 h-40" }: IllustProps) {
  return (
    <div className={`relative ${className}`}>
      <motion.div
        className="absolute inset-0 rounded-[24px] bg-gradient-to-br from-violet-500/20 via-sky-400/20 to-teal-400/20 blur-xl"
        animate={{ scale: [1, 1.08, 1], opacity: [0.6, 0.9, 0.6] }}
        transition={{ duration: 4, repeat: Infinity }}
      />
      <div className="relative flex h-full items-center justify-center rounded-[24px] border border-white/60 bg-white/80 shadow-xl backdrop-blur">
        <BrainIllustration className="h-28 w-28" />
        <motion.div
          className="absolute -right-2 -top-2"
          animate={{ y: [0, -6, 0] }}
          transition={{ duration: 2.5, repeat: Infinity }}
        >
          <RocketIllustration className="h-14 w-14" />
        </motion.div>
      </div>
    </div>
  );
}
