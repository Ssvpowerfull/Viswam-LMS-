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
  { top: '24%', left: '15%', title: 'Frame', text: 'Frame: Holds the entire structure.' },
  { top: '25%', left: '64%', title: 'Heaven Beads', text: 'Heaven Beads: Each bead = 5.' },
  { top: '37%', left: '45%', title: 'Unit Bar', text: 'Unit Bar: Divider between heaven and earth beads.' },
  { top: '37%', left: '72%', title: 'Unit Dot', text: 'Unit Dot: Marks place value every three rods.' },
  { top: '26%', left: '72%', title: 'Rods', text: 'Rods: Vertical lines that hold the beads.' },
  { top: '96%', left: '62%', title: 'Earth Beads', text: 'Earth Beads: Each bead = 1.' },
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
    caption: 'Addition of Earth beads with Index Finger',
  },
] as const;

export const ABACUS_THUMB_CAPTION = 'Addition of Earth beads with Thumb Finger';
