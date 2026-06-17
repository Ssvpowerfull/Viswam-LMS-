import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoAirPlayButton } from 'expo-video';
import { CastButton } from 'react-native-google-cast';
import { OttCastMediaLoader } from '@/src/components/ott/OttCastMediaLoader';
import { isCastableStreamUrl, isGoogleCastNativeAvailable } from '@/src/lib/ott-cast-media';

type Props = {
  visible?: boolean;
  embedMode?: boolean;
  mediaUrl?: string | null;
  title?: string;
  posterUrl?: string;
  /** True when playing a downloaded offline file (enables LAN cast help text). */
  offlineDownload?: boolean;
  /** True while resolving a castable URL for an offline file. */
  castPreparing?: boolean;
};

function castHelpMessage(
  embedMode: boolean,
  hasStream: boolean,
  offlineDownload: boolean,
  castPreparing: boolean,
) {
  if (!isGoogleCastNativeAvailable()) {
    return 'Install the SkillHour app build (not Expo Go) to use one-tap Cast. Expo Go does not include Chromecast.';
  }
  if (!hasStream) {
    if (offlineDownload) {
      if (castPreparing) {
        return 'Preparing your download for Cast. Keep Wi‑Fi on and use the same network as your TV.';
      }
      return 'Could not prepare Cast for this download. Connect to Wi‑Fi on the same network as your Chromecast, then try again.';
    }
    return 'Cast works for online streams. Downloaded offline videos play on this device only.';
  }
  if (embedMode) {
    return Platform.OS === 'ios'
      ? 'Tap the Cast button to pick a TV, or use AirPlay in the player controls.'
      : 'Tap the Cast button to pick a Chromecast or smart TV on your Wi‑Fi.';
  }
  if (Platform.OS === 'ios') {
    return 'Use AirPlay for Apple TV, or the Cast button for Chromecast devices.';
  }
  return 'Tap the Cast button to choose a Chromecast or Cast-enabled TV on your Wi‑Fi.';
}

/**
 * Cast control — top-right, away from back.
 * iOS: AirPlay + Chromecast when native build includes Google Cast.
 * Android: native Cast device picker (Chromecast / Cast TV).
 */
export function OttCastButton({
  visible = true,
  embedMode = false,
  mediaUrl,
  title,
  posterUrl,
  offlineDownload = false,
  castPreparing = false,
}: Props) {
  const insets = useSafeAreaInsets();

  if (!visible) return null;

  const anchor = {
    top: Math.max(insets.top, 10) + 6,
    right: Math.max(insets.right, 10) + 8,
  };

  const castUrl = isCastableStreamUrl(mediaUrl) ? mediaUrl : null;
  const googleCastReady = isGoogleCastNativeAvailable();
  const showGoogleCast = googleCastReady && Boolean(castUrl);

  const showCastHelp = () => {
    Alert.alert(
      'Cast to TV',
      castHelpMessage(embedMode, Boolean(castUrl), offlineDownload, castPreparing),
    );
  };

  const googleCastControl = showGoogleCast ? (
    <>
      {castUrl ? (
        <OttCastMediaLoader mediaUrl={castUrl} title={title} posterUrl={posterUrl} />
      ) : null}
      <View style={styles.castBtnShell}>
        <CastButton style={styles.googleCastBtn} tintColor="#ffffff" />
      </View>
    </>
  ) : (
    <Pressable
      style={styles.castBtnShell}
      accessibilityRole="button"
      accessibilityLabel="Cast to TV"
      onPress={showCastHelp}
    >
      <Ionicons name="tv-outline" size={22} color="#fff" />
    </Pressable>
  );

  if (Platform.OS === 'ios' && !embedMode) {
    return (
      <View style={[styles.row, anchor]} pointerEvents="box-none">
        <View style={styles.airplayShell}>
          <VideoAirPlayButton
            tint="#ffffff"
            activeTint="#6ee7b7"
            prioritizeVideoDevices
            style={styles.airplay}
          />
        </View>
        {googleCastControl}
      </View>
    );
  }

  return <View style={[styles.wrap, anchor]}>{googleCastControl}</View>;
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    zIndex: 210,
    elevation: 210,
  },
  row: {
    position: 'absolute',
    zIndex: 210,
    elevation: 210,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  airplayShell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    overflow: 'hidden',
  },
  airplay: {
    width: 44,
    height: 44,
  },
  castBtnShell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    overflow: 'hidden',
  },
  googleCastBtn: {
    width: 44,
    height: 44,
  },
});
