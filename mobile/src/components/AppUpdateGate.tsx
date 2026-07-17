import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AppStateStatus,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  checkInstalledAppRelease,
  loadCachedReleaseCheck,
  RELEASE_CHECK_RESUME_INTERVAL_MS,
  resolveUpdateUrl,
  type ReleaseCheck,
} from '@/src/lib/app-update';
import { colors, spacing } from '@/src/theme';

const DISMISS_KEY = 'app_update_dismissed_version';

async function wasDismissed(latestVersion: string): Promise<boolean> {
  const v = await AsyncStorage.getItem(DISMISS_KEY);
  return v === latestVersion;
}

async function dismissForVersion(latestVersion: string): Promise<void> {
  await AsyncStorage.setItem(DISMISS_KEY, latestVersion);
}

async function applyReleaseCheckResult(
  data: ReleaseCheck,
  setCheck: (check: ReleaseCheck) => void,
  setShowSoft: (show: boolean) => void,
): Promise<void> {
  setCheck(data);
  if (data.updateRequired) {
    setShowSoft(false);
    return;
  }
  if (data.updateRecommended) {
    const dismissed = await wasDismissed(data.latestVersion);
    setShowSoft(!dismissed);
    return;
  }
  setShowSoft(false);
}

function CheckingOverlay() {
  return (
    <View style={styles.checking}>
      <ActivityIndicator size="large" color={colors.emerald} />
      <Text style={styles.checkingText}>Checking for updates…</Text>
    </View>
  );
}

function ForceUpdateModal({
  check,
  onOpenStore,
  checking,
}: {
  check: ReleaseCheck;
  onOpenStore: () => void;
  checking?: boolean;
}) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  return (
    <Modal visible animationType="fade" transparent statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconRing}>
            <Ionicons name="cloud-download-outline" size={32} color={colors.emerald} />
          </View>
          <Text style={styles.title}>Update required</Text>
          <Text style={styles.body}>
            {check.message ||
              'A new version is available on the Play Store. Please update to continue using SkillHour.'}
          </Text>
          <Text style={styles.versionLine}>
            Your version: {check.currentVersion} · Required: {check.latestVersion}
          </Text>
          <Pressable style={styles.primaryBtn} onPress={onOpenStore} disabled={checking}>
            <Text style={styles.primaryBtnText}>
              {checking ? 'Checking…' : 'Update on Play Store'}
            </Text>
          </Pressable>
          <Text style={styles.footerHint}>
            After updating, return here — the app will unlock automatically.
          </Text>
        </View>
      </View>
    </Modal>
  );
}

function SoftUpdateBanner({
  check,
  onUpdate,
  onDismiss,
}: {
  check: ReleaseCheck;
  onUpdate: () => void;
  onDismiss: () => void;
}) {
  return (
    <View style={styles.banner}>
      <View style={styles.bannerText}>
        <Text style={styles.bannerTitle}>Update available</Text>
        <Text style={styles.bannerSub} numberOfLines={2}>
          Version {check.latestVersion} is on the Play Store
        </Text>
      </View>
      <Pressable style={styles.bannerUpdate} onPress={onUpdate}>
        <Text style={styles.bannerUpdateText}>Update</Text>
      </Pressable>
      <Pressable onPress={onDismiss} hitSlop={8}>
        <Ionicons name="close" size={20} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

/** Blocks the app when a newer Play Store build is required; checks on launch and resume. */
export function AppUpdateGate({ children }: { children: React.ReactNode }) {
  const [check, setCheck] = useState<ReleaseCheck | null>(null);
  const [showSoft, setShowSoft] = useState(false);
  const [checking, setChecking] = useState(!__DEV__);
  const checkingRef = useRef(false);
  const lastCheckedAtRef = useRef(0);
  const initialCheckDoneRef = useRef(__DEV__);

  const openStore = useCallback(async (updateUrl: string, platform: ReleaseCheck['platform']) => {
    const url = resolveUpdateUrl(platform, updateUrl);
    if (url) {
      await Linking.openURL(url);
      return;
    }
    if (Platform.OS === 'android') {
      await Linking.openURL('https://play.google.com/store');
    } else if (Platform.OS === 'ios') {
      await Linking.openURL('https://apps.apple.com');
    }
  }, []);

  const runReleaseCheck = useCallback(async (force = false, options?: { silent?: boolean }) => {
    if (__DEV__) {
      setChecking(false);
      initialCheckDoneRef.current = true;
      return;
    }
    if (checkingRef.current) return;

    const now = Date.now();
    if (!force && now - lastCheckedAtRef.current < RELEASE_CHECK_RESUME_INTERVAL_MS) {
      return;
    }

    checkingRef.current = true;
    if (!options?.silent) setChecking(true);
    try {
      const res = await checkInstalledAppRelease();
      lastCheckedAtRef.current = Date.now();
      if (res.ok && res.data) {
        await applyReleaseCheckResult(res.data, setCheck, setShowSoft);
        return;
      }
      const cached = await loadCachedReleaseCheck();
      if (cached?.updateRequired) {
        await applyReleaseCheckResult(cached, setCheck, setShowSoft);
      }
    } finally {
      checkingRef.current = false;
      setChecking(false);
      initialCheckDoneRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (__DEV__) return;

    void (async () => {
      const cached = await loadCachedReleaseCheck();
      if (cached?.updateRequired) {
        setCheck(cached);
        setShowSoft(false);
      }
      await runReleaseCheck(true);
    })();
  }, [runReleaseCheck]);

  useEffect(() => {
    if (__DEV__) return;

    const onAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        void runReleaseCheck(false, { silent: check?.updateRequired });
      }
    };

    const sub = AppState.addEventListener('change', onAppStateChange);
    return () => sub.remove();
  }, [check?.updateRequired, runReleaseCheck]);

  const handleOpenStore = useCallback(() => {
    if (!check) return;
    void openStore(check.updateUrl, check.platform);
  }, [check, openStore]);

  const handleDismissSoft = useCallback(async () => {
    if (!check) return;
    await dismissForVersion(check.latestVersion);
    setShowSoft(false);
  }, [check]);

  if (__DEV__) {
    return <>{children}</>;
  }

  if (!initialCheckDoneRef.current) {
    return <CheckingOverlay />;
  }

  return (
    <>
      {check?.updateRequired ? (
        <ForceUpdateModal
          check={check}
          onOpenStore={handleOpenStore}
          checking={checking}
        />
      ) : null}
      {showSoft && check && !check.updateRequired ? (
        <SoftUpdateBanner
          check={check}
          onUpdate={handleOpenStore}
          onDismiss={() => void handleDismissSoft()}
        />
      ) : null}
      {check?.updateRequired ? null : children}
    </>
  );
}

const styles = StyleSheet.create({
  checking: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    gap: spacing.md,
  },
  checkingText: {
    fontSize: 14,
    color: colors.textMuted,
    fontWeight: '600',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: spacing.lg,
    alignItems: 'center',
  },
  iconRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(0,168,107,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.navy,
    textAlign: 'center',
  },
  body: {
    marginTop: spacing.sm,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    textAlign: 'center',
  },
  versionLine: {
    marginTop: spacing.sm,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
  },
  footerHint: {
    marginTop: spacing.md,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textMuted,
    textAlign: 'center',
  },
  primaryBtn: {
    marginTop: spacing.lg,
    width: '100%',
    backgroundColor: colors.emerald,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 15,
  },
  banner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    paddingTop: 48,
    backgroundColor: colors.navy,
  },
  bannerText: { flex: 1 },
  bannerTitle: { color: '#fff', fontWeight: '800', fontSize: 13 },
  bannerSub: { color: 'rgba(255,255,255,0.75)', fontSize: 12, marginTop: 2 },
  bannerUpdate: {
    backgroundColor: colors.emerald,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  bannerUpdateText: { color: '#fff', fontWeight: '700', fontSize: 12 },
});
