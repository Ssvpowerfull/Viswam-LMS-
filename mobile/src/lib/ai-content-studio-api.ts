import { API_BASE_URL, getToken } from '@/src/lib/api';
import { saFetch } from '@/src/lib/super-admin/fetch';

const BASE = '/api/super-admin/ai-studio';

function requireData<T>(res: { ok: boolean; data: T; message?: string }, fallback: string): T {
  if (!res.ok) throw new Error(res.message || fallback);
  return res.data;
}

export type AiStudioTool = {
  id: string;
  name: string;
  description: string;
  icon: string;
  illustration: string;
  sectionsCount: number;
  estimatedMinutes: number;
  examples: string[];
};

export type BookKnowledgeBase = {
  _id: string;
  contentId?: string;
  title: string;
  board: string;
  subject: string;
  classNumber: string;
  coverImageUrl?: string;
  status: string;
  pipeline: Array<{
    stage: string;
    status: string;
    progress: number;
    message?: string;
  }>;
  chunkCount?: number;
  pageCount?: number;
  indexedAt?: string;
  errorMessage?: string;
  embeddingsCreated?: boolean;
  requiresOcr?: boolean;
};

export type AiGenerationRecord = {
  _id: string;
  title: string;
  tool: string;
  toolName: string;
  board: string;
  classNumber: string;
  subject: string;
  topic: string;
  subtopic?: string;
  variant: number;
  status: string;
  structuredContent: Record<string, unknown>;
  markdown?: string;
  ragChunkCount?: number;
  bookTextUsed?: boolean;
  createdAt?: string;
  validation?: { valid?: boolean; issues?: string[] };
};

export const aiStudioApi = {
  meta: async () =>
    requireData(
      await saFetch<{ tools: AiStudioTool[] }>(`${BASE}/meta`),
      'Failed to load AI studio meta',
    ),

  listBooks: async (params?: Record<string, string>) => {
    const q = params ? `?${new URLSearchParams(params)}` : '';
    return requireData(
      await saFetch<BookKnowledgeBase[]>(`${BASE}/books${q}`),
      'Failed to list books',
    );
  },

  ingestBook: async (contentId: string) =>
    requireData(
      await saFetch<BookKnowledgeBase>(`${BASE}/books/ingest`, {
        method: 'POST',
        body: JSON.stringify({ contentId }),
      }),
      'Import failed',
    ),

  uploadTextbook: async (formData: FormData) => {
    const token = await getToken();
    const res = await fetch(`${API_BASE_URL}${BASE}/books/upload`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.message || 'Upload failed');
    return body.data as BookKnowledgeBase;
  },

  generateBatch: async (body: Record<string, unknown>) =>
    requireData(
      await saFetch<{ jobId: string; status: string }>(`${BASE}/generate-batch`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
      'Generation failed',
    ),

  getBatchJob: async (id: string) =>
    requireData(
      await saFetch<{
        jobId: string;
        status: string;
        progress: string;
        done: boolean;
        result?: { savedCount?: number; recordIds?: string[]; lastError?: string };
        error?: string;
      }>(`${BASE}/batch-jobs/${id}`),
      'Failed to load batch job',
    ),

  releaseLock: async (body: Record<string, unknown>) => {
    const res = await saFetch(`${BASE}/release-lock`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(res.message || 'Release lock failed');
  },

  listRecords: async (params?: Record<string, string>) => {
    const q = params ? `?${new URLSearchParams(params)}` : '';
    return requireData(
      await saFetch<{ items: AiGenerationRecord[]; total: number; hasMore: boolean }>(
        `${BASE}/records${q}`,
      ),
      'Failed to list records',
    );
  },

  getRecord: async (id: string) =>
    requireData(
      await saFetch<AiGenerationRecord>(`${BASE}/records/${id}`),
      'Failed to load record',
    ),

  deleteRecord: async (id: string) => {
    const res = await saFetch(`${BASE}/records/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(res.message || 'Delete failed');
  },

  reindexBook: async (id: string) =>
    requireData(
      await saFetch<BookKnowledgeBase>(`${BASE}/books/${id}/reindex`, { method: 'POST' }),
      'Reindex failed',
    ),

  deleteBook: async (id: string) => {
    const res = await saFetch(`${BASE}/books/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(res.message || 'Delete failed');
  },
};
