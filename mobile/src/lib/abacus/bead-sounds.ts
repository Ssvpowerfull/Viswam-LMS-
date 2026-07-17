/**
 * Bead tap sounds - Metro resolves `bead-sounds.native.ts` / `bead-sounds.web.ts` at bundle time.
 * This file satisfies TypeScript and is the fallback entry.
 */
export type BeadSoundDirection = 'up' | 'down';

export { playBeadSound, playStoneTap, playWoodenClick, preloadBeadSounds } from './bead-sounds.web';
