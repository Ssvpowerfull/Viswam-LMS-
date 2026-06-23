import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

type Props = {
  /** When false, nothing is rendered. */
  visible?: boolean;
};

/** Shown on OTT players when screen capture / casting protection is active for the school. */
export function OttScreenProtectionBadge({ visible = true }: Props) {
  if (!visible) return null;
  return (
    <View style={styles.badge} pointerEvents="none" accessibilityLabel="Screen sharing blocked">
      <Ionicons name="shield-checkmark" size={14} color="#6ee7b7" />
      <Text style={styles.text}>Screenshot blocked</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    zIndex: 180,
    elevation: 180,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(110, 231, 183, 0.35)',
  },
  text: {
    color: '#ecfdf5',
    fontSize: 12,
    fontWeight: '700',
  },
});
