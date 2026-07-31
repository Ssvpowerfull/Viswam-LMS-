import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  findNodeHandle,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { PremiumAuthBackground } from '@/src/components/auth/PremiumAuthBackground';
import { TvFocusablePressable } from '@/src/components/tv/TvFocusablePressable';
import { TvFocusTextInput, type TvFocusTextInputHandle } from '@/src/components/tv/TvFocusTextInput';
import { Layout } from '@/constants/Styles';
import { COMPANY_NAME, PRODUCT_TAGLINE } from '@/src/lib/brand';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { darkAppearance } from '@/src/theme/app-appearance';
import { TV, tvScale } from '@/src/theme/tv';
import { forceLandscapeOrientation } from '@/src/lib/app-orientation';

/** Short premium reveal - Netflix-style polish without a long cinematic wait. */
const INTRO_MS = 720;

/** Login is always dark; Super Admin stays light via ForceLightMode. */
const AUTH = {
  navy: darkAppearance.text,
  navyMuted: darkAppearance.textMuted,
  orange: darkAppearance.accent,
  orangeSoft: darkAppearance.accentMuted,
  orangeBorder: darkAppearance.chipActiveBorder,
  card: darkAppearance.surface,
  cardBorder: darkAppearance.border,
  inputBg: darkAppearance.inputBg,
  inputBorder: darkAppearance.inputBorder,
  placeholder: darkAppearance.textMuted,
  hint: darkAppearance.textSecondary,
  inputFocusedBg: darkAppearance.surfaceElevated,
  submitBg: darkAppearance.primary,
  skipBg: 'rgba(255,255,255,0.08)',
  skipBorder: 'rgba(255,255,255,0.16)',
  trustDot: 'rgba(255,255,255,0.28)',
  footer: 'rgba(244,245,247,0.42)',
} as const;

type Props = {
  skipIntro?: boolean;
  showBackHome?: boolean;
  onBackHome?: () => void;
  onSubmit: (username: string, password: string) => Promise<{ ok: boolean; message?: string }>;
  onIntroFinished?: () => void;
};

export function PremiumAuthExperience({
  skipIntro = false,
  showBackHome = false,
  onBackHome,
  onSubmit,
  onIntroFinished,
}: Props) {
  const insets = useSafeAreaInsets();
  const { isPhone, isLandscape, isWideLayout, isTv, contentMaxWidth, screenPadding } =
    useDeviceFormFactor();

  const [phase, setPhase] = useState<'intro' | 'login'>(skipIntro ? 'login' : 'intro');
  const [tvLandscapeReady, setTvLandscapeReady] = useState(isTv && isLandscape);
  const wideLandscape = isTv ? tvLandscapeReady : isWideLayout && isLandscape;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [usernameFocused, setUsernameFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const scrollRef = useRef<ScrollView>(null);
  const passwordRef = useRef<TextInput>(null);
  const tvUsernameRef = useRef<TvFocusTextInputHandle>(null);
  const tvPasswordRef = useRef<TvFocusTextInputHandle>(null);
  const tvPasswordToggleRef = useRef<View>(null);
  const tvLoginRef = useRef<View>(null);
  const [tvFocusHandles, setTvFocusHandles] = useState<{
    username?: number;
    password?: number;
    passwordToggle?: number;
    login?: number;
  }>({});
  const formOffsetY = useRef(0);
  const usernameOffsetY = useRef(0);
  const passwordOffsetY = useRef(0);
  const logoScale = useRef(new Animated.Value(skipIntro ? 0.98 : 0.86)).current;
  const logoOpacity = useRef(new Animated.Value(skipIntro ? 1 : 0)).current;
  const taglineOpacity = useRef(new Animated.Value(skipIntro ? 1 : 0)).current;
  const formOpacity = useRef(new Animated.Value(skipIntro ? 1 : 0)).current;
  const formTranslate = useRef(new Animated.Value(skipIntro ? 0 : 22)).current;

  useEffect(() => {
    if (!isTv) return;
    let active = true;
    void forceLandscapeOrientation().then((landscape) => {
      if (active) setTvLandscapeReady(landscape);
    });
    return () => {
      active = false;
    };
  }, [isTv]);

  const revealLogin = useCallback(() => {
    setPhase('login');
    onIntroFinished?.();
    Animated.parallel([
      Animated.timing(formOpacity, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(formTranslate, {
        toValue: 0,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(logoScale, {
        toValue: wideLandscape ? 1 : 0.98,
        duration: 400,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [formOpacity, formTranslate, logoScale, onIntroFinished, wideLandscape]);

  const skipToLogin = useCallback(() => {
    logoScale.setValue(wideLandscape ? 1 : 0.98);
    logoOpacity.setValue(1);
    taglineOpacity.setValue(1);
    revealLogin();
  }, [logoOpacity, logoScale, revealLogin, taglineOpacity, wideLandscape]);

  useEffect(() => {
    if (skipIntro) return;

    Animated.parallel([
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(logoScale, {
        toValue: 1.02,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: 380,
        delay: 120,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(revealLogin, INTRO_MS);
    return () => clearTimeout(timer);
  }, [logoOpacity, logoScale, revealLogin, skipIntro, taglineOpacity]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const scrollToField = useCallback((field: 'username' | 'password') => {
    const offset =
      field === 'username'
        ? formOffsetY.current + usernameOffsetY.current
        : formOffsetY.current + passwordOffsetY.current;
    const delay = Platform.OS === 'android' ? 80 : 0;
    setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, offset - 12), animated: true });
    }, delay);
  }, []);

  const keyboardOpen = keyboardHeight > 0;

  useEffect(() => {
    if (!keyboardOpen) return;
    if (passwordFocused) {
      scrollToField('password');
    } else if (usernameFocused) {
      scrollToField('username');
    }
  }, [keyboardHeight, keyboardOpen, passwordFocused, usernameFocused, scrollToField]);

  useEffect(() => {
    if (!isTv || phase !== 'login') return;
    const frame = requestAnimationFrame(() => {
      const usernameHandle = tvUsernameRef.current?.getNativeHandle() ?? null;
      const passwordHandle = tvPasswordRef.current?.getNativeHandle() ?? null;
      const passwordToggleHandle = findNodeHandle(tvPasswordToggleRef.current);
      const loginHandle = findNodeHandle(tvLoginRef.current);
      setTvFocusHandles({
        username: usernameHandle ?? undefined,
        password: passwordHandle ?? undefined,
        passwordToggle: passwordToggleHandle ?? undefined,
        login: loginHandle ?? undefined,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [isTv, phase]);

  const handleSubmit = async () => {
    setError('');
    setLoading(true);
    const result = await onSubmit(username.trim(), password);
    setLoading(false);
    if (!result.ok) {
      setError(result.message || 'Login failed');
    }
  };

  const horizontalPad = isPhone ? Layout.screenPadding : screenPadding;
  const loginPhoneLayout = phase === 'login' && isPhone && !wideLandscape;

  return (
    <PremiumAuthBackground hideDecorations={keyboardOpen && loginPhoneLayout}>
      <StatusBar style="light" />

      {phase === 'intro' ? (
        <TvFocusablePressable
          testID="home_login_button"
          accessibilityLabel="home_login_button"
          accessibilityRole="button"
          focusable={isTv}
          style={[styles.skipBtn, { top: insets.top + 10, right: horizontalPad + insets.right }]}
          onPress={skipToLogin}
        >
          <Text style={[styles.skipBtnText, isTv && styles.skipBtnTextTv]}>Sign In</Text>
        </TvFocusablePressable>
      ) : null}

      {showBackHome && phase === 'login' ? (
        <TvFocusablePressable
          testID="login_back_home"
          accessibilityLabel="login_back_home"
          accessibilityRole="button"
          focusable={isTv}
          style={[styles.backBtn, { top: insets.top + 8, left: horizontalPad + insets.left }]}
          onPress={onBackHome}
        >
          <Ionicons name="chevron-back" size={isTv ? 24 : 20} color={AUTH.navy} />
          <Text style={[styles.backBtnText, isTv && styles.backBtnTextTv]}>Home</Text>
        </TvFocusablePressable>
      ) : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 8 : 0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scroll,
            loginPhoneLayout && styles.scrollLoginPhone,
            wideLandscape && styles.scrollWide,
            keyboardOpen && loginPhoneLayout && styles.scrollKeyboardOpen,
            {
              paddingTop: insets.top + (phase === 'intro' ? 48 : loginPhoneLayout ? (keyboardOpen ? 12 : 44) : 20),
              paddingBottom: 28 + insets.bottom,
              paddingHorizontal: horizontalPad,
            },
            isWideLayout && contentMaxWidth
              ? { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }
              : null,
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={keyboardOpen}
          nestedScrollEnabled
        >
          {!keyboardOpen || !loginPhoneLayout ? (
            <Animated.View
              style={[
                styles.logoStage,
                wideLandscape && phase === 'login' && styles.logoStageWide,
                {
                  opacity: logoOpacity,
                  transform: [{ scale: logoScale }],
                },
              ]}
            >
              <ViswamLogo
                size="2xl"
                variant="dark"
                showCompany={false}
                chip
                style={styles.logo}
              />
              <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
                {PRODUCT_TAGLINE}
              </Animated.Text>
            </Animated.View>
          ) : null}

          {phase === 'login' ? (
            <Animated.View
              onLayout={(event) => {
                formOffsetY.current = event.nativeEvent.layout.y;
              }}
              style={{
                opacity: formOpacity,
                transform: [{ translateY: formTranslate }],
                flex: wideLandscape ? 1 : undefined,
                minWidth: wideLandscape ? 320 : undefined,
                maxWidth: wideLandscape ? 440 : undefined,
              }}
            >
              <View style={styles.card}>
                <View
                  style={[
                    styles.formInner,
                    isTv && wideLandscape && styles.formInnerTvLandscape,
                    keyboardOpen && loginPhoneLayout && styles.formInnerCompact,
                  ]}
                >
                  {!keyboardOpen || !loginPhoneLayout ? (
                    <>
                      <Text testID="login_screen_title" style={styles.formEyebrow}>
                        Welcome back
                      </Text>
                      <Text style={styles.formTitle}>Sign in to continue</Text>
                      <Text
                        style={[
                          styles.formHint,
                          isTv && wideLandscape && styles.formHintTvLandscape,
                        ]}
                      >
                        Stay signed in on this device until you sign out.
                      </Text>
                    </>
                  ) : (
                    <Text testID="login_screen_title" style={styles.formTitleCompact}>
                      Sign in
                    </Text>
                  )}

                  {error ? (
                    <View
                      testID="login_error_message"
                      accessibilityLabel="login_error_message"
                      style={styles.errorBox}
                    >
                      <Ionicons name="alert-circle-outline" size={18} color={darkAppearance.danger} />
                      <Text style={styles.errorText}>{error}</Text>
                    </View>
                  ) : null}

                  {isTv ? (
                    <>
                      <TvFocusTextInput
                        ref={tvUsernameRef}
                        label="Username"
                        testID="username_input"
                        accessibilityLabel="username_input"
                        value={username}
                        onChangeText={setUsername}
                        autoCapitalize="none"
                        returnKeyType="next"
                        placeholder="Enter username"
                        hasTVPreferredFocus
                        nextFocusDown={tvFocusHandles.password}
                        onSubmitEditing={() => tvPasswordRef.current?.focus()}
                      />
                      <TvFocusTextInput
                        ref={tvPasswordRef}
                        label="Password"
                        testID="password_input"
                        accessibilityLabel="password_input"
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!showPassword}
                        returnKeyType="done"
                        placeholder="••••••••"
                        nextFocusUp={tvFocusHandles.username}
                        nextFocusDown={tvFocusHandles.login}
                        nextFocusRight={tvFocusHandles.passwordToggle}
                        onSubmitEditing={() => void handleSubmit()}
                      />
                      <TvFocusablePressable
                        ref={tvPasswordToggleRef}
                        testID="login_toggle_password"
                        accessibilityLabel={showPassword ? 'hide_password' : 'show_password'}
                        accessibilityRole="button"
                        focusable
                        nextFocusLeft={tvFocusHandles.password}
                        nextFocusDown={tvFocusHandles.login}
                        style={[
                          styles.tvPasswordToggle,
                          wideLandscape && styles.tvPasswordToggleLandscape,
                        ]}
                        onPress={() => setShowPassword((v) => !v)}
                      >
                        <Ionicons
                          name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                          size={tvScale(24)}
                          color={AUTH.navyMuted}
                        />
                        <Text style={styles.tvPasswordToggleText}>
                          {showPassword ? 'Hide password' : 'Show password'}
                        </Text>
                      </TvFocusablePressable>
                    </>
                  ) : (
                    <>
                      <View
                        onLayout={(event) => {
                          usernameOffsetY.current = event.nativeEvent.layout.y;
                        }}
                      >
                        <Text style={styles.fieldLabel}>Username</Text>
                        <TextInput
                          testID="username_input"
                          accessibilityLabel="username_input"
                          style={[styles.input, usernameFocused && styles.inputFocused]}
                          value={username}
                          onChangeText={setUsername}
                          autoCapitalize="none"
                          keyboardType="default"
                          returnKeyType="next"
                          blurOnSubmit={false}
                          placeholder="Enter username"
                          placeholderTextColor={AUTH.placeholder}
                          onFocus={() => {
                            setUsernameFocused(true);
                            scrollToField('username');
                          }}
                          onBlur={() => setUsernameFocused(false)}
                          onSubmitEditing={() => {
                            passwordRef.current?.focus();
                            scrollToField('password');
                          }}
                        />
                      </View>

                      <View
                        onLayout={(event) => {
                          passwordOffsetY.current = event.nativeEvent.layout.y;
                        }}
                      >
                        <Text style={styles.fieldLabel}>Password</Text>
                        <View style={styles.passwordWrap}>
                          <TextInput
                            ref={passwordRef}
                            testID="password_input"
                            accessibilityLabel="password_input"
                            style={[
                              styles.input,
                              passwordFocused && styles.inputFocused,
                              styles.passwordInput,
                            ]}
                            value={password}
                            onChangeText={setPassword}
                            secureTextEntry={!showPassword}
                            returnKeyType="done"
                            placeholder="••••••••"
                            placeholderTextColor={AUTH.placeholder}
                            onFocus={() => {
                              setPasswordFocused(true);
                              scrollToField('password');
                            }}
                            onBlur={() => setPasswordFocused(false)}
                            onSubmitEditing={() => void handleSubmit()}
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
                              color={AUTH.navyMuted}
                            />
                          </Pressable>
                        </View>
                      </View>
                    </>
                  )}

                  <TvFocusablePressable
                    ref={isTv ? tvLoginRef : undefined}
                    testID="login_button"
                    accessibilityLabel="login_button"
                    accessibilityRole="button"
                    focusable={isTv}
                    nextFocusUp={isTv ? tvFocusHandles.password : undefined}
                    style={[
                      styles.submitBtn,
                      isTv && styles.submitBtnTv,
                      isTv && wideLandscape && styles.submitBtnTvLandscape,
                      loading && styles.submitBtnDisabled,
                    ]}
                    onPress={() => void handleSubmit()}
                    disabled={loading}
                  >
                    {loading ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <>
                        <Text style={[styles.submitBtnText, isTv && styles.submitBtnTextTv]}>Sign In</Text>
                        <Ionicons name="arrow-forward" size={isTv ? 22 : 18} color="#FFFFFF" />
                      </>
                    )}
                  </TvFocusablePressable>

                  {(!keyboardOpen || !loginPhoneLayout) && !isTv ? (
                    <View style={styles.trustRow}>
                      <View style={styles.trustItem}>
                        <Ionicons name="shield-checkmark" size={15} color={AUTH.orange} />
                        <Text style={styles.trustText}>Secure</Text>
                      </View>
                      <View style={styles.trustDot} />
                      <View style={styles.trustItem}>
                        <Ionicons name="download-outline" size={15} color={AUTH.orange} />
                        <Text style={styles.trustText}>Offline ready</Text>
                      </View>
                      <View style={styles.trustDot} />
                      <View style={styles.trustItem}>
                        <Ionicons name="log-in-outline" size={15} color={AUTH.orange} />
                        <Text style={styles.trustText}>One-time login</Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              </View>

              {(!keyboardOpen || !loginPhoneLayout) && !isTv ? (
                <Text style={styles.footer}>{COMPANY_NAME}</Text>
              ) : null}
            </Animated.View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </PremiumAuthBackground>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  skipBtn: {
    position: 'absolute',
    zIndex: 20,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AUTH.skipBorder,
    backgroundColor: AUTH.skipBg,
  },
  skipBtnText: {
    color: AUTH.navy,
    fontWeight: '700',
    fontSize: 14,
    letterSpacing: 0.2,
  },
  backBtn: {
    position: 'absolute',
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingRight: 12,
  },
  backBtnText: {
    color: AUTH.navy,
    fontWeight: '600',
    fontSize: 15,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  scrollLoginPhone: {
    justifyContent: 'flex-start',
  },
  scrollKeyboardOpen: {
    justifyContent: 'flex-start',
  },
  scrollWide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 32,
  },
  logoStage: {
    alignItems: 'center',
    marginBottom: 18,
  },
  logoStageWide: {
    flex: 1,
    justifyContent: 'center',
    marginBottom: 0,
  },
  logo: {
    alignItems: 'center',
  },
  tagline: {
    marginTop: 12,
    color: AUTH.navyMuted,
    fontSize: 15,
    fontWeight: '500',
    textAlign: 'center',
    letterSpacing: 0.15,
    lineHeight: 22,
    maxWidth: 300,
  },
  card: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: AUTH.cardBorder,
    backgroundColor: AUTH.card,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.35,
    shadowRadius: 28,
    elevation: 8,
  },
  formInner: {
    padding: 24,
  },
  formInnerTvLandscape: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  formInnerCompact: {
    paddingTop: 16,
    paddingBottom: 16,
    paddingHorizontal: 18,
  },
  formEyebrow: {
    color: AUTH.orange,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.8,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  formTitle: {
    color: AUTH.navy,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.3,
    lineHeight: 32,
    marginBottom: 8,
  },
  formTitleCompact: {
    color: AUTH.navy,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 12,
  },
  formHint: {
    color: AUTH.hint,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '400',
    marginBottom: 20,
  },
  formHintTvLandscape: {
    marginBottom: 10,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorText: {
    color: darkAppearance.danger,
    fontSize: 14,
    flex: 1,
    lineHeight: 20,
  },
  fieldLabel: {
    color: AUTH.navyMuted,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 7,
    marginTop: 12,
  },
  input: {
    backgroundColor: AUTH.inputBg,
    borderWidth: 1.5,
    borderColor: AUTH.inputBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 14 : 12,
    color: AUTH.navy,
    fontSize: 16,
    fontWeight: '500',
  },
  inputFocused: {
    borderColor: AUTH.orangeBorder,
    backgroundColor: AUTH.inputFocusedBg,
    shadowColor: AUTH.orange,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
  },
  passwordWrap: { position: 'relative' },
  passwordInput: { paddingRight: 48 },
  passwordToggle: {
    position: 'absolute',
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  submitBtn: {
    marginTop: 24,
    backgroundColor: AUTH.submitBg,
    borderRadius: 14,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: AUTH.submitBg,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 5,
  },
  submitBtnDisabled: { opacity: 0.72 },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  submitBtnTv: {
    marginTop: tvScale(22),
    paddingVertical: tvScale(18),
    minHeight: TV.buttonMinHeight,
  },
  submitBtnTvLandscape: {
    marginTop: 14,
    paddingVertical: 12,
  },
  submitBtnTextTv: {
    fontSize: tvScale(18),
  },
  tvPasswordToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: 'transparent',
    alignSelf: 'flex-start',
  },
  tvPasswordToggleLandscape: {
    marginTop: 6,
    paddingVertical: 8,
  },
  tvPasswordToggleText: {
    color: AUTH.navyMuted,
    fontSize: tvScale(14),
    fontWeight: '600',
  },
  skipBtnTextTv: {
    fontSize: tvScale(16),
    paddingVertical: 4,
  },
  backBtnTextTv: {
    fontSize: tvScale(17),
  },
  trustRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 20,
  },
  trustItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  trustDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: AUTH.trustDot,
  },
  trustText: {
    color: AUTH.navyMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  footer: {
    marginTop: 18,
    textAlign: 'center',
    color: AUTH.footer,
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.35,
  },
});
