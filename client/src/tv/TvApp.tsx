import { lazy, Suspense, useEffect } from 'react';
import { Route, Router, Switch } from 'wouter';
import { useHashLocation } from 'wouter/use-hash-location';
import { detectTvPlatform } from './platform';
import { TvCastReceiver } from './components/TvCastReceiver';
import './styles/tv.css';

const isStandaloneTvBuild = import.meta.env.VITE_TV_BUILD === 'true';

const TvLogin = lazy(() => import('./pages/TvLogin'));
const TvHome = lazy(() => import('./pages/TvHome'));
const TvOttBrowse = lazy(() => import('./pages/TvOttBrowse'));
const TvDownloads = lazy(() => import('./pages/TvDownloads'));

function TvFallback() {
  return (
    <div className="min-h-screen bg-[#0B1F3A] flex items-center justify-center text-white/70">
      Loading SkillHour TV…
    </div>
  );
}

export default function TvApp() {
  useEffect(() => {
    document.documentElement.classList.add('skillhour-tv');
    document.documentElement.dataset.tvPlatform = detectTvPlatform();
  }, []);

  const routes = (
    <Suspense fallback={<TvFallback />}>
      <Switch>
        <Route path="/tv/login" component={TvLogin} />
        <Route path="/tv/home" component={TvHome} />
        <Route path="/tv/ott" component={TvOttBrowse} />
        <Route path="/tv/downloads" component={TvDownloads} />
        <Route path="/tv" component={TvHome} />
      </Switch>
    </Suspense>
  );

  const shell = (
    <>
      {routes}
      <TvCastReceiver />
    </>
  );
  if (isStandaloneTvBuild) {
    return <Router hook={useHashLocation}>{shell}</Router>;
  }
  return shell;
}
