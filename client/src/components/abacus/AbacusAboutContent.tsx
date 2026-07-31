import { useState } from 'react';
import {
  BookOpen,
  Brain,
  Calculator,
  ChevronDown,
  Hand,
  Lightbulb,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import {
  ABACUS_ABOUT_IMAGES,
  ABACUS_INDEX_FINGER_DIAGRAMS,
  ABACUS_PART_MARKERS,
  ABACUS_THUMB_CAPTION,
} from '@/lib/abacus-about-assets';
import {
  ABACUS_ABOUT_CHAPTERS,
  type AbacusAboutChapterId,
} from '@/lib/abacus-about-chapters';
import { ABACUS_BRAND } from '@/lib/abacus-theme';
import { cn } from '@/lib/utils';
import '@/styles/abacus-about.css';

const B = ABACUS_BRAND;

type PartInfo = { title: string; text: string };

const MASTERY_STEPS = [
  {
    step: '01',
    title: 'Visualization',
    text: 'Move beads in your mind without touching the soroban.',
    icon: Brain,
  },
  {
    step: '02',
    title: 'Instant Arithmetic',
    text: 'Answer complex sums faster than writing them down.',
    icon: Zap,
  },
] as const;

function ChapterAccordion({
  id,
  eyebrow,
  title,
  description,
  expanded,
  onToggle,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  description?: string;
  expanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="abacus-about-chapter">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={`${id}-panel`}
        className="abacus-about-chapter-head"
      >
        <div className="min-w-0 flex-1">
          <p className="abacus-about-chapter-eyebrow">{eyebrow}</p>
          <h2 className="abacus-about-chapter-title">{title}</h2>
          {description ? <p className="abacus-about-chapter-desc">{description}</p> : null}
        </div>
        <ChevronDown
          className={cn('abacus-about-chapter-chevron', expanded && 'is-open')}
          aria-hidden
        />
      </button>
      {expanded ? (
        <div id={`${id}-panel`} className="abacus-about-chapter-panel">
          {children}
        </div>
      ) : null}
    </section>
  );
}

export function AbacusAboutContent({ className }: { className?: string }) {
  const [expandedChapter, setExpandedChapter] = useState<AbacusAboutChapterId | null>(null);
  const [info, setInfo] = useState<PartInfo>({
    title: 'Explore the soroban',
    text: 'Tap any glowing marker on the diagram to learn what each part does.',
  });
  const [activePart, setActivePart] = useState<string | null>(null);

  const selectPart = (title: string, text: string) => {
    setActivePart(title);
    setInfo({ title, text });
  };

  const toggleChapter = (id: AbacusAboutChapterId) => {
    setExpandedChapter((current) => (current === id ? null : id));
  };

  return (
    <div className={cn('abacus-about w-full space-y-8', className)}>
      <div
        className="relative overflow-hidden rounded-3xl border border-emerald-200/50 px-6 py-10 text-white shadow-lg sm:px-10"
        style={{
          background: `linear-gradient(135deg, ${B.navy} 0%, ${B.navyMid} 45%, ${B.emeraldDark} 100%)`,
        }}
      >
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-emerald-400/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-10 h-48 w-48 rounded-full bg-emerald-300/10 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider">
              <BookOpen className="h-3.5 w-3.5" />
              Study guide
            </span>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">About Abacus</h1>
            <p className="mt-3 text-sm leading-relaxed text-white/85 sm:text-base">
              Master the Japanese soroban — from bead names to finger technique — and build mental math
              speed with confidence.
            </p>
            <p className="mt-3 text-xs text-white/70">Tap a chapter arrow to open its content.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {['Parts', 'Technique', 'Mental math'].map((tag) => (
              <span key={tag} className="abacus-about-hero-tag rounded-full px-3 py-1.5 text-xs font-medium">
                {tag}
              </span>
            ))}
          </div>
        </div>
      </div>

      <ChapterAccordion
        id="intro"
        eyebrow={ABACUS_ABOUT_CHAPTERS[0].label}
        title={ABACUS_ABOUT_CHAPTERS[0].title}
        description={ABACUS_ABOUT_CHAPTERS[0].description}
        expanded={expandedChapter === 'intro'}
        onToggle={() => toggleChapter('intro')}
      >
        <p className="abacus-about-body">
          The abacus is a counting frame used for arithmetic and mental math training. With consistent
          practice, students gain speed, accuracy, concentration, and confidence.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="abacus-about-card transition-shadow hover:shadow-md">
            <div
              className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl text-white"
              style={{ background: `linear-gradient(135deg, ${B.emerald}, ${B.emeraldDark})` }}
            >
              <Sparkles className="h-5 w-5" />
            </div>
            <h3 className="abacus-about-card-title">Evolution of Abacus</h3>
            <ul className="abacus-about-list">
              <li>
                <span className="abacus-about-bullet">•</span>
                From Greek &quot;Abax&quot; — a counting table.
              </li>
              <li>
                <span className="abacus-about-bullet">•</span>
                India follows the Japanese Soroban method.
              </li>
              <li>
                <span className="abacus-about-bullet">•</span>
                Millions trained nationwide since the 1990s.
              </li>
            </ul>
          </div>
          <div className="abacus-about-card transition-shadow hover:shadow-md">
            <div
              className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl text-white"
              style={{ background: `linear-gradient(135deg, ${B.emerald}, ${B.emeraldDark})` }}
            >
              <Target className="h-5 w-5" />
            </div>
            <h3 className="abacus-about-card-title">How it Works</h3>
            <ul className="abacus-about-list">
              <li>
                <span className="abacus-about-bullet">•</span>
                100% speed and accuracy through practice.
              </li>
              <li>
                <span className="abacus-about-bullet">•</span>
                Mental math without pen, paper, or a physical frame.
              </li>
              <li>
                <span className="abacus-about-bullet">•</span>
                Stronger logic and creative thinking.
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8">
          <h3 className="abacus-about-section-label">Two stages of mastery</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {MASTERY_STEPS.map(({ step, title, text, icon: Icon }) => (
              <div key={step} className="abacus-about-mastery-card">
                <div
                  className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl text-xs font-extrabold text-white"
                  style={{ backgroundColor: B.emeraldDark }}
                >
                  <Icon className="mb-0.5 h-4 w-4" />
                  {step}
                </div>
                <div>
                  <h4 className="abacus-about-mastery-title">{title}</h4>
                  <p className="abacus-about-mastery-text">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="abacus-about-callout">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: B.gold }}
          >
            <Lightbulb className="h-5 w-5" style={{ color: B.navy }} />
          </div>
          <div>
            <h4 className="abacus-about-callout-title">Why not calculators?</h4>
            <p className="abacus-about-callout-text">
              Calculators give the answer; the abacus teaches you <strong>how to find it</strong> — building
              concentration, photographic memory, and lasting confidence.
            </p>
          </div>
        </div>
      </ChapterAccordion>

      <ChapterAccordion
        id="parts"
        eyebrow={ABACUS_ABOUT_CHAPTERS[1].label}
        title={ABACUS_ABOUT_CHAPTERS[1].title}
        description={ABACUS_ABOUT_CHAPTERS[1].description}
        expanded={expandedChapter === 'parts'}
        onToggle={() => toggleChapter('parts')}
      >
        <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-start">
          <div className="abacus-about-diagram">
            <div className="abacus-about-diagram-stage">
              <img
                src={ABACUS_ABOUT_IMAGES.parts}
                alt="Abacus parts diagram"
              />
              {ABACUS_PART_MARKERS.map((pt) => {
                const active = activePart === pt.title;
                return (
                  <button
                    key={pt.title}
                    type="button"
                    aria-label={pt.title}
                    onClick={() => selectPart(pt.title, pt.text)}
                    className={cn(
                      'absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md transition-all',
                      active ? 'scale-125 ring-4 ring-emerald-300/60' : 'hover:scale-110',
                    )}
                    style={{
                      top: pt.top,
                      left: pt.left,
                      backgroundColor: active ? B.emeraldDark : B.emerald,
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div className="abacus-about-info-panel lg:sticky lg:top-4">
            <p className="abacus-about-info-label">Selected part</p>
            <h3 className="abacus-about-info-title">{info.title}</h3>
            <p className="abacus-about-info-text">{info.text}</p>
          </div>
        </div>
      </ChapterAccordion>

      <ChapterAccordion
        id="fingers"
        eyebrow={ABACUS_ABOUT_CHAPTERS[2].label}
        title={ABACUS_ABOUT_CHAPTERS[2].title}
        description={ABACUS_ABOUT_CHAPTERS[2].description}
        expanded={expandedChapter === 'fingers'}
        onToggle={() => toggleChapter('fingers')}
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="abacus-about-finger-card">
            <div className="mb-4 flex items-center gap-3">
              <div
                className="flex h-11 w-11 items-center justify-center rounded-full text-white shadow-md"
                style={{ backgroundColor: B.emerald }}
              >
                <Hand className="h-5 w-5" />
              </div>
              <div>
                <h3 className="abacus-about-finger-title">The Thumb</h3>
                <p className="abacus-about-finger-role">The &quot;Adder&quot;</p>
              </div>
            </div>
            <figure>
              <div className="abacus-about-media p-3">
                <img
                  src={ABACUS_ABOUT_IMAGES.thumb}
                  alt="Thumb addition on earth beads"
                  className="mx-auto max-h-[240px] w-full object-contain"
                  loading="lazy"
                />
              </div>
              <figcaption className="abacus-about-media-caption">{ABACUS_THUMB_CAPTION}</figcaption>
            </figure>
            <ul className="abacus-about-list mt-4">
              <li>
                <Calculator className="mt-0.5 h-4 w-4 shrink-0" style={{ color: B.emerald }} />
                Moves earth beads (lower beads) UP only.
              </li>
              <li>
                <Calculator className="mt-0.5 h-4 w-4 shrink-0" style={{ color: B.emerald }} />
                Power finger for adding 1s, 2s, 3s, and 4s.
              </li>
            </ul>
          </div>

          <div className="abacus-about-finger-card">
            <div className="mb-4 flex items-center gap-3">
              <div
                className="flex h-11 w-11 items-center justify-center rounded-full text-white shadow-md"
                style={{ backgroundColor: B.navy }}
              >
                <Hand className="h-5 w-5 rotate-180" />
              </div>
              <div>
                <h3 className="abacus-about-finger-title">The Index Finger</h3>
                <p className="abacus-about-finger-role">The &quot;Manager&quot;</p>
              </div>
            </div>
            <div className="space-y-4">
              {ABACUS_INDEX_FINGER_DIAGRAMS.map((diagram, i) => (
                <figure key={diagram.src} className="abacus-about-media">
                  <div
                    className="flex items-center gap-2 border-b px-3 py-2"
                    style={{ borderColor: 'var(--aa-border)', background: 'var(--aa-surface-soft)' }}
                  >
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white"
                      style={{ backgroundColor: B.emeraldDark }}
                    >
                      {i + 1}
                    </span>
                    <figcaption className="text-[11px] font-medium leading-snug" style={{ color: 'var(--aa-text)' }}>
                      {diagram.caption}
                    </figcaption>
                  </div>
                  <div className="flex justify-center p-3">
                    <img
                      src={diagram.src}
                      alt={diagram.alt}
                      className="max-h-[160px] w-full max-w-[280px] object-contain"
                      loading="lazy"
                    />
                  </div>
                </figure>
              ))}
            </div>
            <ul className="abacus-about-list mt-4">
              <li>• Heaven beads (5s) up and down.</li>
              <li>• Earth beads down for subtraction.</li>
              <li>• Clears the bar when moving across rods.</li>
            </ul>
          </div>
        </div>

        <div className="abacus-about-rule text-center sm:text-left">
          <p className="abacus-about-rule-title">⚠️ The Golden Rule</p>
          <p className="abacus-about-rule-text">
            Never use your middle, ring, or pinky fingers. Tuck them into your palm — often holding a pencil,
            ready to write the answer instantly.
          </p>
        </div>
      </ChapterAccordion>
    </div>
  );
}
