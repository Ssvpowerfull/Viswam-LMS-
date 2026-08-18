import DashboardBanner from '../models/DashboardBanner.js';

/** Full home carousel set — every slide is stored and editable in Super Admin. */
const DEFAULT_BANNERS = [
  {
    sourceKey: 'welcome',
    title: 'Discover ideas to success everyday',
    subtitle: 'Stream lessons, download offline, and learn smarter — built for schools.',
    eyebrow: '',
    gradientColors: ['#0B1F3A', '#153456', '#1e4a7a'],
    icon: 'school-outline',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_paths',
    productCode: '',
    sortOrder: 0,
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  },
  {
    sourceKey: 'eel',
    title: 'EEL',
    subtitle: 'Experiential English Learning',
    eyebrow: 'Featured program',
    gradientColors: ['#4c1d95', '#7c3aed'],
    icon: 'language-outline',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_product',
    productCode: 'EEL',
    sortOrder: 1,
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  },
  {
    sourceKey: 'iit_prime',
    title: 'IIT Prime',
    subtitle: 'Competency oriented program',
    eyebrow: 'Featured program',
    gradientColors: ['#0B1F3A', '#1e4a7a'],
    icon: 'rocket-outline',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_product',
    productCode: 'IIT_PRIME',
    sortOrder: 2,
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  },
  {
    sourceKey: 'iit_risers',
    title: 'IIT Risers',
    subtitle: 'Concept oriented program',
    eyebrow: 'Featured program',
    gradientColors: ['#134e4a', '#0d9488'],
    icon: 'trending-up-outline',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_product',
    productCode: 'IIT_RISERS',
    sortOrder: 3,
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  },
  {
    sourceKey: 'iit_winners',
    title: 'IIT Winners',
    subtitle: 'Competitive oriented program',
    eyebrow: 'Featured program',
    gradientColors: ['#78350f', '#D4AF37'],
    icon: 'trophy-outline',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_product',
    productCode: 'IIT_WINNERS',
    sortOrder: 4,
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  },
  {
    sourceKey: 'abacus',
    title: 'Abacus',
    subtitle: 'Enhanced skill features',
    eyebrow: 'Featured program',
    gradientColors: ['#0B1F3A', '#2563eb'],
    icon: 'calculator-outline',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_product',
    productCode: 'ABACUS',
    sortOrder: 5,
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  },
  {
    sourceKey: 'vedic_math',
    title: 'Vedic Math',
    subtitle: 'Holistic math development',
    eyebrow: 'Featured program',
    gradientColors: ['#1e3a5f', '#0369a1'],
    icon: 'sparkles-outline',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_product',
    productCode: 'VEDIC_MATH',
    sortOrder: 6,
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  },
  {
    sourceKey: 'brain_bytes',
    title: 'Brain Bytes',
    subtitle: 'Short learning bytes & activities',
    eyebrow: 'Featured program',
    gradientColors: ['#1e3a5f', '#7c3aed'],
    icon: 'bulb-outline',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_product',
    productCode: 'BRAIN_BYTES',
    sortOrder: 7,
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  },
  {
    sourceKey: 'financial_literacy',
    title: 'Financial Literacy & Entrepreneurship',
    subtitle: 'Money skills & entrepreneurship',
    eyebrow: 'Featured program',
    gradientColors: ['#1e3a5f', '#0369a1'],
    icon: 'cash-outline',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_product',
    productCode: 'FINANCIAL_LITERACY',
    sortOrder: 8,
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  },
  {
    sourceKey: 'reasoning_aptitude',
    title: 'Reasoning & Aptitude',
    subtitle: 'Logic, problem solving & tests',
    eyebrow: 'Featured program',
    gradientColors: ['#581c87', '#9333ea'],
    icon: 'extension-puzzle-outline',
    ctaLabel: 'Open My Programs',
    ctaAction: 'open_product',
    productCode: 'REASONING_APTITUDE',
    sortOrder: 9,
    isActive: true,
    audience: 'all',
    includeFeaturedPrograms: false,
  },
];

function serializeBanner(doc) {
  if (!doc) return null;
  const row = doc.toObject ? doc.toObject() : doc;
  return {
    id: String(row._id),
    sourceKey: row.sourceKey || '',
    title: row.title,
    subtitle: row.subtitle || '',
    eyebrow: row.eyebrow || '',
    ctaLabel: row.ctaLabel || '',
    ctaAction: row.ctaAction || 'open_paths',
    productCode: row.productCode || '',
    bannerImageUrl: row.bannerImageUrl || '',
    desktopBannerImageUrl: row.desktopBannerImageUrl || '',
    gradientColors: Array.isArray(row.gradientColors) && row.gradientColors.length
      ? row.gradientColors
      : DEFAULT_BANNERS[0].gradientColors,
    icon: row.icon || 'school-outline',
    sortOrder: row.sortOrder ?? 0,
    isActive: row.isActive !== false,
    audience: row.audience || 'all',
    includeFeaturedPrograms: row.includeFeaturedPrograms === true,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function normalizeAudience(audience) {
  const raw = String(audience || 'all').toLowerCase();
  return ['all', 'admin', 'teacher'].includes(raw) ? raw : 'all';
}

function normalizeCtaAction(action) {
  const raw = String(action || 'open_paths').toLowerCase();
  return ['open_paths', 'open_product', 'none'].includes(raw) ? raw : 'open_paths';
}

function normalizeGradientColors(colors) {
  if (!Array.isArray(colors)) return DEFAULT_BANNERS[0].gradientColors;
  const cleaned = colors.map((c) => String(c || '').trim()).filter(Boolean);
  return cleaned.length >= 2 ? cleaned : DEFAULT_BANNERS[0].gradientColors;
}

/**
 * Seeds the default carousel only when the collection is empty (first install).
 * Does NOT re-create banners after Super Admin deletes them — deletes must stick.
 * Still tags a legacy welcome row that predates sourceKey.
 */
export async function ensureDefaultDashboardBanners() {
  await DashboardBanner.updateMany({ sourceKey: '' }, { $unset: { sourceKey: '' } });
  const existing = await DashboardBanner.find({}).lean();

  // Tag a legacy welcome row that was seeded before sourceKey existed.
  const bySource = new Set(
    existing.map((row) => String(row.sourceKey || '').toLowerCase()).filter(Boolean),
  );
  if (!bySource.has('welcome')) {
    const legacyWelcome = existing.find((row) => {
      const title = String(row.title || '').toLowerCase();
      return title.includes('discover ideas') && !row.sourceKey;
    });
    if (legacyWelcome) {
      await DashboardBanner.updateOne(
        { _id: legacyWelcome._id },
        {
          $set: {
            sourceKey: 'welcome',
            includeFeaturedPrograms: false,
          },
        },
      );
      bySource.add('welcome');
    }
  }

  // First install only — never resurrect banners Super Admin removed.
  if (existing.length === 0) {
    await DashboardBanner.insertMany(DEFAULT_BANNERS);
    await DashboardBanner.updateMany(
      { includeFeaturedPrograms: true },
      { includeFeaturedPrograms: false },
    );
  }
}

export async function listDashboardBanners({ includeInactive = false } = {}) {
  await ensureDefaultDashboardBanners();
  const query = includeInactive ? {} : { isActive: true };
  const rows = await DashboardBanner.find(query).sort({ sortOrder: 1, createdAt: 1 });
  return rows.map(serializeBanner);
}

export async function listActiveDashboardBanners(audience) {
  await ensureDefaultDashboardBanners();
  const role = normalizeAudience(audience);
  const rows = await DashboardBanner.find({ isActive: true }).sort({ sortOrder: 1, createdAt: 1 });
  const filtered = rows.filter((row) => {
    const bannerAudience = row.audience || 'all';
    return bannerAudience === 'all' || bannerAudience === role;
  });
  const includeFeaturedPrograms = filtered.some((row) => row.includeFeaturedPrograms === true);
  return {
    banners: filtered.map(serializeBanner),
    includeFeaturedPrograms,
  };
}

export async function getDashboardBannerById(id) {
  const doc = await DashboardBanner.findById(id);
  if (!doc) throw new Error('Banner not found');
  return serializeBanner(doc);
}

export async function createDashboardBanner(payload = {}) {
  const title = String(payload.title || '').trim();
  if (!title) throw new Error('Title is required');

  const includeFeaturedPrograms = payload.includeFeaturedPrograms === true;
  if (includeFeaturedPrograms) {
    await DashboardBanner.updateMany({ includeFeaturedPrograms: true }, { includeFeaturedPrograms: false });
  }

  const maxSort = await DashboardBanner.findOne().sort({ sortOrder: -1 }).select('sortOrder').lean();
  const sourceKey = String(payload.sourceKey || '').trim().toLowerCase();
  const doc = await DashboardBanner.create({
    ...(sourceKey ? { sourceKey } : {}),
    title,
    subtitle: String(payload.subtitle || '').trim(),
    eyebrow: String(payload.eyebrow || '').trim(),
    ctaLabel: String(payload.ctaLabel || '').trim(),
    ctaAction: normalizeCtaAction(payload.ctaAction),
    productCode: String(payload.productCode || '').trim().toUpperCase(),
    bannerImageUrl: String(payload.bannerImageUrl || '').trim(),
    desktopBannerImageUrl: String(payload.desktopBannerImageUrl || '').trim(),
    gradientColors: normalizeGradientColors(payload.gradientColors),
    icon: String(payload.icon || 'school-outline').trim() || 'school-outline',
    sortOrder: Number.isFinite(payload.sortOrder) ? payload.sortOrder : (maxSort?.sortOrder ?? 0) + 1,
    isActive: payload.isActive !== false,
    audience: normalizeAudience(payload.audience),
    includeFeaturedPrograms,
  });
  return serializeBanner(doc);
}

export async function updateDashboardBanner(id, payload = {}) {
  const doc = await DashboardBanner.findById(id);
  if (!doc) throw new Error('Banner not found');

  if (payload.title != null) {
    const title = String(payload.title).trim();
    if (!title) throw new Error('Title is required');
    doc.title = title;
  }
  if (payload.subtitle != null) doc.subtitle = String(payload.subtitle).trim();
  if (payload.eyebrow != null) doc.eyebrow = String(payload.eyebrow).trim();
  if (payload.ctaLabel != null) doc.ctaLabel = String(payload.ctaLabel).trim();
  if (payload.ctaAction != null) doc.ctaAction = normalizeCtaAction(payload.ctaAction);
  if (payload.productCode != null) doc.productCode = String(payload.productCode).trim().toUpperCase();
  if (payload.bannerImageUrl != null) doc.bannerImageUrl = String(payload.bannerImageUrl).trim();
  if (payload.desktopBannerImageUrl != null) {
    doc.desktopBannerImageUrl = String(payload.desktopBannerImageUrl).trim();
  }
  if (payload.gradientColors != null) doc.gradientColors = normalizeGradientColors(payload.gradientColors);
  if (payload.icon != null) doc.icon = String(payload.icon).trim() || 'school-outline';
  if (payload.sortOrder != null && Number.isFinite(payload.sortOrder)) doc.sortOrder = payload.sortOrder;
  if (payload.isActive != null) doc.isActive = !!payload.isActive;
  if (payload.audience != null) doc.audience = normalizeAudience(payload.audience);
  if (payload.includeFeaturedPrograms != null) {
    const includeFeaturedPrograms = payload.includeFeaturedPrograms === true;
    if (includeFeaturedPrograms) {
      await DashboardBanner.updateMany(
        { _id: { $ne: doc._id }, includeFeaturedPrograms: true },
        { includeFeaturedPrograms: false },
      );
    }
    doc.includeFeaturedPrograms = includeFeaturedPrograms;
  }

  await doc.save();
  return serializeBanner(doc);
}

export async function deleteDashboardBanner(id) {
  const doc = await DashboardBanner.findByIdAndDelete(id);
  if (!doc) throw new Error('Banner not found');
  // Do not re-seed defaults when the last banner is removed — empty carousel is allowed.
  return serializeBanner(doc);
}

export async function reorderDashboardBanners(orderedIds) {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    throw new Error('orderedIds is required');
  }
  const ops = orderedIds.map((id, index) =>
    DashboardBanner.updateOne({ _id: id }, { sortOrder: index }),
  );
  await Promise.all(ops);
  return listDashboardBanners({ includeInactive: true });
}
