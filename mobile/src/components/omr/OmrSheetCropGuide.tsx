import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

/** Template portrait ratio (canonicalWidth / canonicalHeight). */
const FRAME_ASPECT = 1654 / 2339;
/** Adobe Scan–style guide: large enough to aim at, not so large the user must
 * press the phone against the desk. The camera never zooms (fixed native
 * 1×, see OmrCaptureCamera's CAMERA_ZOOM) — the teacher fills this window by
 * physically moving closer, not by digital/software zoom. */
const FRAME_WIDTH_FRAC = 0.78;
const FRAME_MAX_HEIGHT_FRAC = 0.72;

/**
 * Live framing aid: dim everything outside an A4-ish portrait window so teachers
 * fill the frame with the sheet. The actual crop is still done server-side from
 * the detected sheet quad (perspective warp) — this only guides the capture.
 */
export function OmrSheetCropGuide() {
  const { width: winW, height: winH } = useWindowDimensions();
  let frameW = winW * FRAME_WIDTH_FRAC;
  let frameH = frameW / FRAME_ASPECT;
  if (frameH > winH * FRAME_MAX_HEIGHT_FRAC) {
    frameH = winH * FRAME_MAX_HEIGHT_FRAC;
    frameW = frameH * FRAME_ASPECT;
  }
  const top = (winH - frameH) / 2;
  const left = (winW - frameW) / 2;
  const bottom = top + frameH;
  const right = left + frameW;

  return (
    <View style={styles.root} pointerEvents="none">
      <View style={[styles.dim, { top: 0, left: 0, right: 0, height: top }]} />
      <View style={[styles.dim, { top: bottom, left: 0, right: 0, bottom: 0 }]} />
      <View style={[styles.dim, { top, left: 0, width: left, height: frameH }]} />
      <View style={[styles.dim, { top, left: right, right: 0, height: frameH }]} />

      <View
        style={[
          styles.frame,
          { top, left, width: frameW, height: frameH },
        ]}
      >
        <View style={[styles.corner, styles.tl]} />
        <View style={[styles.corner, styles.tr]} />
        <View style={[styles.corner, styles.bl]} />
        <View style={[styles.corner, styles.br]} />
        <Text style={styles.hint}>Keep the full sheet inside the frame</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5,
  },
  dim: {
    position: 'absolute',
    backgroundColor: 'rgba(5,10,20,0.48)',
  },
  frame: {
    position: 'absolute',
    borderColor: 'rgba(255,255,255,0.82)',
    borderWidth: 1.5,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 14,
  },
  hint: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  corner: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderColor: '#F8FAFC',
  },
  tl: { top: -1, left: -1, borderTopWidth: 3, borderLeftWidth: 3 },
  tr: { top: -1, right: -1, borderTopWidth: 3, borderRightWidth: 3 },
  bl: { bottom: -1, left: -1, borderBottomWidth: 3, borderLeftWidth: 3 },
  br: { bottom: -1, right: -1, borderBottomWidth: 3, borderRightWidth: 3 },
});
