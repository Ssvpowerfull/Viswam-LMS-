import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polygon, Path } from 'react-native-svg';
import type { OmrLiveOverlay } from '@/src/lib/omr-api';

type Props = {
  overlay?: OmrLiveOverlay | null;
  allCornersFound: boolean;
  confidence?: number | null;
  ready?: boolean;
};

/** Neutral framing guide is distinct from the measured document boundary. */
export function CaptureOverlay({ overlay, allCornersFound, confidence, ready = false }: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const pulse = useRef(new Animated.Value(0.65)).current;
  useEffect(() => {
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.65, duration: 700, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [pulse]);
  const { width: w, height: h } = size;
  const detected = allCornersFound && (confidence ?? 0) >= 0.35 && overlay?.documentQuad?.length === 4;
  const color = ready ? '#4ADE80' : '#FBBF24';
  const scale = overlay ? Math.max(w / overlay.imageWidth, h / overlay.imageHeight) : 1;
  const dw = (overlay?.imageWidth ?? w) * scale;
  const dh = (overlay?.imageHeight ?? h) * scale;
  const points = detected ? overlay!.documentQuad.map(([x, y]) => [(w - dw) / 2 + x * dw, (h - dh) / 2 + y * dh]) : [];
  const gw = Math.min(w * 0.84, h * 0.82 * 0.707);
  const gh = gw / 0.707;
  const x = (w - gw) / 2, y = (h - gh) / 2;
  const c = 26;
  return (
    <View pointerEvents="none" style={styles.root} onLayout={e => setSize(e.nativeEvent.layout)}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: pulse }]}>
        <Svg width={w} height={h}>
          {detected ? <>
            <Polygon points={points.map(p => p.join(',')).join(' ')} fill={ready ? 'rgba(34,197,94,0.18)' : 'rgba(251,191,36,0.05)'} stroke={color} strokeWidth={3} />
            {points.map(([cx, cy], i) => <Circle key={i} cx={cx} cy={cy} r={6} fill={color} stroke="#fff" strokeWidth={2} />)}
          </> : <Path d={`M${x},${y+c} V${y} H${x+c} M${x+gw-c},${y} H${x+gw} V${y+c} M${x+gw},${y+gh-c} V${y+gh} H${x+gw-c} M${x+c},${y+gh} H${x} V${y+gh-c}`} fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth={3} strokeLinecap="round" />}
        </Svg>
      </Animated.View>
    </View>
  );
}
const styles = StyleSheet.create({ root: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 6 } });
