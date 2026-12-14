import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { DsText, useTheme } from '@/src/design-system';
import { fetchAdminClasses, type AdminClassRow } from '@/src/lib/admin-api';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

export function AdminClassesScreen() {
  const { theme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<AdminClassRow[]>([]);

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setClasses(await fetchAdminClasses());
    } catch (err) {
      setLoadError(loadErrorMessage(err, 'classes'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <LoadingView label="Loading classes…" />;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <DsText variant="h1">Classes</DsText>
        <DsText variant="body" color="muted">
          {loadError ? 'Classes could not be loaded' : `${classes.length} class${classes.length === 1 ? '' : 'es'} in your school`}
        </DsText>
      </View>
      <FlatList
        data={classes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          loadError ? (
            <LoadErrorView message={loadError} onRetry={() => void load()} />
          ) : (
            <DsText variant="body" color="muted" style={styles.empty}>
              No classes yet. Add classes from the web admin if needed.
            </DsText>
          )
        }
        renderItem={({ item }) => (
          <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
            <View style={styles.cardIcon}>
              <Ionicons name="layers-outline" size={22} color={Colors.primary} />
            </View>
            <View style={styles.cardBody}>
              <DsText variant="label">{item.className || item.name || `Class ${item.classNumber}`}</DsText>
              {item.section ? (
                <DsText variant="caption" color="muted">
                  Section {item.section}
                </DsText>
              ) : null}
              <DsText variant="caption" color="muted" numberOfLines={1}>
                Product: {item.productCode || '-'} ·{' '}
                {item.subject || 'No subjects'}
              </DsText>
              <DsText variant="caption" color="muted">
                {item.studentCount ?? 0} students · {item.teacher || 'No teacher'}
              </DsText>
            </View>
          </View>
        )}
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
  card: {
    flexDirection: 'row',
    gap: 14,
    padding: spacing['4'],
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { flex: 1, gap: 4 },
  empty: { textAlign: 'center', marginTop: 32 },
});
