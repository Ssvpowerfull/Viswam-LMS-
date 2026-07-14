import { View } from 'react-native';
import { PreviewHero, SectionStripeCard, type PreviewMeta } from './PreviewShared';

type Section = { id?: string; heading?: string; body?: string };

type Content = { title?: string; sections?: Section[] };

const SECTION_ACCENT: Record<string, { color: string; icon: 'bulb-outline' | 'flag-outline' | 'book-outline' | 'list-outline' | 'calculator-outline' | 'earth-outline' | 'warning-outline' | 'flash-outline' | 'checkmark-circle-outline' }> = {
  what_is_this_concept: { color: '#7c3aed', icon: 'bulb-outline' },
  why_do_we_learn_this: { color: '#4f46e5', icon: 'flag-outline' },
  before_you_begin: { color: '#0891b2', icon: 'book-outline' },
  how_to_solve: { color: '#059669', icon: 'list-outline' },
  worked_example: { color: '#d97706', icon: 'calculator-outline' },
  real_life_connection: { color: '#0284c7', icon: 'earth-outline' },
  common_mistakes: { color: '#dc2626', icon: 'warning-outline' },
  quick_tips: { color: '#ca8a04', icon: 'flash-outline' },
  summary: { color: '#7c3aed', icon: 'checkmark-circle-outline' },
};

const DEFAULT_ACCENT = { color: '#7c3aed', icon: 'book-outline' as const };

function metaFor(section: Section, index: number) {
  const id = section.id || '';
  const accent = SECTION_ACCENT[id] || DEFAULT_ACCENT;
  return { ...accent, step: index + 1 };
}

export function ConceptBreakdownPreview({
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
        eyebrow="Concept Breakdown"
        title={content.title}
        meta={meta}
        gradient={['#7c3aed', '#6d28d9', '#4338ca']}
        progress={{ filled: sections.length, total: 9, label: 'Learning journey' }}
      />
      {sections.map((section, i) => {
        const m = metaFor(section, i);
        const heading = section.heading || section.id?.replace(/_/g, ' ') || `Section ${i + 1}`;
        const isSummary = section.id === 'summary';
        return (
          <SectionStripeCard
            key={section.id || i}
            step={m.step}
            heading={heading}
            body={section.body}
            accent={m.color}
            icon={m.icon}
            extraBadge={isSummary ? 'Revision' : undefined}
          />
        );
      })}
    </View>
  );
}
