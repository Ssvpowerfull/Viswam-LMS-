import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { Colors } from '@/constants/Colors';
import { colors, radius, spacing } from '@/src/theme';
import {
  STREAMING_BORDER,
  STREAMING_GOLD,
  STREAMING_SURFACE,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

export type DownloadsSortKey =
  | 'newest'
  | 'oldest'
  | 'title-asc'
  | 'title-desc'
  | 'size-desc'
  | 'size-asc';

const SORT_OPTIONS: { key: DownloadsSortKey; label: string }[] = [
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'title-asc', label: 'A → Z' },
  { key: 'title-desc', label: 'Z → A' },
  { key: 'size-desc', label: 'Largest' },
  { key: 'size-asc', label: 'Smallest' },
];

type Props = {
  variant?: 'light' | 'dark';
  layout?: 'phone' | 'tv';
  productOptions: string[];
  classOptions: string[];
  subjectOptions: string[];
  selectedProduct: string;
  selectedClass: string;
  selectedSubject: string;
  sortBy: DownloadsSortKey;
  onProductChange: (value: string) => void;
  onClassChange: (value: string) => void;
  onSubjectChange: (value: string) => void;
  onSortChange: (value: DownloadsSortKey) => void;
};

export function OfflineDownloadsRefineCard({
  variant = 'light',
  layout = 'phone',
  productOptions,
  classOptions,
  subjectOptions,
  selectedProduct,
  selectedClass,
  selectedSubject,
  sortBy,
  onProductChange,
  onClassChange,
  onSubjectChange,
  onSortChange,
}: Props) {
  const isDark = variant === 'dark';
  const isTv = layout === 'tv';
  const activeCount = [
    selectedProduct !== 'all',
    selectedClass !== 'all',
    selectedSubject !== 'all',
  ].filter(Boolean).length;

  const productDropdownOptions = useMemo(
    () => [
      { value: 'all', label: 'All products' },
      ...productOptions.map((code) => ({ value: code, label: code })),
    ],
    [productOptions],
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
          <Text style={[styles.headerSub, isDark && styles.headerSubDark]}>
            Product · class · subject · sort
          </Text>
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

      <View style={[styles.filterGrid, isTv && styles.filterGridTv]}>
        {productOptions.length > 0 ? (
          <View style={isTv ? styles.filterCellTv : undefined}>
            <OttFilterDropdown
            label="Product"
            value={selectedProduct}
            options={productDropdownOptions}
            onChange={onProductChange}
            variant={variant}
          />
          </View>
        ) : null}
        {classOptions.length > 0 ? (
          <View style={isTv ? styles.filterCellTv : undefined}>
            <OttFilterDropdown
            label="Class"
            value={selectedClass}
            options={classDropdownOptions}
            onChange={onClassChange}
            variant={variant}
          />
          </View>
        ) : null}
        {subjectOptions.length > 0 ? (
          <View style={isTv ? styles.filterCellTv : undefined}>
            <OttFilterDropdown
            label="Subject"
            value={selectedSubject}
            options={subjectDropdownOptions}
            onChange={onSubjectChange}
            variant={variant}
          />
          </View>
        ) : null}
      </View>

      <View style={styles.sortSection}>
        <Text style={[styles.sortLabel, isDark && styles.sortLabelDark]}>Sort by</Text>
        <View style={[styles.sortRow, isTv && styles.sortRowTv]}>
          {SORT_OPTIONS.map(({ key, label }) => (
            <Pressable
              key={key}
              style={[
                styles.sortChip,
                isTv && styles.sortChipTv,
                isDark && styles.sortChipDark,
                sortBy === key && (isDark ? styles.sortChipActiveDark : styles.sortChipActive),
              ]}
              onPress={() => onSortChange(key)}
            >
              <Text
                style={[
                  styles.sortChipText,
                  isDark && styles.sortChipTextDark,
                  sortBy === key && (isDark ? styles.sortChipTextActiveDark : styles.sortChipTextActive),
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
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
  cardBg: { borderRadius: radius.xl },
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
  filterGrid: { gap: 10, width: '100%' },
  filterGridTv: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  filterCellTv: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 200,
  },
  sortSection: { gap: 8 },
  sortLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sortLabelDark: { color: '#94a3b8' },
  sortRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sortRowTv: { gap: 10 },
  sortChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sortChipTv: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
  },
  sortChipDark: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderColor: STREAMING_BORDER,
  },
  sortChipActive: {
    backgroundColor: '#ecfdf5',
    borderColor: '#6ee7b7',
  },
  sortChipActiveDark: {
    backgroundColor: 'rgba(212, 175, 55, 0.12)',
    borderColor: 'rgba(212, 175, 55, 0.45)',
  },
  sortChipText: { fontSize: 12, fontWeight: '600', color: Colors.text },
  sortChipTextDark: { color: 'rgba(255,255,255,0.85)' },
  sortChipTextActive: { color: Colors.primary, fontWeight: '800' },
  sortChipTextActiveDark: { color: STREAMING_GOLD, fontWeight: '800' },
});
