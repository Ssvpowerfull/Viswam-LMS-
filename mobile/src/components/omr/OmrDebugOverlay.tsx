import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polygon } from 'react-native-svg';
import type { OmrQuickCheckOverlay, OmrQuickCheckStage } from '@/src/lib/omr-api';

type Props = {
  width: number;
  height: number;
  stages?: OmrQuickCheckStage[];
  overlay?: OmrQuickCheckOverlay | null;
  blockingStage?: string | null;
  status?: string;
  message?: string | null;
};

/** Maps normalized image coords (0..1) onto the camera preview using "cover"
 * scaling so the debug drawing lines up with what the lens sees. */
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

export function OmrDebugOverlay({
  width,
  height,
  stages,
  overlay,
  blockingStage,
  status,
  message,
}: Props) {
  if (!width || !height) return null;

  const imgW = overlay?.imageWidth || 0;
  const imgH = overlay?.imageHeight || 0;
  const docPts = quadPoints(overlay?.documentQuad, width, height, imgW, imgH);
  const perspPts = quadPoints(overlay?.perspectiveQuad, width, height, imgW, imgH);
  const markers = overlay?.cornerMarkers || [];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        {docPts ? (
          <Polygon
            points={docPts}
            stroke="#4FC3F7"
            strokeWidth={2.5}
            fill="rgba(79,195,247,0.12)"
            strokeDasharray="6 4"
          />
        ) : null}
        {perspPts && perspPts !== docPts ? (
          <Polygon points={perspPts} stroke="#F5C242" strokeWidth={2} fill="transparent" />
        ) : null}

        {markers.map((c) => {
          const expected = coverMap(c.x, c.y, width, height, imgW, imgH);
          const detected =
            c.detectedX != null && c.detectedY != null
              ? coverMap(c.detectedX, c.detectedY, width, height, imgW, imgH)
              : null;
          const color = c.found ? '#2ECC71' : '#E74C3C';
          return (
            <Fragment key={c.id}>
              <Circle
                cx={expected.x}
                cy={expected.y}
                r={10}
                stroke={color}
                strokeWidth={2}
                fill="transparent"
              />
              <Circle cx={expected.x} cy={expected.y} r={3} fill={color} />
              {detected ? (
                <>
                  <Circle cx={detected.x} cy={detected.y} r={5} fill={color} opacity={0.85} />
                  <Line
                    x1={expected.x}
                    y1={expected.y}
                    x2={detected.x}
                    y2={detected.y}
                    stroke={color}
                    strokeWidth={1.5}
                    strokeDasharray="3 2"
                  />
                </>
              ) : null}
            </Fragment>
          );
        })}
      </Svg>

      {markers.map((c) => {
        const expected = coverMap(c.x, c.y, width, height, imgW, imgH);
        return (
          <Text
            key={`lbl-${c.id}`}
            style={[
              styles.cornerLabel,
              {
                left: expected.x + 12,
                top: expected.y - 8,
                color: c.found ? '#2ECC71' : '#E74C3C',
              },
            ]}
          >
            {c.id.toUpperCase()}
          </Text>
        );
      })}

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>
          Pipeline {status ? `· ${status}` : ''}
          {blockingStage ? ` · blocked: ${blockingStage}` : ''}
        </Text>
        {(stages || []).map((s) => (
          <View key={s.id} style={styles.stageRow}>
            <Text style={[styles.stageBadge, s.pass ? styles.pass : styles.fail]}>
              {s.pass ? 'PASS' : 'FAIL'}
            </Text>
            <View style={styles.stageTextWrap}>
              <Text style={styles.stageLabel}>{s.label}</Text>
              {s.detail ? (
                <Text style={styles.stageDetail} numberOfLines={2}>
                  {s.detail}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
        {!stages?.length ? (
          <Text style={styles.stageDetail}>
            {message || 'Waiting for first quick-check…'}
          </Text>
        ) : null}
        {message && stages?.length ? (
          <Text style={styles.stageDetail} numberOfLines={3}>
            {message}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 78,
    backgroundColor: 'rgba(0,0,0,0.72)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
  },
  panelTitle: {
    color: '#F5C242',
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 2,
  },
  stageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  stageBadge: {
    fontSize: 10,
    fontWeight: '800',
    width: 36,
    textAlign: 'center',
    paddingVertical: 1,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 1,
  },
  pass: { color: '#0B1220', backgroundColor: '#2ECC71' },
  fail: { color: '#fff', backgroundColor: '#E74C3C' },
  stageTextWrap: { flex: 1 },
  stageLabel: { color: '#fff', fontSize: 11, fontWeight: '700' },
  stageDetail: { color: 'rgba(255,255,255,0.7)', fontSize: 10, lineHeight: 13 },
  cornerLabel: {
    position: 'absolute',
    fontSize: 10,
    fontWeight: '800',
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
    overflow: 'hidden',
  },
});
