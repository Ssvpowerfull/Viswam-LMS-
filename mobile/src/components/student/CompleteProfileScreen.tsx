import { useCallback, useEffect, useState, type ReactNode } from 'react';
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
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { DsButton } from '@/src/design-system/components/DsButton';
import { useAuth } from '@/src/lib/auth';
import { apiFetch, setStoredUser, type AuthUser } from '@/src/lib/api';
import { LoadingView } from '@/src/components/LoadingView';
import { colors, radius, spacing } from '@/src/theme';

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

/** School login id shown on Complete Profile (username, else email local-part). */
export function resolveProfileLoginUsername(user?: AuthUser | null): string {
  const direct = String(user?.username || '').trim();
  if (direct && direct !== '-') return direct;
  const email = String(user?.email || '').trim();
  if (!email || email === '-') return '';
  if (!email.includes('@')) return email;
  const local = email.split('@')[0] || '';
  // Ignore placeholder / generated contact emails that aren't the school login id.
  if (!local || /^student/i.test(local) || local.includes('+')) return '';
  return local;
}

export function CompleteProfileScreen() {
  const { user, refreshUser, signOut } = useAuth();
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
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);

  const goToLogin = useCallback(async () => {
    await signOut();
    router.replace('/home');
  }, [signOut]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      void goToLogin();
      return true;
    });
    return () => sub.remove();
  }, [goToLogin]);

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

    let cancelled = false;
    void (async () => {
      // Prefer fresh /api/auth/me so username is present (older payloads omitted it).
      let resolved = user;
      try {
        const res = await apiFetch<{ user?: AuthUser }>('/api/auth/me');
        if (res.ok && res.data?.user) {
          resolved = { ...user, ...res.data.user };
          await setStoredUser(resolved);
        }
      } catch {
        /* keep cached user */
      }
      if (cancelled) return;
      setUsername(resolveProfileLoginUsername(resolved));
      setFullName(resolved.fullName?.startsWith('Student ') ? '' : resolved.fullName || '');
      setEmail(resolved.email || '');
      setPhone(resolved.phone || '');
      setParentPhone(resolved.parentPhone || '');
      setProfilePhoto(resolved.profilePhoto || '');
      setBootLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const passwordsMatch = password === confirmPassword && confirmPassword.length > 0;
  const passwordOk = password.trim().length >= 6;
  const canSubmit =
    fullName.trim().length > 0 &&
    username.trim().length >= 3 &&
    passwordOk &&
    passwordsMatch &&
    !loading;

  const submitBlockers = (): string[] => {
    const issues: string[] = [];
    if (!fullName.trim()) issues.push('Enter your full name.');
    if (username.trim().length < 3) issues.push('Username is missing. Go back to login and try again.');
    if (!password) issues.push('Enter a new password.');
    else if (password.trim().length < 6) issues.push('Password must be at least 6 characters.');
    if (!confirmPassword) issues.push('Confirm your password.');
    else if (password !== confirmPassword) issues.push('Passwords do not match.');
    return issues;
  };

  const applyPickedImage = async (asset: ImagePicker.ImagePickerAsset) => {
    const uri = asset.uri;
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && typeof info.size === 'number' && info.size > MAX_PHOTO_BYTES) {
      Alert.alert('Photo too large', 'Please choose an image up to 2MB.');
      return;
    }
    let dataUrl = '';
    if (asset.base64) {
      const mime = asset.mimeType || 'image/jpeg';
      dataUrl = `data:${mime};base64,${asset.base64}`;
    } else {
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const mime = asset.mimeType || 'image/jpeg';
      dataUrl = `data:${mime};base64,${base64}`;
    }
    setProfilePhoto(dataUrl);
  };

  const takePhotoWithCamera = async () => {
    if (pickingPhoto) return;
    setPickingPhoto(true);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Camera access needed',
          'Please allow camera access in Settings to take a profile photo.',
        );
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
        base64: true,
      });
      if (result.canceled || !result.assets?.length) return;
      await applyPickedImage(result.assets[0]);
    } catch (err) {
      Alert.alert(
        'Camera',
        err instanceof Error ? err.message : 'Could not open the camera. Please try again.',
      );
    } finally {
      setPickingPhoto(false);
    }
  };

  const chooseFromGallery = async () => {
    if (pickingPhoto) return;
    setPickingPhoto(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Photos access needed',
          'Please allow photo library access in Settings to choose a profile photo.',
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
        base64: true,
      });
      if (result.canceled || !result.assets?.length) return;
      await applyPickedImage(result.assets[0]);
    } catch (err) {
      Alert.alert(
        'Photos',
        err instanceof Error ? err.message : 'Could not open photos. Please try again.',
      );
    } finally {
      setPickingPhoto(false);
    }
  };

  const pickPhoto = () => {
    Alert.alert('Profile photo', 'How would you like to add your photo?', [
      { text: 'Take photo', onPress: () => void takePhotoWithCamera() },
      { text: 'Choose from gallery', onPress: () => void chooseFromGallery() },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleSubmit = async () => {
    const blockers = submitBlockers();
    if (blockers.length) {
      Alert.alert('Complete required fields', blockers.join('\n'));
      return;
    }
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
          <View style={styles.topBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to login"
              onPress={() => void goToLogin()}
              style={styles.backBtn}
              hitSlop={8}
            >
              <Ionicons name="arrow-back" size={20} color={colors.navy} />
              <Text style={styles.backBtnText}>Back to login</Text>
            </Pressable>
          </View>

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
                <Text style={styles.readOnlyText}>{username || 'Not assigned yet'}</Text>
              </View>
            </ProfileField>

            <ProfileField
              label="New Password *"
              hint={password && password.length < 6 ? 'Minimum 6 characters' : undefined}
              error={password && password.length < 6 ? 'Password must be at least 6 characters' : undefined}
            >
              <PasswordInput
                value={password}
                onChangeText={setPassword}
                showPassword={showPassword}
                onToggle={() => setShowPassword((v) => !v)}
                placeholder="Create a password"
              />
            </ProfileField>

            <ProfileField
              label="Confirm Password *"
              error={
                confirmPassword && !passwordsMatch ? 'Passwords do not match' : undefined
              }
            >
              <PasswordInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                showPassword={showConfirmPassword}
                onToggle={() => setShowConfirmPassword((v) => !v)}
                placeholder="Re-enter your password"
              />
            </ProfileField>

            <ProfileField label="Profile Photo (optional)">
              <View style={styles.photoRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Take profile photo with camera"
                  onPress={() => void takePhotoWithCamera()}
                  disabled={pickingPhoto}
                  style={styles.photoPreview}
                >
                  {profilePhoto ? (
                    <Image source={{ uri: profilePhoto }} style={styles.photoImage} />
                  ) : (
                    <Ionicons name="camera-outline" size={22} color={colors.textMuted} />
                  )}
                </Pressable>
                <View style={styles.photoActions}>
                  <DsButton
                    label={pickingPhoto ? 'Opening…' : profilePhoto ? 'Change photo' : 'Add photo'}
                    variant="secondary"
                    onPress={pickPhoto}
                    disabled={pickingPhoto}
                    icon="image-outline"
                    fullWidth
                  />
                  {profilePhoto ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setProfilePhoto('')}
                      style={styles.removePhotoBtn}
                    >
                      <Text style={styles.removePhotoText}>Remove photo</Text>
                    </Pressable>
                  ) : (
                    <Text style={styles.hint}>Tap the camera icon to take a photo</Text>
                  )}
                </View>
              </View>
            </ProfileField>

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
              onPress={() => void handleSubmit()}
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
  topBar: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  backBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingRight: 8,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.navy,
  },
  header: {
    paddingTop: spacing.xs,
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
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  photoPreview: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceLight || '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },
  photoActions: {
    flex: 1,
    gap: 6,
  },
  removePhotoBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  removePhotoText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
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
