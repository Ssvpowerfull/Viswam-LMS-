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
import { BlurView } from 'expo-blur';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { PremiumAuthBackground } from '@/src/components/auth/PremiumAuthBackground';
import { TvFocusablePressable } from '@/src/components/tv/TvFocusablePressable';
import { TvFocusTextInput, type TvFocusTextInputHandle } from '@/src/components/tv/TvFocusTextInput';
import { Colors } from '@/constants/Colors';
import { Layout } from '@/constants/Styles';
import { COMPANY_NAME, PRODUCT_TAGLINE } from '@/src/lib/brand';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { TV, tvScale } from '@/src/theme/tv';

const INTRO_MS = 1100;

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
  const wideLandscape = isWideLayout && isLandscape;

  const [phase, setPhase] = useState<'intro' | 'login'>(skipIntro ? 'login' : 'intro');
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
  const logoScale = useRef(new Animated.Value(skipIntro ? 0.95 : 0.28)).current;
  const logoOpacity = useRef(new Animated.Value(skipIntro ? 1 : 0)).current;
  const taglineOpacity = useRef(new Animated.Value(skipIntro ? 1 : 0)).current;
  const formOpacity = useRef(new Animated.Value(skipIntro ? 1 : 0)).current;
  const formTranslate = useRef(new Animated.Value(skipIntro ? 0 : 36)).current;
  const introFlash = useRef(new Animated.Value(0)).current;

  const revealLogin = useCallback(() => {
    setPhase('login');
    onIntroFinished?.();
    Animated.parallel([
      Animated.timing(formOpacity, {
        toValue: 1,
        duration: 650,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(formTranslate, {
        toValue: 0,
        duration: 650,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(logoScale, {
        toValue: wideLandscape ? 1 : 0.95,
        duration: 700,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [formOpacity, formTranslate, logoScale, onIntroFinished, wideLandscape]);

  const skipToLogin = useCallback(() => {
    logoScale.setValue(wideLandscape ? 1 : 0.95);
    logoOpacity.setValue(1);
    taglineOpacity.setValue(1);
    revealLogin();
  }, [logoOpacity, logoScale, revealLogin, taglineOpacity, wideLandscape]);

  useEffect(() => {
    if (skipIntro) return;

    const zoom = Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1.12,
          duration: 1100,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(logoScale, {
        toValue: 1,
        duration: 380,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    const tagline = Animated.timing(taglineOpacity, {
      toValue: 1,
      duration: 500,
      delay: 200,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });

    const flash = Animated.sequence([
      Animated.delay(1500),
      Animated.timing(introFlash, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(introFlash, {
        toValue: 0,
        duration: 420,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    Animated.parallel([zoom, tagline, flash]).start();
    const timer = setTimeout(revealLogin, INTRO_MS);
    return () => clearTimeout(timer);
  }, [introFlash, logoOpacity, logoScale, revealLogin, skipIntro, taglineOpacity]);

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
      <Animated.View
        pointerEvents="none"
        style={[
          styles.introFlash,
          {
            opacity: introFlash.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 0.18],
            }),
          },
        ]}
      />

      {phase === 'intro' ? (
        <TvFocusablePressable
          testID="home_login_button"
          accessibilityLabel="home_login_button"
          accessibilityRole="button"
          focusable={isTv}
          style={[styles.skipBtn, { top: insets.top + 10, right: horizontalPad + insets.right }]}
          onPress={skipToLogin}
        >
          <Text style={[styles.skipBtnText, isTv && styles.skipBtnTextTv]}>Log In</Text>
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
          <Ionicons name="chevron-back" size={isTv ? 24 : 20} color="rgba(255,255,255,0.85)" />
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
              paddingTop: insets.top + (phase === 'intro' ? 48 : loginPhoneLayout ? (keyboardOpen ? 12 : 52) : 16),
              paddingBottom: 24 + insets.bottom,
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
                variant="light"
                showCompany={false}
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
                maxWidth: wideLandscape ? 460 : undefined,
              }}
            >
              <View style={styles.glassWrap}>
                {Platform.OS === 'ios' ? (
                  <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFill} />
                ) : null}
                <View style={styles.glassOverlay} />

                <View style={[styles.formInner, keyboardOpen && loginPhoneLayout && styles.formInnerCompact]}>
                  {!keyboardOpen || !loginPhoneLayout ? (
                    <>
                      <Text testID="login_screen_title" style={styles.formEyebrow}>
                        Welcome back
                      </Text>
                      <Text style={styles.formTitle}>Sign in to continue learning</Text>
                      <Text style={styles.formHint}>
                        Sign in once — you stay signed in on this device until you sign out.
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
                      <Ionicons name="alert-circle-outline" size={18} color="#FF8A80" />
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
                        style={styles.tvPasswordToggle}
                        onPress={() => setShowPassword((v) => !v)}
                      >
                        <Ionicons
                          name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                          size={tvScale(24)}
                          color="rgba(255,255,255,0.75)"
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
                          placeholderTextColor="rgba(255,255,255,0.35)"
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
                            placeholderTextColor="rgba(255,255,255,0.35)"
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
                              color="rgba(255,255,255,0.55)"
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
                    style={[styles.submitBtn, isTv && styles.submitBtnTv, loading && styles.submitBtnDisabled]}
                    onPress={() => void handleSubmit()}
                    disabled={loading}
                  >
                    {loading ? (
                      <ActivityIndicator color={Colors.primaryForeground} />
                    ) : (
                      <>
                        <Text style={[styles.submitBtnText, isTv && styles.submitBtnTextTv]}>Sign In</Text>
                        <Ionicons name="arrow-forward" size={isTv ? 22 : 18} color="#fff" />
                      </>
                    )}
                  </TvFocusablePressable>

                  {!keyboardOpen || !loginPhoneLayout ? (
                    <View style={styles.trustRow}>
                      <View style={styles.trustItem}>
                        <Ionicons name="shield-checkmark" size={16} color="#D4AF5A" />
                        <Text style={styles.trustText}>Secure</Text>
                      </View>
                      <View style={styles.trustItem}>
                        <Ionicons name="download-outline" size={16} color="#D4AF5A" />
                        <Text style={styles.trustText}>Offline ready</Text>
                      </View>
                      <View style={styles.trustItem}>
                        <Ionicons name="log-in-outline" size={16} color="#D4AF5A" />
                        <Text style={styles.trustText}>One-time login</Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              </View>

              {!keyboardOpen || !loginPhoneLayout ? (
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
  introFlash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#fff',
    zIndex: 1,
  },
  skipBtn: {
    position: 'absolute',
    zIndex: 20,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  skipBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
    letterSpacing: 0.3,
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
    color: 'rgba(255,255,255,0.85)',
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
    gap: 28,
  },
  logoStage: {
    alignItems: 'center',
    marginBottom: 12,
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
    marginTop: 14,
    color: 'rgba(255,255,255,0.72)',
    fontSize: 15,
    fontWeight: '500',
    textAlign: 'center',
    letterSpacing: 0.2,
    maxWidth: 300,
  },
  glassWrap: {
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(12, 24, 48, 0.72)',
  },
  glassOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Platform.OS === 'ios' ? 'rgba(8, 16, 32, 0.35)' : 'rgba(8, 16, 32, 0.82)',
  },
  formInner: {
    padding: 22,
  },
  formInnerCompact: {
    paddingTop: 16,
    paddingBottom: 16,
    paddingHorizontal: 18,
  },
  formEyebrow: {
    color: '#D4AF5A',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2.2,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  formTitle: {
    color: '#fff',
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 0.2,
    marginBottom: 8,
  },
  formTitleCompact: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 0.2,
    marginBottom: 12,
  },
  formHint: {
    color: 'rgba(255,255,255,0.58)',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 18,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(192, 57, 43, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 138, 128, 0.35)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorText: {
    color: '#FFAB9D',
    fontSize: 14,
    flex: 1,
  },
  fieldLabel: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
    marginTop: 12,
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 14 : 12,
    color: '#fff',
    fontSize: 16,
  },
  inputFocused: {
    borderColor: 'rgba(212, 175, 90, 0.75)',
    backgroundColor: 'rgba(255,255,255,0.09)',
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
    marginTop: 22,
    backgroundColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 6,
  },
  submitBtnDisabled: { opacity: 0.75 },
  submitBtnText: {
    color: Colors.primaryForeground,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  submitBtnTv: {
    marginTop: tvScale(22),
    paddingVertical: tvScale(18),
    minHeight: TV.buttonMinHeight,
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
  tvPasswordToggleText: {
    color: 'rgba(255,255,255,0.75)',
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
    gap: 14,
    marginTop: 18,
    justifyContent: 'center',
  },
  trustItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trustText: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 12,
    fontWeight: '600',
  },
  footer: {
    marginTop: 18,
    textAlign: 'center',
    color: 'rgba(255,255,255,0.35)',
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.4,
  },
});
