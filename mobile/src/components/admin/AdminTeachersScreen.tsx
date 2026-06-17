import { useCallback, useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { DsText, useTheme } from '@/src/design-system';
import { fetchAdminTeachers, fetchAdminProductWorkspace, teacherProductsLabel, type AdminTeacherRow } from '@/src/lib/admin-api';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

export function AdminTeachersScreen() {
  const { theme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [teachers, setTeachers] = useState<AdminTeacherRow[]>([]);
  const [productCatalog, setProductCatalog] = useState<{ code?: string; name?: string }[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    const [rows, workspace] = await Promise.all([
      fetchAdminTeachers(),
      fetchAdminProductWorkspace(),
    ]);
    setTeachers(rows);
    setProductCatalog(workspace?.products || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <LoadingView label="Loading teachers…" />;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <DsText variant="h1">Teachers</DsText>
        <DsText variant="body" color="muted">
          {teachers.length} assigned to your school
        </DsText>
      </View>
      <FlatList
        data={teachers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <DsText variant="body" color="muted" style={styles.empty}>
            No teachers yet. Add teachers from the web dashboard or ask super admin.
          </DsText>
        }
        renderItem={({ item }) => {
          const productsLine = teacherProductsLabel(item, productCatalog);
          return (
          <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <View style={styles.cardIcon}>
              <Ionicons name="person-outline" size={22} color={Colors.primary} />
            </View>
            <View style={styles.cardBody}>
              <DsText variant="label">{item.fullName || 'Teacher'}</DsText>
              <DsText variant="caption" color="muted" numberOfLines={1}>
                {item.email || '—'}
              </DsText>
              {productsLine ? (
                <DsText variant="caption" color="muted" numberOfLines={2}>
                  {productsLine}
                </DsText>
              ) : null}
            </View>
          </View>
        );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing['4'],
    paddingBottom: spacing['4'],
    gap: 4,
  },
  list: { paddingHorizontal: layout.screenPadding, paddingBottom: 48 },
  empty: { textAlign: 'center', marginTop: spacing['6'] },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing['4'],
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { flex: 1, gap: 2 },
});
