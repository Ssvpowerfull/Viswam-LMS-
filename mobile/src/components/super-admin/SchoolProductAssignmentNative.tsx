import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SaButton } from '@/src/components/super-admin/form-ui';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import {
  assignmentToApiPayload,
  newProductAssignmentRow,
  slotLabel,
  type ProductAssignmentRow,
} from '@/src/lib/school-product-assignments';
import { isLevelBasedProduct, type Product } from '@/src/lib/super-admin/products';
import { licensableProducts } from '@/src/lib/product-groups';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  rows: ProductAssignmentRow[];
  onChange: (rows: ProductAssignmentRow[]) => void;
  catalogProducts: Product[];
  /** Default max students - applied to new product slots when a product is selected. */
  defaultMaxStrength?: string;
};

export function SchoolProductAssignmentNative({
  rows,
  onChange,
  catalogProducts,
  defaultMaxStrength = '',
}: Props) {
  const productOptions = [
    { value: '', label: 'Select book product' },
    ...licensableProducts(catalogProducts).map((p) => ({ value: p.code, label: p.name })),
  ];

  const updateRow = (id: string, patch: Partial<ProductAssignmentRow>) => {
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const onProductSelect = (rowId: string, code: string) => {
    const product = catalogProducts.find((p) => p.code === code);
    let classSlots = product ? newProductAssignmentRow(code, product).classSlots : [];
    const defaultN = String(defaultMaxStrength || '').trim();
    if (defaultN && Number(defaultN) > 0) {
      classSlots = classSlots.map((slot) =>
        slot.enabled ? { ...slot, maxStrength: defaultN } : slot,
      );
    }
    updateRow(rowId, {
      productCode: code,
      classSlots,
    });
  };

  const updateSlot = (
    rowId: string,
    classNumber: string,
    patch: Partial<ProductAssignmentRow['classSlots'][number]>,
  ) => {
    onChange(
      rows.map((row) => {
        if (row.id !== rowId) return row;
        return {
          ...row,
          classSlots: row.classSlots.map((slot) =>
            slot.classNumber === classNumber ? { ...slot, ...patch } : slot,
          ),
        };
      }),
    );
  };

  const addRow = () => onChange([...rows, newProductAssignmentRow()]);
  const removeRow = (id: string) => {
    if (rows.length <= 1) return;
    onChange(rows.filter((r) => r.id !== id));
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.hint}>
        Choose products and enter max students per class or level (same as desktop app).
      </Text>

      {rows.map((row, index) => {
        const product = catalogProducts.find((p) => p.code === row.productCode);
        const enabledSlots = row.classSlots.filter((s) => s.enabled);
        const slotWord = isLevelBasedProduct(product) ? 'levels' : 'classes';
        const valid = !!assignmentToApiPayload(row);

        return (
          <View key={row.id} style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>Product {index + 1}</Text>
              {rows.length > 1 ? (
                <Pressable onPress={() => removeRow(row.id)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>

            <OttFilterDropdown
              label="Book product *"
              value={row.productCode || ''}
              options={productOptions}
              onChange={(code) => {
                if (!code) {
                  updateRow(row.id, { productCode: '', classSlots: [] });
                  return;
                }
                onProductSelect(row.id, code);
              }}
            />

            {!row.productCode ? (
              <Text style={styles.muted}>Select a product to see {slotWord}.</Text>
            ) : enabledSlots.length === 0 ? (
              <Text style={styles.warn}>
                This product has no {slotWord} in the catalog. Add them on the Products page first.
              </Text>
            ) : (
              <View style={styles.slotList}>
                {enabledSlots.map((slot) => (
                  <View key={slot.classNumber} style={styles.slotCard}>
                    <View style={styles.slotHead}>
                      <Text style={styles.slotTitle}>
                        {slotLabel(product, slot.classNumber)}
                      </Text>
                      <Pressable
                        onPress={() => updateSlot(row.id, slot.classNumber, { enabled: false })}
                        hitSlop={8}
                      >
                        <Ionicons name="close-circle-outline" size={18} color={colors.textMuted} />
                      </Pressable>
                    </View>
                    <Text style={styles.miniLabel}>Max students *</Text>
                    <TextInput
                      style={styles.strengthInput}
                      value={slot.maxStrength}
                      onChangeText={(v) =>
                        updateSlot(row.id, slot.classNumber, { maxStrength: v.replace(/\D/g, '') })
                      }
                      keyboardType="numeric"
                      placeholder="Enter count"
                      placeholderTextColor={colors.textMuted}
                    />
                    {slot.subjects.length ? (
                      <Text style={styles.subjectHint} numberOfLines={2}>
                        Subjects: {slot.subjects.join(', ')}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            )}

            {row.productCode && !valid ? (
              <Text style={styles.warn}>Enter max students for at least one {slotWord.slice(0, -1)}.</Text>
            ) : null}
          </View>
        );
      })}

      <SaButton label="+ Add product" onPress={addRow} variant="outline" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 17, marginBottom: 4 },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 14, fontWeight: '800', color: colors.navy },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 8, marginBottom: 4 },
  muted: { fontSize: 13, color: colors.textMuted, paddingVertical: 8 },
  warn: { fontSize: 12, color: '#b45309', marginTop: 6 },
  slotList: { gap: 8, marginTop: 4 },
  slotCard: {
    borderWidth: 1,
    borderColor: '#e9d5ff',
    borderRadius: radius.md,
    padding: 10,
    backgroundColor: '#faf5ff',
  },
  slotHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  slotTitle: { fontSize: 14, fontWeight: '700', color: '#5b21b6' },
  strengthInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.white,
  },
  subjectHint: { fontSize: 11, color: colors.textMuted, marginTop: 6 },
});
