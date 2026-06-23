import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { DsButton, DsCard, DsInput, DsText } from '@/src/design-system';
import { changeOwnPassword } from '@/src/lib/password-api';
import { spacing } from '@/src/design-system/tokens/spacing';
import {
  STREAMING_BORDER,
  STREAMING_SURFACE,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

type Props = {
  variant?: 'light' | 'dark';
};

export function ChangePasswordSection({ variant = 'light' }: Props) {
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
    const res = await changeOwnPassword(oldPassword, newPassword.trim());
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
            Update your login password for this account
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
          />
          <GhostLink label={showOld ? 'Hide current password' : 'Show current password'} onPress={() => setShowOld((v) => !v)} />
          <DarkField
            label="New password"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry={!showNew}
          />
          <DarkField
            label="Confirm new password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry={!showNew}
          />
          <GhostLink label={showNew ? 'Hide new password' : 'Show new password'} onPress={() => setShowNew((v) => !v)} />
          <DsButton label="Update password" onPress={() => void submit()} loading={saving} fullWidth />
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
          <DsButton
            label={showOld ? 'Hide current password' : 'Show current password'}
            variant="ghost"
            onPress={() => setShowOld((v) => !v)}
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
          <DsButton
            label={showNew ? 'Hide new password' : 'Show new password'}
            variant="ghost"
            onPress={() => setShowNew((v) => !v)}
          />
          <DsButton label="Update password" onPress={() => void submit()} loading={saving} fullWidth />
        </>
      )}
    </>
  );

  if (isDark) {
    return <View style={styles.darkWrap}>{content}</View>;
  }

  return <DsCard style={styles.card}>{content}</DsCard>;
}

function DarkField({
  label,
  value,
  onChangeText,
  secureTextEntry,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  secureTextEntry?: boolean;
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        autoCapitalize="none"
        placeholderTextColor="rgba(255,255,255,0.35)"
        style={styles.darkInput}
      />
    </View>
  );
}

function GhostLink({ label, onPress }: { label: string; onPress: () => void }) {
  return <DsButton label={label} variant="ghost" onPress={onPress} />;
}

const styles = StyleSheet.create({
  card: { gap: spacing['3'], marginTop: spacing['4'] },
  darkWrap: { gap: spacing['3'] },
  sub: { marginBottom: spacing['2'] },
  msg: { marginBottom: spacing['1'] },
  darkHint: {
    color: STREAMING_TEXT_MUTED,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: spacing['1'],
  },
  darkMsg: {
    fontSize: 13,
    marginBottom: spacing['1'],
  },
  darkMsgOk: { color: '#86efac' },
  darkMsgErr: { color: '#fca5a5' },
  fieldWrap: { gap: 6 },
  fieldLabel: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    fontWeight: '600',
  },
  darkInput: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
    backgroundColor: STREAMING_SURFACE,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    fontSize: 16,
  },
});
