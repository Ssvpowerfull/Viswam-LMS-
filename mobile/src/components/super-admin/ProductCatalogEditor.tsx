import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SaButton } from '@/src/components/super-admin/form-ui';
import {
  normalizeClassNumber,
  type ProductCatalogEdit,
} from '@/src/lib/super-admin/products';
import { ACADEMIC_STREAM_OPTIONS } from '@/src/lib/academic-streams';
import { colors, radius, spacing } from '@/src/theme';

function TagChips({
  tags,
  emptyHint,
  onRemove,
  formatLabel,
}: {
  tags: string[];
  emptyHint: string;
  onRemove?: (tag: string) => void;
  formatLabel?: (tag: string) => string;
}) {
  if (!tags.length) {
    return <Text style={styles.hint}>{emptyHint}</Text>;
  }
  return (
    <View style={styles.chipRow}>
      {tags.map((tag) => (
        <View key={tag} style={styles.chip}>
          <Text style={styles.chipText}>{formatLabel ? formatLabel(tag) : tag}</Text>
          {onRemove ? (
            <Pressable onPress={() => onRemove(tag)} hitSlop={6}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function TagInputRow({
  placeholder,
  onAdd,
}: {
  placeholder: string;
  onAdd: (name: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const submit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setDraft('');
  };
  return (
    <View style={styles.tagInputRow}>
      <TextInput
        style={styles.tagInput}
        value={draft}
        onChangeText={setDraft}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        onSubmitEditing={submit}
        returnKeyType="done"
      />
      <Pressable style={styles.addChipBtn} onPress={submit}>
        <Ionicons name="add" size={20} color={colors.white} />
      </Pressable>
    </View>
  );
}

function SlotNumbersEditor({
  numbers,
  onChange,
  variant,
}: {
  numbers: string[];
  onChange: (next: string[]) => void;
  variant: 'class' | 'level';
}) {
  const label = variant === 'level' ? 'Level' : 'Class';
  const add = (raw: string) => {
    const cn = normalizeClassNumber(raw);
    if (!cn || numbers.includes(cn)) return;
    onChange([...numbers, cn].sort((a, b) => Number(a) - Number(b)));
  };
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>
        {label}s <Text style={styles.required}>*</Text>
      </Text>
      <TagChips
        tags={numbers}
        formatLabel={(n) => `${label} ${n}`}
        emptyHint={`Add ${label.toLowerCase()} numbers (e.g. 1, 2, 10).`}
        onRemove={(chip) => {
          const n = chip.replace(new RegExp(`^${label}\\s+`, 'i'), '');
          onChange(numbers.filter((c) => c !== n));
        }}
      />
      <TagInputRow placeholder={`${label} number`} onAdd={add} />
    </View>
  );
}

function SubjectTagsEditor({
  subjects,
  onChange,
  title,
}: {
  subjects: string[];
  onChange: (next: string[]) => void;
  title?: string;
}) {
  const add = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || subjects.some((s) => s.toLowerCase() === trimmed.toLowerCase())) return;
    onChange([...subjects, trimmed]);
  };
  const addAllCombinations = () => {
    const existing = new Set(subjects.map((s) => s.toLowerCase()));
    const next = [...subjects];
    for (const stream of ACADEMIC_STREAM_OPTIONS) {
      if (!existing.has(stream.toLowerCase())) next.push(stream);
    }
    onChange(next);
  };
  return (
    <View style={styles.block}>
      {title ? <Text style={styles.blockSubtitle}>{title}</Text> : null}
      <TagChips
        tags={subjects}
        emptyHint="No subjects yet."
        onRemove={(n) => onChange(subjects.filter((s) => s !== n))}
      />
      <View style={styles.chipRow}>
        {ACADEMIC_STREAM_OPTIONS.map((stream) => {
          const selected = subjects.some((s) => s.toLowerCase() === stream.toLowerCase());
          return (
            <Pressable
              key={stream}
              disabled={selected}
              onPress={() => add(stream)}
              style={[styles.quickChip, selected && styles.quickChipSelected]}
            >
              <Text style={[styles.quickChipText, selected && styles.quickChipTextSelected]}>
                {stream}
              </Text>
            </Pressable>
          );
        })}
        <Pressable onPress={addAllCombinations} style={styles.quickChipAll}>
          <Text style={styles.quickChipAllText}>Add all</Text>
        </Pressable>
      </View>
      <TagInputRow placeholder="Subject name" onAdd={add} />
    </View>
  );
}

export function ClassBasedCatalogBlock({
  edit,
  onChange,
  showSave,
  onSave,
  saving,
}: {
  edit: ProductCatalogEdit;
  onChange: (next: ProductCatalogEdit) => void;
  showSave?: boolean;
  onSave?: () => void;
  saving?: boolean;
}) {
  const setClasses = (catalogClassNumbers: string[]) => {
    const subjectsByClass = { ...edit.subjectsByClass };
    catalogClassNumbers.forEach((cn) => {
      if (!subjectsByClass[cn]) subjectsByClass[cn] = [];
    });
    Object.keys(subjectsByClass).forEach((cn) => {
      if (!catalogClassNumbers.includes(cn)) delete subjectsByClass[cn];
    });
    onChange({ ...edit, catalogClassNumbers, subjectsByClass });
  };

  return (
    <View style={styles.catalogCard}>
      <SlotNumbersEditor
        numbers={edit.catalogClassNumbers}
        onChange={setClasses}
        variant="class"
      />

      <Pressable
        style={styles.checkRow}
        onPress={() =>
          onChange({ ...edit, sameSubjectsForAllClasses: !edit.sameSubjectsForAllClasses })
        }
      >
        <Ionicons
          name={edit.sameSubjectsForAllClasses ? 'checkbox' : 'square-outline'}
          size={22}
          color={colors.emerald}
        />
        <Text style={styles.checkLabel}>Same subjects for all classes</Text>
      </Pressable>

      {edit.sameSubjectsForAllClasses ? (
        <SubjectTagsEditor
          title="Subjects (optional)"
          subjects={edit.catalogSubjects}
          onChange={(catalogSubjects) => onChange({ ...edit, catalogSubjects })}
        />
      ) : (
        <View style={styles.perClassWrap}>
          <Text style={styles.hint}>Add subjects separately for each class.</Text>
          {edit.catalogClassNumbers.length === 0 ? (
            <Text style={styles.warn}>Add at least one class first.</Text>
          ) : (
            edit.catalogClassNumbers.map((cn) => (
              <View key={cn} style={styles.perClassCard}>
                <SubjectTagsEditor
                  title={`Class ${cn}`}
                  subjects={edit.subjectsByClass[cn] || []}
                  onChange={(list) =>
                    onChange({
                      ...edit,
                      subjectsByClass: { ...edit.subjectsByClass, [cn]: list },
                    })
                  }
                />
              </View>
            ))
          )}
        </View>
      )}

      {showSave && onSave ? (
        <SaButton
          label="Save catalog setup"
          onPress={onSave}
          loading={saving}
          disabled={edit.catalogClassNumbers.length === 0}
        />
      ) : null}
    </View>
  );
}

export function LevelBasedCatalogBlock({
  edit,
  onChange,
  showSave,
  onSave,
  saving,
}: {
  edit: ProductCatalogEdit;
  onChange: (next: ProductCatalogEdit) => void;
  showSave?: boolean;
  onSave?: () => void;
  saving?: boolean;
}) {
  const addCategory = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || edit.catalogCategories.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      return;
    }
    onChange({ ...edit, catalogCategories: [...edit.catalogCategories, trimmed] });
  };

  return (
    <View style={styles.catalogCard}>
      <SlotNumbersEditor
        numbers={edit.catalogClassNumbers}
        onChange={(catalogClassNumbers) => onChange({ ...edit, catalogClassNumbers })}
        variant="level"
      />
      <View style={styles.block}>
        <Text style={styles.blockTitle}>Categories (optional)</Text>
        <Text style={styles.hint}>
          Names apply across all levels (e.g. Beginner, Intermediate).
        </Text>
        <TagChips
          tags={edit.catalogCategories}
          emptyHint="No categories yet."
          onRemove={(n) =>
            onChange({
              ...edit,
              catalogCategories: edit.catalogCategories.filter((s) => s !== n),
            })
          }
        />
        <TagInputRow placeholder="Category name" onAdd={addCategory} />
      </View>
      {showSave && onSave ? (
        <SaButton
          label="Save catalog setup"
          onPress={onSave}
          loading={saving}
          disabled={edit.catalogClassNumbers.length === 0}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  catalogCard: {
    backgroundColor: colors.surfaceLight,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 12,
    marginTop: 8,
  },
  block: { gap: 8 },
  blockTitle: { fontSize: 13, fontWeight: '700', color: colors.navy },
  blockSubtitle: { fontSize: 12, fontWeight: '600', color: colors.navy },
  required: { color: '#dc2626' },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  warn: {
    fontSize: 12,
    color: '#92400e',
    backgroundColor: '#fffbeb',
    padding: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.navy },
  quickChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.surface,
  },
  quickChipSelected: {
    backgroundColor: colors.emerald,
    borderColor: colors.emerald,
  },
  quickChipText: { fontSize: 11, fontWeight: '700', color: colors.navy },
  quickChipTextSelected: { color: '#fff' },
  quickChipAll: {
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.surfaceLight,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickChipAllText: { fontSize: 11, fontWeight: '700', color: colors.emerald },
  tagInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  tagInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  addChipBtn: {
    backgroundColor: colors.emerald,
    borderRadius: radius.sm,
    padding: 8,
  },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  checkLabel: { fontSize: 14, color: colors.text },
  perClassWrap: { gap: 10 },
  perClassCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
  },
});
