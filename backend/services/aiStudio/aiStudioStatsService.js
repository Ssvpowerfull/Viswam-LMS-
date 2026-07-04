import AiGenerationRecord from '../../models/AiGenerationRecord.js';
import AiGenerationJob from '../../models/AiGenerationJob.js';
import BookKnowledgeBase from '../../models/BookKnowledgeBase.js';

export async function getDashboardStats() {
  const [booksIndexed, recordsGenerated, variantsCreated, jobsTotal, records] = await Promise.all([
    BookKnowledgeBase.countDocuments({ status: 'ready' }),
    AiGenerationRecord.countDocuments({ status: 'ready' }),
    AiGenerationRecord.distinct('variant').then((v) => v.length),
    AiGenerationJob.countDocuments({}),
    AiGenerationRecord.find({ status: 'ready' })
      .select('costUsd tokensInput tokensOutput generationTimeMs storageBytes')
      .lean(),
  ]);

  let storageBytes = 0;
  const books = await BookKnowledgeBase.find({}).select('storageBytes').lean();
  storageBytes = books.reduce((n, b) => n + (b.storageBytes || 0), 0);

  const costUsd = records.reduce((n, r) => n + (r.costUsd || 0), 0);
  const tokens = records.reduce((n, r) => n + (r.tokensInput || 0) + (r.tokensOutput || 0), 0);
  const times = records.map((r) => r.generationTimeMs || 0).filter(Boolean);
  const avgGenerationTimeMs = times.length
    ? Math.round(times.reduce((a, b) => a + b, 0) / times.length)
    : 0;

  const recentActivity = await AiGenerationRecord.find({})
    .sort({ createdAt: -1 })
    .limit(8)
    .select('title tool toolName status createdAt variant board classNumber subject topic')
    .lean();

  const recentJobs = await AiGenerationJob.find({})
    .sort({ createdAt: -1 })
    .limit(5)
    .select('tool status progress createdAt topic subject')
    .lean();

  return {
    booksIndexed,
    generationJobs: jobsTotal,
    recordsGenerated,
    variantsCreated,
    storageBytes,
    storageUsedMb: Math.round((storageBytes / (1024 * 1024)) * 10) / 10,
    generationCostUsd: Math.round(costUsd * 10000) / 10000,
    tokenUsage: tokens,
    averageGenerationTimeMs: avgGenerationTimeMs,
    recentActivity,
    recentJobs,
  };
}
