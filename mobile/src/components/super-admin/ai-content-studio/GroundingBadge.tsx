import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DsText } from '@/src/design-system';
import { Colors } from '@/constants/Colors';

export function GroundingBadge({
  bookTextUsed,
  ragChunkCount,
  showChunkCount = true,
}: {
  bookTextUsed?: boolean;
  ragChunkCount?: number;
  showChunkCount?: boolean;
}) {
  const grounded = bookTextUsed === true;
  return (
    <View style={styles.row}>
      <View style={[styles.badge, grounded ? styles.badgeOk : styles.badgeWarn]}>
        <Ionicons
          name={grounded ? 'checkmark-circle' : 'warning-outline'}
          size={14}
          color={grounded ? Colors.success : '#b45309'}
        />
        <DsText variant="caption" style={{ fontWeight: '700', color: grounded ? Colors.success : '#b45309' }}>
          {grounded ? 'Book-grounded' : 'Not grounded'}
        </DsText>
      </View>
      {showChunkCount && ragChunkCount != null ? (
        <DsText variant="caption" color="muted">
          {ragChunkCount} chunk{ragChunkCount === 1 ? '' : 's'} used
        </DsText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
  },
  badgeOk: { backgroundColor: Colors.successBg, borderColor: '#a7f3d0' },
  badgeWarn: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
});
