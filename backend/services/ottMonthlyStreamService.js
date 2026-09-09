import OttVideoView from '../models/OttVideoView.js';

export function requireReportMonth(value) {
  const monthKey = String(value || '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) {
    throw Object.assign(new Error('Invalid report month; use YYYY-MM'), { status: 400 });
  }
  return monthKey;
}

// Freeze the old counter before changing it. Pipeline updates evaluate this
// against the stored document, including when two stream starts arrive together.
export function preserveLegacyStreamHistory(now = new Date()) {
  return { $set: {
    analyticsLegacy: { $ifNull: ['$analyticsLegacy', {
      totalViews: { $ifNull: ['$totalViews', 0] },
      createdAt: '$createdAt', lastViewedAt: '$lastViewedAt',
    }] },
    streamHistoryStartedAt: { $ifNull: ['$streamHistoryStartedAt', now] },
  } };
}

export function streamStartedUpdate(schoolId, now = new Date()) {
  const monthKey = now.toISOString().slice(0, 7);
  return [preserveLegacyStreamHistory(now), { $set: {
    totalViews: { $add: [{ $ifNull: ['$totalViews', 0] }, 1] },
    [`monthlyViews.${monthKey}.views`]: { $add: [{ $ifNull: [`$monthlyViews.${monthKey}.views`, 0] }, 1] },
    [`monthlyViews.${monthKey}.lastViewedAt`]: now,
    lastViewedAt: now, schoolId,
  } }];
}

const monthOf = (field) => ({ $dateToString: { date: field, format: '%Y-%m', timezone: 'UTC', onNull: '' } });

/** Known monthly counts only. A lifetime counter spanning months is never
 * assigned wholesale to the month of its final view. */
export function monthlyStreamPipeline(match, value) {
  const monthKey = requireReportMonth(value);
  return [
    { $match: match },
    { $project: {
      schoolId: 1, contentId: 1,
      monthly: { $ifNull: [`$monthlyViews.${monthKey}`, { views: 0 }] },
      legacy: { $ifNull: ['$analyticsLegacy', {
        totalViews: { $ifNull: ['$totalViews', 0] }, createdAt: '$createdAt', lastViewedAt: '$lastViewedAt',
      }] },
    } },
    { $set: { firstMonth: monthOf('$legacy.createdAt'), lastMonth: monthOf('$legacy.lastViewedAt') } },
    { $set: {
      exactLegacy: { $and: [{ $gt: ['$legacy.totalViews', 0] }, { $eq: ['$firstMonth', monthKey] }, { $eq: ['$lastMonth', monthKey] }] },
      possibleLegacy: { $and: [
        { $gt: ['$legacy.totalViews', 0] },
        { $or: [{ $eq: ['$firstMonth', ''] }, { $lte: ['$firstMonth', monthKey] }] },
        { $or: [{ $eq: ['$lastMonth', ''] }, { $gte: ['$lastMonth', monthKey] }] },
      ] },
    } },
    { $set: {
      streamViews: { $add: ['$monthly.views', { $cond: ['$exactLegacy', '$legacy.totalViews', 0] }] },
      lastStreamedAt: { $max: ['$monthly.lastViewedAt', { $cond: ['$exactLegacy', '$legacy.lastViewedAt', null] }] },
      historyIncomplete: { $and: ['$possibleLegacy', { $not: ['$exactLegacy'] }] },
    } },
    { $match: { $or: [{ streamViews: { $gt: 0 } }, { historyIncomplete: true }] } },
    { $group: {
      _id: { schoolId: '$schoolId', contentId: '$contentId' },
      streamViews: { $sum: '$streamViews' }, lastStreamedAt: { $max: '$lastStreamedAt' },
      unallocatedRecords: { $sum: { $cond: ['$historyIncomplete', 1, 0] } },
    } },
    { $sort: { streamViews: -1, '_id.contentId': 1 } },
  ];
}

export function summarizeMonthlyStreams(rows) {
  const videos = rows.filter((row) => row.streamViews > 0).map((row) => ({
    _id: row._id.contentId, streamViews: row.streamViews, lastStreamedAt: row.lastStreamedAt,
  }));
  const unallocatedRecords = rows.reduce((sum, row) => sum + (row.unallocatedRecords || 0), 0);
  return {
    videos, totalStreams: videos.reduce((sum, row) => sum + row.streamViews, 0),
    streamHistoryIncomplete: unallocatedRecords > 0,
    streamHistoryNote: unallocatedRecords > 0
      ? 'Partial stream history: older lifetime counts span multiple months or have missing dates. Only views attributable to this report month are included.'
      : null,
  };
}

export async function loadMonthlyStreamRows(match, monthKey) {
  return OttVideoView.aggregate(monthlyStreamPipeline(match, monthKey));
}
