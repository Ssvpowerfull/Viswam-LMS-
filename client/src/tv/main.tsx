import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { installAuthFetchInterceptor } from '@/lib/auth-fetch-interceptor';
// The TV screens use the web app's Tailwind classes; inside the web app index.css is already loaded.
import '@/index.css';
import TvApp from './TvApp';

installAuthFetchInterceptor();

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <TvApp />
  </QueryClientProvider>,
);
