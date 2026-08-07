import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { seedQuad, useCornerDrag, type Quad } from './useCornerDrag';
import { CornerHandle } from './CornerHandle';

type Props = {
  photoUri: string;
  /** Best-effort quad from the last failed detection, used to seed the
   * handles closer to the real edges when one exists. */
  seedFrom?: number[][] | null;
  imageWidth?: number;
  imageHeight?: number;
  onConfirm: (quad: Quad) => void;
  onCancel: () => void;
};

/**
 * Fallback UI for when automatic document detection can't find the sheet:
 * the teacher drags four corner handles over the frozen photo to mark the
 * document edges by hand. The resulting quad goes through the exact same
 * server-side perspective-correct -> enhance -> quality-gate -> OMR
 * pipeline as automatic detection (backend/omr/omr_processor.py with
 * manual_quad set) — a manually-cropped-but-blurry photo is still rejected
 * with a clear reason, never silently fed to OMR.
 */
export function ManualCornerEditor({ photoUri, seedFrom, imageWidth, imageHeight, onConfirm, onCancel }: Props) {
  const { width: winW, height: winH } = useWindowDimensions();
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(
    imageWidth && imageHeight ? { w: imageWidth, h: imageHeight } : null,
  );

  useEffect(() => {
    if (naturalSize) return;
    let cancelled = false;
    Image.getSize(
      photoUri,
      (w, h) => !cancelled && setNaturalSize({ w, h }),
      () => !cancelled && setNaturalSize({ w: winW, h: winH }),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoUri]);

  const layout = useMemo(() => {
    if (!naturalSize) return null;
    const scale = Math.min(winW / naturalSize.w, winH / naturalSize.h);
    const drawW = naturalSize.w * scale;
    const drawH = naturalSize.h * scale;
    return { drawW, drawH, offsetX: (winW - drawW) / 2, offsetY: (winH - drawH) / 2 };
  }, [naturalSize, winW, winH]);

  const initialQuad = useMemo(() => seedQuad(seedFrom), [seedFrom]);
  const { quad, handlers } = useCornerDrag(initialQuad, layout);

  if (!layout) {
    return (
      <View style={styles.root}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }

  const { drawW, drawH, offsetX, offsetY } = layout;
  const screenPoints = quad.map(([x, y]) => [offsetX + x * drawW, offsetY + y * drawH] as const);
  const polygonPoints = screenPoints.map(([x, y]) => `${x},${y}`).join(' ');

  return (
    <View style={styles.root} pointerEvents="box-none">
      <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} resizeMode="contain" />

      <View style={styles.svgLayer} pointerEvents="none">
        <Svg width={winW} height={winH}>
          <Polygon points={polygonPoints} fill="rgba(34,197,94,0.16)" stroke="#22C55E" strokeWidth={3} />
          {screenPoints.map(([x, y], i) => (
            <Circle key={`dot-${i}`} cx={x} cy={y} r={6} fill="#22C55E" stroke="#F8FAFC" strokeWidth={2} />
          ))}
        </Svg>
      </View>

      {screenPoints.map(([x, y], i) => (
        <CornerHandle key={`handle-${i}`} x={x} y={y} handlers={handlers[i]} />
      ))}

      <View style={styles.footer} pointerEvents="box-none">
        <View style={styles.hintPill}>
          <Ionicons name="move-outline" size={16} color="#fff" />
          <Text style={styles.hintText}>Drag the corners to match the sheet edges</Text>
        </View>
        <View style={styles.buttonsRow}>
          <Pressable style={styles.cancelBtn} onPress={onCancel} accessibilityLabel="Cancel manual crop">
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </Pressable>
          <Pressable
            style={styles.confirmBtn}
            onPress={() => onConfirm(quad)}
            accessibilityLabel="Use this crop"
          >
            <Ionicons name="checkmark" size={18} color="#0B1220" />
            <Text style={styles.confirmBtnText}>Use this crop</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, backgroundColor: '#050A14', zIndex: 30 },
  svgLayer: { ...StyleSheet.absoluteFillObject },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 28,
    alignItems: 'center',
    gap: 14,
  },
  hintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(8,14,28,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  hintText: { color: '#F8FAFC', fontSize: 12, fontWeight: '600' },
  buttonsRow: { flexDirection: 'row', gap: 12 },
  cancelBtn: {
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(226,232,240,0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.24)',
  },
  cancelBtnText: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#E2E8F0',
  },
  confirmBtnText: { color: '#0B1220', fontSize: 14, fontWeight: '800' },
});
