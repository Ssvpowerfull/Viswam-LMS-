import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, spacing } from '@/src/theme';
import type { OttVideo } from '@/src/lib/ott';
import { VideoCard } from './VideoCard';

type Props = {
  title: string;
  videos: OttVideo[];
  onVideoPress: (video: OttVideo) => void;
};

export function ContentRow({ title, videos, onVideoPress }: Props) {
  if (!videos.length) return null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {videos.map((v) => (
          <VideoCard key={v.id} video={v} onPress={() => onVideoPress(v)} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  title: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  scroll: { paddingHorizontal: spacing.md },
});
