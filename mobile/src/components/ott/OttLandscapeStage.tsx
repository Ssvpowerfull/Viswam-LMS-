import { useEffect, useState, type ReactNode } from 'react';
import {
  Dimensions,
  Platform,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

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
 *
 * Use the measured box (width vs height), not ScreenOrientation. The orientation API
 * often reports landscape before the modal layout actually becomes wide, which leaves
 * the TextureView playing outside the visible frame on open.
 */
export function OttLandscapeStage({ active, children, style }: Props) {
  const [windowSize, setWindowSize] = useState<Size>(() => Dimensions.get('window'));
  const [parentSize, setParentSize] = useState<Size | null>(null);

  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => {
      setWindowSize({ width: window.width, height: window.height });
    });
    return () => sub.remove();
  }, []);

  const onParentLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width <= 0 || height <= 0) return;
    setParentSize((prev) =>
      prev && prev.width === width && prev.height === height ? prev : { width, height },
    );
  };

  const layout = parentSize ?? windowSize;
  const layoutIsPortrait = layout.height > layout.width;
  // Keep a landscape surface until the modal box is actually wider than tall.
  const visualLandscape =
    active &&
    layoutIsPortrait &&
    !Platform.isTV &&
    (Platform.OS === 'ios' || Platform.OS === 'android');

  if (!visualLandscape) {
    return (
      <View style={[{ flex: 1, backgroundColor: '#000', overflow: 'hidden' }, style]} onLayout={onParentLayout}>
        {children}
      </View>
    );
  }

  // After 90° rotation, swap axes. Offset so the child's center matches the parent
  // center — otherwise the oversized video view lays out from top-left and plays
  // out of frame until native landscape kicks in.
  const rotatedWidth = layout.height;
  const rotatedHeight = layout.width;

  return (
    <View
      onLayout={onParentLayout}
      style={[
        {
          flex: 1,
          backgroundColor: '#000',
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <View
        style={{
          position: 'absolute',
          width: rotatedWidth,
          height: rotatedHeight,
          left: (layout.width - rotatedWidth) / 2,
          top: (layout.height - rotatedHeight) / 2,
          transform: [{ rotate: '90deg' }],
        }}
      >
        {children}
      </View>
    </View>
  );
}
