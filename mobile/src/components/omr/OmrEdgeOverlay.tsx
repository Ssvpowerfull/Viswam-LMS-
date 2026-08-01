import { StyleSheet, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import type { OmrQuickCheckOverlay } from '@/src/lib/omr-api';

type Props = {
  width: number;
  height: number;
  overlay?: OmrQuickCheckOverlay | null;
  ready?: boolean;
};

function coverMap(
  nx: number,
  ny: number,
  viewW: number,
  viewH: number,
  imgW: number,
  imgH: number,
): { x: number; y: number } {
  if (!imgW || !imgH || !viewW || !viewH) {
    return { x: nx * viewW, y: ny * viewH };
  }
  const scale = Math.max(viewW / imgW, viewH / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const ox = (viewW - drawW) / 2;
  const oy = (viewH - drawH) / 2;
  return { x: ox + nx * drawW, y: oy + ny * drawH };
}

function quadPoints(
  quad: number[][] | null | undefined,
  viewW: number,
  viewH: number,
  imgW: number,
  imgH: number,
): string | null {
  if (!quad || quad.length < 4) return null;
  return quad
    .map(([nx, ny]) => {
      const p = coverMap(nx, ny, viewW, viewH, imgW, imgH);
      return `${p.x},${p.y}`;
    })
    .join(' ');
}

/** Always-on sheet edge guide — green when aligned/ready. */
export function OmrEdgeOverlay({ width, height, overlay, ready }: Props) {
  if (!width || !height) return null;
  const imgW = overlay?.imageWidth || 0;
  const imgH = overlay?.imageHeight || 0;
  const pts =
    quadPoints(overlay?.perspectiveQuad, width, height, imgW, imgH) ||
    quadPoints(overlay?.documentQuad, width, height, imgW, imgH);
  if (!pts) return null;

  const stroke = ready ? '#34D399' : '#7DD3FC';
  const fill = ready ? 'rgba(52,211,153,0.14)' : 'rgba(125,211,252,0.10)';

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Polygon
          points={pts}
          stroke={stroke}
          strokeWidth={ready ? 3 : 2}
          fill={fill}
          strokeDasharray={ready ? undefined : '8 5'}
        />
      </Svg>
    </View>
  );
}
