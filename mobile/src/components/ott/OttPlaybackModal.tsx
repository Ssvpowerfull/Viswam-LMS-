import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { AppState, Modal, Platform, StatusBar, StyleSheet } from 'react-native';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import { OttLandscapeStage } from '@/src/components/ott/OttLandscapeStage';
import { TvPointerRoot } from '@/src/components/tv/TvPointerOverlay';
import {
  beginLandscapePlayback,
  ensureLandscapeOrientation,
  forceLandscapeOrientation,
  isDeviceLandscape,
  lockLandscapePlayback,
  markPlaybackOrientationDesired,
  releaseLandscapePlayback,
} from '@/src/lib/app-orientation';

type Props = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
};

const KEEP_AWAKE_TAG = 'viswam-ott-modal';

/**
 * Full-screen modal that owns landscape lock for the whole playback session.
 */
export function OttPlaybackModal({ visible, onClose, children }: Props) {
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  useLayoutEffect(() => {
    if (!visible) return;
    // Unlock portrait first — locking landscape while still portrait-locked often no-ops on Android.
    void beginLandscapePlayback();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;

    markPlaybackOrientationDesired(true);
    void lockLandscapePlayback();

    let cancelled = false;

    const keepLandscape = async () => {
      if (cancelled || !visibleRef.current) return;
      if (await isDeviceLandscape()) return;
      await ensureLandscapeOrientation();
    };

    void (async () => {
      for (let attempt = 0; attempt < 20 && !cancelled; attempt += 1) {
        if (await isDeviceLandscape()) break;
        await forceLandscapeOrientation();
        await new Promise((resolve) => setTimeout(resolve, Platform.OS === 'ios' ? 250 : 200));
      }
    })();

    void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void keepLandscape();
      }
    });

    const orientationSub = ScreenOrientation.addOrientationChangeListener(() => {
      void keepLandscape();
    });

    const guardTimer = setInterval(() => {
      void keepLandscape();
    }, Platform.OS === 'ios' ? 600 : 800);

    if (Platform.OS === 'android') {
      try {
        StatusBar.setHidden(true, 'fade');
        StatusBar.setTranslucent(true);
        StatusBar.setBackgroundColor('transparent', true);
      } catch {
        /* ignore */
      }
    }

    return () => {
      cancelled = true;
      clearInterval(guardTimer);
      orientationSub.remove();
      appStateSub.remove();
      try {
        void deactivateKeepAwake(KEEP_AWAKE_TAG);
      } catch {
        /* ignore */
      }
      if (Platform.OS === 'android') {
        try {
          StatusBar.setHidden(false, 'fade');
        } catch {
          /* ignore */
        }
      }
      void releaseLandscapePlayback();
    };
  }, [visible]);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      presentationStyle="fullScreen"
      supportedOrientations={['landscape', 'landscape-left', 'landscape-right']}
      onRequestClose={onClose}
    >
      {/* Overrides root AppStatusBar while playback is open (prevents status-bar overlay crop). */}
      {visible ? <ExpoStatusBar hidden style="light" /> : null}
      <OttLandscapeStage active={visible} style={styles.root}>
        <TvPointerRoot>{children}</TvPointerRoot>
      </OttLandscapeStage>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
});
