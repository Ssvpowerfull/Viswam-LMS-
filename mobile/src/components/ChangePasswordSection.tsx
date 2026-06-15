import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DsButton, DsCard, DsInput, DsText } from '@/src/design-system';
import { changeOwnPassword } from '@/src/lib/password-api';
import { spacing } from '@/src/design-system/tokens/spacing';

export function ChangePasswordSection() {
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

  return (
    <DsCard style={styles.card}>
      <DsText variant="h3">Change password</DsText>
      <DsText variant="caption" color="muted" style={styles.sub}>
        Update your login password for this account
      </DsText>
      {msg ? (
        <DsText variant="caption" color={ok ? 'success' : 'danger'} style={styles.msg}>
          {msg}
        </DsText>
      ) : null}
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
    </DsCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing['3'], marginTop: spacing['4'] },
  sub: { marginBottom: spacing['2'] },
  msg: { marginBottom: spacing['1'] },
});
