export const ABACUS_ABOUT_CHAPTERS = [
  {
    id: 'intro',
    label: 'Chapter 1',
    title: 'The Art of Abacus',
    description: 'A centuries-old tool that trains focus, memory, and lightning-fast calculation.',
  },
  {
    id: 'parts',
    label: 'Chapter 2',
    title: 'The Abacus & Its Parts',
    description: 'Interactive diagram — select a marker to see what each component does.',
  },
  {
    id: 'fingers',
    label: 'Chapter 3',
    title: 'Mastering the Pincer Grip',
    description: 'Use only your thumb and index finger for fast, accurate bead movement.',
  },
] as const;

export type AbacusAboutChapterId = (typeof ABACUS_ABOUT_CHAPTERS)[number]['id'];

export const ABACUS_ABOUT_CHAPTER_NAV_ALL = 'all' as const;

export type AbacusAboutChapterNavId = AbacusAboutChapterId | typeof ABACUS_ABOUT_CHAPTER_NAV_ALL;

/** Single dropdown — all chapters plus jump-to-section navigation. */
export const ABACUS_ABOUT_CHAPTER_NAV_OPTIONS = [
  {
    id: ABACUS_ABOUT_CHAPTER_NAV_ALL,
    label: 'All chapters',
    title: 'Full study guide',
  },
  ...ABACUS_ABOUT_CHAPTERS,
] as const;

export const DEFAULT_ABACUS_ABOUT_CHAPTER: AbacusAboutChapterId = 'intro';
