import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { VideoAirPlayButton } from 'expo-video';

type Props = {
  /** When false, nothing is rendered (e.g. school screen-protection policy). */
  visible?: boolean;
  /** Android: enter fullscreen so user can access Cast from the system player. */
  onEnterFullscreen?: () => Promise<void>;
  /** Bunny / WebView embed — in-player cast controls. */
  embedMode?: boolean;
};

/**
 * Cast control for OTT playback.
 * iOS: native AirPlay route picker (expo-video).
 * Android native: fullscreen ExoPlayer (Cast via Quick Settings / notification).
 * Embed: hint to use cast inside the online player.
 */
export function OttCastButton({
  visible = true,
  onEnterFullscreen,
  embedMode = false,
}: Props) {
  if (!visible) return null;

  if (embedMode) {
    return (
      <Pressable
        style={styles.androidBtn}
        accessibilityRole="button"
        accessibilityLabel="Cast to TV"
        onPress={() => {
          Alert.alert(
            'Cast to TV',
            Platform.OS === 'ios'
              ? 'Tap the video, then use the AirPlay icon in the player controls to stream to your TV.'
              : 'Tap the video, then use Cast from the player menu or your device Quick Settings.',
          );
        }}
      >
        <Ionicons name="tv-outline" size={22} color="#fff" />
      </Pressable>
    );
  }

  if (Platform.OS === 'ios') {
    return (
      <View style={styles.wrap} pointerEvents="box-none">
        <VideoAirPlayButton
          tint="#ffffff"
          activeTint="#6ee7b7"
          prioritizeVideoDevices
          style={styles.airplay}
        />
      </View>
    );
  }

  if (Platform.OS === 'android') {
    return (
      <Pressable
        style={styles.androidBtn}
        accessibilityRole="button"
        accessibilityLabel="Cast to TV"
        onPress={() => {
          void (async () => {
            try {
              if (onEnterFullscreen) {
                await onEnterFullscreen();
                return;
              }
              Alert.alert(
                'Cast to TV',
                'Open fullscreen, then use your device Cast icon (Quick Settings or notification) to send video to your TV.',
              );
            } catch {
              Alert.alert(
                'Cast to TV',
                'Use your device Cast icon in Quick Settings while the video is playing.',
              );
            }
          })();
        }}
      >
        <Ionicons name="tv-outline" size={22} color="#fff" />
      </Pressable>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    bottom: 20,
    right: 16,
    zIndex: 190,
    elevation: 190,
  },
  airplay: {
    width: 44,
    height: 44,
  },
  androidBtn: {
    position: 'absolute',
    bottom: 20,
    right: 16,
    zIndex: 190,
    elevation: 190,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
});
