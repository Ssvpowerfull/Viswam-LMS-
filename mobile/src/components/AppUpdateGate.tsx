import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import {
  BackHandler,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  checkInstalledAppRelease,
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

function ForceUpdateModal({
  check,
  onOpenStore,
}: {
  check: ReleaseCheck;
  onOpenStore: () => void;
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
              'This version is no longer supported. Please install the latest update to continue.'}
          </Text>
          <Text style={styles.versionLine}>
            Your version: {check.currentVersion} · Required: {check.latestVersion}
          </Text>
          <Pressable style={styles.primaryBtn} onPress={onOpenStore}>
            <Text style={styles.primaryBtnText}>Update now</Text>
          </Pressable>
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
          Version {check.latestVersion} is ready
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

/** Blocks the app when force-update is required; shows optional banner otherwise. */
export function AppUpdateGate({ children }: { children: React.ReactNode }) {
  const [check, setCheck] = useState<ReleaseCheck | null>(null);
  const [showSoft, setShowSoft] = useState(false);

  const openStore = useCallback(async (updateUrl: string) => {
    if (updateUrl) {
      await Linking.openURL(updateUrl);
      return;
    }
    if (Platform.OS === 'android') {
      await Linking.openURL('https://play.google.com/store');
    } else if (Platform.OS === 'ios') {
      await Linking.openURL('https://apps.apple.com');
    }
  }, []);

  useEffect(() => {
    if (__DEV__) return;

    void (async () => {
      const res = await checkInstalledAppRelease();
      if (!res.ok || !res.data) return;
      setCheck(res.data);
      if (res.data.updateRecommended) {
        const dismissed = await wasDismissed(res.data.latestVersion);
        setShowSoft(!dismissed);
      }
    })();
  }, []);

  const handleOpenStore = useCallback(() => {
    if (!check) return;
    void openStore(check.updateUrl);
  }, [check, openStore]);

  const handleDismissSoft = useCallback(async () => {
    if (!check) return;
    await dismissForVersion(check.latestVersion);
    setShowSoft(false);
  }, [check]);

  return (
    <>
      {check?.updateRequired ? (
        <ForceUpdateModal check={check} onOpenStore={handleOpenStore} />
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
