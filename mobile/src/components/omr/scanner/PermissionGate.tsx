import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

type Props = {
  onRequest: () => void;
  onCancel: () => void;
  canAskAgain?: boolean;
};

/** Camera-permission-not-granted screen — split out so OmrDocumentScanner's
 * main render path isn't cluttered with a one-time permission prompt. */
export function PermissionGate({ onRequest, onCancel, canAskAgain = true }: Props) {
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.box}>
        <Ionicons name="camera-outline" size={36} color="#E8F1FF" />
        <Text style={styles.title}>Camera access</Text>
        <Text style={styles.text}>Allow the camera so teachers can scan OMR answer sheets.</Text>
        <Pressable style={styles.allowBtn} onPress={canAskAgain ? onRequest : () => void Linking.openSettings()}>
          <Text style={styles.allowBtnText}>{canAskAgain ? 'Allow camera' : 'Open Settings'}</Text>
        </Pressable>
        <Pressable style={styles.cancel} onPress={onCancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050A14' },
  box: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 32 },
  title: { color: '#F8FAFC', fontSize: 20, fontWeight: '800' },
  text: { color: 'rgba(248,250,252,0.75)', fontSize: 15, textAlign: 'center', lineHeight: 22 },
  allowBtn: { marginTop: 8, backgroundColor: '#E2E8F0', paddingHorizontal: 22, paddingVertical: 13, borderRadius: 14 },
  allowBtnText: { color: '#0B1220', fontWeight: '800', fontSize: 14 },
  cancel: { paddingVertical: 10 },
  cancelText: { color: 'rgba(255,255,255,0.65)', fontSize: 13, fontWeight: '600' },
});
