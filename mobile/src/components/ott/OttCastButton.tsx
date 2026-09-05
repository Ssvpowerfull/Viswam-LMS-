import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { Alert, Dimensions, Platform, StyleSheet, View } from 'react-native';
import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoAirPlayButton } from 'expo-video';
import GoogleCast, { CastButton, CastState, useCastState } from 'react-native-google-cast';
import { OttCastMediaLoader } from '@/src/components/ott/OttCastMediaLoader';
import { ensureOttCastDiscovery, resetOttCastDiscoveryFlag } from '@/src/lib/ott-cast-discovery';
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
    return 'Cast needs a direct video stream (HTTPS). If you only see an embedded player, open the video in Viswam OTT instead.';
  }
  const networkHint =
    'Phone and TV must be on the same Wi‑Fi. On iPhone, allow Local Network access for SkillHour in Settings if no devices appear.';
  if (embedMode) {
    return Platform.OS === 'ios'
      ? `Tap Cast to pick a TV, or use AirPlay in the player. ${networkHint}`
      : `Tap Cast to pick a Chromecast or Cast TV. ${networkHint}`;
  }
  if (Platform.OS === 'ios') {
    return `Use AirPlay for Apple TV, or Cast for Chromecast. ${networkHint}`;
  }
  return `Tap Cast to choose a Chromecast or Cast-enabled TV. ${networkHint}`;
}

/**
 * Renders the animated Cast icon but handles the tap in JS so the picker opens
 * even when the native MediaRouteButton fails to receive touches (common on
 * Android + New Architecture builds).
 */
function GoogleCastControl({
  castUrl,
  title,
  posterUrl,
  onHelp,
}: {
  castUrl: string;
  title?: string;
  posterUrl?: string;
  onHelp: () => void;
}) {
  const castState = useCastState();

  const openCastPicker = async () => {
    if (castState == null || castState === CastState.NO_DEVICES_AVAILABLE) {
      // Kick discovery again - it may have failed or been skipped on first mount.
      resetOttCastDiscoveryFlag();
      void ensureOttCastDiscovery();
    }
    try {
      const shown = await GoogleCast.showCastDialog();
      if (!shown) onHelp();
    } catch {
      onHelp();
    }
  };

  return (
    <>
      <OttCastMediaLoader mediaUrl={castUrl} title={title} posterUrl={posterUrl} />
      <Pressable
        style={styles.castBtnShell}
        accessibilityRole="button"
        accessibilityLabel="Cast to TV"
        onPress={() => void openCastPicker()}
      >
        <View pointerEvents="none">
          <CastButton style={styles.googleCastBtn} tintColor="#ffffff" />
        </View>
      </Pressable>
    </>
  );
}

/**
 * Cast control - top-right, away from back.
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

  useEffect(() => {
    if (visible) void ensureOttCastDiscovery();
  }, [visible]);

  if (!visible) return null;

  const anchor = (() => {
    const { width, height } = Dimensions.get('window');
    const fakeLandscape = height > width;
    if (fakeLandscape) {
      return {
        top: Math.max(insets.left, insets.right, 12) + 4,
        right: Math.max(insets.top, 10) + 8,
      };
    }
    return {
      top: Math.max(insets.top, 10) + 6,
      right: Math.max(insets.right, 10) + 8,
    };
  })();

  const castUrl = isCastableStreamUrl(mediaUrl) ? mediaUrl : null;
  const googleCastReady = isGoogleCastNativeAvailable();
  const showGoogleCast = googleCastReady && Boolean(castUrl);

  const showCastHelp = () => {
    Alert.alert(
      'Cast to TV',
      castHelpMessage(embedMode, Boolean(castUrl), offlineDownload, castPreparing),
    );
  };

  const googleCastControl = showGoogleCast && castUrl ? (
    <GoogleCastControl
      castUrl={castUrl}
      title={title}
      posterUrl={posterUrl}
      onHelp={showCastHelp}
    />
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
