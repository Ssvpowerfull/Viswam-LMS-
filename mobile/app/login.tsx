import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { roleHomePath, useAuth } from '@/src/lib/auth';
import { API_BASE_URL } from '@/src/lib/api';
import { Colors } from '@/constants/Colors';
import { Layout, Styles, Typography } from '@/constants/Styles';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';

/** LoginScreen — school + super admin (role from API) */
export default function LoginScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { isPhone, isLandscape, isWideLayout, contentMaxWidth, screenPadding } =
    useDeviceFormFactor();
  const wideLandscape = isWideLayout && isLandscape;

  const onSubmit = async () => {
    setError('');
    setLoading(true);
    const result = await signIn(username.trim(), password);
    setLoading(false);
    if (!result.ok) {
      setError(result.message || 'Login failed');
      return;
    }
    router.replace(roleHomePath(result.user?.role, result.user) as Href);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Pressable
        testID="login_back_home"
        accessibilityLabel="login_back_home"
        accessibilityRole="button"
        style={styles.backLink}
        onPress={() => router.push('/home')}
      >
        <Ionicons name="chevron-back" size={20} color={Colors.primary} />
        <Text style={styles.backText}>Home</Text>
      </Pressable>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            wideLandscape && styles.scrollWide,
            isWideLayout && contentMaxWidth
              ? { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }
              : null,
            { paddingHorizontal: isPhone ? Layout.screenPadding : screenPadding },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {wideLandscape ? (
            <View style={styles.wideHero}>
              <ViswamLogo size="lg" style={styles.wideBrandLogo} />
              <Text style={styles.wideTagline}>
                Premium offline video learning for schools — built for classroom tablets and TVs.
              </Text>
            </View>
          ) : (
            <View style={styles.logoWrap}>
              <ViswamLogo size="md" />
            </View>
          )}

          <View style={[styles.card, wideLandscape && styles.cardWide]}>
            <View style={styles.accentStripe} />
            <Text testID="login_screen_title" style={Typography.labelUpper}>
              Log in now
            </Text>

            {error ? (
              <View
                testID="login_error_message"
                accessibilityLabel="login_error_message"
                style={[styles.errorBox, { marginTop: 16 }]}
              >
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <Text style={styles.fieldLabel}>Username</Text>
            <TextInput
              testID="username_input"
              accessibilityLabel="username_input"
              style={[Styles.input, emailFocused && Styles.inputFocused, styles.field]}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              keyboardType="default"
              placeholder="Enter username"
              placeholderTextColor={Colors.muted}
              onFocus={() => setEmailFocused(true)}
              onBlur={() => setEmailFocused(false)}
            />

            <Text style={styles.fieldLabel}>Password</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                testID="password_input"
                accessibilityLabel="password_input"
                style={[
                  Styles.input,
                  passwordFocused && Styles.inputFocused,
                  styles.field,
                  styles.passwordInput,
                ]}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                placeholder="••••••••"
                placeholderTextColor={Colors.muted}
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
              />
              <Pressable
                testID="login_toggle_password"
                accessibilityLabel={showPassword ? 'hide_password' : 'show_password'}
                accessibilityRole="button"
                style={styles.passwordToggle}
                onPress={() => setShowPassword((v) => !v)}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={22}
                  color={Colors.muted}
                />
              </Pressable>
            </View>

            <Pressable
              testID="login_button"
              accessibilityLabel="login_button"
              accessibilityRole="button"
              style={[Styles.btnPrimary, styles.submitBtn]}
              onPress={() => void onSubmit()}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={Colors.primaryForeground} />
              ) : (
                <Text style={Styles.btnPrimaryText}>Log In</Text>
              )}
            </Pressable>

            <Pressable onPress={() => router.push('/login')} style={styles.saLink}>
              <Text style={styles.saLinkText}>Super Admin Login</Text>
            </Pressable>
          </View>

          <Text style={styles.footer}>
            Not a subscriber?{' '}
            <Text style={styles.footerLink} onPress={() => router.push('/login')}>
              Contact your school
            </Text>
          </Text>

          {__DEV__ ? (
            <Text style={styles.devApiHint} selectable>
              API: {API_BASE_URL}
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Layout.screenPadding,
    paddingTop: 8,
  },
  backText: { color: Colors.primary, fontWeight: '600', fontSize: 15 },
  scroll: {
    paddingBottom: 32,
    flexGrow: 1,
    justifyContent: 'center',
  },
  scrollWide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 28,
    flexWrap: 'wrap',
  },
  wideHero: {
    flex: 1,
    minWidth: 280,
    justifyContent: 'center',
    paddingVertical: 24,
  },
  wideBrandLogo: { marginBottom: 4 },
  wideTagline: {
    marginTop: 12,
    fontSize: 16,
    lineHeight: 24,
    color: Colors.textSecondary,
    maxWidth: 420,
  },
  cardWide: {
    flex: 1,
    minWidth: 320,
    maxWidth: 460,
  },
  logoWrap: { alignItems: 'center', marginBottom: 28 },
  card: {
    ...Styles.card,
    overflow: 'hidden',
    paddingTop: 0,
  },
  accentStripe: {
    height: 4,
    backgroundColor: Colors.accent,
    marginHorizontal: -16,
    marginBottom: 20,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
    marginBottom: 6,
    marginTop: 14,
  },
  field: { marginTop: 0 },
  passwordWrap: { position: 'relative' },
  passwordInput: { paddingRight: 44 },
  passwordToggle: {
    position: 'absolute',
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  submitBtn: { marginTop: 22 },
  errorBox: Styles.errorBox,
  errorText: { color: Colors.error, fontSize: 14 },
  saLink: { marginTop: 18, alignItems: 'center' },
  saLinkText: { color: Colors.accent, fontWeight: '600', fontSize: 14 },
  footer: {
    textAlign: 'center',
    marginTop: 24,
    fontSize: 14,
    color: Colors.textSecondary,
  },
  footerLink: { color: Colors.primary, fontWeight: '600' },
  devApiHint: {
    textAlign: 'center',
    marginTop: 16,
    fontSize: 11,
    color: Colors.muted,
    paddingHorizontal: 8,
  },
});
