import { useMemo, useRef, useState } from 'react';
import { PanResponder, type GestureResponderHandlers } from 'react-native';

export type Point = [number, number]; // normalized 0..1
export type Quad = [Point, Point, Point, Point];

export const DEFAULT_QUAD: Quad = [
  [0.08, 0.08],
  [0.92, 0.08],
  [0.92, 0.92],
  [0.08, 0.92],
];

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** Seeds the editor from whatever the last detection attempt produced (even
 * a rejected/partial quad is a better starting point than a blind default
 * box), falling back to DEFAULT_QUAD when nothing usable was returned. */
export function seedQuad(source: number[][] | null | undefined): Quad {
  if (source && source.length === 4) {
    return source.map(([x, y]) => [clamp01(x), clamp01(y)] as Point) as Quad;
  }
  return DEFAULT_QUAD;
}

type Layout = { drawW: number; drawH: number; offsetX: number; offsetY: number };

/** Owns the draggable quad's state and one PanResponder per corner. Split
 * out from the editor component so the drag math/state has a single,
 * testable home separate from rendering. */
export function useCornerDrag(initial: Quad, layout: Layout | null) {
  const [quad, setQuad] = useState<Quad>(initial);
  const quadRef = useRef(quad);
  quadRef.current = quad;

  const handlers = useMemo<GestureResponderHandlers[]>(() => {
    if (!layout) return [];
    const { drawW, drawH, offsetX, offsetY } = layout;
    return [0, 1, 2, 3].map((index) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderMove: (_evt, gesture) => {
          const nx = clamp01((gesture.moveX - offsetX) / drawW);
          const ny = clamp01((gesture.moveY - offsetY) / drawH);
          const next = [...quadRef.current] as Quad;
          next[index] = [nx, ny];
          setQuad(next);
        },
      }).panHandlers,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout?.drawW, layout?.drawH, layout?.offsetX, layout?.offsetY]);

  return { quad, handlers };
}
