export const BEAD_CURSOR_WOOD = '#8B5E3C';
export const BEAD_CURSOR_STONE = '#6B7280';

export function beadCursorFill(direction: 'up' | 'down'): string {
  return direction === 'up' ? BEAD_CURSOR_WOOD : BEAD_CURSOR_STONE;
}
