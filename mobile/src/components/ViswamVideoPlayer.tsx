import type { ViswamNativeVideoProps } from '@/src/components/ViswamNativeVideo';
import { ViswamNativeVideo } from '@/src/components/ViswamNativeVideo';
import { ViswamWebVideo } from '@/src/components/ViswamWebVideo';
import { shouldUseWebVideoFallback } from '@/src/lib/viswam-video-playback';

type Props = ViswamNativeVideoProps & {
  title?: string;
};

function isLocalVideoUri(uri: string): boolean {
  return /^(file|content|ph|assets-library):/i.test(uri.trim());
}

/** Local files use expo-video; remote on iOS uses WebView with proxy URL. */
export function ViswamVideoPlayer({ title, ...props }: Props) {
  if (isLocalVideoUri(props.uri)) {
    return <ViswamNativeVideo {...props} />;
  }
  if (shouldUseWebVideoFallback()) {
    return (
      <ViswamWebVideo
        uri={props.uri}
        title={title}
        style={props.style}
        onReady={props.onReady}
        onError={props.onError}
      />
    );
  }
  return <ViswamNativeVideo {...props} />;
}
