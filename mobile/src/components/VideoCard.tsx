import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { colors, radius } from '@/src/theme';
import type { OttVideo } from '@/src/lib/ott';

type Props = {
  video: OttVideo;
  onPress: () => void;
  width?: number;
};

export const VideoCard = memo(function VideoCard({ video, onPress, width = 140 }: Props) {
  return (
    <Pressable onPress={onPress} style={[styles.card, { width }]}>
      <View style={[styles.thumb, { width, height: width * 0.56 }]}>
        {video.thumbnailUrl ? (
          <Image
            source={{ uri: video.thumbnailUrl }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : (
          <View style={styles.placeholder}>
            <Text style={styles.play}>▶</Text>
          </View>
        )}
        {video.classLabel ? (
          <View style={styles.chip}>
            <Text style={styles.chipText}>{video.classLabel}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {video.title}
      </Text>
      {video.subjectName ? (
        <Text style={styles.meta} numberOfLines={1}>
          {video.subjectName}
        </Text>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { marginRight: 12 },
  thumb: {
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceLight,
  },
  image: { width: '100%', height: '100%' },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.navyLight,
  },
  play: { color: colors.emerald, fontSize: 28 },
  chip: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  chipText: { color: colors.white, fontSize: 9, fontWeight: '600' },
  title: { marginTop: 8, color: colors.text, fontSize: 13, fontWeight: '600' },
  meta: { marginTop: 2, color: colors.textMuted, fontSize: 11 },
});
