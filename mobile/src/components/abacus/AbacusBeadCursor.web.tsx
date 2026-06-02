import type { AbacusBeadCursorProps } from './AbacusBeadCursor.types';

const SIZE = 36;
const HALF = SIZE / 2;
const GRAD_ID = 'abacusBeadCursorGrad';

function shadeHex(hex: string, amount: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, ((n >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (n & 0xff) + amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

export function AbacusBeadCursor({ x, y, fill, pressed, visible }: AbacusBeadCursorProps) {
  if (!visible) return null;

  const light = shadeHex(fill, 55);
  const dark = shadeHex(fill, -45);

  return (
    <div
      aria-hidden
      style={{
        position: 'fixed',
        left: x - HALF,
        top: y - HALF,
        width: SIZE,
        height: SIZE,
        pointerEvents: 'none',
        zIndex: 100000,
        transform: pressed ? 'scale(0.85)' : 'scale(1)',
        transition: 'transform 0.08s ease',
      }}
    >
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <defs>
          <radialGradient id={GRAD_ID} cx="38%" cy="32%" r="58%">
            <stop offset="0%" stopColor={light} />
            <stop offset="72%" stopColor={fill} />
            <stop offset="100%" stopColor={dark} />
          </radialGradient>
        </defs>
        <circle
          cx={HALF}
          cy={HALF}
          r={16}
          fill={`url(#${GRAD_ID})`}
          style={{ transition: 'fill 0.08s ease' }}
        />
        <line
          x1={5}
          y1={HALF}
          x2={SIZE - 5}
          y2={HALF}
          stroke="rgba(0,0,0,0.28)"
          strokeWidth={1.5}
          strokeLinecap="round"
        />
        <circle cx={11} cy={10} r={2.5} fill="rgba(255,255,255,0.5)" />
      </svg>
    </div>
  );
}
