import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingView } from '@/src/components/LoadingView';
import { ResetPasswordModalNative } from '@/src/components/super-admin/ResetPasswordModalNative';
import { SaButton, SaField, SaMessage } from '@/src/components/super-admin/form-ui';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import { SUPER_ADMIN_MODULES } from '@/src/lib/super-admin-modules';
import {
  createSuperAdminOperator,
  fetchSuperAdminOperators,
  resetSuperAdminOperatorPassword,
  type SuperAdminOperator,
} from '@/src/lib/super-admin/operators';
import { superAdminIsOwner } from '@/src/lib/super-admin-access';
import { useAuth } from '@/src/lib/auth';
import { colors, spacing } from '@/src/theme';

export function SuperAdminOperatorsManager() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [operators, setOperators] = useState<SuperAdminOperator[]>([]);
  const [moduleIds, setModuleIds] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [resetTarget, setResetTarget] = useState<SuperAdminOperator | null>(null);

  const moduleLabels = useMemo(() => {
    const map = new Map(SUPER_ADMIN_MODULES.map((m) => [m.id, m.label]));
    map.set('operators', 'Super admin team');
    return map;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchSuperAdminOperators();
    setOperators(res.operators);
    setModuleIds(res.moduleIds.length ? res.moduleIds : SUPER_ADMIN_MODULES.map((m) => m.id));
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleModule = (id: string) => {
    setSelectedModules((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
  };

  const create = async () => {
    setSaving(true);
    setMsg('');
    const res = await createSuperAdminOperator({
      username: username.trim(),
      fullName: fullName.trim() || username.trim(),
      password: password.trim(),
      superAdminModules: selectedModules,
    });
    setSaving(false);
    if (!res.ok) {
      setMsg(res.message || 'Could not create super admin');
      return;
    }
    setUsername('');
    setFullName('');
    setPassword('');
    setSelectedModules([]);
    setMsg('Super admin created');
    await load();
  };

  if (!superAdminIsOwner(user)) {
    return (
      <SaPanel title="Access restricted">
        <SaMessage text="Only the platform owner can manage super admin accounts." type="info" />
      </SaPanel>
    );
  }

  if (loading) return <LoadingView label="Loading super admins…" />;

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <SaMessage text={msg} type={msg.includes('created') ? 'success' : msg ? 'error' : 'info'} />

      <SaPanel title="Create super admin">
        <SaField label="Username *" value={username} onChangeText={setUsername} autoCapitalize="none" />
        <SaField label="Display name" value={fullName} onChangeText={setFullName} />
        <SaField
          label="Password *"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
        />
        <SaMessage text="Select modules this account can open" type="info" />
        <View style={styles.chips}>
          {moduleIds
            .filter((id) => id !== 'operators')
            .map((id) => {
              const active = selectedModules.includes(id);
              return (
                <Pressable
                  key={id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => toggleModule(id)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {moduleLabels.get(id) || id}
                  </Text>
                </Pressable>
              );
            })}
        </View>
        <SaButton label="Create account" onPress={() => void create()} loading={saving} />
      </SaPanel>

      <SaPanel title="Super admin accounts">
        {operators.map((op) => (
          <View key={op.id} style={styles.row}>
            <View style={styles.rowBody}>
              <SaMessage
                text={`${op.fullName} (@${op.username})${op.isSuperAdminOwner ? ' · Owner' : ''}`}
                type="info"
              />
              {!op.isSuperAdminOwner ? (
                <SaMessage
                  text={`Modules: ${
                    (op.superAdminModules || [])
                      .map((id) => moduleLabels.get(id) || id)
                      .join(', ') || '—'
                  }`}
                  type="info"
                />
              ) : (
                <SaMessage text="Full platform access" type="info" />
              )}
              {op.createdBySuperAdminUsername ? (
                <SaMessage text={`Created by ${op.createdBySuperAdminUsername}`} type="info" />
              ) : null}
            </View>
            {!op.isSuperAdminOwner ? (
              <SaButton
                label="Reset password"
                variant="outline"
                onPress={() => setResetTarget(op)}
              />
            ) : null}
          </View>
        ))}
      </SaPanel>

      <ResetPasswordModalNative
        visible={!!resetTarget}
        title={`Reset password — ${resetTarget?.username || ''}`}
        subtitle="They will use this password on next login"
        onClose={() => setResetTarget(null)}
        onSubmit={(pw) =>
          resetTarget
            ? resetSuperAdminOperatorPassword(resetTarget.id, pw)
            : Promise.resolve({ ok: false, message: 'No account selected' })
        }
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.md, gap: spacing.md, paddingBottom: 48 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.white,
  },
  chipActive: { borderColor: colors.emerald, backgroundColor: colors.surfaceMint },
  chipText: { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
  chipTextActive: { color: colors.emerald },
  row: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  rowBody: { gap: 4 },
});
