import { useCallback, useRef } from 'react';
import {
  FlatList,
  Platform,
  StyleSheet,
  Text,
  View,
  type ListRenderItem,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { TvFocusablePressable } from './TvFocusablePressable';
import { TV, tvScale } from '@/src/theme/tv';
import { colors, radius } from '@/src/theme';

export type TvRowItem = {
  id: string;
  title: string;
  subtitle?: string;
  thumbnailUrl?: string;
  onPress: () => void;
};

type Props = {
  title: string;
  subtitle?: string;
  items: TvRowItem[];
  cardWidth?: number;
  cardHeight?: number;
  style?: ViewStyle;
  /** First item in the first row gets initial TV focus. */
  hasTVPreferredFocus?: boolean;
};

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function TvMediaCard({
  item,
  width,
  height,
  preferredFocus,
}: {
  item: TvRowItem;
  width: number;
  height: number;
  preferredFocus?: boolean;
}) {
  return (
    <TvFocusablePressable
      focusable
      hasTVPreferredFocus={preferredFocus}
      onPress={item.onPress}
      style={(state) => [
        styles.card,
        { width, minHeight: height + 52 },
        'focused' in state && (state as { focused?: boolean }).focused && styles.cardFocused,
      ]}
      accessibilityRole="button"
      accessibilityLabel={item.title}
    >
      <View style={[styles.thumb, { width, height }]}>
        {item.thumbnailUrl ? (
          <Image
            source={{ uri: item.thumbnailUrl }}
            style={styles.thumbImage}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={item.id}
          />
        ) : (
          <LinearGradient colors={['#1A3557', '#254A73']} style={styles.thumbPlaceholder}>
            <Ionicons name="play-circle" size={tvScale(36)} color="rgba(255,255,255,0.85)" />
          </LinearGradient>
        )}
      </View>
      <Text style={styles.cardTitle} numberOfLines={2}>
        {item.title}
      </Text>
      {item.subtitle ? (
        <Text style={styles.cardSubtitle} numberOfLines={1}>
          {item.subtitle}
        </Text>
      ) : null}
    </TvFocusablePressable>
  );
}

/** Horizontal Netflix-style row for Android TV home screens. */
export function TvHorizontalRow({
  title,
  subtitle,
  items,
  cardWidth = TV.cardWidth,
  cardHeight = TV.cardHeight,
  style,
  hasTVPreferredFocus = false,
}: Props) {
  const listRef = useRef<FlatList<TvRowItem>>(null);

  const renderItem: ListRenderItem<TvRowItem> = useCallback(
    ({ item, index }) => (
      <TvMediaCard
        item={item}
        width={cardWidth}
        height={cardHeight}
        preferredFocus={hasTVPreferredFocus && index === 0}
      />
    ),
    [cardWidth, cardHeight, hasTVPreferredFocus],
  );

  if (!items.length) return null;

  return (
    <View style={[styles.wrap, style]}>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      <FlatList
        ref={listRef}
        horizontal
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        initialNumToRender={Platform.isTV ? 4 : 6}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        getItemLayout={(_, index) => ({
          length: cardWidth + TV.spacing,
          offset: (cardWidth + TV.spacing) * index,
          index,
        })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: TV.rowGap,
  },
  title: {
    fontSize: tvScale(20),
    fontWeight: '800',
    color: '#fff',
    paddingHorizontal: TV.spacing,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: tvScale(14),
    color: 'rgba(255,255,255,0.65)',
    paddingHorizontal: TV.spacing,
    marginBottom: 12,
  },
  listContent: {
    paddingHorizontal: TV.spacing,
    gap: TV.spacing,
  },
  card: {
    marginRight: TV.spacing,
    borderRadius: radius.lg,
    borderWidth: 3,
    borderColor: 'transparent',
    padding: 4,
  },
  cardFocused: {
    backgroundColor: 'rgba(52, 211, 153, 0.08)',
  },
  thumb: {
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceLight,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    marginTop: 10,
    fontSize: tvScale(15),
    fontWeight: '700',
    color: '#fff',
    lineHeight: tvScale(20),
  },
  cardSubtitle: {
    marginTop: 2,
    fontSize: tvScale(12),
    color: 'rgba(255,255,255,0.6)',
  },
});

export { formatDuration };
