import type { ReactNode } from 'react';
import { ViswamLogo } from '@/components/brand/ViswamLogo';
import { APP_DISPLAY_NAME, PRODUCT_TAGLINE } from '@/lib/brand';
import { useTvRemote } from '../hooks/useTvRemote';
import { TvBottomNav } from './TvBottomNav';

type Props = {
  children: ReactNode;
  title?: string;
  onBack?: () => void;
  headerRight?: ReactNode;
};

export function TvShell({ children, title, onBack, headerRight }: Props) {
  useTvRemote({ onBack });

  return (
    <div className="tv-shell min-h-screen bg-[#0B1F3A] text-white flex flex-col">
      <header className="tv-header flex items-center justify-between gap-6 px-10 py-6 border-b border-white/10">
        <div className="flex items-center gap-6 min-w-0">
          <ViswamLogo variant="light" size="sm" showCompany={false} chip />
          <div className="min-w-0 hidden lg:block">
            <p className="text-xs text-white/60 truncate">{APP_DISPLAY_NAME}</p>
            <p className="text-sm text-white/80 truncate">{PRODUCT_TAGLINE}</p>
          </div>
        </div>
        {title ? <h1 className="text-xl font-semibold truncate flex-1 text-center">{title}</h1> : <div className="flex-1" />}
        <div className="flex items-center gap-3 shrink-0 flex-wrap justify-end">{headerRight}</div>
      </header>
      <main className="tv-main flex-1 overflow-auto px-10 py-8 pb-4">{children}</main>
      <TvBottomNav />
    </div>
  );
}
