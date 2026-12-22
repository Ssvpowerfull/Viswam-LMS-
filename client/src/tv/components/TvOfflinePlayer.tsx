import { useTvMediaKeys } from '../hooks/useTvMediaKeys';
import { useRef } from 'react';
import { useTvRemote } from '../hooks/useTvRemote';
import { useTvOverlayFocus } from '../hooks/useTvFocus';
import { TvFocusable } from './TvFocusable';
import { revokeTvPlaybackUrl } from '../lib/tv-offline-store';

type Props = {
  title: string;
  playbackUrl: string;
  onClose: () => void;
};

/** Full-screen offline MP4 player (packaged TV — plays from device storage). */
export function TvOfflinePlayer({ title, playbackUrl, onClose }: Props) {
  const overlayRef = useRef<HTMLDivElement>(null);
  useTvOverlayFocus(overlayRef);
  useTvRemote({
    onBack: () => {
      revokeTvPlaybackUrl(playbackUrl);
      onClose();
      return true;
    },
  });

  const close = () => {
    revokeTvPlaybackUrl(playbackUrl);
    onClose();
  };

  useTvMediaKeys(overlayRef, close, playbackUrl);

  return (
    <div ref={overlayRef} data-tv-overlay="true" className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/90 to-transparent px-8 py-5">
        <p className="truncate text-lg font-medium text-white pr-6">{title}</p>
        <TvFocusable className="px-5 py-2.5 bg-white/10 text-white text-sm font-medium" onClick={close}>
          Back
        </TvFocusable>
      </div>
      <video
        key={playbackUrl}
        src={playbackUrl}
        className="h-full w-full bg-black"
        controls
        autoPlay
        playsInline
      />
    </div>
  );
}
