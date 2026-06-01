import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { LoadingView } from '@/src/components/LoadingView';
import { getStoredUser, getToken } from '@/src/lib/api';
import { buildWebAppUrl } from '@/src/lib/web-app-url';
import { buildWebStorageInjection } from '@/src/lib/webview-storage';

const RESTORE_VIEW_KEY = 'superAdminRestoreView';

type Props = {
  /** Super-admin dashboard section to open on load. */
  restoreView?: string;
};

/** Loads the web super-admin dashboard with LMS session + optional view restore. */
export function SuperAdminWebView({ restoreView = 'abacus' }: Props) {
  const uri = useMemo(() => buildWebAppUrl('/super-admin/dashboard'), []);
  const [injectedScript, setInjectedScript] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getToken();
      const user = await getStoredUser();

      const local: Record<string, string> = {};
      if (token) local.authToken = token;
      if (user) local.user = JSON.stringify(user);
      if (user?.role) local.userRole = user.role;
      if (user?.email) local.userEmail = user.email;

      const session: Record<string, string> = {};
      if (restoreView) session[RESTORE_VIEW_KEY] = restoreView;

      if (!cancelled) {
        setInjectedScript(buildWebStorageInjection(local, session));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [restoreView]);

  if (!injectedScript) {
    return <LoadingView label="Preparing workspace…" />;
  }

  return (
    <WebView
      source={{ uri }}
      style={styles.web}
      injectedJavaScriptBeforeContentLoaded={injectedScript}
      injectedJavaScriptBeforeContentLoadedForMainFrameOnly
      startInLoadingState
      renderLoading={() => <LoadingView label="Loading…" />}
      javaScriptEnabled
      domStorageEnabled
      originWhitelist={['*']}
      sharedCookiesEnabled
      thirdPartyCookiesEnabled
    />
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: '#fff' },
});
