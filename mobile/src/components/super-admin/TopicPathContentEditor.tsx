import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SaButton } from '@/src/components/super-admin/form-ui';
import { SaEmptyState, SaPanel } from '@/src/components/super-admin/premium-ui';
import type { AdminLearningPathRow } from '@/src/lib/admin-api';
import { sortByCatalogOrder } from '@/src/lib/catalog-order';
import { normalizeLearningPathItem, type LearningPathItem } from '@/src/lib/learning-path-content';
import { colors, spacing } from '@/src/theme';

type Props = {
  topicSubtitle: string;
  items: AdminLearningPathRow[];
  importCandidates: AdminLearningPathRow[];
  onReorder: (orderedIds: string[]) => Promise<boolean>;
  onImport: (contentId: string) => Promise<void>;
  onRemove: (contentId: string) => void;
  onPreview: (item: LearningPathItem) => void;
  importing?: boolean;
  savingOrder?: boolean;
};

function channelLabel(row: AdminLearningPathRow): string {
  return String(row.contentChannel || '').toLowerCase() === 'ott' ? 'OTT' : 'YouTube';
}

export function TopicPathContentEditor({
  topicSubtitle,
  items,
  importCandidates,
  onReorder,
  onImport,
  onRemove,
  onPreview,
  importing = false,
  savingOrder = false,
}: Props) {
  const [ordered, setOrdered] = useState<AdminLearningPathRow[]>([]);
  const [showImport, setShowImport] = useState(false);
  const [importQuery, setImportQuery] = useState('');

  useEffect(() => {
    setOrdered(sortByCatalogOrder(items));
  }, [items]);

  const filteredImport = useMemo(() => {
    const q = importQuery.trim().toLowerCase();
    if (!q) return importCandidates;
    return importCandidates.filter((row) => {
      const title = String(row.title || '').toLowerCase();
      const ch = channelLabel(row).toLowerCase();
      return title.includes(q) || ch.includes(q);
    });
  }, [importCandidates, importQuery]);

  const moveItem = useCallback(
    async (index: number, direction: -1 | 1) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= ordered.length) return;
      const next = [...ordered];
      const tmp = next[index];
      next[index] = next[nextIndex];
      next[nextIndex] = tmp;
      setOrdered(next);
      const ok = await onReorder(next.map((r) => r._id));
      if (!ok) {
        setOrdered(sortByCatalogOrder(items));
      }
    },
    [items, onReorder, ordered],
  );

  return (
    <View style={styles.root}>
      <SaPanel
        title="Import from catalog"
        subtitle="Content studio & OTT studio uploads — tap to assign to this topic"
      >
        <SaButton
          label={showImport ? 'Hide catalog' : `Import (${importCandidates.length} available)`}
          variant="outline"
          onPress={() => setShowImport((v) => !v)}
        />
        {showImport ? (
          <>
            <TextInput
              style={styles.search}
              value={importQuery}
              onChangeText={setImportQuery}
              placeholder="Search catalog…"
              placeholderTextColor={colors.textMuted}
            />
            {!filteredImport.length ? (
              <Text style={styles.hint}>
                {importCandidates.length
                  ? 'No matches — try another search.'
                  : 'All catalog items for this product are already in this topic.'}
              </Text>
            ) : (
              filteredImport.slice(0, 40).map((row) => (
                <Pressable
                  key={row._id}
                  style={styles.importRow}
                  disabled={importing}
                  onPress={() => void onImport(row._id)}
                >
                  <View style={styles.importBody}>
                    <Text style={styles.listTitle}>{row.title || 'Untitled'}</Text>
                    <Text style={styles.listSub}>
                      {channelLabel(row)} · tap to add to topic
                    </Text>
                  </View>
                  <Ionicons name="add-circle-outline" size={22} color={colors.emerald} />
                </Pressable>
              ))
            )}
            {filteredImport.length > 40 ? (
              <Text style={styles.hint}>Showing first 40 — refine search to find more.</Text>
            ) : null}
          </>
        ) : null}
      </SaPanel>

      <SaPanel
        title={`Topic order (${ordered.length})`}
        subtitle={`${topicSubtitle} · use ↑ ↓ to set which video plays 1st, 2nd…`}
      >
        {savingOrder ? <Text style={styles.hint}>Saving order…</Text> : null}
        {!ordered.length ? (
          <SaEmptyState
            title="No content in this topic"
            description="Import videos from Content studio or OTT studio using the button above."
          />
        ) : (
          ordered.map((item, index) => {
            const learningItem = normalizeLearningPathItem({
              _id: item._id,
              title: item.title,
              type: item.type,
              fileUrl: item.fileUrl,
              contentChannel: item.contentChannel,
            });
            return (
              <View key={item._id} style={styles.listRow}>
                <View style={styles.orderCol}>
                  <Text style={styles.orderBadge}>#{index + 1}</Text>
                  <Pressable
                    style={[styles.orderBtn, index === 0 && styles.orderBtnDisabled]}
                    disabled={index === 0 || savingOrder}
                    onPress={() => void moveItem(index, -1)}
                    hitSlop={6}
                  >
                    <Ionicons name="chevron-up" size={18} color={index === 0 ? colors.textMuted : colors.navy} />
                  </Pressable>
                  <Pressable
                    style={[
                      styles.orderBtn,
                      index === ordered.length - 1 && styles.orderBtnDisabled,
                    ]}
                    disabled={index === ordered.length - 1 || savingOrder}
                    onPress={() => void moveItem(index, 1)}
                    hitSlop={6}
                  >
                    <Ionicons
                      name="chevron-down"
                      size={18}
                      color={index === ordered.length - 1 ? colors.textMuted : colors.navy}
                    />
                  </Pressable>
                </View>
                <View style={styles.listBody}>
                  <Text style={styles.listTitle}>{item.title || 'Untitled'}</Text>
                  <Text style={styles.listSub} numberOfLines={2}>
                    {channelLabel(item)}
                    {item.classNumber ? ` · Class ${item.classNumber}` : ''}
                  </Text>
                </View>
                <View style={styles.rowBtns}>
                  <SaButton label="Preview" variant="outline" onPress={() => onPreview(learningItem)} />
                  <SaButton label="Remove" variant="danger" onPress={() => onRemove(item._id)} />
                </View>
              </View>
            );
          })
        )}
      </SaPanel>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  search: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.surface,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  hint: { fontSize: 13, color: colors.textMuted, marginBottom: spacing.sm },
  importRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  importBody: { flex: 1, gap: 2 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  orderCol: { alignItems: 'center', width: 36, gap: 2 },
  orderBadge: { fontSize: 12, fontWeight: '800', color: colors.navy },
  orderBtn: {
    width: 28,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: 'rgba(11,31,58,0.06)',
  },
  orderBtnDisabled: { opacity: 0.35 },
  listBody: { flex: 1, gap: 2 },
  listTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  listSub: { fontSize: 12, color: colors.textMuted },
  rowBtns: { flexDirection: 'column', gap: 6, alignItems: 'stretch' },
});
