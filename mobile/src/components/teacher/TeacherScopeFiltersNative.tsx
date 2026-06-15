import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import {
  normalizeTeacherProductCode,
  type TeacherProductScope,
} from '@/src/lib/teacher-api';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  productScope: TeacherProductScope | null;
  selectedProduct: string;
  selectedClass: string;
  selectedSubject: string;
  classOptions: string[];
  subjectOptions: string[];
  onProductChange: (code: string) => void;
  onClassChange: (value: string) => void;
  onSubjectChange: (value: string) => void;
};

export function TeacherScopeFiltersNative({
  productScope,
  selectedProduct,
  selectedClass,
  selectedSubject,
  classOptions,
  subjectOptions,
  onProductChange,
  onClassChange,
  onSubjectChange,
}: Props) {
  const products = productScope?.products || [];
  const activeCount = [
    selectedProduct !== 'all',
    selectedClass !== 'all',
    selectedSubject !== 'all',
  ].filter(Boolean).length;

  const productOptions = useMemo(
    () => [
      { value: 'all', label: 'All products' },
      ...products.map((p) => ({ value: p.productCode, label: p.productName })),
    ],
    [products],
  );

  const classDropdownOptions = useMemo(
    () => [
      { value: 'all', label: 'All classes' },
      ...classOptions.map((c) => ({ value: c, label: `Class ${c}` })),
    ],
    [classOptions],
  );

  const subjectDropdownOptions = useMemo(
    () => [
      { value: 'all', label: 'All subjects' },
      ...subjectOptions.map((name) => ({ value: name, label: name })),
    ],
    [subjectOptions],
  );

  return (
    <View style={styles.card}>
      <LinearGradient
        colors={['#ffffff', '#f8fafc', '#ecfdf5']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[StyleSheet.absoluteFillObject, styles.cardBg]}
      />
      <View style={styles.header}>
        <LinearGradient
          colors={['#059669', '#0d9488']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.headerIcon}
        >
          <Ionicons name="options-outline" size={18} color="#fff" />
        </LinearGradient>
        <View style={styles.headerText}>
          <Text style={styles.headerTitle}>Refine your view</Text>
          <Text style={styles.headerSub}>Product · class · subject</Text>
        </View>
        <View style={[styles.badge, activeCount > 0 && styles.badgeActive]}>
          <Text style={[styles.badgeText, activeCount > 0 && styles.badgeTextActive]}>
            {activeCount > 0 ? `${activeCount} active` : 'All'}
          </Text>
        </View>
      </View>

      <View style={styles.filterGrid}>
        {products.length > 0 ? (
          <OttFilterDropdown
            label="Product"
            value={selectedProduct}
            options={productOptions}
            onChange={onProductChange}
          />
        ) : null}
        <OttFilterDropdown
          label="Class"
          value={selectedClass}
          options={classDropdownOptions}
          onChange={onClassChange}
        />
        <OttFilterDropdown
          label="Subject"
          value={selectedSubject}
          options={subjectDropdownOptions}
          onChange={onSubjectChange}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
    padding: spacing.md,
    gap: spacing.md,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.25)',
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  headerTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  headerSub: { marginTop: 2, fontSize: 11, color: colors.textMuted },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(241, 245, 249, 0.9)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  badgeActive: {
    backgroundColor: 'rgba(209, 250, 229, 0.9)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  badgeTextActive: { color: colors.emeraldDark },
  cardBg: {
    borderRadius: radius.xl,
  },
  filterGrid: {
    gap: 10,
    width: '100%',
  },
});
