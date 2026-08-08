import { useEffect, useState, type ReactNode } from 'react';
import {
  Dimensions,
  Platform,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { isDeviceLandscape } from '@/src/lib/app-orientation';

type Props = {
  active: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

type Size = { width: number; height: number };

/**
 * When the OS refuses to rotate (rotation lock / Android + react-native-screens conflicts),
 * render playback rotated 90° so video always appears landscape-fullscreen.
 *
 * Size the rotated child from the parent’s measured layout — not Dimensions alone —
 * so status-bar / modal mismatches don’t clip the top of the video.
 */
export function OttLandscapeStage({ active, children, style }: Props) {
  const [windowSize, setWindowSize] = useState<Size>(() => Dimensions.get('window'));
  const [parentSize, setParentSize] = useState<Size | null>(null);
  const [physicalLandscape, setPhysicalLandscape] = useState(false);

  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => {
      setWindowSize({ width: window.width, height: window.height });
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!active) {
      setPhysicalLandscape(false);
      return;
    }

    let cancelled = false;
    const refresh = async () => {
      if (!cancelled) {
        setPhysicalLandscape(await isDeviceLandscape());
      }
    };

    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 400);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active, windowSize.width, windowSize.height, parentSize?.width, parentSize?.height]);

  const onParentLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    setParentSize((prev) =>
      prev && prev.width === width && prev.height === height ? prev : { width, height },
    );
  };

  // Phones that refuse OS rotation (common on Android + some iOS locks) still need a
  // landscape playback surface — otherwise contain letterboxing crops the frame.
  const visualLandscape =
    active && !physicalLandscape && !Platform.isTV && (Platform.OS === 'ios' || Platform.OS === 'android');
  const layout = parentSize ?? windowSize;

  if (!visualLandscape) {
    return (
      <View style={[{ flex: 1, backgroundColor: '#000' }, style]} onLayout={onParentLayout}>
        {children}
      </View>
    );
  }

  // After 90° rotation, swap axes so the child fills the measured parent without clipping.
  const rotatedWidth = layout.height;
  const rotatedHeight = layout.width;

  return (
    <View
      onLayout={onParentLayout}
      style={[
        {
          flex: 1,
          backgroundColor: '#000',
          justifyContent: 'center',
          alignItems: 'center',
        },
        style,
      ]}
    >
      <View
        style={{
          width: rotatedWidth,
          height: rotatedHeight,
          transform: [{ rotate: '90deg' }],
        }}
      >
        {children}
      </View>
    </View>
  );
}
