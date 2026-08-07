import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

type Props = {
  needsRetake: boolean;
  showShutter: boolean;
  busy: boolean;
  statusText: string;
  onShutter: () => void;
  onRetake: () => void;
  onAdjustCorners: () => void;
};

/** Bottom control area: either the Retake/Adjust-corners pair (after a
 * rejected capture) or the status pill + shutter (while idle/processing).
 * Split out from OmrDocumentScanner so the composition root stays focused
 * on wiring modules together, not button layout. */
export function ScannerFooter({
  needsRetake,
  showShutter,
  busy,
  statusText,
  onShutter,
  onRetake,
  onAdjustCorners,
}: Props) {
  if (needsRetake) {
    return (
      <View style={styles.retakeRow}>
        <Pressable style={styles.retakeBtn} onPress={onRetake} accessibilityLabel="Retake photo">
          <Ionicons name="camera-reverse-outline" size={22} color="#0B1220" />
          <Text style={styles.retakeBtnText}>Retake</Text>
        </Pressable>
        <Pressable style={styles.manualBtn} onPress={onAdjustCorners} accessibilityLabel="Adjust corners manually">
          <Ionicons name="move-outline" size={20} color="#F8FAFC" />
          <Text style={styles.manualBtnText}>Adjust corners</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <>
      <View style={styles.statusPill}>
        {busy ? <ActivityIndicator color="#fff" size="small" style={{ marginRight: 10 }} /> : null}
        <Text style={styles.statusText}>{statusText}</Text>
      </View>
      {showShutter ? (
        <Pressable style={styles.shutterOuter} onPress={onShutter} accessibilityLabel="Capture OMR sheet">
          <View style={styles.shutterInner} />
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  statusPill: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(8,14,28,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 999,
  },
  statusText: { color: '#fff', fontSize: 13, fontWeight: '700', flexShrink: 1, lineHeight: 18 },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 5,
    borderColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#FFFFFF' },
  retakeRow: { flexDirection: 'row', gap: 12 },
  retakeBtn: {
    minWidth: 150,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 22,
    paddingVertical: 15,
    borderRadius: 16,
  },
  retakeBtnText: { color: '#0B1220', fontSize: 16, fontWeight: '800', letterSpacing: 0.2 },
  manualBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(226,232,240,0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.24)',
    paddingHorizontal: 18,
    paddingVertical: 15,
    borderRadius: 16,
  },
  manualBtnText: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
});
