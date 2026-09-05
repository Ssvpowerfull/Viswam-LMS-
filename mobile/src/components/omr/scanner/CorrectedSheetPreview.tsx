import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

type Props = {
  previewUri: string;
  onRetake: () => void;
  onScanSheet: () => void;
  raw?: boolean;
  onClose?: () => void;
};

/**
 * Shown after capture, before the sheet is committed: the server-corrected
 * (perspective-warped) image, full-frame, so the teacher can verify all four
 * corners/the whole sheet came through before any answer is accepted. Scan
 * Sheet commits the result already returned alongside correction — it does
 * not capture again or call the server a second time.
 */
export function CorrectedSheetPreview({ previewUri, onRetake, onScanSheet, raw = false, onClose }: Props) {
  return (
    <View style={styles.root}>

      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{raw ? 'Review capture' : 'Corrected OMR sheet'}</Text>
          <Text style={styles.headerSub}>{raw ? 'Keep the header, student details and every answer bubble.' : 'Perspective corrected. Check every edge before continuing.'}</Text>
          {onClose ? <Pressable onPress={onClose} accessibilityLabel="Close scanner" style={{ minHeight: 48, justifyContent: 'center' }}><Text style={styles.headerSub}>Close scanner</Text></Pressable> : null}
        </View>

        {/* Keeps the action bar pinned to the bottom without stretching the buttons. */}
        <Image key={previewUri} source={{ uri: previewUri }} style={{ flex: 1, margin: 16 }} resizeMode="contain" accessibilityLabel={raw ? 'Captured full sheet' : 'Perspective corrected full sheet'} />

        <View style={styles.footer}>
          <Pressable style={styles.retakeBtn} onPress={onRetake} accessibilityLabel="Retake photo">
            <Ionicons name="camera-reverse-outline" size={20} color="#F8FAFC" />
            <Text style={styles.retakeBtnText}>Retake</Text>
          </Pressable>
          <Pressable style={styles.scanBtn} onPress={onScanSheet} accessibilityLabel={raw ? 'Use image and process OMR' : 'Continue with validated results'}>
            <Ionicons name="checkmark-circle" size={20} color="#0B1220" />
            <Text style={styles.scanBtnText}>{raw ? 'Use Image' : 'Continue'}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050A14' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-start',
  },
  header: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: 'rgba(8,14,28,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  headerTitle: { color: '#F8FAFC', fontSize: 16, fontWeight: '800' },
  headerSub: { color: 'rgba(248,250,252,0.75)', fontSize: 12, fontWeight: '500', marginTop: 2 },
  spacer: { flex: 1 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  retakeBtn: {
    flex: 1,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(226,232,240,0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.24)',
    borderRadius: 14,
  },
  retakeBtnText: { color: '#F8FAFC', fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
  scanBtn: {
    flex: 1.15,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
  },
  scanBtnText: { color: '#0B1220', fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
});
