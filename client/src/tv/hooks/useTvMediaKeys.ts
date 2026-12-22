import { useEffect, useRef, type RefObject } from 'react';

const aliases: Record<string,string> = {
  VolumeUp:'AudioVolumeUp', VolumeDown:'AudioVolumeDown', VolumeMute:'AudioVolumeMute', Mute:'AudioVolumeMute',
};
const actions: Partial<Record<MediaSessionAction,string>> = {
  play:'MediaPlay', pause:'MediaPause', stop:'MediaStop', seekbackward:'MediaRewind', seekforward:'MediaFastForward',
};
const optional = [...Object.values(actions), 'MediaPlayPause','VolumeUp','VolumeDown','VolumeMute'];
type TvInput = {
  getSupportedKeys(): {name:string; code:number}[];
  registerKeyBatch(names:string[], ok:()=>void, fail:()=>void):void;
  unregisterKeyBatch(names:string[]):void;
};

export function useTvMediaKeys(root: RefObject<HTMLElement | null>, close: () => void, source: string | null) {
  const exit = useRef(close);
  exit.current = close;
  useEffect(() => {
    const video = root.current?.querySelector('video');
    if (!video) return;
    const input = (window as Window & {tizen?:{tvinputdevice?:TvInput}}).tizen?.tvinputdevice;
    const codes = new Map<number,string>();
    let registered: string[] = [];
    try {
      for (const k of input?.getSupportedKeys() || []) if (optional.includes(k.name)) codes.set(k.code,k.name);
      registered = Array.from(codes.values());
      if (registered.length) input?.registerKeyBatch(registered, () => {}, () => {});
    } catch { /* Standard browser keys remain available. */ }

    function handle(key:string, repeat=false, offset=10) {
      const layers = document.querySelectorAll('[data-tv-overlay="true"]');
      if (!video || layers[layers.length-1] !== root.current) return false;
      if (repeat && (key === 'MediaPlayPause' || key === 'AudioVolumeMute' || key === 'MediaStop')) return true;
      if (key === 'MediaPlayPause') key = video.paused ? 'MediaPlay' : 'MediaPause';
      switch (key) {
        case 'MediaPlay': void video.play().catch(() => {}); break;
        case 'MediaPause': video.pause(); break;
        case 'MediaStop': video.pause(); exit.current(); break;
        case 'MediaRewind': case 'MediaFastForward':
          if (!Number.isFinite(video.duration)) return false;
          video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + (key === 'MediaRewind' ? -offset : offset)));
          break;
        case 'AudioVolumeUp': case 'AudioVolumeDown':
          video.volume = Math.min(1, Math.max(0, video.volume + (key === 'AudioVolumeUp' ? 0.05 : -0.05)));
          video.muted = false;
          break;
        case 'AudioVolumeMute': video.muted = !video.muted; break;
        default: return false;
      }
      return true;
    }
    const keydown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const key = codes.get(e.keyCode) || e.key;
      if (handle(aliases[key] || key,e.repeat)) e.preventDefault();
    };
    window.addEventListener('keydown',keydown,true);
    const bound: MediaSessionAction[] = [];
    for (const action of Object.keys(actions) as MediaSessionAction[]) {
      try {
        navigator.mediaSession.setActionHandler(action, details => {
          handle(actions[action]!, false, details.seekOffset || 10);
        });
        bound.push(action);
      } catch { /* Unsupported TV runtime. */ }
    }
    return () => {
      window.removeEventListener('keydown',keydown,true);
      for (const action of bound) navigator.mediaSession.setActionHandler(action,null);
      try { if (registered.length) input?.unregisterKeyBatch(registered); } catch { /* OS release */ }
    };
  },[root,source]);
}
