import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/** NEW-CAST-01: covers the paused phone video while the TV plays; the controls on top drive the TV. */
export function OttOnTvOverlay({ name, volume }: { name: string; volume?: number }) {
  return (
    <View style={styles.cover} accessibilityLiveRegion="polite" accessible accessibilityLabel={`Playing on ${name}`}>
      <Ionicons name="tv-outline" size={48} color="#fff" />
      <Text style={styles.title}>Playing on {name}</Text>
      {volume != null && <Text style={styles.hint}>TV volume {Math.round(volume * 100)}%</Text>}
      <Text style={styles.hint}>Use the controls to play, pause or skip on the TV.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 24,
    backgroundColor: 'rgba(0,0,0,0.88)',
  },
  title: { color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center' },
  hint: { color: 'rgba(255,255,255,0.75)', fontSize: 14, textAlign: 'center' },
});
