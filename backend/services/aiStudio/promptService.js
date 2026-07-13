import AiStudioPrompt from '../../models/AiStudioPrompt.js';
import {
  GENERATION_TOOLS,
  defaultSystemPrompt,
  defaultTemplatePrompt,
  defaultValidationPrompt,
  PROMPT_VERSION,
} from '../../constants/aiContentStudio.js';
import { mongoCreatedBy } from './actorId.js';

export async function ensureDefaultPrompts() {
  for (const tool of GENERATION_TOOLS) {
    const doc = await AiStudioPrompt.findOne({ tool: tool.id });
    if (!doc) {
      await AiStudioPrompt.create({
        tool: tool.id,
        toolName: tool.name,
        systemPrompt: defaultSystemPrompt(tool.id),
        templatePrompt: defaultTemplatePrompt(tool.id),
        validationPrompt: defaultValidationPrompt(),
        activeVersion: PROMPT_VERSION,
        history: [],
      });
      continue;
    }
    if (doc.activeVersion !== PROMPT_VERSION) {
      doc.history.push({
        version: doc.activeVersion || 'unknown',
        systemPrompt: doc.systemPrompt,
        templatePrompt: doc.templatePrompt,
        validationPrompt: doc.validationPrompt,
        note: `Before ${PROMPT_VERSION} default refresh`,
      });
      doc.toolName = tool.name;
      doc.systemPrompt = defaultSystemPrompt(tool.id);
      doc.templatePrompt = defaultTemplatePrompt(tool.id);
      doc.validationPrompt = defaultValidationPrompt();
      doc.activeVersion = PROMPT_VERSION;
      await doc.save();
    }
  }
}

export async function listPrompts() {
  await ensureDefaultPrompts();
  const activeToolIds = GENERATION_TOOLS.map((t) => t.id);
  return AiStudioPrompt.find({ tool: { $in: activeToolIds } }).sort({ toolName: 1 }).lean();
}

export async function getPromptForTool(tool) {
  await ensureDefaultPrompts();
  return AiStudioPrompt.findOne({ tool }).lean();
}

export async function updatePrompt(tool, { systemPrompt, templatePrompt, validationPrompt, note }, userId) {
  const doc = await AiStudioPrompt.findOne({ tool });
  if (!doc) throw new Error('Prompt not found');
  const version = `${Date.now()}`;
  doc.history.push({
    version,
    systemPrompt: doc.systemPrompt,
    templatePrompt: doc.templatePrompt,
    validationPrompt: doc.validationPrompt,
    ...mongoCreatedBy(userId),
    note: note || 'Before update',
  });
  if (systemPrompt != null) doc.systemPrompt = systemPrompt;
  if (templatePrompt != null) doc.templatePrompt = templatePrompt;
  if (validationPrompt != null) doc.validationPrompt = validationPrompt;
  doc.activeVersion = version;
  doc.updatedBy = userId;
  await doc.save();
  return doc.toObject();
}

export async function rollbackPrompt(tool, historyId, userId) {
  const doc = await AiStudioPrompt.findOne({ tool });
  if (!doc) throw new Error('Prompt not found');
  const entry = doc.history.id(historyId);
  if (!entry) throw new Error('History version not found');
  doc.systemPrompt = entry.systemPrompt;
  doc.templatePrompt = entry.templatePrompt;
  doc.validationPrompt = entry.validationPrompt;
  doc.activeVersion = entry.version;
  doc.updatedBy = userId;
  await doc.save();
  return doc.toObject();
}

export function fillTemplate(template, vars) {
  return String(template || '').replace(/\{\{(\w+)\}\}/g, (_, key) => String(vars[key] ?? ''));
}
