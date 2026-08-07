import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';
import type { OmrLiveOverlay } from '@/src/lib/omr-api';

/** Minimum detector confidence, on top of all-four-corners-found, before
 * the overlay is allowed to render green — a low-confidence quad (e.g. a
 * near-miss contour) should not flash a false "locked on" signal. */
const MIN_CONFIDENCE_FOR_GREEN = 0.35;

type Props = {
  overlay: OmrLiveOverlay | null | undefined;
  allCornersFound: boolean;
  confidence: number | null | undefined;
};

/**
 * Live document-boundary overlay. Renders nothing at all unless the
 * detector found all four corners with reasonable confidence — there is no
 * partial/dimmed state, matching the "green only on high-confidence
 * four-corner detection" requirement.
 */
export function CaptureOverlay({ overlay, allCornersFound, confidence }: Props) {
  const { width: winW, height: winH } = useWindowDimensions();

  const isConfident = allCornersFound && (confidence ?? 0) >= MIN_CONFIDENCE_FOR_GREEN;
  if (!isConfident || !overlay?.documentQuad || overlay.documentQuad.length < 4) return null;

  const { imageWidth, imageHeight, documentQuad } = overlay;
  // Live camera preview fills the screen (cover).
  const scale = Math.max(winW / imageWidth, winH / imageHeight);
  const drawW = imageWidth * scale;
  const drawH = imageHeight * scale;
  const offsetX = (winW - drawW) / 2;
  const offsetY = (winH - drawH) / 2;

  const points = documentQuad
    .map(([nx, ny]) => `${offsetX + nx * drawW},${offsetY + ny * drawH}`)
    .join(' ');

  return (
    <View style={styles.root} pointerEvents="none">
      <Svg width={winW} height={winH}>
        <Polygon points={points} fill="rgba(34,197,94,0.14)" stroke="#22C55E" strokeWidth={3} />
        {documentQuad.map(([nx, ny], i) => (
          <Circle
            key={`corner-${i}`}
            cx={offsetX + nx * drawW}
            cy={offsetY + ny * drawH}
            r={7}
            fill="#22C55E"
            stroke="#F8FAFC"
            strokeWidth={2}
          />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 6 },
});
