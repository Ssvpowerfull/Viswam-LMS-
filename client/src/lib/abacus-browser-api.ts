import { fetchAbacusPortalMe } from '@/lib/abacus-api';
import { ABACUS_API_BASE_URL } from '@/lib/api-config';
import { isAbacusPortalSession } from '@/lib/abacus-auth';
import { getUser } from '@/lib/auth-utils';
import { isLmsAbacusEmbed } from '@/lib/product-access';
import { navigateAppTo, resolveAppLoginPath } from '@/lib/app-navigation';

function resolveAbacusApiBase(): string {
  const configured = ABACUS_API_BASE_URL.replace(/\/$/, '');
  if (configured.startsWith('http://') || configured.startsWith('https://')) {
    return configured;
  }
  const prefix = configured.startsWith('/') ? configured : `/${configured}`;
  return `${window.location.origin}${prefix}`;
}

declare global {
  interface Window {
    __ABACUS_SPA?: boolean;
    AbacusAPI?: {
      base: () => string;
      token: () => string;
      logout: () => void;
      fetch: (path: string, options?: RequestInit) => Promise<unknown>;
      ensureSession: () => Promise<boolean>;
    };
  }
}

/** Bridge for legacy abacus JS (`/abacus/js/*.js`) inside React pages. */
export function installAbacusBrowserApi() {
  window.__ABACUS_SPA = true;
  window.AbacusAPI = {
    base() {
      return resolveAbacusApiBase();
    },
    token() {
      return localStorage.getItem('authToken') || '';
    },
    logout() {
      localStorage.removeItem('authToken');
      localStorage.removeItem('student');
      localStorage.removeItem('abacusUser');
      localStorage.removeItem('productLine');
      localStorage.removeItem('userRole');
      localStorage.removeItem('user');
      navigateAppTo(resolveAppLoginPath());
    },
    async fetch(path, options = {}) {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(this.token() ? { Authorization: `Bearer ${this.token()}` } : {}),
        ...(options.headers as Record<string, string> | undefined),
      };
      const apiPath = path.startsWith('/api/') ? path : `/api${path.startsWith('/') ? path : `/${path}`}`;
      const res = await fetch(`${this.base()}${apiPath}`, { ...options, headers });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) {
        throw new Error(json.message || `Request failed (${res.status})`);
      }
      return json;
    },
    async ensureSession() {
      const token = this.token();
      const lmsEmbed = isLmsAbacusEmbed(getUser());
      if (!token || (!isAbacusPortalSession() && !lmsEmbed)) {
        navigateAppTo(resolveAppLoginPath());
        return false;
      }
      const cached = localStorage.getItem('student');
      if (cached) {
        try {
          JSON.parse(cached);
          return true;
        } catch {
          localStorage.removeItem('student');
        }
      }
      const data = await fetchAbacusPortalMe();
      localStorage.setItem('student', JSON.stringify(data.student));
      localStorage.setItem('abacusUser', JSON.stringify(data.user));
      if (!lmsEmbed) {
        localStorage.setItem('productLine', 'ABACUS');
      }
      return true;
    },
  };
}
