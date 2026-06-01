import { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { LoadingView } from '@/src/components/LoadingView';
import {
  getAbacusStudentBlob,
  getProductLine,
  getStoredUser,
  getToken,
} from '@/src/lib/api';
import { buildWebAppUrl } from '@/src/lib/web-app-url';
import { buildWebStorageInjection } from '@/src/lib/webview-storage';

type Props = {
  /** Path on the web client, e.g. `/abacus/teacher` or `/abacus/teacher?tab=students`. */
  path: string;
};

/**
 * Loads Abacus portal pages from the web client with auth injected into localStorage
 * (same keys as web login for @abacus.com users).
 */
export function AbacusWebView({ path }: Props) {
  const uri = useMemo(() => buildWebAppUrl(path), [path]);
  const [injectedScript, setInjectedScript] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getToken();
      const user = await getStoredUser();
      const student = await getAbacusStudentBlob();
      const productLine = await getProductLine();

      const local: Record<string, string> = {};
      if (token) local.authToken = token;
      if (user) local.user = JSON.stringify(user);
      if (user?.role) local.userRole = user.role;
      if (user?.email) local.userEmail = user.email;
      if (productLine === 'ABACUS' || user?.productLine === 'ABACUS') {
        local.productLine = 'ABACUS';
      }
      if (student) local.student = JSON.stringify(student);

      if (!cancelled) {
        setInjectedScript(buildWebStorageInjection(local));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (!injectedScript) {
    return <LoadingView label="Preparing Abacus…" />;
  }

  return (
    <WebView
      source={{ uri }}
      style={styles.web}
      injectedJavaScriptBeforeContentLoaded={injectedScript}
      injectedJavaScriptBeforeContentLoadedForMainFrameOnly
      startInLoadingState
      renderLoading={() => <LoadingView label="Loading Abacus…" />}
      javaScriptEnabled
      domStorageEnabled
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      originWhitelist={['*']}
      sharedCookiesEnabled
      thirdPartyCookiesEnabled
    />
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: '#fff' },
});
