import type { ImageSourcePropType } from 'react-native';

/** Local assets for Know Abacus guide (high-res PNG upscaled from legacy JPEGs). */
export const ABACUS_ABOUT_IMAGES = {
  parts: require('../../assets/abacus/a.png') as ImageSourcePropType,
  thumb: require('../../assets/abacus/thumb-up.png') as ImageSourcePropType,
  indexEarth: require('../../assets/abacus/index-earth.png') as ImageSourcePropType,
  indexAddition: require('../../assets/abacus/index-addition.png') as ImageSourcePropType,
  indexHeaven: require('../../assets/abacus/index-heaven.png') as ImageSourcePropType,
};

export const ABACUS_PART_MARKERS = [
  // Green dots sit on each label's arrowhead tip (measured directly against a.png, 882x510).
  { top: '27%', left: '8%', title: 'Frame', text: 'Frame: Holds the entire structure.' },
  { top: '28%', left: '49%', title: 'Heaven Beads', text: 'Heaven Beads: Each bead = 5.' },
  { top: '33%', left: '30%', title: 'Unit Bar', text: 'Unit Bar: Divider between heaven and earth beads.' },
  { top: '36%', left: '63%', title: 'Unit Dot', text: 'Unit Dot: Marks place value every three rods.' },
  { top: '24%', left: '79%', title: 'Rods', text: 'Rods: Vertical lines that hold the beads.' },
  { top: '90%', left: '42%', title: 'Earth Beads', text: 'Earth Beads: Each bead = 1.' },
] as const;

export const ABACUS_INDEX_FINGER_DIAGRAMS = [
  {
    source: ABACUS_ABOUT_IMAGES.indexEarth,
    caption: 'Subtraction of Earth beads with Index Finger',
  },
  {
    source: ABACUS_ABOUT_IMAGES.indexHeaven,
    caption: 'Addition / subtraction of Heaven beads with Index Finger',
  },
  {
    source: ABACUS_ABOUT_IMAGES.indexAddition,
    caption: 'Addition of heaven beads with index finger',
  },
] as const;

export const ABACUS_THUMB_CAPTION = 'Addition of Earth beads with Thumb Finger';
