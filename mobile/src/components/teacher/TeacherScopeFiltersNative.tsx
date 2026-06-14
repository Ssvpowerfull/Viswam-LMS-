import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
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

function FilterChip({
  label,
  active,
  onPress,
  icon,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  if (active) {
    return (
      <Pressable onPress={onPress} style={styles.chipWrap}>
        <LinearGradient
          colors={['#059669', '#0d9488']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.chipActive}
        >
          {icon ? <Ionicons name={icon} size={13} color="#fff" /> : null}
          <Text style={styles.chipTextActive} numberOfLines={1}>
            {label}
          </Text>
        </LinearGradient>
      </Pressable>
    );
  }

  return (
    <Pressable style={styles.chip} onPress={onPress}>
      {icon ? <Ionicons name={icon} size={13} color={colors.emerald} /> : null}
      <Text style={styles.chipText} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function FilterRow({
  icon,
  title,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <View style={styles.rowIcon}>
          <Ionicons name={icon} size={14} color={colors.emerald} />
        </View>
        <Text style={styles.rowTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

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

  return (
    <View style={styles.card}>
      <LinearGradient
        colors={['#ffffff', '#f8fafc', '#ecfdf5']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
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

      <FilterRow icon="book-outline" title="Product">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <FilterChip label="All" active={selectedProduct === 'all'} onPress={() => onProductChange('all')} />
          {products.map((p) => (
            <FilterChip
              key={p.productCode}
              label={p.productName}
              active={
                normalizeTeacherProductCode(p.productCode) ===
                normalizeTeacherProductCode(selectedProduct)
              }
              onPress={() => onProductChange(p.productCode)}
            />
          ))}
        </ScrollView>
      </FilterRow>

      <FilterRow icon="layers-outline" title="Assigned class">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <FilterChip label="All classes" active={selectedClass === 'all'} onPress={() => onClassChange('all')} />
          {classOptions.map((c) => (
            <FilterChip
              key={c}
              label={`Class ${c}`}
              active={selectedClass === c}
              onPress={() => onClassChange(c)}
            />
          ))}
        </ScrollView>
      </FilterRow>

      <FilterRow icon="library-outline" title="Assigned subject">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <FilterChip
            label="All subjects"
            active={selectedSubject === 'all'}
            onPress={() => onSubjectChange('all')}
          />
          {subjectOptions.map((name) => (
            <FilterChip
              key={name}
              label={name}
              active={selectedSubject === name}
              onPress={() => onSubjectChange(name)}
            />
          ))}
        </ScrollView>
      </FilterRow>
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
    overflow: 'hidden',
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
  row: { gap: 8 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: 'rgba(209, 250, 229, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  chipRow: { flexDirection: 'row', gap: 8, paddingRight: spacing.md },
  chipWrap: { borderRadius: radius.pill, overflow: 'hidden' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(203, 213, 225, 0.9)',
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  chipActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.navy, maxWidth: 160 },
  chipTextActive: { fontSize: 13, fontWeight: '700', color: '#fff', maxWidth: 160 },
});
