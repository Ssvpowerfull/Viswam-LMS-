import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SaButton } from '@/src/components/super-admin/form-ui';
import { SaEmptyState, SaPanel } from '@/src/components/super-admin/premium-ui';
import type { AdminLearningPathRow } from '@/src/lib/admin-api';
import { sortByCatalogOrder } from '@/src/lib/catalog-order';
import { colors, spacing } from '@/src/theme';

type Props = {
  topicSubtitle: string;
  items: AdminLearningPathRow[];
  ottImportCandidates: AdminLearningPathRow[];
  contentStudioImportCandidates: AdminLearningPathRow[];
  onReorder: (orderedIds: string[]) => Promise<boolean>;
  onImport: (contentId: string) => Promise<void>;
  onRemove: (contentId: string) => void;
  onPreview: (item: AdminLearningPathRow) => void;
  importing?: boolean;
  savingOrder?: boolean;
};

function channelLabel(row: AdminLearningPathRow): string {
  const ch = String(row.contentChannel || '').toLowerCase();
  if (ch === 'ott') return 'Viswam OTT';
  if (ch === 'curriculum') return 'Content Studio · PDF';
  if (ch === 'learning_path') return 'Content Studio · Video';
  return 'Content Studio';
}

function ImportCatalogPanel({
  title,
  subtitle,
  emptyMessage,
  candidates,
  importing,
  onImport,
}: {
  title: string;
  subtitle: string;
  emptyMessage: string;
  candidates: AdminLearningPathRow[];
  importing: boolean;
  onImport: (contentId: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter((row) => {
      const titleText = String(row.title || '').toLowerCase();
      const classNum = String(row.classNumber || '').toLowerCase();
      return titleText.includes(q) || classNum.includes(q);
    });
  }, [candidates, query]);

  return (
    <SaPanel title={title} subtitle={subtitle}>
      <SaButton
        label={open ? 'Hide list' : `Import (${candidates.length} available)`}
        variant="outline"
        onPress={() => setOpen((v) => !v)}
        disabled={!candidates.length && !open}
      />
      {open ? (
        <>
          <TextInput
            style={styles.search}
            value={query}
            onChangeText={setQuery}
            placeholder="Search by title…"
            placeholderTextColor={colors.textMuted}
          />
          {!filtered.length ? (
            <Text style={styles.hint}>{candidates.length ? 'No matches — try another search.' : emptyMessage}</Text>
          ) : (
            filtered.slice(0, 40).map((row) => (
              <Pressable
                key={row._id}
                style={styles.importRow}
                disabled={importing}
                onPress={() => void onImport(row._id)}
              >
                <View style={styles.importBody}>
                  <Text style={styles.listTitle}>{row.title || 'Untitled'}</Text>
                  <Text style={styles.listSub}>
                    {row.classNumber ? `Class ${row.classNumber} · ` : ''}
                    Tap to add to this folder
                  </Text>
                </View>
                <Ionicons name="add-circle-outline" size={22} color={colors.emerald} />
              </Pressable>
            ))
          )}
          {filtered.length > 40 ? (
            <Text style={styles.hint}>Showing first 40 — refine search to find more.</Text>
          ) : null}
        </>
      ) : null}
    </SaPanel>
  );
}

export function TopicPathContentEditor({
  topicSubtitle,
  items,
  ottImportCandidates,
  contentStudioImportCandidates,
  onReorder,
  onImport,
  onRemove,
  onPreview,
  importing = false,
  savingOrder = false,
}: Props) {
  const [ordered, setOrdered] = useState<AdminLearningPathRow[]>([]);

  useEffect(() => {
    setOrdered(sortByCatalogOrder(items));
  }, [items]);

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
      <ImportCatalogPanel
        title="Import from Viswam OTT"
        subtitle="Uploaded MP4 / streaming videos from OTT Studio"
        emptyMessage="No OTT videos to import — upload in the OTT tab first, or all are already in this folder."
        candidates={ottImportCandidates}
        importing={importing}
        onImport={onImport}
      />

      <ImportCatalogPanel
        title="Import from Content Studio"
        subtitle="YouTube videos and uploaded PDFs from Content Studio"
        emptyMessage="No Content Studio items to import — add YouTube links or PDFs in Content Studio first, or all are already in this folder. PDF import requires the latest backend — restart the backend server if imports are empty."
        candidates={contentStudioImportCandidates}
        importing={importing}
        onImport={onImport}
      />

      <SaPanel
        title={`Topic order (${ordered.length})`}
        subtitle={`${topicSubtitle} · use ↑ ↓ to set which video plays 1st, 2nd…`}
      >
        {savingOrder ? <Text style={styles.hint}>Saving order…</Text> : null}
        {!ordered.length ? (
          <SaEmptyState
            title="No content in this topic"
            description="Import from Viswam OTT or Content Studio using the panels above."
          />
        ) : (
          ordered.map((item, index) => (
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
                  <SaButton label="Preview" variant="outline" onPress={() => onPreview(item)} />
                  <SaButton label="Remove" variant="danger" onPress={() => onRemove(item._id)} />
                </View>
              </View>
            ))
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
