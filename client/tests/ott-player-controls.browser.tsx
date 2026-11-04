import React, { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OttStreamPlayerModal } from '../src/components/ott/OttStreamPlayerModal';
import { OttOfflinePlayerModal } from '../src/components/ott/OttOfflinePlayerModal';
import '../src/index.css';

function Fixture() {
  const [mode, setMode] = useState<'native' | 'embed' | 'offline' | null>(null);
  const [starts, setStarts] = useState(0);
  return <main style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'white', padding: 40 }}>
    <h1>Lesson catalog</h1>
    <button onClick={() => setMode('native')}>Watch online MP4</button>{' '}
    <button onClick={() => setMode('embed')}>Watch online embed</button>{' '}
    <button onClick={() => setMode('offline')}>Watch offline</button>
    <output data-mode={mode || 'closed'} data-starts={starts} />
    <OttStreamPlayerModal open={mode === 'native' || mode === 'embed'} title="Regression lesson"
      playbackUrl={mode === 'embed'
        ? `${location.origin}/tests/ott-player-embed.browser.html?iframe.mediadelivery.net=fixture`
        : mode === 'native' ? '/logovideo.mp4' : null}
      onClose={() => setMode(null)} onPlaybackStarted={() => setStarts((value) => value + 1)} />
    <OttOfflinePlayerModal open={mode === 'offline'} title="Offline regression lesson"
      playbackUrl="/logovideo.mp4" onClose={() => setMode(null)} />
  </main>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><Fixture /></StrictMode>);
