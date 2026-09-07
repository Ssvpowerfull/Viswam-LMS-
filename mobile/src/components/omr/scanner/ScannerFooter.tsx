import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
type Props = {
  needsRetake: boolean; showShutter: boolean; busy: boolean; statusText: string;
  ready: boolean; canAdjust: boolean;
  onShutter: () => void; onRetake: () => void; onAdjustCorners: () => void;
  onImportImage: () => void; onImportFile: () => void;
};
export function ScannerFooter(p: Props) {
  if (p.needsRetake) return <View style={styles.row}>
    <Pressable style={styles.action} onPress={p.onRetake}><Ionicons name="camera-reverse-outline" size={24} color="#5EEAD4" /><Text style={styles.label}>Retake</Text></Pressable>
    {p.canAdjust ? <Pressable style={styles.action} onPress={p.onAdjustCorners}><Ionicons name="crop-outline" size={24} color="#fff" /><Text style={styles.label}>Adjust corners</Text></Pressable> : null}
  </View>;
  return <View style={styles.root}>
    {p.busy ? <ActivityIndicator color="#5EEAD4" /> : null}
    {p.showShutter ? <>
      <View style={styles.row}>
        <Pressable disabled={p.busy} style={styles.action} onPress={p.onImportImage} accessibilityLabel="Import image from photos"><Ionicons name="images-outline" size={26} color="#fff" /><Text style={styles.label}>Import Image</Text></Pressable>
        <Pressable disabled={!p.ready || p.busy} accessibilityRole="button" accessibilityLabel="Capture sheet manually" accessibilityState={{ disabled: !p.ready || p.busy }} onPress={p.onShutter} style={[styles.shutter, (!p.ready || p.busy) && { opacity: 0.45 }]}><View style={styles.inner}><Ionicons name="camera" size={28} color="#0F172A" /></View></Pressable>
        <Pressable disabled={p.busy} style={styles.action} onPress={p.onImportFile} accessibilityLabel="Import an image file"><Ionicons name="document-outline" size={26} color="#fff" /><Text style={styles.label}>Import File</Text></Pressable>
      </View>
    </> : null}
  </View>;
}
const styles = StyleSheet.create({
  root: { width: '100%', gap: 16, alignItems: 'center' },
  row: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly', gap: 10 },
  action: { flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 8 },
  label: { color: '#fff', fontSize: 12, textAlign: 'center', fontWeight: '600' },
  hint: { color: '#CBD5E1', fontSize: 11, letterSpacing: 0.8, textAlign: 'center' },
  sub: { color: '#94A3B8', fontSize: 12, textAlign: 'center' },
  shutter: { width: 80, height: 80, borderRadius: 40, borderWidth: 3, borderColor: '#fff', padding: 6 },
  inner: { flex: 1, borderRadius: 36, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
});
