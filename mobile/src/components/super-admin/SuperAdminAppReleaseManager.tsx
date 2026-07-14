import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { LoadingView } from '@/src/components/LoadingView';
import { SaButton, SaField, SaMessage } from '@/src/components/super-admin/form-ui';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import {
  fetchAppReleaseConfig,
  saveAppReleaseConfig,
  type AppReleaseConfig,
  type PlatformReleaseConfig,
} from '@/src/lib/super-admin/app-release';
import { getInstalledAppVersion } from '@/src/lib/app-update';
import { colors, spacing } from '@/src/theme';

type PlatformKey = 'android' | 'ios' | 'desktop';

const PLATFORM_LABELS: Record<PlatformKey, string> = {
  android: 'Android (Play Store)',
  ios: 'iOS',
  desktop: 'Windows desktop',
};

function PlatformEditor({
  label,
  value,
  onChange,
}: {
  label: string;
  value: PlatformReleaseConfig;
  onChange: (next: PlatformReleaseConfig) => void;
}) {
  return (
    <SaPanel title={label}>
      <SaField
        label="Latest version"
        value={value.latestVersion}
        onChangeText={(latestVersion) => onChange({ ...value, latestVersion })}
        placeholder="e.g. 1.1.2"
      />
      <SaField
        label="Minimum version (hard block below this)"
        value={value.minimumVersion}
        onChangeText={(minimumVersion) => onChange({ ...value, minimumVersion })}
        placeholder="e.g. 1.1.0"
      />
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={styles.switchLabel}>Force update</Text>
          <Text style={styles.switchHint}>
            When on, anyone below latest version must update before using the app.
          </Text>
        </View>
        <Switch
          value={value.forceUpdate}
          onValueChange={(forceUpdate) => onChange({ ...value, forceUpdate })}
          trackColor={{ false: colors.border, true: colors.emerald }}
        />
      </View>
      <SaField
        label="Download / store URL"
        value={value.updateUrl}
        onChangeText={(updateUrl) => onChange({ ...value, updateUrl })}
        placeholder="Play Store link, APK, or desktop installer URL"
      />
      <SaField
        label="Message shown to users"
        value={value.message}
        onChangeText={(message) => onChange({ ...value, message })}
        placeholder="Explain what changed in this update"
        multiline
      />
    </SaPanel>
  );
}

export function SuperAdminAppReleaseManager() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [config, setConfig] = useState<AppReleaseConfig | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await fetchAppReleaseConfig();
    if (!res.ok) setError(res.message || 'Failed to load settings');
    setConfig(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const patchPlatform = (key: PlatformKey, next: PlatformReleaseConfig) => {
    setConfig((prev) => (prev ? { ...prev, [key]: next } : prev));
  };

  const save = async () => {
    if (!config) return;
    setSaving(true);
    setMsg('');
    setError('');
    const res = await saveAppReleaseConfig(config);
    setSaving(false);
    if (!res.ok) {
      setError(res.message || 'Save failed');
      return;
    }
    if (res.data) setConfig(res.data);
    setMsg(
      'App update policy saved. Users on older versions will be prompted on next open or when they return to the app.',
    );
  };

  if (loading || !config) {
    return <LoadingView label="Loading app release settings…" />;
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.hint}>
        This device is running v{getInstalledAppVersion()}. After you publish a new build on the Play
        Store (or ship desktop), set Latest version here. Users are checked on app open and when they
        return to the app. Turn on Force update for critical releases.
      </Text>

      {error ? <SaMessage text={error} type="error" /> : null}
      {msg ? <SaMessage text={msg} type="ok" /> : null}

      {(Object.keys(PLATFORM_LABELS) as PlatformKey[]).map((key) => (
        <PlatformEditor
          key={key}
          label={PLATFORM_LABELS[key]}
          value={config[key]}
          onChange={(next) => patchPlatform(key, next)}
        />
      ))}

      <SaButton label={saving ? 'Saving…' : 'Save update policy'} onPress={() => void save()} disabled={saving} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: spacing.md,
    paddingVertical: 4,
  },
  switchText: { flex: 1 },
  switchLabel: { fontSize: 13, fontWeight: '700', color: colors.navy },
  switchHint: { fontSize: 11, color: colors.textMuted, marginTop: 2, lineHeight: 16 },
});
