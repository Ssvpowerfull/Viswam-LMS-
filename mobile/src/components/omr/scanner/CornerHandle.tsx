import { StyleSheet, View, type GestureResponderHandlers } from 'react-native';

const SIZE = 32;

type Props = {
  /** Screen-space pixel position (already scaled/offset by the caller). */
  x: number;
  y: number;
  handlers: GestureResponderHandlers;
};

/** One draggable corner handle — purely visual + gesture surface, no drag
 * math of its own (see useCornerDrag). */
export function CornerHandle({ x, y, handlers }: Props) {
  return <View {...handlers} style={[styles.handle, { left: x - SIZE / 2, top: y - SIZE / 2 }]} />;
}

const styles = StyleSheet.create({
  handle: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: 'rgba(34,197,94,0.28)',
    borderWidth: 3,
    borderColor: '#22C55E',
  },
});
