import { forwardRef } from 'react';
import type { ViswamNativeVideoHandle, ViswamNativeVideoProps } from '@/src/components/ViswamNativeVideo';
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
export const ViswamVideoPlayer = forwardRef<ViswamNativeVideoHandle, Props>(function ViswamVideoPlayer(
  { title, ...props },
  ref,
) {
  if (isLocalVideoUri(props.uri)) {
    return <ViswamNativeVideo ref={ref} {...props} />;
  }
  if (shouldUseWebVideoFallback()) {
    return (
      <ViswamWebVideo
        uri={props.uri}
        title={title}
        style={props.style}
        onReady={props.onReady}
        onError={props.onError}
        onTimeUpdate={props.onTimeUpdate}
        onPlayingChange={props.onPlayingChange}
        onPlayToEnd={props.onPlayToEnd}
      />
    );
  }
  return <ViswamNativeVideo ref={ref} {...props} />;
});
