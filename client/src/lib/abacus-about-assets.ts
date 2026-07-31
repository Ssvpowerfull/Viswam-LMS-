/** Public URLs for Know Abacus guide images (from legacy about-abacus.html). */
export const ABACUS_ABOUT_IMAGES = {
  parts: '/abacus/images/a.png',
  thumb: '/abacus/images/thumb-up.png',
  indexEarth: '/abacus/images/index-earth.png',
  indexAddition: '/abacus/images/index-addition.png',
  indexHeaven: '/abacus/images/index-heaven.png',
} as const;

export const ABACUS_PART_MARKERS = [
  // Positions are pixel-verified against a.png (882×510) to sit on each part's
  // arrow/line, clear of every label's text bounding box (see marker analysis).
  { top: '39%', left: '8%', title: 'Frame', text: 'Frame: Holds the entire structure.' },
  { top: '41%', left: '51%', title: 'Heaven Beads', text: 'Heaven Beads: Each bead = 5.' },
  { top: '44%', left: '25%', title: 'Unit Bar', text: 'Unit Bar: Divider between heaven and earth beads.' },
  { top: '46%', left: '63%', title: 'Unit Dot', text: 'Unit Dot: Marks place value every three rods.' },
  { top: '49%', left: '90%', title: 'Rods', text: 'Rods: Vertical lines that hold the beads.' },
  { top: '94%', left: '30%', title: 'Earth Beads', text: 'Earth Beads: Each bead = 1.' },
] as const;

export const ABACUS_INDEX_FINGER_DIAGRAMS = [
  {
    src: ABACUS_ABOUT_IMAGES.indexEarth,
    alt: 'Subtraction of earth beads with index finger',
    caption: 'Subtraction of Earth beads with Index Finger',
  },
  {
    src: ABACUS_ABOUT_IMAGES.indexHeaven,
    alt: 'Heaven bead movement with index finger',
    caption: 'Addition / subtraction of Heaven beads with Index Finger',
  },
  {
    src: ABACUS_ABOUT_IMAGES.indexAddition,
    alt: 'Addition of Heaven Beads',
    caption: 'Addition of Heaven Beads.',
  },
] as const;

export const ABACUS_THUMB_CAPTION = 'Addition of Earth beads with Thumb Finger';
