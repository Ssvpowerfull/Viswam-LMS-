import { geminiEmbedText, resolveGeminiApiKey } from './geminiClient.js';
import { getAiStudioSettings } from './settingsService.js';

export const LOCAL_EMBED_DIM = 256;

export function cosineSimilarity(a, b) {
  const n = Math.min(a?.length || 0, b?.length || 0);
  if (!n) return 0;
  let dot = 0;
  for (let i = 0; i < n; i += 1) dot += (a[i] || 0) * (b[i] || 0);
  return dot;
}

export function localHashEmbedding(text, dimension = LOCAL_EMBED_DIM) {
  const vec = new Array(dimension).fill(0);
  const tokens = String(text || '').toLowerCase().split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i += 1) {
      hash ^= token.charCodeAt(i);
      hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    vec[Math.abs(hash) % dimension] += 1;
  }
  const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0)) || 1;
  return vec.map((x) => x / norm);
}

async function geminiEmbedding(text) {
  const settings = await getAiStudioSettings();
  const provider = (settings.providers || []).find((p) => p.provider === 'gemini');
  const apiKey = resolveGeminiApiKey(provider);
  if (!apiKey) throw new Error('Gemini API key missing');
  const model = process.env.GEMINI_EMBEDDING_MODEL || settings.embeddingModel || 'text-embedding-004';
  const values = await geminiEmbedText({ apiKey, model, text: String(text || '').slice(0, 8000) });
  return { embedding: values, embeddingModel: model };
}

async function ollamaEmbedding(text) {
  const base = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const model = process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text';
  const res = await fetch(`${base}/api/embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, prompt: String(text || '').slice(0, 8000) }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `Ollama embed error ${res.status}`);
  const embedding = json?.embedding;
  if (!Array.isArray(embedding)) throw new Error('Invalid Ollama embedding response');
  const norm = Math.sqrt(embedding.reduce((s, x) => s + x * x, 0)) || 1;
  return { embedding: embedding.map((x) => x / norm), embeddingModel: model };
}

export async function generateEmbedding(text) {
  const provider = (process.env.EMBEDDING_PROVIDER || 'local').toLowerCase();
  try {
    if (provider === 'gemini') return await geminiEmbedding(text);
    if (provider === 'ollama') return await ollamaEmbedding(text);
  } catch (err) {
    console.warn('[embedding] provider failed, falling back to local:', err?.message || err);
  }
  return { embedding: localHashEmbedding(text), embeddingModel: 'local-hash-256' };
}
