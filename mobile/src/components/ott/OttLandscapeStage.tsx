import { useEffect, useState, type ReactNode } from 'react';
import { Dimensions, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { isDeviceLandscape } from '@/src/lib/app-orientation';

type Props = {
  active: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * On iOS, when the OS refuses to rotate (rotation lock, react-native-screens conflicts),
 * render playback rotated 90° so video always appears landscape-fullscreen.
 */
export function OttLandscapeStage({ active, children, style }: Props) {
  const [windowSize, setWindowSize] = useState(() => Dimensions.get('window'));
  const [physicalLandscape, setPhysicalLandscape] = useState(false);

  useEffect(() => {
    const sub = Dimensions.addEventListener('change', ({ window }) => {
      setWindowSize(window);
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
  }, [active, windowSize.width, windowSize.height]);

  const visualLandscape = active && Platform.OS === 'ios' && !physicalLandscape;
  const { width, height } = windowSize;

  if (!visualLandscape) {
    return (
      <View style={[{ flex: 1, backgroundColor: '#000' }, style]}>
        {children}
      </View>
    );
  }

  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: '#000',
          justifyContent: 'center',
          alignItems: 'center',
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <View
        style={{
          width: height,
          height: width,
          transform: [{ rotate: '90deg' }],
        }}
      >
        {children}
      </View>
    </View>
  );
}
