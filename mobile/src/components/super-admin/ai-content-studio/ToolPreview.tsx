import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DsText } from '@/src/design-system';
import { Colors } from '@/constants/Colors';
import type { AiGenerationRecord } from '@/src/lib/ai-content-studio-api';
import { ChapterSummaryPreview } from './preview/ChapterSummaryPreview';
import { ConceptBreakdownPreview } from './preview/ConceptBreakdownPreview';
import { KeyPointsExtractorPreview } from './preview/KeyPointsExtractorPreview';
import { PracticePreview } from './preview/PracticePreview';

type Content = {
  title?: string;
  sections?: Array<{ id?: string; heading?: string; body?: string }>;
  questions?: Array<Record<string, unknown>>;
  points?: Array<Record<string, unknown>>;
};

function ValidationFailureBanner({ issues }: { issues?: string[] }) {
  return (
    <View style={styles.validation}>
      <Ionicons name="warning-outline" size={20} color="#b45309" />
      <View style={{ flex: 1 }}>
        <DsText variant="label" style={{ color: '#92400e' }}>
          Generation didn&apos;t match the expected format — try regenerating
        </DsText>
        {issues && issues.length > 0 ? (
          <View style={{ marginTop: 8, gap: 4 }}>
            {issues.slice(0, 6).map((issue) => (
              <DsText key={issue} variant="caption" style={{ color: '#a16207' }}>
                • {issue}
              </DsText>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function renderToolPreview(tool: string, content: Content, record: AiGenerationRecord) {
  const meta = {
    classNumber: record.classNumber,
    subject: record.subject,
    topic: record.topic,
    subtopic: record.subtopic,
  };

  switch (tool) {
    case 'concept-breakdown-explainer':
      return <ConceptBreakdownPreview content={content} meta={meta} />;
    case 'smart-qa-practice-generator':
      return <PracticePreview content={content as never} meta={meta} />;
    case 'chapter-summary-creator':
      return <ChapterSummaryPreview content={content} meta={meta} />;
    case 'key-points-extractor':
      return <KeyPointsExtractorPreview content={content as never} meta={meta} />;
    default:
      if (content.points?.length) return <KeyPointsExtractorPreview content={content as never} meta={meta} />;
      if (content.questions?.length) return <PracticePreview content={content as never} meta={meta} />;
      return <ChapterSummaryPreview content={content} meta={meta} />;
  }
}

export function ToolPreview({ record }: { record: AiGenerationRecord }) {
  const content = (record.structuredContent || {}) as Content;
  const isValid = record.validation?.valid !== false;

  return (
    <View>
      {!isValid ? <ValidationFailureBanner issues={record.validation?.issues} /> : null}
      {isValid ? renderToolPreview(record.tool, content, record) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  validation: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#fde68a',
    backgroundColor: '#fffbeb',
    padding: 14,
    marginBottom: 12,
  },
});
