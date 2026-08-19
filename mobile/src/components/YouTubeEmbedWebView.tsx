import { useMemo } from 'react';
import { Platform, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { WebView } from 'react-native-webview';
import { buildYouTubeEmbedHtml, youtubeEmbedBaseUrl } from '@/src/lib/youtube-embed';

const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';

type Props = {
  url: string;
  style?: StyleProp<ViewStyle>;
};

/** In-app YouTube iframe. Direct WebView navigation to /embed has no Referer and stays black. */
export function YouTubeEmbedWebView({ url, style }: Props) {
  const source = useMemo(() => {
    const html = buildYouTubeEmbedHtml(url);
    if (!html) return { uri: url };
    return { html, baseUrl: youtubeEmbedBaseUrl() };
  }, [url]);

  return (
    <WebView
      source={source}
      style={[styles.fill, style]}
      allowsFullscreenVideo
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      javaScriptEnabled
      domStorageEnabled
      originWhitelist={['*']}
      mixedContentMode="always"
      setSupportMultipleWindows={false}
      thirdPartyCookiesEnabled
      sharedCookiesEnabled
      scrollEnabled={false}
      bounces={false}
      nestedScrollEnabled
      {...(Platform.OS === 'android' ? { userAgent: ANDROID_CHROME_UA } : {})}
    />
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    width: '100%',
    height: '100%',
    minHeight: 0,
    backgroundColor: '#000',
  },
});
