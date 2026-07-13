import { GENERATION_TOOLS } from '../constants/aiContentStudio.js';

export const BOOK_BASED_TOOL_SLUGS = GENERATION_TOOLS.map((t) => t.id);

export function isBookBasedToolSlug(slug) {
  return BOOK_BASED_TOOL_SLUGS.includes(slug);
}

export const BOOK_GENERATOR_DEFAULT_BATCH_SIZE = Number(process.env.BOOK_GENERATOR_BATCH_SIZE) || 5;
export const BOOK_GENERATOR_MAX_BATCH_SIZE = 50;
export const BOOK_GENERATOR_UNIQUENESS_TARGET = Number(process.env.BOOK_GENERATOR_UNIQUENESS_TARGET) || 50;
export const BOOK_GENERATOR_SLOT_MAX_ATTEMPTS = Number(process.env.BOOK_GENERATOR_SLOT_MAX_ATTEMPTS) || 3;

/** Question-array tools run sequentially for cross-slot dedup. */
export const SEQUENTIAL_TOOLS = new Set(['smart-qa-practice-generator']);

export function batchConcurrencyForTool(toolSlug, qualityTier = 'balanced') {
  if (SEQUENTIAL_TOOLS.has(toolSlug)) return 1;
  if (qualityTier === 'fast') return Number(process.env.BOOK_GENERATOR_CONCURRENCY) || 3;
  if (qualityTier === 'premium') return 2;
  return 2;
}

export function getBookGeneratorTools() {
  return GENERATION_TOOLS.map((t) => ({
    slug: t.id,
    name: t.name,
    description: t.description,
    defaultBatchSize: BOOK_GENERATOR_DEFAULT_BATCH_SIZE,
    sequential: SEQUENTIAL_TOOLS.has(t.id),
  }));
}
