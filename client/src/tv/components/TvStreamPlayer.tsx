import { useTvMediaKeys } from '../hooks/useTvMediaKeys';
import { useCallback, useRef } from 'react';
import { TvFocusable } from './TvFocusable';
import { useTvRemote } from '../hooks/useTvRemote';
import { useTvOverlayFocus } from '../hooks/useTvFocus';

type Props = {
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
  onPlaybackStarted?: () => void;
};

export function TvStreamPlayer({ title, playbackUrl, onClose, onPlaybackStarted }: Props) {
  const startedRef = useRef(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  useTvOverlayFocus(overlayRef);
  useTvRemote({ onBack: onClose });

  const notifyStart = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    onPlaybackStarted?.();
  }, [onPlaybackStarted]);

  const isEmbed = playbackUrl?.includes('iframe.mediadelivery.net');

  useTvMediaKeys(overlayRef, onClose, playbackUrl);

  return (
    <div ref={overlayRef} data-tv-overlay="true" className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/90 to-transparent px-8 py-5">
        <p className="truncate text-lg font-medium text-white pr-6">{title}</p>
        <TvFocusable className="px-5 py-2.5 bg-white/10 text-white text-sm font-medium" onClick={onClose}>
          Back
        </TvFocusable>
      </div>
      {playbackUrl ? (
        isEmbed ? (
          <iframe
            key={playbackUrl}
            title={title}
            src={playbackUrl}
            className="h-full w-full border-0 bg-black"
            allow="accelerometer; autoplay; encrypted-media; fullscreen"
            allowFullScreen
            onLoad={notifyStart}
          />
        ) : (
          <video
            key={playbackUrl}
            src={playbackUrl}
            className="h-full w-full bg-black"
            controls
            autoPlay
            playsInline
            onPlay={notifyStart}
          />
        )
      ) : (
        <div className="flex flex-1 items-center justify-center text-white/70">Stream unavailable.</div>
      )}
    </div>
  );
}
