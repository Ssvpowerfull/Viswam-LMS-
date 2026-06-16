import { StyleSheet, Text, View } from 'react-native';
import { Colors } from '@/constants/Colors';
import { formatBytes } from '@/src/lib/ott-offline';

type ActiveDownload = {
  id: string;
  title: string;
  percent: number;
  bytesWritten?: number;
  bytesExpected?: number;
};

type Props = {
  items: ActiveDownload[];
};

/** Summary of in-progress OTT downloads (supports multiple simultaneous saves). */
export function OttActiveDownloadsBanner({ items }: Props) {
  if (!items.length) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>
        Downloading {items.length} video{items.length === 1 ? '' : 's'}…
      </Text>
      {items.map((item) => (
        <View key={item.id} style={styles.row}>
          <View style={styles.rowTop}>
            <Text style={styles.title} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.percent}>{item.percent}%</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, item.percent))}%` }]} />
          </View>
          {item.bytesExpected && item.bytesExpected > 0 ? (
            <Text style={styles.bytes}>
              {formatBytes(item.bytesWritten || 0)} / {formatBytes(item.bytesExpected)}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 0,
    marginBottom: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    gap: 10,
  },
  heading: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.primary,
  },
  row: { gap: 4 },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#134e4a',
  },
  percent: {
    fontSize: 12,
    fontWeight: '800',
    color: '#047857',
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#d1fae5',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: 3,
  },
  bytes: {
    fontSize: 10,
    color: '#0f766e',
  },
});
