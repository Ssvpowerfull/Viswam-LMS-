import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { WebView } from 'react-native-webview';
import { LoadingView } from '@/src/components/LoadingView';
import { getProductLine, getStoredUser, getToken } from '@/src/lib/api';
import { useAuth } from '@/src/lib/auth';
import { isWebAuthUrl } from '@/src/lib/web-auth-url';
import { buildWebAppUrl, isValidWebAppUrl, WEB_APP_URL } from '@/src/lib/web-app-url';
import { buildWebStorageInjection } from '@/src/lib/webview-storage';
import { colors, radius, spacing } from '@/src/theme';

export type LmsWebViewProps = {
  /** Path on the web client, e.g. `/dashboard` or `/super-admin/dashboard`. */
  webPath: string;
  /** Sets `sessionStorage.superAdminRestoreView` before load (super-admin SPA sections). */
  superAdminRestoreView?: string;
  /** OTT Studio sub-tab: upload | restrictions | catalog */
  superAdminOttTab?: 'upload' | 'restrictions' | 'catalog';
  /** Extra query params, e.g. admin `tab=eduott` */
  queryParams?: Record<string, string>;
  /** Extra sessionStorage keys (string values). */
  sessionStorage?: Record<string, string>;
  /** Extra localStorage keys (merged with auth). */
  localStorage?: Record<string, string>;
};

/**
 * Loads the Vite web client with the same auth session as native login.
 * Use for full parity with the browser LMS (content studio, OTT, analytics, etc.).
 */
export function LmsWebView({
  webPath,
  superAdminRestoreView,
  superAdminOttTab,
  queryParams = {},
  sessionStorage = {},
  localStorage: localExtra = {},
}: LmsWebViewProps) {
  const router = useRouter();
  const { signOut } = useAuth();
  const uri = useMemo(() => {
    const base = buildWebAppUrl(webPath).split('#')[0].split('?')[0];
    const params = new URLSearchParams(queryParams);
    if (superAdminRestoreView) {
      params.set('sa_view', superAdminRestoreView);
    }
    if (superAdminOttTab) {
      params.set('sa_ott_tab', superAdminOttTab);
    }
    const qs = params.toString();
    const hash = superAdminRestoreView
      ? `#view=${encodeURIComponent(superAdminRestoreView)}`
      : '';
    return qs ? `${base}?${qs}${hash}` : `${base}${hash}`;
  }, [webPath, superAdminRestoreView, superAdminOttTab, queryParams]);
  const webRef = useRef<WebView>(null);
  const authRedirectRef = useRef(false);
  const [injectedScript, setInjectedScript] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [webKey, setWebKey] = useState(0);
  const [needsNativeLogin, setNeedsNativeLogin] = useState(false);

  const goNativeLogin = useCallback(() => {
    if (authRedirectRef.current) return;
    authRedirectRef.current = true;
    // Clear the native session too - otherwise the /login route sees a stale
    // user and bounces straight back into the webview (the "stuck" logout bug).
    void signOut().finally(() => {
      router.replace('/login');
    });
  }, [router, signOut]);

  useEffect(() => {
    if (needsNativeLogin) {
      goNativeLogin();
    }
  }, [needsNativeLogin, goNativeLogin]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getToken();
      if (!token) {
        if (!cancelled) {
          setNeedsNativeLogin(true);
          setInjectedScript(null);
        }
        return;
      }
      setNeedsNativeLogin(false);

      const user = await getStoredUser();
      const productLine = await getProductLine();

      const local: Record<string, string> = { ...localExtra };
      if (token) local.authToken = token;
      if (user) local.user = JSON.stringify(user);
      if (user?.role) local.userRole = user.role;
      if (user?.email) local.userEmail = user.email;
      if (productLine) local.productLine = productLine;

      const session: Record<string, string> = { ...sessionStorage };
      if (superAdminRestoreView) {
        session.superAdminRestoreView = superAdminRestoreView;
      }
      if (superAdminOttTab) {
        session.superAdminOttTab = superAdminOttTab;
      }

      if (!cancelled) {
        setInjectedScript(buildWebStorageInjection(local, session));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [webPath, superAdminRestoreView, superAdminOttTab, webKey]);

  const onWebNavigationChange = useCallback(
    (navState: { url: string }) => {
      if (isWebAuthUrl(navState.url)) {
        goNativeLogin();
      }
    },
    [goNativeLogin],
  );

  const onWebMessage = useCallback(
    (event: { nativeEvent: { data: string } }) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data) as { type?: string };
        if (msg?.type === 'viswam-native-logout') {
          goNativeLogin();
        }
      } catch {
        /* ignore non-JSON messages */
      }
    },
    [goNativeLogin],
  );

  const retry = useCallback(() => {
    setLoadError(null);
    setWebKey((k) => k + 1);
  }, []);

  const onWebError = useCallback((e: {
    nativeEvent: { code?: number; description?: string; url?: string };
  }) => {
    const { code, description, url } = e.nativeEvent;
    const detail = description || `Error ${code}`;
    setLoadError(
      url
        ? `${detail}\n\nURL: ${url}`
        : `${detail}\n\nCould not reach:\n${uri}\n\nSuper-admin web screens use the production web app by default. Reload the app after updating mobile/.env, or run the local web client with: cd client && npm run dev -- --host`,
    );
  }, [uri]);

  const pushRestoreToWeb = useCallback(() => {
    const viewJson = superAdminRestoreView ? JSON.stringify(superAdminRestoreView) : null;
    const ottTabJson = superAdminOttTab ? JSON.stringify(superAdminOttTab) : null;
    if (!viewJson && !ottTabJson) return;
    webRef.current?.injectJavaScript(
      `(function(){try{
        ${viewJson ? `var v=${viewJson};sessionStorage.setItem('superAdminRestoreView',v);window.dispatchEvent(new CustomEvent('viswam-sa-restore',{detail:{view:v}}));` : ''}
        ${ottTabJson ? `sessionStorage.setItem('superAdminOttTab',${ottTabJson});window.dispatchEvent(new CustomEvent('viswam-sa-ott-tab',{detail:{tab:${ottTabJson}}}));` : ''}
      }catch(e){}})();true;`,
    );
  }, [superAdminRestoreView, superAdminOttTab]);

  if (!isValidWebAppUrl(uri)) {
    return (
      <View style={styles.errorBox}>
        <Text style={styles.errorTitle}>Invalid web app URL</Text>
        <Text style={styles.errorBody}>
          Start the web client: cd client && npm run dev (port 5173). Or set EXPO_PUBLIC_WEB_APP_URL in mobile/.env
        </Text>
      </View>
    );
  }

  if (needsNativeLogin) {
    return <LoadingView label="Opening login…" />;
  }

  if (!injectedScript) {
    return <LoadingView label="Opening web app…" />;
  }

  if (loadError) {
    return (
      <View style={styles.errorBox}>
        <Text style={styles.errorTitle}>Could not load web app</Text>
        <Text style={styles.errorBody}>{loadError}</Text>
        <Text style={styles.errorHint}>Configured base: {WEB_APP_URL}</Text>
        <Pressable style={styles.btn} onPress={retry}>
          <Text style={styles.btnText}>Retry</Text>
        </Pressable>
        <Pressable style={[styles.btn, styles.btnOutline]} onPress={() => void Linking.openURL(uri)}>
          <Text style={[styles.btnText, styles.btnTextOutline]}>Open in browser</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <WebView
      ref={webRef}
      key={`${uri}-${webKey}`}
      source={{ uri }}
      style={styles.web}
      injectedJavaScriptBeforeContentLoaded={injectedScript}
      injectedJavaScriptBeforeContentLoadedForMainFrameOnly
      startInLoadingState
      renderLoading={() => <LoadingView label="Loading…" />}
      onLoadEnd={pushRestoreToWeb}
      onNavigationStateChange={onWebNavigationChange}
      onMessage={onWebMessage}
      onError={onWebError}
      onHttpError={(e) => {
        if (e.nativeEvent.statusCode >= 400) {
          setLoadError(`HTTP ${e.nativeEvent.statusCode} for ${uri}`);
        }
      }}
      javaScriptEnabled
      domStorageEnabled
      originWhitelist={['*']}
      sharedCookiesEnabled
      thirdPartyCookiesEnabled
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustsScrollIndicatorInsets
    />
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: '#fff' },
  errorBox: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.bg,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.navy,
    marginBottom: spacing.sm,
  },
  errorBody: {
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  errorHint: { fontSize: 12, color: colors.textMuted, marginBottom: spacing.lg },
  btn: {
    backgroundColor: colors.emerald,
    paddingVertical: 14,
    borderRadius: radius.md,
    alignItems: 'center',
    marginBottom: 10,
  },
  btnOutline: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.emerald,
  },
  btnText: { color: '#fff', fontWeight: '700' },
  btnTextOutline: { color: colors.emerald },
});
