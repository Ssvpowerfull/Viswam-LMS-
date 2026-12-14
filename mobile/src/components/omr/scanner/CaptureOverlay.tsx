import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polygon, Path } from 'react-native-svg';
import type { OmrLiveOverlay } from '@/src/lib/omr-api';

/**
 * OMR-01: one state per real condition, so green means the capture gates pass.
 * searching: no sheet · found: sheet seen but a gate fails · ready: gates pass, holding still before the
 * auto-shutter · capturing: the photo is being taken.
 */
export type CapturePhase = 'searching' | 'found' | 'ready' | 'capturing';

type Props = {
  overlay?: OmrLiveOverlay | null;
  phase: CapturePhase;
  /** Why a found sheet isn't ready yet (move closer, too dark…); shown in place of the default hint. */
  hint?: string | null;
};

const PHASE_TEXT: Record<CapturePhase, string> = {
  searching: 'Point at the OMR sheet',
  found: 'Sheet found — show all four corners',
  ready: 'Hold still…',
  capturing: 'Capturing…',
};

/** Map normalized document coords onto the camera preview (cover crop). */
function mapQuadToView(
  quad: number[][],
  viewW: number,
  viewH: number,
  imageW: number,
  imageH: number,
): [number, number][] {
  if (!imageW || !imageH || !viewW || !viewH) return [];
  const scale = Math.max(viewW / imageW, viewH / imageH);
  const dw = imageW * scale;
  const dh = imageH * scale;
  const ox = (viewW - dw) / 2;
  const oy = (viewH - dh) / 2;
  return quad.map(([nx, ny]) => [ox + nx * dw, oy + ny * dh] as [number, number]);
}

export function CaptureOverlay({ overlay, phase, hint }: Props) {
  const ready = phase === 'ready' || phase === 'capturing';
  const [size, setSize] = useState({ width: 0, height: 0 });
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: ready ? 220 : 480, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: ready ? 220 : 480, useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [pulse, ready]);

  const { width: w, height: h } = size;
  const quad = overlay?.documentQuad;
  const hasQuad =
    Array.isArray(quad) &&
    quad.length === 4 &&
    quad.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => Number.isFinite(n)));

  // Amber while a gate fails; green only once the sheet is really ready.
  const color = ready ? '#22C55E' : phase === 'found' ? '#FBBF24' : '#E5E7EB';
  const fill = phase === 'capturing' ? 'rgba(34,197,94,0.38)' : ready ? 'rgba(34,197,94,0.22)' : 'transparent';
  const points =
    hasQuad && overlay
      ? mapQuadToView(quad!, w, h, overlay.imageWidth, overlay.imageHeight)
      : [];

  const gw = Math.min(w * 0.86, h * 0.82 * 0.707);
  const gh = gw / 0.707;
  const x = (w - gw) / 2;
  const y = (h - gh) / 2;
  const c = 30;

  return (
    <View pointerEvents="none" style={styles.root} onLayout={(e) => setSize(e.nativeEvent.layout)}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: pulse }]}>
        <Svg width={w} height={h}>
          {points.length === 4 ? (
            <>
              <Polygon
                points={points.map((p) => p.join(',')).join(' ')}
                fill={fill}
                stroke={color}
                strokeWidth={ready ? 5 : 4}
              />
              {points.map(([cx, cy], i) => (
                <Circle key={i} cx={cx} cy={cy} r={ready ? 9 : 7} fill={color} stroke="#fff" strokeWidth={2} />
              ))}
            </>
          ) : (
            <Path
              d={`M${x},${y + c} V${y} H${x + c} M${x + gw - c},${y} H${x + gw} V${y + c} M${x + gw},${y + gh - c} V${y + gh} H${x + gw - c} M${x + c},${y + gh} H${x} V${y + gh - c}`}
              fill="none"
              stroke={color}
              strokeWidth={5}
              strokeLinecap="round"
            />
          )}
        </Svg>
      </Animated.View>
      <View style={[styles.badge, ready && styles.badgeGreen]} accessibilityLiveRegion="polite">
        <Text style={styles.badgeText}>{(phase === 'found' && hint) || PHASE_TEXT[phase]}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 6 },
  badge: {
    position: 'absolute',
    alignSelf: 'center',
    top: 16,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: 'rgba(6, 78, 59, 0.78)',
  },
  badgeGreen: {
    backgroundColor: 'rgba(21, 128, 61, 0.95)',
  },
  badgeText: {
    color: '#ECFDF5',
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
});
