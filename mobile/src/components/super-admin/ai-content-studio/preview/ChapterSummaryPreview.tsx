import { View } from 'react-native';
import { PreviewHero, SectionStripeCard, type PreviewMeta } from './PreviewShared';

type Section = { id?: string; heading?: string; body?: string };
type Content = { title?: string; sections?: Section[] };

const LEGACY_SECTION_IDS: Record<string, string> = {
  overview: 'chapter_overview',
  key_points: 'key_concepts',
  formulas_definitions: 'formulas_rules',
  examples: 'worked_examples',
  applications: 'real_life_applications',
  exam_tips_revision: 'exam_tips',
};

const SECTION_ACCENT: Record<string, { color: string; icon: 'book-outline' | 'bulb-outline' | 'bookmark-outline' | 'calculator-outline' | 'earth-outline' | 'warning-outline' | 'school-outline' | 'flash-outline' | 'checkmark-done-outline' }> = {
  chapter_overview: { color: '#475569', icon: 'book-outline' },
  key_concepts: { color: '#7c3aed', icon: 'bulb-outline' },
  important_terms: { color: '#4f46e5', icon: 'bookmark-outline' },
  formulas_rules: { color: '#0891b2', icon: 'calculator-outline' },
  worked_examples: { color: '#d97706', icon: 'flash-outline' },
  real_life_applications: { color: '#0284c7', icon: 'earth-outline' },
  common_mistakes: { color: '#dc2626', icon: 'warning-outline' },
  exam_tips: { color: '#059669', icon: 'school-outline' },
  quick_revision: { color: '#ca8a04', icon: 'flash-outline' },
  chapter_recap: { color: '#334155', icon: 'checkmark-done-outline' },
};

function metaForSection(section: Section, index: number) {
  const rawId = section.id || '';
  const mappedId = LEGACY_SECTION_IDS[rawId] || rawId;
  const accent = SECTION_ACCENT[mappedId] || { color: '#475569', icon: 'book-outline' as const };
  return { ...accent, step: index + 1, mappedId };
}

export function ChapterSummaryPreview({
  content,
  meta,
}: {
  content: Content;
  meta?: PreviewMeta;
}) {
  const sections = content.sections || [];
  return (
    <View>
      <PreviewHero
        eyebrow="Chapter Summary"
        title={content.title}
        meta={meta}
        gradient={['#334155', '#1e293b', '#0f172a']}
        progress={{ filled: sections.length, total: 10, label: 'Chapter summary journey' }}
      />
      {sections.map((section, i) => {
        const m = metaForSection(section, i);
        const heading = section.heading || section.id?.replace(/_/g, ' ') || `Section ${i + 1}`;
        return (
          <SectionStripeCard
            key={section.id || i}
            step={m.step}
            stepLabel={`Section ${m.step}`}
            heading={heading}
            body={section.body}
            accent={m.color}
            icon={m.icon}
            extraBadge={m.mappedId === 'chapter_recap' ? 'Final recap' : undefined}
          />
        );
      })}
    </View>
  );
}
