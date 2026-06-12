import { useLocation } from 'wouter';
import { TvFocusable } from './TvFocusable';

const NAV_ITEMS = [
  { path: '/tv/home', label: 'Home', match: (loc: string) => loc === '/tv/home' || loc === '/tv' },
  { path: '/tv/ott', label: 'Browse OTT', match: (loc: string) => loc.startsWith('/tv/ott') },
  { path: '/tv/downloads', label: 'Downloads', match: (loc: string) => loc.startsWith('/tv/downloads') },
] as const;

/** Persistent bottom nav for Samsung / LG TV — large focus ring for D-pad. */
export function TvBottomNav() {
  const [location, setLocation] = useLocation();

  return (
    <nav
      data-tv-nav="true"
      className="tv-bottom-nav shrink-0 border-t border-white/15 bg-[#071628]/95 backdrop-blur-sm px-8 py-4"
      aria-label="Main navigation"
    >
      <div className="flex items-stretch justify-center gap-4 max-w-4xl mx-auto">
        {NAV_ITEMS.map((item) => {
          const active = item.match(location);
          return (
            <TvFocusable
              key={item.path}
              active={active}
              className={[
                'flex-1 min-h-[72px] px-6 py-4 text-lg font-semibold',
                active ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/5 text-white/80',
              ].join(' ')}
              onClick={() => setLocation(item.path)}
            >
              {item.label}
            </TvFocusable>
          );
        })}
      </div>
    </nav>
  );
}
