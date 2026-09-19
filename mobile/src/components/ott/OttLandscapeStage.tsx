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

 * render playback rotated so video always appears landscape-fullscreen.

 *

 * Use −90° (counter-clockwise) to match LANDSCAPE_LEFT — the usual phone lock.

 * +90° previously flashed upside-down until the OS finished rotating.

 *

 * Wait briefly for native landscape before applying CSS rotate so we don’t

 * fight the OS on the first frames.

 */

export function OttLandscapeStage({ active, children, style }: Props) {

  const [windowSize, setWindowSize] = useState<Size>(() => Dimensions.get('window'));

  const [parentSize, setParentSize] = useState<Size | null>(null);

  const [allowCssRotate, setAllowCssRotate] = useState(false);



  useEffect(() => {

    const sub = Dimensions.addEventListener('change', ({ window }) => {

      setWindowSize({ width: window.width, height: window.height });

    });

    return () => sub.remove();

  }, []);



  useEffect(() => {

    if (!active) {

      setAllowCssRotate(false);

      return;

    }

    // Give native orientation lock time to widen the window first.

    const timer = setTimeout(() => setAllowCssRotate(true), Platform.OS === 'ios' ? 500 : 350);

    return () => clearTimeout(timer);

  }, [active]);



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

    allowCssRotate &&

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



  // After −90° rotation, swap axes. Offset so the child's center matches the parent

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

          transform: [{ rotate: '-90deg' }],

        }}

      >

        {children}

      </View>

    </View>

  );

}


