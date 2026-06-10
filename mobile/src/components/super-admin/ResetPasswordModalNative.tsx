import { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SaButton, SaField, SaMessage } from '@/src/components/super-admin/form-ui';
import { colors, spacing } from '@/src/theme';

type Props = {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onSubmit: (password: string) => Promise<{ ok: boolean; message?: string }>;
};

export function ResetPasswordModalNative({
  visible,
  title,
  subtitle,
  onClose,
  onSubmit,
}: Props) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!visible) return;
    setPassword('');
    setShowPassword(false);
    setMsg('');
  }, [visible]);

  const submit = async () => {
    const trimmed = password.trim();
    if (trimmed.length < 6) {
      setMsg('Password must be at least 6 characters.');
      return;
    }
    setSaving(true);
    setMsg('');
    const res = await onSubmit(trimmed);
    setSaving(false);
    if (res.ok) {
      onClose();
      return;
    }
    setMsg(res.message || 'Could not reset password.');
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
        </View>
        <View style={styles.body}>
          <SaMessage text={msg} type={msg ? 'error' : 'info'} />
          <SaField
            label="New password *"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
          />
          <SaButton
            label={showPassword ? 'Hide password' : 'Show password'}
            onPress={() => setShowPassword((p) => !p)}
            variant="outline"
          />
        </View>
        <View style={styles.footer}>
          <SaButton label="Cancel" variant="outline" onPress={onClose} />
          <SaButton label="Reset password" onPress={() => void submit()} loading={saving} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    padding: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.white,
  },
  title: { fontSize: 18, fontWeight: '800', color: colors.navy },
  sub: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  body: { flex: 1, padding: spacing.lg, gap: spacing.sm },
  footer: { padding: spacing.lg, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
