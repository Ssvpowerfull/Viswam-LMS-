import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { installAuthFetchInterceptor } from '@/lib/auth-fetch-interceptor';
import TvApp from './TvApp';

installAuthFetchInterceptor();

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <TvApp />
  </QueryClientProvider>,
);
