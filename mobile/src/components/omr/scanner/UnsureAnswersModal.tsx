import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { OmrScanResult } from '@/src/lib/omr-api';
import { OMR_CHOICE_OPTIONS, type OmrOption } from './unsureQuestions';

type Props = {
  visible: boolean;
  result: OmrScanResult | null;
  questions: number[];
  onSkip: () => void;
  onSave: (marks: Record<number, OmrOption[]>) => void;
};

/**
 * Post-scan review: roll number + questions the engine could not trust.
 * Teacher marks A–D (multi allowed) or skips to keep the scan as-is.
 */
export function UnsureAnswersModal({ visible, result, questions, onSkip, onSave }: Props) {
  const [marks, setMarks] = useState<Record<number, OmrOption[]>>({});
  const questionsKey = questions.join(',');

  useEffect(() => {
    if (visible) setMarks({});
  }, [visible, result?.rollNumber, questionsKey]);

  const roll = result?.rollNumber?.trim() || 'not detected';
  const student = result?.studentName?.trim();

  const toggle = (q: number, opt: OmrOption) => {
    setMarks((prev) => {
      const cur = prev[q] || [];
      const next = cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt];
      return { ...prev, [q]: next };
    });
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onSkip}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.titleRow}>
            <Ionicons name="alert-circle-outline" size={22} color="#B45309" />
            <Text style={styles.title}>Unsure answers — please mark</Text>
          </View>

          <Text style={styles.roll}>
            Roll {roll}
            {student ? ` · ${student}` : ''}
          </Text>
          <Text style={styles.sub}>
            Only questions we couldn&apos;t read correctly. Mark the right option, or Skip to keep
            the scan.
          </Text>

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {questions.map((q) => {
              const selected = marks[q] || [];
              return (
                <View key={q} style={styles.row}>
                  <Text style={styles.qNum}>Q{q}</Text>
                  <View style={styles.opts}>
                    {OMR_CHOICE_OPTIONS.map((opt) => {
                      const on = selected.includes(opt);
                      return (
                        <Pressable
                          key={opt}
                          style={[styles.chip, on && styles.chipOn]}
                          onPress={() => toggle(q, opt)}
                          accessibilityLabel={`Question ${q} option ${opt}`}
                        >
                          <Text style={[styles.chipText, on && styles.chipTextOn]}>{opt}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.actions}>
            <Pressable style={styles.skipBtn} onPress={onSkip}>
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
            <Pressable style={styles.saveBtn} onPress={() => onSave(marks)}>
              <Text style={styles.saveText}>Save marks</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5,10,20,0.72)',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  card: {
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    padding: 18,
    maxHeight: '82%',
    gap: 10,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, color: '#0F172A', fontSize: 17, fontWeight: '800' },
  roll: { color: '#0F172A', fontSize: 16, fontWeight: '800' },
  sub: { color: '#64748B', fontSize: 13, lineHeight: 18 },
  list: { maxHeight: 340 },
  listContent: { gap: 10, paddingVertical: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  qNum: { width: 42, color: '#0F172A', fontSize: 14, fontWeight: '800' },
  opts: { flex: 1, flexDirection: 'row', gap: 8 },
  chip: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  chipOn: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  chipText: { color: '#334155', fontSize: 14, fontWeight: '800' },
  chipTextOn: { color: '#F8FAFC' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  skipBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: '#E2E8F0',
  },
  skipText: { color: '#0F172A', fontSize: 14, fontWeight: '700' },
  saveBtn: {
    flex: 1.2,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: '#0F172A',
  },
  saveText: { color: '#F8FAFC', fontSize: 14, fontWeight: '800' },
});
