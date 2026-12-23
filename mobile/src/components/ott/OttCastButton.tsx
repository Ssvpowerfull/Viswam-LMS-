import { castChoices } from '@/src/lib/ott-cloud-cast';
import { connectRelay, listRegisteredCastDevices } from '@/src/lib/ott-cloud-relay';
import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { Alert, Dimensions, Platform, StyleSheet, View } from 'react-native';
import { useEffect, useRef } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoAirPlayButton } from 'expo-video';
import GoogleCast, {
  CastButton,
  CastState,
  useCastState,
  useDevices,
  useRemoteMediaClient,
} from 'react-native-google-cast';
import { OttCastMediaLoader, OttCastTvBridge, type CastUrls } from '@/src/components/ott/OttCastMediaLoader';
import type { CastTvListener } from '@/src/lib/ott-cast-handoff';
import { ensureOttCastDiscovery, refreshOttCastDiscovery } from '@/src/lib/ott-cast-discovery';
import { isCastableStreamUrl, isGoogleCastNativeAvailable } from '@/src/lib/ott-cast-media';
import { ensureOttCastPermissions } from '@/src/lib/ott-cast-permissions';
import { authorizeOttCast } from '@/src/lib/ott-api';
import { signedLinkExpiresSoon } from '@/src/lib/ott-link-expiry';
import { useOttDlnaCast } from '@/src/components/ott/useOttDlnaCast';
import type { DlnaTv } from '@/src/lib/dlna/dlna-session';

type Props = {
  visible?: boolean;
  embedMode?: boolean;
  mediaUrl?: string | null;
  /** Tried when mediaUrl fails to load on the TV (Bunny HLS playlist). */
  fallbackUrl?: string | null;
  title?: string;
  posterUrl?: string;
  /** True when playing a downloaded offline file (enables LAN cast help text). */
  offlineDownload?: boolean;
  /** True while resolving a castable URL for an offline file. */
  castPreparing?: boolean;
  /** S-02: fresh signed links for the view in progress (stream playback only). */
  refreshUrls?: () => Promise<CastUrls | null>;
  /** NEW-CAST-01: phone position for the TV to start at, and TV state back to the player. */
  getStartTime?: () => number;
  onTvState?: CastTvListener;
  audience?: 'student' | 'teacher' | 'admin';
  contentId?: string | null;
};

function castHelpMessage(
  embedMode: boolean,
  hasStream: boolean,
  offlineDownload: boolean,
  castPreparing: boolean,
) {
  if (!isGoogleCastNativeAvailable()) {
    return 'Install the SkillHour app build (not Expo Go) to use Cast. Expo Go does not include Chromecast.';
  }
  if (!hasStream) {
    if (offlineDownload) {
      if (castPreparing) {
        return 'Preparing your download for Cast. Keep Wi‑Fi on and use the same network as your TV.';
      }
      return 'Could not prepare Cast for this download. Connect to Wi‑Fi on the same network as your TV, then try again.';
    }
    return 'Cast needs a direct video stream (HTTPS). If you only see an embedded player, open the video in Viswam OTT instead.';
  }
  return (
    'Phone and TV must be on the same Wi‑Fi (not guest / isolated Wi‑Fi). ' +
    'Allow Nearby devices when asked. ' +
    (Platform.OS === 'android'
      ? 'Chromecast / Google TV and smart TVs (Samsung, LG and others) on the same Wi‑Fi appear here. '
      : 'Only Chromecast / Google Cast TVs appear in this list. Samsung and LG: open the SkillHour TV app on the TV instead. ') +
    'Any other TV: plug in a Chromecast or Google TV stick.'
  );
}

function offerCastOnlyHelp(message: string) {
  Alert.alert('Cast to TV', message, [
    {
      text: 'Show Chromecast list',
      onPress: () => {
        void GoogleCast.showCastDialog().catch(() => undefined);
      },
    },
    { text: 'OK', style: 'cancel' },
  ]);
}

/** Warn once a session starts if this video has no Chromecast-playable URL. */
function CastSessionNoMediaHint({
  hasStream,
  offlineDownload,
  castPreparing,
}: {
  hasStream: boolean;
  offlineDownload: boolean;
  castPreparing: boolean;
}) {
  const client = useRemoteMediaClient();
  const warnedRef = useRef(false);

  useEffect(() => {
    if (!client) {
      warnedRef.current = false;
      return;
    }
    if (hasStream || castPreparing || warnedRef.current) return;
    warnedRef.current = true;
    Alert.alert(
      'Connected to TV',
      castHelpMessage(false, false, offlineDownload, castPreparing),
    );
  }, [client, hasStream, offlineDownload, castPreparing]);

  return null;
}

/**
 * Native Cast control — permission + discovery, then Chromecast device picker only.
 * Never opens Android Screen Mirroring / Smart View settings.
 */
function GoogleCastControl({
  castUrl,
  fallbackUrl,
  title,
  posterUrl,
  offlineDownload,
  castPreparing,
  refreshUrls,
  getStartTime,
  onTvState,
  audience = 'student',
  contentId,
}: {
  castUrl: string | null;
  fallbackUrl?: string | null;
  title?: string;
  posterUrl?: string;
  offlineDownload: boolean;
  castPreparing: boolean;
  refreshUrls?: () => Promise<CastUrls | null>;
  getStartTime?: () => number;
  onTvState?: CastTvListener;
  audience?: 'student' | 'teacher' | 'admin';
  contentId?: string | null;
}) {
  const castState = useCastState();
  const devices = useDevices();
  const dlna = useOttDlnaCast({ mediaUrl: castUrl, fallbackUrl, title, posterUrl, refreshUrls, getStartTime, onTvState });

  useEffect(() => {
    if (!onTvState) return;
    const manager = GoogleCast.getSessionManager();
    const starting = manager.onSessionStarting(() => onTvState(null, null, 'connecting'));
    const failed = manager.onSessionStartFailed(() => onTvState(null, null, 'cancelled'));
    const ended = manager.onSessionEnded(() => onTvState(null, null, 'cancelled'));
    return () => { starting.remove(); failed.remove(); ended.remove(); };
  }, [onTvState]);

  const castToDlna = (tv: DlnaTv) => {
    dlna.castTo(tv).catch((error: unknown) => {
      Alert.alert(
        'Cast to TV',
        `Could not play on ${tv.name}. Check that the TV is on and on the same Wi‑Fi, then try again.` +
          (error instanceof Error && error.message ? `\n\n${error.message}` : ''),
      );
    });
  };

  const cloudRef = useRef<ReturnType<typeof connectRelay> | null>(null);
  const cloudDeviceRef = useRef<string | null>(null);
  const cloudNameRef = useRef<string | null>(null);
  const cloudPositionRef = useRef(0);
  const cloudTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopCloud = () => {
    if (cloudTimerRef.current) clearInterval(cloudTimerRef.current);
    cloudTimerRef.current = null;
    const session = cloudRef.current;
    const deviceId = cloudDeviceRef.current;
    const active = Boolean(cloudNameRef.current);
    if (session && deviceId) session.send({ type: 'STOP', deviceId });
    session?.close();
    cloudRef.current = null;
    cloudDeviceRef.current = null;
    cloudNameRef.current = null;
    if (active) onTvState?.(null, cloudPositionRef.current);
  };

  const castToCloud = (deviceId: string, name: string) => {
    stopCloud();
    const session = connectRelay('sender', `sender-${Date.now()}`, 'SkillHour');
    cloudRef.current = session;
    cloudDeviceRef.current = deviceId;
    cloudNameRef.current = name;
    const startTime = Math.max(0, (getStartTime?.() || 0) - 5);
    cloudPositionRef.current = startTime;
    onTvState?.(null, null, 'connecting');
    session.onMessage((message) => {
      if (message.type !== 'STATE' || message.deviceId !== deviceId) return;
      const position = Number(message.position) || 0;
      cloudPositionRef.current = position;
      onTvState?.({
        name,
        position,
        duration: Number(message.duration) || 0,
        playing: message.playing === true,
        volume: Number(message.level),
        setVolume: (level: number) => session.send({ type: 'VOLUME', deviceId, level, muted: false }),
        play: () => session.send({ type: 'PLAY', deviceId }),
        pause: () => session.send({ type: 'PAUSE', deviceId }),
        seek: (seconds: number) => session.send({ type: 'SEEK', deviceId, position: seconds }),
      });
      if (message.stopped === true) stopCloud();
    });
    setTimeout(() => {
      if (!contentId || !session.send({ type: 'LOAD_MEDIA', deviceId, contentId, position: startTime })) {
        stopCloud();
        Alert.alert('Cast to TV', `Could not reach ${name}. Open SkillHour TV on that device and sign in.`);
      }
    }, 400);
    cloudTimerRef.current = setInterval(() => {
      void authorizeOttCast(audience, contentId).then((allowed) => {
        if (!allowed.ok) stopCloud();
      });
      if (castUrl && signedLinkExpiresSoon(castUrl)) {
        session.send({ type: 'REFRESH_SIGNED_URL', deviceId });
      }
    }, 30_000);
  };

  useEffect(() => () => stopCloud(), []);

  /** Smart TVs (DLNA), SkillHour TV receivers, plus the Chromecast list. */
  const offerTvs = (tvs: DlnaTv[], offset = 0, registered: { deviceId: string; deviceName: string }[] = []) => {
    const choices = castChoices(tvs, registered);
    const more = choices.length - offset > 2;
    const buttons: { text: string; onPress: () => void }[] = [];
    for (const item of choices.slice(offset, offset + (more ? 1 : 2))) {
      if ('local' in item) buttons.push({ text: item.name, onPress: () => castToDlna(item.local) });
      else if ('cloud' in item) buttons.push({ text: item.name, onPress: () => castToCloud(item.cloud.deviceId, item.name) });
    }
    if (more) buttons.push({ text: 'More TVs', onPress: () => offerTvs(tvs, offset + 1, registered) });
    buttons.push({ text: 'Chromecast list', onPress: () => void GoogleCast.showCastDialog().catch(() => undefined) });
    Alert.alert('Cast to TV', 'Choose your TV.', buttons, { cancelable: true });
  };

  useEffect(() => {
    void (async () => {
      await ensureOttCastPermissions();
      await ensureOttCastDiscovery();
      try {
        await GoogleCast.getCastState();
      } catch {
        /* ignore */
      }
    })();
  }, []);

  const openCastPicker = async () => {
    const allowed = await authorizeOttCast(audience, contentId);
    if (!allowed.ok) {
      Alert.alert('Cast to TV', allowed.message || 'Casting is not enabled for your school.');
      return;
    }
    if (cloudNameRef.current) {
      Alert.alert(`Playing on ${cloudNameRef.current}`, 'Stop playing on the TV and continue on this phone?', [
        { text: 'Keep playing', style: 'cancel' },
        { text: 'Stop casting', style: 'destructive', onPress: stopCloud },
      ]);
      return;
    }
    if (dlna.activeName) {
      Alert.alert(`Playing on ${dlna.activeName}`, 'Stop playing on the TV and continue on this phone?', [
        { text: 'Keep playing', style: 'cancel' },
        ...(dlna.volume == null ? [] : [{
          text: 'TV volume',
          onPress: () => Alert.alert('TV volume', Math.round((dlna.volume ?? 0) * 100) + '%', [
            { text: 'Lower', onPress: () => dlna.adjustVolume(-0.05) },
            { text: 'Raise', onPress: () => dlna.adjustVolume(0.05) },
            { text: 'Cancel', style: 'cancel' },
          ]),
        }]),
        { text: 'Stop casting', style: 'destructive', onPress: dlna.stop },
      ]);
      return;
    }
    const nearby = dlna.canCast ? dlna.currentTvs() : null;
    const granted = await ensureOttCastPermissions();
    const googleReady = refreshOttCastDiscovery().catch(() => undefined);

    if (nearby) {
      // A TV with Chromecast built in is cast through Chromecast, not listed twice.
      const castIps = new Set(devices.map((d) => d.ipAddress));
      const smartTvs = (await nearby).filter((tv) => !castIps.has(tv.host));
      const registered = offlineDownload ? [] : await listRegisteredCastDevices().catch(() => []);
      if (smartTvs.length || registered.length) {
        offerTvs(smartTvs, 0, registered);
        return;
      }
    }

    await googleReady;
    const registered = offlineDownload ? [] : await listRegisteredCastDevices().catch(() => []);
    if (registered.length) {
      offerTvs([], 0, registered);
      return;
    }
    if (!granted && Platform.OS === 'android') {
      Alert.alert(
        'Cast to TV',
        'Nearby devices permission is required to find Chromecast / Google Cast TVs on Wi‑Fi.',
        [
          {
            text: 'Try Cast list anyway',
            onPress: () => {
              void GoogleCast.showCastDialog().catch(() => undefined);
            },
          },
          { text: 'Cancel', style: 'cancel' },
        ],
      );
      return;
    }

    // Chromecast dialog only — never open Android CAST_SETTINGS (Screen Mirroring).
    let shown = false;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        shown = Boolean(await GoogleCast.showCastDialog());
        if (shown) break;
      } catch {
        /* retry */
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    if (shown) return;

    const noChromecast =
      devices.length === 0 || castState === CastState.NO_DEVICES_AVAILABLE;

    offerCastOnlyHelp(
      noChromecast
        ? 'No Chromecast / Google Cast device found on this Wi‑Fi yet.\n\n' +
            'Connect a Chromecast or Google TV to the same Wi‑Fi, allow Nearby devices, then try again.\n\n' +
            'Samsung, LG and other smart TVs: switch the TV on, join the same Wi‑Fi, then tap Cast again. Screen mirroring shows a black screen for protected videos.'
        : 'Could not open the Chromecast device list. Check Wi‑Fi and Nearby devices permission, then try again.',
    );
  };

  return (
    <>
      <OttCastMediaLoader
        mediaUrl={castUrl}
        fallbackUrl={fallbackUrl}
        title={title}
        posterUrl={posterUrl}
        offlineDownload={offlineDownload}
        refreshUrls={refreshUrls}
        getStartTime={getStartTime}
      />
      {onTvState ? <OttCastTvBridge onTvState={onTvState} getStartTime={getStartTime} /> : null}
      <CastSessionNoMediaHint
        hasStream={Boolean(castUrl)}
        offlineDownload={offlineDownload}
        castPreparing={castPreparing}
      />
      <View style={styles.castBtnShell}>
        {/* Keep MediaRouteButton mounted + sized so Android attaches it for showCastDialog. */}
        <CastButton style={styles.googleCastBtn} tintColor="#ffffff" />
        {/* C-01: on iOS 14+ the first Cast use must be a tap on the native button (it triggers the Local
            Network prompt); a cover over it makes showCastDialog fail silently. Android needs the cover to
            ask for Nearby-devices permission before the picker. */}
        {Platform.OS === 'android' ? (
          <Pressable
            style={styles.castHitOverlay}
            accessibilityRole="button"
            accessibilityLabel="Cast to TV"
            onPress={() => void openCastPicker()}
          />
        ) : null}
      </View>
    </>
  );
}

/**
 * Cast control - top-right, away from back.
 * iOS: AirPlay + Chromecast when native build includes Google Cast.
 * Android: Chromecast picker only (never Screen Mirroring).
 */
export function OttCastButton({
  visible = true,
  embedMode = false,
  mediaUrl,
  fallbackUrl = null,
  title,
  posterUrl,
  offlineDownload = false,
  castPreparing = false,
  refreshUrls,
  getStartTime,
  onTvState,
  audience = 'student',
  contentId,
}: Props) {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!visible) return;
    void (async () => {
      await ensureOttCastPermissions();
      await ensureOttCastDiscovery();
    })();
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

  const castUrl = isCastableStreamUrl(mediaUrl, { deviceHosted: offlineDownload }) ? mediaUrl : null;
  const googleCastReady = isGoogleCastNativeAvailable();

  const showCastHelp = () => {
    offerCastOnlyHelp(
      castHelpMessage(embedMode, Boolean(castUrl), offlineDownload, castPreparing),
    );
  };

  const googleCastControl = googleCastReady ? (
    <GoogleCastControl
      castUrl={castUrl}
      fallbackUrl={fallbackUrl}
      title={title}
      posterUrl={posterUrl}
      offlineDownload={offlineDownload}
      castPreparing={castPreparing}
      refreshUrls={refreshUrls}
      getStartTime={getStartTime}
      onTvState={onTvState}
      audience={audience}
      contentId={contentId}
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
    position: 'relative',
  },
  googleCastBtn: {
    width: 44,
    height: 44,
  },
  castHitOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 2,
  },
});
