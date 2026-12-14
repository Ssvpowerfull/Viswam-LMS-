import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { fetchSpreadsheetTableRows } from '@/src/lib/spreadsheet-preview';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  fileUrl: string;
  title?: string;
  onDownload?: () => void;
  style?: StyleProp<ViewStyle>;
};

export function SpreadsheetPreviewView({ fileUrl, title, onDownload, style }: Props) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const retry = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    setRows(null);

    void fetchSpreadsheetTableRows(fileUrl, title)
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fileUrl, title, reloadKey]);

  if (loading) {
    return (
      <View style={[styles.center, style]}>
        <ActivityIndicator color={colors.navy} />
        <Text style={styles.statusText}>Loading spreadsheet…</Text>
      </View>
    );
  }

  // fetch failures throw, so [] here is a real, blank workbook (HUI-083)
  if (!error && rows && rows.length === 0) {
    return (
      <View style={[styles.center, style]}>
        <Text style={styles.statusText}>This spreadsheet is empty.</Text>
        {onDownload ? (
          <Pressable onPress={onDownload} style={[styles.primaryBtn, styles.secondaryBtn]}>
            <Text style={styles.secondaryBtnText}>Download file</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (error || !rows?.length) {
    return (
      <View style={[styles.center, style]}>
        <Text style={styles.statusText}>Could not load spreadsheet preview.</Text>
        <Pressable onPress={retry} style={styles.primaryBtn}>
          <Text style={styles.primaryBtnText}>Retry preview</Text>
        </Pressable>
        {onDownload ? (
          <Pressable onPress={onDownload} style={[styles.primaryBtn, styles.secondaryBtn]}>
            <Text style={styles.secondaryBtnText}>Download file</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const columnCount = rows.reduce((max, row) => Math.max(max, row.length), 0);

  return (
    <View style={[styles.root, style]}>
      <ScrollView
        style={styles.verticalScroll}
        contentContainerStyle={styles.verticalContent}
        nestedScrollEnabled
        showsVerticalScrollIndicator
      >
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          contentContainerStyle={styles.horizontalContent}
        >
          <View style={styles.table}>
            {rows.map((row, rowIndex) => (
              <View
                key={`row-${rowIndex}`}
                style={[
                  styles.row,
                  rowIndex % 2 === 1 && styles.rowEven,
                  rowIndex === 0 && styles.rowHeader,
                ]}
              >
                {Array.from({ length: columnCount }, (_, colIndex) => (
                  <Text
                    key={`cell-${rowIndex}-${colIndex}`}
                    style={[
                      styles.cell,
                      rowIndex === 0 && styles.cellHeader,
                      colIndex === columnCount - 1 && styles.cellLast,
                    ]}
                    numberOfLines={8}
                  >
                    {row[colIndex] ?? ''}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  verticalScroll: {
    flex: 1,
  },
  verticalContent: {
    flexGrow: 1,
    padding: spacing.sm,
  },
  horizontalContent: {
    flexGrow: 1,
  },
  table: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  row: {
    flexDirection: 'row',
  },
  rowEven: {
    backgroundColor: '#fafafa',
  },
  rowHeader: {
    backgroundColor: '#f1f5f9',
  },
  cell: {
    minWidth: 88,
    maxWidth: 220,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#e2e8f0',
    fontSize: 13,
    color: colors.text,
  },
  cellHeader: {
    fontWeight: '700',
    color: colors.navy,
  },
  cellLast: {
    borderRightWidth: 0,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.surface,
  },
  statusText: {
    color: colors.textMuted,
    textAlign: 'center',
    fontSize: 14,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  primaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.navy,
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  secondaryBtn: {
    marginTop: spacing.sm,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtnText: {
    color: colors.navy,
    fontWeight: '700',
    fontSize: 14,
  },
});
