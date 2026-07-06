export const ABACUS_ABOUT_CHAPTERS = [
  {
    id: 'intro',
    label: 'Chapter 1',
    title: 'The Art of Abacus',
    subtitle: 'Speed, focus, and confidence through structured practice.',
  },
  {
    id: 'parts',
    label: 'Chapter 2',
    title: 'The Abacus & Its Parts',
    subtitle: 'Tap a marker on the diagram.',
  },
  {
    id: 'fingers',
    label: 'Chapter 3',
    title: 'Finger Movements',
    subtitle: 'Thumb and index only — the pincer grip.',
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
