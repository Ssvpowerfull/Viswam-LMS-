/** Public URLs for Know Abacus guide images (from legacy about-abacus.html). */
export const ABACUS_ABOUT_IMAGES = {
  parts: '/abacus/images/a.png',
  thumb: '/abacus/images/thumb-up.png',
  indexEarth: '/abacus/images/index-earth.png',
  indexAddition: '/abacus/images/index-addition.png',
  indexHeaven: '/abacus/images/index-heaven.png',
} as const;

export const ABACUS_PART_MARKERS = [
  // Arrow-tip / part targets on a.png (882×510) — clear of label text & printed unit dots.
  { top: '34%', left: '11%', title: 'Frame', text: 'Frame: Holds the entire structure.' },
  { top: '42%', left: '50%', title: 'Heaven Beads', text: 'Heaven Beads: Each bead = 5.' },
  { top: '52%', left: '24%', title: 'Unit Bar', text: 'Unit Bar: Divider between heaven and earth beads.' },
  // On the Unit Dot arrow tip, just above the unit-bar (printed white dots stay visible).
  { top: '50%', left: '63%', title: 'Unit Dot', text: 'Unit Dot: Marks place value every three rods.' },
  { top: '45%', left: '82%', title: 'Rods', text: 'Rods: Vertical lines that hold the beads.' },
  { top: '72%', left: '50%', title: 'Earth Beads', text: 'Earth Beads: Each bead = 1.' },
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
