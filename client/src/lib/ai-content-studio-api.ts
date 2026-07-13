import { apiFetch, API_BASE_URL } from "@/lib/api-config";

const BASE = "/api/super-admin/ai-studio";

async function json<T>(promise: Promise<Response>): Promise<T> {
  const res = await promise;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.message || `Request failed (${res.status})`);
  return body.data as T;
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
  contentId: string;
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
    startedAt?: string;
    completedAt?: string;
  }>;
  chunkCount?: number;
  pageCount?: number;
  indexedAt?: string;
  errorMessage?: string;
  embeddingsCreated?: boolean;
  requiresOcr?: boolean;
};

export type BookChunkPreview = {
  _id: string;
  chunkIndex: number;
  chapter?: string;
  topic?: string;
  subtopic?: string;
  text: string;
  wordCount?: number;
  tokenCount?: number;
  embeddingModel?: string;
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
  thumbnailUrl?: string;
  generationTimeMs?: number;
  costUsd?: number;
  tokensInput?: number;
  tokensOutput?: number;
  ragChunkCount?: number;
  bookTextUsed?: boolean;
  createdAt?: string;
  validation?: {
    valid?: boolean;
    issues?: string[];
    repaired?: boolean;
  };
  createdAt: string;
  bookId?: string;
};

export type AiGenerationJob = {
  _id: string;
  status: string;
  progress: number;
  steps: Array<{ step: string; label: string; status: string }>;
  recordIds?: string[];
  errorMessage?: string;
};

export type DashboardStats = {
  booksIndexed: number;
  generationJobs: number;
  recordsGenerated: number;
  variantsCreated: number;
  storageUsedMb: number;
  generationCostUsd: number;
  tokenUsage: number;
  averageGenerationTimeMs: number;
  recentActivity: AiGenerationRecord[];
  recentJobs: AiGenerationJob[];
};

export const aiStudioApi = {
  dashboard: () => json<DashboardStats>(apiFetch(`${BASE}/dashboard`)),
  meta: () =>
    json<{ tools: AiStudioTool[]; pipelineStages: Array<{ id: string; label: string; icon: string }> }>(
      apiFetch(`${BASE}/meta`),
    ),
  listBooks: (params?: Record<string, string>) => {
    const q = params ? `?${new URLSearchParams(params)}` : "";
    return json<BookKnowledgeBase[]>(apiFetch(`${BASE}/books${q}`));
  },
  getBook: (id: string) => json<BookKnowledgeBase>(apiFetch(`${BASE}/books/${id}`)),
  ingestBook: (contentId: string) =>
    json<BookKnowledgeBase>(
      apiFetch(`${BASE}/books/ingest`, { method: "POST", body: JSON.stringify({ contentId }) }),
    ),
  uploadTextbook: async (formData: FormData) => {
    const token = localStorage.getItem("authToken");
    const res = await fetch(`${API_BASE_URL}${BASE}/books/upload`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.message || "Upload failed");
    return body.data as BookKnowledgeBase;
  },
  estimate: (body: Record<string, unknown>) =>
    json<{ estimatedTokens: number; estimatedCostUsd: number; estimatedTimeMs: number }>(
      apiFetch(`${BASE}/estimate`, { method: "POST", body: JSON.stringify(body) }),
    ),
  generate: (body: Record<string, unknown>) =>
    json<AiGenerationJob>(apiFetch(`${BASE}/generate`, { method: "POST", body: JSON.stringify(body) })),
  generateBatch: (body: Record<string, unknown>) =>
    json<{ jobId: string; status: string; async?: boolean }>(
      apiFetch(`${BASE}/generate-batch`, { method: "POST", body: JSON.stringify(body) }),
    ),
  getBatchJob: (id: string) =>
    json<{ jobId: string; status: string; progress: string; done: boolean; result?: unknown; error?: string }>(
      apiFetch(`${BASE}/batch-jobs/${id}`),
    ),
  releaseLock: (body: Record<string, unknown>) =>
    json(apiFetch(`${BASE}/release-lock`, { method: "POST", body: JSON.stringify(body) })),
  reindexBook: (id: string) => json(apiFetch(`${BASE}/books/${id}/reindex`, { method: "POST" })),
  deleteBook: (id: string) => json(apiFetch(`${BASE}/books/${id}`, { method: "DELETE" })),
  getBookChunks: (id: string) => json<BookChunkPreview[]>(apiFetch(`${BASE}/books/${id}/chunks`)),
  getBookChapters: (id: string) =>
    json<Array<{ title: string; startPage?: number }>>(apiFetch(`${BASE}/books/${id}/chapters`)),
  getJob: (id: string) => json<AiGenerationJob>(apiFetch(`${BASE}/jobs/${id}`)),
  listRecords: (params?: Record<string, string>) => {
    const q = params ? `?${new URLSearchParams(params)}` : "";
    return json<{ items: AiGenerationRecord[]; total: number; hasMore: boolean }>(
      apiFetch(`${BASE}/records${q}`),
    );
  },
  getRecord: (id: string) => json<AiGenerationRecord>(apiFetch(`${BASE}/records/${id}`)),
  deleteRecord: (id: string) => json(apiFetch(`${BASE}/records/${id}`, { method: "DELETE" })),
  duplicateRecord: (id: string) =>
    json<AiGenerationRecord>(apiFetch(`${BASE}/records/${id}/duplicate`, { method: "POST" })),
  regenerateRecord: (id: string) =>
    json<AiGenerationJob>(apiFetch(`${BASE}/records/${id}/regenerate`, { method: "POST" })),
  patchPdfMeta: (id: string, meta: { fileSizeBytes?: number; pageCount?: number }) =>
    json(apiFetch(`${BASE}/records/${id}/pdf-metadata`, {
      method: "PATCH",
      body: JSON.stringify(meta),
    })),
  getSettings: () => json(apiFetch(`${BASE}/settings`)),
  saveKey: (body: { provider: string; apiKey: string; model?: string; baseUrl?: string }) =>
    json(apiFetch(`${BASE}/settings/keys`, { method: "POST", body: JSON.stringify(body) })),
  testKey: (provider: string) =>
    json<{ ok: boolean; message: string }>(
      apiFetch(`${BASE}/settings/test`, { method: "POST", body: JSON.stringify({ provider }) }),
    ),
  listPrompts: () => json(apiFetch(`${BASE}/prompts`)),
  getPrompt: (tool: string) => json(apiFetch(`${BASE}/prompts/${tool}`)),
  updatePrompt: (tool: string, body: Record<string, string>) =>
    json(apiFetch(`${BASE}/prompts/${tool}`, { method: "PUT", body: JSON.stringify(body) })),
  rollbackPrompt: (tool: string, historyId: string) =>
    json(apiFetch(`${BASE}/prompts/${tool}/rollback`, {
      method: "POST",
      body: JSON.stringify({ historyId }),
    })),
};
