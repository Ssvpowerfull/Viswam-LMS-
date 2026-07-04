import BookChunk from '../../models/BookChunk.js';

function cosineSimilarity(a, b) {
  if (!a?.length || !b?.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export async function searchBookChunks({ bookId, query, topic, limit = 8 }) {
  const chunks = await BookChunk.find({ bookId }).sort({ chunkIndex: 1 }).lean();
  if (!chunks.length) return [];

  const q = String(query || topic || '').toLowerCase().trim();
  const hasEmbeddings = chunks.some((c) => c.embedding?.length);

  if (!q) {
    return chunks.slice(0, limit);
  }

  if (hasEmbeddings) {
    const { geminiEmbedText, resolveGeminiApiKey } = await import('./geminiClient.js');
    const { getAiStudioSettings } = await import('./settingsService.js');
    const settings = await getAiStudioSettings();
    const provider = (settings.providers || []).find((p) => p.provider === 'gemini');
    const apiKey = resolveGeminiApiKey(provider);
    let queryVec = [];
    try {
      if (apiKey) {
        queryVec = await geminiEmbedText({
          apiKey,
          model: settings.embeddingModel || 'text-embedding-004',
          text: q,
        });
      }
    } catch {
      /* keyword fallback */
    }
    if (queryVec.length) {
      return chunks
        .map((c) => ({ ...c, score: cosineSimilarity(queryVec, c.embedding) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    }
  }

  const terms = q.split(/\s+/).filter(Boolean);
  return chunks
    .map((c) => {
      const hay = c.text.toLowerCase();
      const score = terms.reduce((n, t) => (hay.includes(t) ? n + 1 : n), 0);
      return { ...c, score };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function buildRagContext(chunks) {
  return chunks
    .map((c, i) => `[Excerpt ${i + 1}]\n${c.text}`)
    .join('\n\n')
    .slice(0, 24000);
}
