import { useMemo } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { WebView } from 'react-native-webview';
import { API_BASE_URL } from '@/src/lib/api';

type Props = {
  uri: string;
  title?: string;
  style?: StyleProp<ViewStyle>;
  onReady?: () => void;
  onError?: () => void;
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildHtmlVideoPage(uri: string, title: string) {
  const src = escapeHtml(uri);
  const label = escapeHtml(title);
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, height=device-height, initial-scale=1, maximum-scale=1" />
  <style>
    html, body { margin: 0; padding: 0; background: #000; height: 100%; overflow: hidden; }
    video { width: 100%; height: 100%; object-fit: contain; background: #000; }
  </style>
</head>
<body>
  <video controls playsinline webkit-playsinline preload="auto" src="${src}" title="${label}"></video>
</body>
</html>`;
}

/** HTML5 video in WebView — stable on iOS Expo Go. */
export function ViswamWebVideo({ uri, title = 'Video', style, onReady, onError }: Props) {
  const source = useMemo(
    () => ({
      html: buildHtmlVideoPage(uri, title),
      baseUrl: API_BASE_URL,
    }),
    [uri, title],
  );

  return (
    <WebView
      source={source}
      style={[styles.fill, style]}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      javaScriptEnabled
      originWhitelist={['*']}
      allowsFullscreenVideo
      scrollEnabled={false}
      bounces={false}
      onLoadEnd={onReady}
      onError={onError}
      onHttpError={onError}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, width: '100%', height: '100%', backgroundColor: '#000' },
});
