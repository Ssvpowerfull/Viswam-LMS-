import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/Colors';

type Props = {
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
};

export function LoadingView({ label = 'Loading…', icon }: Props) {
  return (
    <View style={styles.wrap}>
      {icon ? <Ionicons name={icon} size={36} color={Colors.primary} style={styles.icon} /> : null}
      <ActivityIndicator size="large" color={Colors.primary} />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
    gap: 12,
  },
  icon: { opacity: 0.45, marginBottom: 4 },
  label: { color: Colors.muted, fontSize: 14 },
});
