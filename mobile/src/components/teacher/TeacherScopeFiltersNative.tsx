import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import {
  type TeacherProductScope,
} from '@/src/lib/teacher-api';
import { colors, radius, spacing } from '@/src/theme';
import {
  STREAMING_BORDER,
  STREAMING_GOLD,
  STREAMING_SURFACE,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

type Props = {
  variant?: 'light' | 'dark';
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
  variant = 'light',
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
  const isDark = variant === 'dark';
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
    <View style={[styles.card, isDark && styles.cardDark]}>
      {!isDark ? (
        <LinearGradient
          colors={['#ffffff', '#f8fafc', '#ecfdf5']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFillObject, styles.cardBg]}
        />
      ) : (
        <LinearGradient
          colors={['#141414', '#1A1A1A', '#0B1F3A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFillObject, styles.cardBg]}
        />
      )}
      <View style={[styles.header, isDark && styles.headerDark]}>
        <LinearGradient
          colors={isDark ? ['#1A3557', '#254A73'] : ['#059669', '#0d9488']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.headerIcon}
        >
          <Ionicons name="options-outline" size={18} color="#fff" />
        </LinearGradient>
        <View style={styles.headerText}>
          <Text style={[styles.headerTitle, isDark && styles.headerTitleDark]}>Refine your view</Text>
          <Text style={[styles.headerSub, isDark && styles.headerSubDark]}>Product · class · subject</Text>
        </View>
        <View style={[styles.badge, activeCount > 0 && (isDark ? styles.badgeActiveDark : styles.badgeActive)]}>
          <Text
            style={[
              styles.badgeText,
              activeCount > 0 && (isDark ? styles.badgeTextActiveDark : styles.badgeTextActive),
            ]}
          >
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
            variant={variant}
          />
        ) : null}
        <OttFilterDropdown
          label="Class"
          value={selectedClass}
          options={classDropdownOptions}
          onChange={onClassChange}
          variant={variant}
        />
        <OttFilterDropdown
          label="Subject"
          value={selectedSubject}
          options={subjectDropdownOptions}
          onChange={onSubjectChange}
          variant={variant}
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
  cardDark: {
    borderColor: STREAMING_BORDER,
    backgroundColor: STREAMING_SURFACE,
    shadowOpacity: 0,
    elevation: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.25)',
  },
  headerDark: {
    borderBottomColor: STREAMING_BORDER,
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
  headerTitleDark: { color: '#fff' },
  headerSub: { marginTop: 2, fontSize: 11, color: colors.textMuted },
  headerSubDark: { color: STREAMING_TEXT_MUTED },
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
  badgeActiveDark: {
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    borderColor: 'rgba(212, 175, 55, 0.45)',
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
  badgeTextActive: { color: colors.emeraldDark },
  badgeTextActiveDark: { color: STREAMING_GOLD },
  cardBg: {
    borderRadius: radius.xl,
  },
  filterGrid: {
    gap: 10,
    width: '100%',
  },
});
