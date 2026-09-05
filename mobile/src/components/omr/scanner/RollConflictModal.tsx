import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '@/src/theme';

export type RollConflictDecision = 'discard' | { roll: string };

type Props = {
  visible: boolean;
  roll: string;
  alreadyOnServer: boolean;
  onDiscard: () => void;
  onSaveRoll: (roll: string) => void;
};

/** Shown when a scanned roll conflicts — teacher can discard or edit the roll and keep the sheet. */
export function RollConflictModal({
  visible,
  roll,
  alreadyOnServer,
  onDiscard,
  onSaveRoll,
}: Props) {
  const [draft, setDraft] = useState(roll);

  useEffect(() => {
    if (visible) setDraft(roll);
  }, [visible, roll]);

  const detail = alreadyOnServer
    ? `Roll ${roll || '—'} already has a submitted result for this exam.`
    : `Roll ${roll || '—'} was already scanned in this batch.`;

  const trimmed = draft.trim();
  const unchanged = trimmed.toUpperCase() === String(roll || '').trim().toUpperCase();
  const canSave = Boolean(trimmed) && !unchanged;

  const save = () => {
    if (!canSave) return;
    onSaveRoll(trimmed);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDiscard}>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'padding'}
        >
          <SafeAreaView edges={['bottom']} style={styles.safe}>
            <ScrollView
              keyboardShouldPersistTaps="always"
              contentContainerStyle={styles.scroll}
              bounces={false}
            >
              <View style={styles.card}>
                <View style={styles.head}>
                  <Ionicons name="alert-circle" size={22} color="#B45309" />
                  <Text style={styles.title}>Already scanned</Text>
                </View>
                <Text style={styles.body}>{detail}</Text>
                <Text style={styles.hint}>
                  If the bubbles were misread, type the correct roll number below, then tap Keep.
                </Text>
                <Text style={styles.label}>Roll number</Text>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  placeholder="Enter roll number"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="number-pad"
                  style={styles.input}
                  selectTextOnFocus
                  returnKeyType="done"
                  onSubmitEditing={save}
                />
                {unchanged ? (
                  <Text style={styles.warn}>Change the roll number before keeping this sheet.</Text>
                ) : null}
                <View style={styles.actions}>
                  <Pressable style={styles.secondaryBtn} onPress={onDiscard}>
                    <Text style={styles.secondaryText}>Discard sheet</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.primaryBtn, !canSave && styles.btnDisabled]}
                    disabled={!canSave}
                    onPress={save}
                  >
                    <Text style={styles.primaryText}>Keep with this roll</Text>
                  </Pressable>
                </View>
              </View>
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5,10,20,0.55)',
    justifyContent: 'center',
  },
  flex: { flex: 1, justifyContent: 'center' },
  safe: { width: '100%' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg },
  warn: { fontSize: 12, fontWeight: '600', color: '#B45309' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 17, fontWeight: '800', color: colors.navy },
  body: { fontSize: 14, color: colors.text, lineHeight: 20 },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: '700',
    color: colors.navy,
    backgroundColor: colors.surfaceLight,
  },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryText: { fontSize: 13, fontWeight: '700', color: colors.text },
  primaryBtn: {
    flex: 1.2,
    backgroundColor: colors.gold,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryText: { fontSize: 13, fontWeight: '800', color: '#0B1220' },
  btnDisabled: { opacity: 0.45 },
});
