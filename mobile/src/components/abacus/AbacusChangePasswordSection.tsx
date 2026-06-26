import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { DsButton, DsInput, DsText } from '@/src/design-system';
import { changeAbacusPassword } from '@/src/lib/abacus/portal';
import { spacing } from '@/src/design-system/tokens/spacing';
import {
  STREAMING_BORDER,
  STREAMING_SURFACE,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

type Props = {
  variant?: 'light' | 'dark';
};

export function AbacusChangePasswordSection({ variant = 'light' }: Props) {
  const isDark = variant === 'dark';
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState(false);

  const submit = async () => {
    setMsg('');
    setOk(false);
    if (!oldPassword || !newPassword.trim()) {
      setMsg('Enter your current and new password.');
      return;
    }
    if (newPassword.trim().length < 6) {
      setMsg('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setMsg('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    const res = await changeAbacusPassword(oldPassword, newPassword.trim());
    setSaving(false);
    if (res.ok) {
      setOk(true);
      setMsg('Password updated successfully.');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      return;
    }
    setMsg(res.message || 'Could not update password.');
  };

  const content = (
    <>
      {!isDark ? (
        <>
          <DsText variant="h3">Change password</DsText>
          <DsText variant="caption" color="muted" style={styles.sub}>
            Update your Abacus portal login password
          </DsText>
        </>
      ) : (
        <Text style={styles.darkHint}>Enter your current password, then choose a new one.</Text>
      )}
      {msg ? (
        isDark ? (
          <Text style={[styles.darkMsg, ok ? styles.darkMsgOk : styles.darkMsgErr]}>{msg}</Text>
        ) : (
          <DsText variant="caption" color={ok ? 'success' : 'danger'} style={styles.msg}>
            {msg}
          </DsText>
        )
      ) : null}
      {isDark ? (
        <>
          <DarkField
            label="Current password"
            value={oldPassword}
            onChangeText={setOldPassword}
            secureTextEntry={!showOld}
            onToggleSecure={() => setShowOld((v) => !v)}
          />
          <DarkField
            label="New password"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry={!showNew}
            onToggleSecure={() => setShowNew((v) => !v)}
          />
          <DarkField
            label="Confirm new password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry={!showNew}
          />
        </>
      ) : (
        <>
          <DsInput
            label="Current password"
            value={oldPassword}
            onChangeText={setOldPassword}
            secureTextEntry={!showOld}
            autoCapitalize="none"
          />
          <DsInput
            label="New password"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry={!showNew}
            autoCapitalize="none"
          />
          <DsInput
            label="Confirm new password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry={!showNew}
            autoCapitalize="none"
          />
        </>
      )}
      <DsButton label={saving ? 'Saving…' : 'Update password'} onPress={() => void submit()} disabled={saving} />
    </>
  );

  if (isDark) {
    return <View style={styles.darkWrap}>{content}</View>;
  }

  return <View style={styles.wrap}>{content}</View>;
}

function DarkField({
  label,
  value,
  onChangeText,
  secureTextEntry,
  onToggleSecure,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  secureTextEntry?: boolean;
  onToggleSecure?: () => void;
}) {
  return (
    <View style={styles.darkField}>
      <Text style={styles.darkLabel}>{label}</Text>
      <View style={styles.darkInputRow}>
        <TextInput
          style={styles.darkInput}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry}
          autoCapitalize="none"
          placeholderTextColor={STREAMING_TEXT_MUTED}
        />
        {onToggleSecure ? (
          <Text style={styles.darkToggle} onPress={onToggleSecure}>
            {secureTextEntry ? 'Show' : 'Hide'}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing['3'] },
  sub: { marginBottom: spacing['1'] },
  msg: { marginBottom: spacing['1'] },
  darkWrap: { gap: 14 },
  darkHint: { color: STREAMING_TEXT_MUTED, fontSize: 14, lineHeight: 20 },
  darkMsg: { fontSize: 13, lineHeight: 18 },
  darkMsgOk: { color: '#34d399' },
  darkMsgErr: { color: '#f87171' },
  darkField: { gap: 6 },
  darkLabel: { color: STREAMING_TEXT_MUTED, fontSize: 12, fontWeight: '600' },
  darkInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
    borderRadius: 12,
    backgroundColor: STREAMING_SURFACE,
    paddingHorizontal: 12,
  },
  darkInput: { flex: 1, color: '#f8fafc', fontSize: 16, paddingVertical: 12 },
  darkToggle: { color: '#93c5fd', fontSize: 13, fontWeight: '600', paddingLeft: 8 },
});
