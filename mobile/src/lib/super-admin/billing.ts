import { saFetch } from '@/src/lib/super-admin/fetch';

export type PaymentRow = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  method: string;
  email: string;
  contact: string;
  createdAt: string | null;
  description?: string;
  orderId?: string | null;
};

export type SubscriptionRow = {
  id: string;
  status: string;
  planId: string;
  customerId: string;
  currentStart: string | null;
  currentEnd: string | null;
  paidCount?: number;
  remainingCount?: number;
};

export type BillingPayload = {
  razorpayConfigured: boolean;
  razorpayError: string | null;
  summary: {
    paymentsListed: number;
    subscriptionsListed: number;
    capturedAmountInr: number;
    activeSubscriptions: number;
  };
  payments: PaymentRow[];
  subscriptions: SubscriptionRow[];
};

const emptyBilling = (): BillingPayload => ({
  razorpayConfigured: false,
  razorpayError: null,
  summary: {
    paymentsListed: 0,
    subscriptionsListed: 0,
    capturedAmountInr: 0,
    activeSubscriptions: 0,
  },
  payments: [],
  subscriptions: [],
});

function normalizeBilling(raw: unknown): BillingPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyBilling();
  const r = raw as Partial<BillingPayload> & { summary?: Partial<BillingPayload['summary']> };
  const s = r.summary;
  return {
    razorpayConfigured: Boolean(r.razorpayConfigured),
    razorpayError: r.razorpayError ?? null,
    summary: {
      paymentsListed: Number(s?.paymentsListed ?? 0),
      subscriptionsListed: Number(s?.subscriptionsListed ?? 0),
      capturedAmountInr: Number(s?.capturedAmountInr ?? 0),
      activeSubscriptions: Number(s?.activeSubscriptions ?? 0),
    },
    payments: Array.isArray(r.payments) ? r.payments : [],
    subscriptions: Array.isArray(r.subscriptions) ? r.subscriptions : [],
  };
}

export async function fetchSuperAdminBilling(): Promise<{
  ok: boolean;
  data: BillingPayload;
  message?: string;
}> {
  const res = await saFetch<Partial<BillingPayload>>('/api/super-admin/subscriptions');
  if (!res.ok) {
    return {
      ok: false,
      data: emptyBilling(),
      message: res.message || `Request failed (${res.status})`,
    };
  }
  return { ok: true, data: normalizeBilling(res.data) };
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatBillingDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}
