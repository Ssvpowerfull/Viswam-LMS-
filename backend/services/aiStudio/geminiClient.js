import { decryptSecret } from './encryption.js';

function envGeminiKey() {
  return (
    process.env.VIDYA_AI_GEMINI_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    ''
  );
}

export function resolveGeminiApiKey(storedProvider) {
  if (storedProvider?.encryptedKey) {
    const fromDb = decryptSecret(storedProvider.encryptedKey, storedProvider.iv);
    if (fromDb) return fromDb;
  }
  return envGeminiKey();
}

export function resolveGeminiModel(storedProvider) {
  return (
    storedProvider?.model?.trim() ||
    process.env.VIDYA_AI_GEMINI_MODEL?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    'gemini-3.1-flash-lite'
  );
}

export function geminiBaseUrl() {
  return (process.env.GEMINI_API_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');
}

export async function geminiGenerateContent({ apiKey, model, systemPrompt, userPrompt, maxOutputTokens = 8192 }) {
  if (!apiKey) throw new Error('Gemini API key is not configured');
  const url = `${geminiBaseUrl()}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens,
      responseMimeType: 'application/json',
    },
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Gemini error ${res.status}`);
  }
  const text = String(
    (json?.candidates?.[0]?.content?.parts || [])
      .map((p) => p?.text || '')
      .join(''),
  ).trim();
  const usage = json?.usageMetadata || {};
  return {
    text,
    tokensInput: usage.promptTokenCount || 0,
    tokensOutput: usage.candidatesTokenCount || 0,
  };
}

export async function geminiEmbedText({ apiKey, model, text }) {
  if (!apiKey) throw new Error('Gemini API key is not configured');
  const embedModel = model || 'text-embedding-004';
  const url = `${geminiBaseUrl()}/v1beta/models/${encodeURIComponent(embedModel)}:embedContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: `models/${embedModel}`,
      content: { parts: [{ text: String(text || '').slice(0, 8000) }] },
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Gemini embed error ${res.status}`);
  }
  const values = json?.embedding?.values;
  if (!Array.isArray(values)) throw new Error('Invalid embedding response');
  return values;
}

export async function testProviderConnection(provider, settings) {
  const row = (settings?.providers || []).find((p) => p.provider === provider);
  if (provider === 'gemini') {
    const apiKey = resolveGeminiApiKey(row);
    if (!apiKey) return { ok: false, message: 'API key missing' };
    try {
      await geminiGenerateContent({
        apiKey,
        model: resolveGeminiModel(row),
        systemPrompt: 'Reply with JSON only.',
        userPrompt: '{"ping":true}',
        maxOutputTokens: 64,
      });
      return { ok: true, message: 'Connection successful' };
    } catch (e) {
      return { ok: false, message: e?.message || 'Connection failed' };
    }
  }
  return { ok: false, message: `Provider ${provider} not configured yet` };
}
