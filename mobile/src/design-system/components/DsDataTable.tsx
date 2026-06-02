import { ScrollView, View } from 'react-native';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsText } from './DsText';

export type DsTableColumn<T> = {
  key: string;
  header: string;
  width?: number;
  render: (row: T) => React.ReactNode;
};

type Props<T> = {
  columns: DsTableColumn<T>[];
  data: T[];
  keyExtractor: (row: T) => string;
  emptyMessage?: string;
};

export function DsDataTable<T>({ columns, data, keyExtractor, emptyMessage }: Props<T>) {
  const styles = useThemedStyles((t) => ({
    wrap: {
      borderRadius: t.radius.card,
      borderWidth: 1,
      borderColor: t.colors.border,
      overflow: 'hidden' as const,
      backgroundColor: t.colors.surface,
    },
    headRow: {
      flexDirection: 'row' as const,
      backgroundColor: t.colors.backgroundSecondary,
      borderBottomWidth: 1,
      borderBottomColor: t.colors.border,
    },
    row: {
      flexDirection: 'row' as const,
      borderBottomWidth: 1,
      borderBottomColor: t.colors.border,
      minHeight: 52,
      alignItems: 'center' as const,
    },
    cell: { paddingHorizontal: 14, paddingVertical: 12, justifyContent: 'center' as const },
    empty: { padding: 32, alignItems: 'center' as const },
  }));

  if (!data.length) {
    return (
      <View style={styles.wrap}>
        <View style={styles.empty}>
          <DsText variant="body" color="muted">
            {emptyMessage || 'No data'}
          </DsText>
        </View>
      </View>
    );
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.wrap}>
        <View style={styles.headRow}>
          {columns.map((col) => (
            <View key={col.key} style={[styles.cell, col.width ? { width: col.width } : { minWidth: 120 }]}>
              <DsText variant="label" color="muted">
                {col.header}
              </DsText>
            </View>
          ))}
        </View>
        {data.map((row) => (
          <View key={keyExtractor(row)} style={styles.row}>
            {columns.map((col) => (
              <View key={col.key} style={[styles.cell, col.width ? { width: col.width } : { minWidth: 120 }]}>
                {col.render(row)}
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
