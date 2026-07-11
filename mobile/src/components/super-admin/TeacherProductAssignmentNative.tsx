import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, Pressable } from 'react-native';
import {
  getProductClassNumbers,
  getProductLevelNumbers,
  getSubjectsForClass,
  isLevelBasedProduct,
  productLabel,
  type Product,
} from '@/src/lib/super-admin/products';
import type { SchoolProductAssignment } from '@/src/lib/school-workspace-api';
import {
  matchPlatformProduct,
  productCodesMatchCatalog,
} from '@/src/lib/product-catalog';
import { MultiChipRow, SaButton, SaField } from '@/src/components/super-admin/form-ui';
import { colors, radius, spacing } from '@/src/theme';

export type TeacherSlotRow = {
  classNumber: string;
  enabled: boolean;
  subjects: string[];
};

export type TeacherProductRow = {
  productCode: string;
  classSlots: TeacherSlotRow[];
};

function findCatalogProduct(products: Product[], code?: string): Product | undefined {
  if (!code) return undefined;
  return products.find((p) => productCodesMatchCatalog(code, p.code, p.name));
}

function findSchoolAssignment(
  schoolAssignments: SchoolProductAssignment[],
  code?: string,
): SchoolProductAssignment | undefined {
  if (!code) return undefined;
  return schoolAssignments.find((s) =>
    productCodesMatchCatalog(code, s.productCode, s.productCode),
  );
}

function licensedAssignmentOptions(
  schoolAssignments: SchoolProductAssignment[],
  products: Product[],
): { code: string; label: string; product?: Product }[] {
  const seen = new Set<string>();
  const options: { code: string; label: string; product?: Product }[] = [];
  for (const schoolRow of schoolAssignments) {
    const code = String(schoolRow.productCode || '').trim();
    if (!code) continue;
    const catalog = matchPlatformProduct(code);
    const key = catalog ? `catalog:${catalog.key}` : code.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const product = findCatalogProduct(products, code);
    const label =
      product?.name ||
      catalog?.name ||
      productLabel(code, products);
    options.push({ code, label, product });
  }
  return options;
}

function schoolSlots(product: Product, schoolRow?: SchoolProductAssignment): TeacherSlotRow[] {
  const licenses = schoolRow?.classLicenses || [];
  if (licenses.length) {
    return licenses.map((l) => ({
      classNumber: String(l.classNumber),
      enabled: false,
      subjects:
        Array.isArray(l.subjects) && l.subjects.length
          ? [...l.subjects]
          : getSubjectsForClass(product, String(l.classNumber)),
    }));
  }
  const nums = isLevelBasedProduct(product)
    ? getProductLevelNumbers(product)
    : getProductClassNumbers(product);
  return nums.map((n) => ({
    classNumber: n,
    enabled: false,
    subjects: getSubjectsForClass(product, n),
  }));
}

export function newTeacherProductRow(
  productCode: string,
  schoolAssignments: SchoolProductAssignment[],
  products: Product[],
): TeacherProductRow {
  const product = findCatalogProduct(products, productCode);
  const schoolRow = findSchoolAssignment(schoolAssignments, productCode);
  return {
    productCode,
    classSlots: product ? schoolSlots(product, schoolRow) : [],
  };
}

function InlineSubjectTags({
  tag,
  selected,
  onChange,
}: {
  tag: string;
  selected: string[];
  onChange: (subjects: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const name = draft.trim();
    if (!name) return;
    if (!selected.some((s) => s.toLowerCase() === name.toLowerCase())) {
      onChange([...selected, name]);
    }
    setDraft('');
  };
  return (
    <View style={styles.inlineSubjects}>
      <Text style={styles.inlineLabel}>{tag} for this class</Text>
      <SaField
        label=""
        value={draft}
        onChangeText={setDraft}
        placeholder={`Type ${tag.replace(/s$/, '')}, tap Add`}
      />
      <SaButton label="Add subject" variant="outline" onPress={add} />
      {selected.length > 0 ? (
        <MultiChipRow
          items={selected.map((s) => ({ id: s, label: s }))}
          selectedIds={selected}
          onToggle={(id) => onChange(selected.filter((s) => s !== id))}
        />
      ) : (
        <Text style={styles.inlineHint}>Add at least one subject (e.g. English, Maths).</Text>
      )}
    </View>
  );
}

export function rowsFromTeacherApi(
  assignments: { productCode?: string; classLicenses?: { classNumber: string; subjects?: string[] }[] }[] | undefined,
  schoolAssignments: SchoolProductAssignment[],
  products: Product[],
): TeacherProductRow[] {
  if (!assignments?.length) {
    const first = schoolAssignments[0];
    if (!first) return [];
    return [newTeacherProductRow(first.productCode, schoolAssignments, products)];
  }
  return assignments.map((a) => {
    const product = findCatalogProduct(products, a.productCode);
    const schoolRow = findSchoolAssignment(schoolAssignments, a.productCode);
    const base = schoolSlots(product!, schoolRow);
    const saved = new Map((a.classLicenses || []).map((l) => [String(l.classNumber), l]));
    return {
      productCode: a.productCode || '',
      classSlots: base.map((slot) => {
        const hit = saved.get(slot.classNumber);
        if (!hit) return slot;
        return {
          classNumber: slot.classNumber,
          enabled: true,
          subjects: hit.subjects?.length ? [...hit.subjects] : slot.subjects,
        };
      }),
    };
  });
}

export function rowsToApiPayload(rows: TeacherProductRow[]) {
  return rows
    .map((row) => {
      const enabled = row.classSlots.filter((s) => s.enabled && s.subjects.length);
      if (!row.productCode || !enabled.length) return null;
      return {
        productCode: row.productCode,
        classLicenses: enabled.map((s) => ({
          classNumber: s.classNumber,
          subjects: [...s.subjects],
        })),
      };
    })
    .filter(Boolean) as { productCode: string; classLicenses: { classNumber: string; subjects: string[] }[] }[];
}

type Props = {
  rows: TeacherProductRow[];
  onChange: (rows: TeacherProductRow[]) => void;
  schoolAssignments: SchoolProductAssignment[];
  products: Product[];
};

export function TeacherProductAssignmentNative({ rows, onChange, schoolAssignments, products }: Props) {
  const licensedOptions = useMemo(
    () => licensedAssignmentOptions(schoolAssignments, products),
    [products, schoolAssignments],
  );

  const updateRow = (code: string, patch: Partial<TeacherProductRow>) => {
    onChange(rows.map((r) => (r.productCode === code ? { ...r, ...patch } : r)));
  };

  const updateSlot = (
    productCode: string,
    classNumber: string,
    patch: Partial<TeacherSlotRow>,
  ) => {
    const row = rows.find((r) => r.productCode === productCode);
    if (!row) return;
    updateRow(productCode, {
      classSlots: row.classSlots.map((s) =>
        s.classNumber === classNumber ? { ...s, ...patch } : s,
      ),
    });
  };

  if (!schoolAssignments.length) {
    return (
      <Text style={styles.warn}>
        School has no licensed products. Add products in School Management first.
      </Text>
    );
  }

  return (
    <ScrollView style={styles.wrap} nestedScrollEnabled>
      {rows.map((row) => {
        const product = findCatalogProduct(products, row.productCode);
        const schoolRow = findSchoolAssignment(schoolAssignments, row.productCode);
        const levelBased = isLevelBasedProduct(product || undefined);
        const enabled = row.classSlots.filter((s) => s.enabled);
        const disabled = row.classSlots.filter((s) => !s.enabled);

        return (
          <View key={row.productCode} style={styles.productCard}>
            <Text style={styles.productTitle}>
              {productLabel(row.productCode, products)}
            </Text>
            <Text style={styles.hint}>
              Pick {levelBased ? 'levels' : 'classes'} and{' '}
              {levelBased ? 'categories' : 'subjects'} from the school license.
            </Text>

            {enabled.map((slot) => {
              const license = schoolRow?.classLicenses?.find(
                (l) => String(l.classNumber) === slot.classNumber,
              );
              const allowed =
                license?.subjects?.length
                  ? license.subjects
                  : getSubjectsForClass(product || null, slot.classNumber);
              const chips = allowed.map((name) => ({
                id: name,
                label: name,
                key: `${slot.classNumber}-${name}`,
              }));
              return (
                <View key={slot.classNumber} style={styles.slotCard}>
                  <View style={styles.slotHead}>
                    <Text style={styles.slotTitle}>
                      {levelBased ? `Level ${slot.classNumber}` : `Class ${slot.classNumber}`}
                    </Text>
                    <Pressable onPress={() => updateSlot(row.productCode, slot.classNumber, { enabled: false })}>
                      <Text style={styles.remove}>Remove</Text>
                    </Pressable>
                  </View>
                  {chips.length > 0 ? (
                    <MultiChipRow
                      items={chips}
                      selectedIds={slot.subjects}
                      onToggle={(id) => {
                        const has = slot.subjects.some((s) => s.toLowerCase() === id.toLowerCase());
                        updateSlot(
                          row.productCode,
                          slot.classNumber,
                          {
                            subjects: has
                              ? slot.subjects.filter((s) => s.toLowerCase() !== id.toLowerCase())
                              : [...slot.subjects, id],
                          },
                        );
                      }}
                    />
                  ) : (
                    <InlineSubjectTags
                      tag={levelBased ? 'categories' : 'subjects'}
                      selected={slot.subjects}
                      onChange={(subjects) =>
                        updateSlot(row.productCode, slot.classNumber, { subjects })
                      }
                    />
                  )}
                </View>
              );
            })}

            {disabled.length > 0 ? (
              <View style={styles.addRow}>
                <Text style={styles.addLabel}>Add {levelBased ? 'level' : 'class'}:</Text>
                <View style={styles.addChips}>
                  {disabled.map((slot) => (
                    <Pressable
                      key={slot.classNumber}
                      style={styles.addChip}
                      onPress={() =>
                        updateSlot(row.productCode, slot.classNumber, {
                          enabled: true,
                          subjects: slot.subjects.length
                            ? slot.subjects
                            : getSubjectsForClass(product || null, slot.classNumber),
                        })
                      }
                    >
                      <Text style={styles.addChipText}>
                        {levelBased ? `Level ${slot.classNumber}` : `Class ${slot.classNumber}`}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        );
      })}

      {licensedOptions.length > 1 ? (
        <SaButton
          label="Add another product"
          variant="outline"
          onPress={() => {
            const next = licensedOptions.find(
              (opt) => !rows.some((r) => productCodesMatchCatalog(r.productCode, opt.code, opt.label)),
            );
            if (!next) return;
            onChange([...rows, newTeacherProductRow(next.code, schoolAssignments, products)]);
          }}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { maxHeight: 420 },
  warn: { color: '#b45309', fontSize: 13, padding: spacing.sm },
  productCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    backgroundColor: colors.white,
  },
  productTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: 4, marginBottom: 8 },
  slotCard: {
    backgroundColor: 'rgba(0,168,107,0.06)',
    borderRadius: radius.md,
    padding: spacing.sm,
    marginTop: 8,
    borderWidth: 1,
    borderColor: 'rgba(0,168,107,0.2)',
  },
  slotHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  slotTitle: { fontSize: 14, fontWeight: '700', color: colors.navy },
  remove: { fontSize: 12, color: colors.danger, fontWeight: '600' },
  addRow: { marginTop: 10 },
  addLabel: { fontSize: 12, color: colors.textMuted, marginBottom: 6 },
  addChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  addChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceLight,
  },
  addChipText: { fontSize: 12, fontWeight: '600', color: colors.navy },
  inlineSubjects: { marginTop: 6, gap: 6 },
  inlineLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  inlineHint: { fontSize: 11, color: '#b45309', marginTop: 4 },
});
