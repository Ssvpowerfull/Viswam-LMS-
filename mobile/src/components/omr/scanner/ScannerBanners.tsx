import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ScannerState } from './ScannerStateMachine';
import { networkErrorMessage } from './QualityValidator';

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  success: 'checkmark-circle',
  warn: 'warning-outline',
  danger: 'alert-circle',
};

type Props = {
  banner: ScannerState['banner'];
};

/** Renders the phase-driven status banner (success / warning / danger),
 * kept as its own component so OmrDocumentScanner's JSX stays focused on
 * layout, not banner-copy branching. */
export function ScannerBanners({ banner }: Props) {
  if (!banner) return null;
  const friendly = banner.kind === 'danger' ? networkErrorMessage(banner.message) || banner.message : banner.message;

  return (
    <View style={[styles.banner, styles[banner.kind]]}>
      <Ionicons name={ICONS[banner.kind] || 'information-circle-outline'} size={18} color="#fff" />
      <View style={styles.textWrap}>
        <Text style={styles.text}>{friendly}</Text>
        {banner.sub ? <Text style={styles.sub}>{banner.sub}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: 20,
    marginBottom: 10,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  success: { backgroundColor: 'rgba(6,95,70,0.92)' },
  warn: { backgroundColor: 'rgba(180,120,20,0.92)' },
  danger: { backgroundColor: 'rgba(185,28,28,0.92)' },
  textWrap: { flex: 1, gap: 2 },
  text: { color: '#fff', fontSize: 13, fontWeight: '700', lineHeight: 18, flexShrink: 1 },
  sub: { color: 'rgba(255,255,255,0.82)', fontSize: 12, fontWeight: '500' },
});
