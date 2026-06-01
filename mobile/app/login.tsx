import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { roleHomePath, useAuth } from '@/src/lib/auth';
import { API_BASE_URL } from '@/src/lib/api';
import { colors, radius, spacing } from '@/src/theme';

export default function LoginScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    setError('');
    setLoading(true);
    const result = await signIn(email.trim(), password);
    setLoading(false);
    if (!result.ok) {
      setError(result.message || 'Login failed');
      return;
    }
    router.replace(roleHomePath(result.user?.role, result.user) as Href);
  };

  return (
    <LinearGradient colors={[colors.bgGradientTop, colors.bg, '#f8fafc']} style={styles.root}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.inner}
      >
        <Text style={styles.brand}>VISWAM LMS</Text>
        <Text style={styles.tagline}>Premium learning on mobile</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Sign in</Text>
          <Text style={styles.hint}>Same account as the web app</Text>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="you@school.edu"
            placeholderTextColor={colors.textMuted}
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Password"
            placeholderTextColor={colors.textMuted}
          />

          <Pressable style={styles.btn} onPress={onSubmit} disabled={loading}>
            {loading ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.btnText}>Continue</Text>
            )}
          </Pressable>
        </View>

        <Text style={styles.apiHint}>API: {API_BASE_URL}</Text>
        <Text style={styles.apiSub}>
          Default: DigitalOcean API. For local dev on a phone, set EXPO_PUBLIC_API_URL to your PC LAN IP.
        </Text>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  inner: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  brand: {
    fontSize: 32,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
    letterSpacing: -1,
  },
  tagline: {
    textAlign: 'center',
    color: colors.emerald,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
    marginBottom: spacing.xl,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { fontSize: 22, fontWeight: '700', color: colors.text },
  hint: { color: colors.textMuted, fontSize: 13, marginTop: 4, marginBottom: spacing.md },
  label: { color: colors.textMuted, fontSize: 12, marginBottom: 6, marginTop: 8 },
  input: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderMint,
    borderRadius: radius.md,
    padding: 14,
    color: colors.text,
    fontSize: 16,
  },
  error: { color: colors.danger, fontSize: 13, marginBottom: 8 },
  btn: {
    marginTop: spacing.lg,
    backgroundColor: colors.emerald,
    borderRadius: radius.md,
    paddingVertical: 16,
    alignItems: 'center',
  },
  btnText: { color: colors.white, fontWeight: '700', fontSize: 16 },
  apiHint: {
    marginTop: spacing.lg,
    textAlign: 'center',
    color: colors.textMuted,
    fontSize: 11,
  },
  apiSub: { textAlign: 'center', color: colors.textMuted, fontSize: 10, marginTop: 4 },
});
