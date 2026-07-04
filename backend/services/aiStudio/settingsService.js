import AiStudioSettings from '../../models/AiStudioSettings.js';
import { encryptSecret, decryptSecret, maskSecret } from './encryption.js';
import { testProviderConnection } from './geminiClient.js';
import { LLM_PROVIDERS } from '../../constants/aiContentStudio.js';

export async function getAiStudioSettings() {
  let doc = await AiStudioSettings.findOne({ singletonKey: 'default' });
  if (!doc) {
    doc = await AiStudioSettings.create({ singletonKey: 'default', providers: [] });
  }
  return doc;
}

export function sanitizeSettingsForClient(doc) {
  const obj = doc.toObject ? doc.toObject() : doc;
  return {
    ...obj,
    providers: (obj.providers || []).map((p) => ({
      provider: p.provider,
      model: p.model || '',
      baseUrl: p.baseUrl || '',
      hasKey: Boolean(p.encryptedKey),
      maskedKey: p.encryptedKey ? maskSecret(decryptSecret(p.encryptedKey, p.iv)) : '',
      lastTestedAt: p.lastTestedAt,
      lastTestOk: p.lastTestOk,
      lastTestMessage: p.lastTestMessage,
    })),
  };
}

export async function saveProviderKey({ provider, apiKey, model, baseUrl, userId }) {
  const settings = await getAiStudioSettings();
  const enc = encryptSecret(apiKey);
  const idx = settings.providers.findIndex((p) => p.provider === provider);
  const row = {
    provider,
    encryptedKey: enc.encryptedKey,
    iv: enc.iv,
    model: model || '',
    baseUrl: baseUrl || '',
    lastTestedAt: null,
    lastTestOk: false,
    lastTestMessage: '',
  };
  if (idx >= 0) settings.providers[idx] = { ...settings.providers[idx].toObject?.() || settings.providers[idx], ...row };
  else settings.providers.push(row);
  if (provider === 'gemini' && model) settings.defaultModel = model;
  settings.defaultProvider = provider;
  settings.updatedBy = userId;
  await settings.save();
  return sanitizeSettingsForClient(settings);
}

export async function testProviderKey(provider) {
  const settings = await getAiStudioSettings();
  const result = await testProviderConnection(provider, settings);
  const idx = settings.providers.findIndex((p) => p.provider === provider);
  if (idx >= 0) {
    settings.providers[idx].lastTestedAt = new Date();
    settings.providers[idx].lastTestOk = result.ok;
    settings.providers[idx].lastTestMessage = result.message;
    await settings.save();
  }
  return result;
}

export function listProviderOptions() {
  return LLM_PROVIDERS.map((id) => ({ id, label: id.charAt(0).toUpperCase() + id.slice(1) }));
}
