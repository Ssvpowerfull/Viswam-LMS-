import { useEffect, useState, type ReactNode } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  BackHandler,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { DsButton } from '@/src/design-system/components/DsButton';
import { useAuth } from '@/src/lib/auth';
import { apiFetch, setStoredUser } from '@/src/lib/api';
import { passwordStrength, validatePassword } from '@/src/lib/password-policy';
import { LoadingView } from '@/src/components/LoadingView';
import { colors, radius, spacing } from '@/src/theme';

export function CompleteProfileScreen() {
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [profilePhoto, setProfilePhoto] = useState('');
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!user) {
      router.replace('/home');
      return;
    }
    if (user.role !== 'student') {
      router.replace('/home');
      return;
    }
    if (!user.firstLogin || user.profileCompleted) {
      router.replace('/student');
      return;
    }
    setUsername(user.username || '');
    setFullName(user.fullName?.startsWith('Student ') ? '' : user.fullName || '');
    setEmail(user.email || '');
    setBootLoading(false);
  }, [user]);

  const pwdCheck = validatePassword(password);
  const strength = passwordStrength(password);
  const canSubmit =
    fullName.trim().length > 0 &&
    username.trim().length >= 3 &&
    pwdCheck.valid &&
    password === confirmPassword &&
    confirmPassword.length > 0 &&
    !loading;

  const pickPhoto = async () => {
    Alert.alert('Profile photo', 'Photo upload will be available in a future update.');
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ success?: boolean; message?: string; user?: typeof user }>(
        '/api/student/complete-profile',
        {
          method: 'PUT',
          body: JSON.stringify({
            fullName: fullName.trim(),
            username: username.trim(),
            password,
            confirmPassword,
            profilePhoto: profilePhoto || undefined,
            email: email.trim() || undefined,
            phone: phone.trim() || undefined,
            parentPhone: parentPhone.trim() || undefined,
          }),
        },
      );
      if (!res.ok || res.data?.success === false) {
        throw new Error(res.data?.message || 'Failed to save profile');
      }
      if (res.data?.user) {
        await setStoredUser(res.data.user);
      }
      await refreshUser();
      router.replace('/student');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to complete profile');
    } finally {
      setLoading(false);
    }
  };

  if (bootLoading) return <LoadingView label="Loading profile…" />;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Text style={styles.title}>Complete Your Profile</Text>
            <Text style={styles.subtitle}>
              Set your name and password before using the LMS. Your username is assigned by your school.
            </Text>
          </View>

          <View style={styles.form}>
            <ProfileField label="Full Name *">
              <TextInput
                style={styles.input}
                value={fullName}
                onChangeText={setFullName}
                placeholder="Enter your full name"
                placeholderTextColor={colors.textMuted}
              />
            </ProfileField>

            <ProfileField label="Username" hint="This login username cannot be changed.">
              <View style={styles.readOnlyField}>
                <Text style={styles.readOnlyText}>{username || '-'}</Text>
              </View>
            </ProfileField>

            <ProfileField
              label="New Password *"
              hint={password ? `Strength: ${strength}` : undefined}
            >
              <PasswordInput
                value={password}
                onChangeText={setPassword}
                showPassword={showPassword}
                onToggle={() => setShowPassword((v) => !v)}
                placeholder="Create a password"
              />
            </ProfileField>

            <ProfileField label="Confirm Password *">
              <PasswordInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                showPassword={showConfirmPassword}
                onToggle={() => setShowConfirmPassword((v) => !v)}
                placeholder="Re-enter your password"
              />
            </ProfileField>

            <View style={styles.field}>
              <DsButton
                label="Add profile photo (optional)"
                variant="outline"
                onPress={pickPhoto}
                fullWidth
              />
              {profilePhoto ? <Text style={styles.hint}>Photo selected</Text> : null}
            </View>

            <ProfileField label="Email (optional)">
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="you@example.com"
                placeholderTextColor={colors.textMuted}
              />
            </ProfileField>

            <ProfileField label="Mobile (optional)">
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholder="Your mobile number"
                placeholderTextColor={colors.textMuted}
              />
            </ProfileField>

            <ProfileField label="Parent Mobile (optional)">
              <TextInput
                style={styles.input}
                value={parentPhone}
                onChangeText={setParentPhone}
                keyboardType="phone-pad"
                placeholder="Parent or guardian mobile"
                placeholderTextColor={colors.textMuted}
              />
            </ProfileField>
          </View>

          <View style={styles.submitWrap}>
            <DsButton
              label={loading ? 'Saving…' : 'Complete Profile'}
              onPress={handleSubmit}
              disabled={!canSubmit}
              fullWidth
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ProfileField({
  label,
  children,
  hint,
  hintTone,
  error,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  hintTone?: 'ok' | 'muted';
  error?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!error && hint ? (
        <Text style={hintTone === 'ok' ? styles.ok : styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

function PasswordInput({
  value,
  onChangeText,
  showPassword,
  onToggle,
  placeholder,
}: {
  value: string;
  onChangeText: (v: string) => void;
  showPassword: boolean;
  onToggle: () => void;
  placeholder?: string;
}) {
  return (
    <View style={styles.passwordWrap}>
      <TextInput
        style={[styles.input, styles.passwordInput]}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
        style={styles.passwordToggle}
        onPress={onToggle}
        hitSlop={8}
      >
        <Ionicons
          name={showPassword ? 'eye-off-outline' : 'eye-outline'}
          size={22}
          color={colors.textMuted}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  container: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  header: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: 6,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.navy,
    lineHeight: 28,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
  },
  form: {
    gap: spacing.md,
  },
  field: {
    width: '100%',
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.navy,
    lineHeight: 18,
  },
  input: {
    width: '100%',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 14 : 12,
    backgroundColor: colors.white,
    fontSize: 15,
    color: colors.text,
    lineHeight: 20,
  },
  readOnlyField: {
    width: '100%',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 14 : 12,
    backgroundColor: colors.surfaceLight || '#f1f5f9',
  },
  readOnlyText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.navy,
    letterSpacing: 0.3,
  },
  passwordWrap: {
    position: 'relative',
    width: '100%',
  },
  passwordInput: {
    paddingRight: 48,
  },
  passwordToggle: {
    position: 'absolute',
    right: 10,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    width: 36,
  },
  error: { color: colors.danger, fontSize: 12, lineHeight: 16 },
  ok: { color: colors.emerald, fontSize: 12, lineHeight: 16 },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 16 },
  submitWrap: {
    marginTop: spacing.lg,
    paddingTop: spacing.sm,
  },
});
