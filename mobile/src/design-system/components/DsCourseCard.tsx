import { Image, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsPressable } from './DsPressable';
import { DsText } from './DsText';
import { DsBadge } from './DsBadge';

type Props = {
  title: string;
  subtitle?: string;
  progress?: number;
  imageUri?: string;
  badge?: string;
  onPress: () => void;
};

export function DsCourseCard({ title, subtitle, progress, imageUri, badge, onPress }: Props) {
  const { theme } = useTheme();
  const styles = useThemedStyles((t) => ({
    card: {
      borderRadius: t.radius.card,
      overflow: 'hidden' as const,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.border,
      ...(t.shadows.md as object),
    },
    thumb: { height: 140, backgroundColor: t.colors.primaryMuted },
    body: { padding: t.layout.cardPadding },
    progressTrack: {
      height: 6,
      borderRadius: 999,
      backgroundColor: t.colors.backgroundSecondary,
      marginTop: 12,
      overflow: 'hidden' as const,
    },
    progressFill: { height: '100%' as const, backgroundColor: t.colors.success, borderRadius: 999 },
    meta: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, marginTop: 8 },
  }));

  const pct = Math.min(100, Math.max(0, progress ?? 0));

  return (
    <DsPressable accessibilityLabel={`Open course ${title}`} onPress={onPress} style={styles.card}>
      <View style={styles.thumb}>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="book" size={40} color={theme.colors.primary} />
          </View>
        )}
      </View>
      <View style={styles.body}>
        {badge ? <DsBadge tone="primary">{badge}</DsBadge> : null}
        <DsText variant="h3" style={{ marginTop: badge ? 10 : 0 }} numberOfLines={2}>
          {title}
        </DsText>
        {subtitle ? (
          <DsText variant="caption" color="muted" style={{ marginTop: 4 }} numberOfLines={2}>
            {subtitle}
          </DsText>
        ) : null}
        {progress != null ? (
          <>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${pct}%` }]} />
            </View>
            <View style={styles.meta}>
              <DsText variant="caption" color="success">
                {pct}% complete
              </DsText>
            </View>
          </>
        ) : null}
      </View>
    </DsPressable>
  );
}
