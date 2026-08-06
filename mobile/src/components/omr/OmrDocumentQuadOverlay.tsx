import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';

type Props = {
  /** Normalized 0..1 corners [tl, tr, br, bl] in original photo space. */
  quad?: number[][] | null;
  /** Natural size of the frozen photo (from overlay.imageWidth/Height). */
  imageWidth?: number;
  imageHeight?: number;
  /** Live camera preview usually fills the screen (cover); frozen photo uses contain. */
  fit?: 'contain' | 'cover';
};

/**
 * Adobe Scan–style green outline drawn over camera preview / photo.
 */
export function OmrDocumentQuadOverlay({
  quad,
  imageWidth,
  imageHeight,
  fit = 'contain',
}: Props) {
  const { width: winW, height: winH } = useWindowDimensions();
  if (!quad || quad.length < 4 || !imageWidth || !imageHeight) return null;

  const scale =
    fit === 'cover'
      ? Math.max(winW / imageWidth, winH / imageHeight)
      : Math.min(winW / imageWidth, winH / imageHeight);
  const drawW = imageWidth * scale;
  const drawH = imageHeight * scale;
  const offsetX = (winW - drawW) / 2;
  const offsetY = (winH - drawH) / 2;

  const points = quad
    .map(([nx, ny]) => `${offsetX + nx * drawW},${offsetY + ny * drawH}`)
    .join(' ');

  return (
    <View style={styles.root} pointerEvents="none">
      <Svg width={winW} height={winH}>
        <Polygon
          points={points}
          fill="rgba(34,197,94,0.14)"
          stroke="#22C55E"
          strokeWidth={3}
        />
        {quad.map(([nx, ny], i) => (
          <Circle
            key={`c-${i}`}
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
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 6,
  },
});
