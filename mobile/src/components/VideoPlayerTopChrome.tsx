import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import {
  Dimensions,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

type Props = {
  title: string;
  onClose: () => void;
  /** Dark bar over video (default) or light bar for light backgrounds. */
  variant?: 'dark' | 'light';
  closeLabel?: string;
  /**
   * Minimal player chrome: floating back + title row (leaves Cast control clear on the right).
   */
  compact?: boolean;
  /** When false, chrome is fully hidden (sync with native scrubber auto-hide). */
  visible?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Top inset for player chrome.
 * When the window is still portrait (fake-landscape rotate stage), the notch sits on a
 * physical side — prefer left/right insets so we don't double-pad the video top.
 */
function chromeTopPad(insets: { top: number; left: number; right: number }) {
  const { width, height } = Dimensions.get('window');
  const fakeLandscape = height > width;
  if (fakeLandscape) {
    return Math.max(insets.left, insets.right, 12) + 4;
  }
  return (
    Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0, 10) + 6
  );
}

/** Floating top bar - always below notch/status bar, above video WebViews. */
export function VideoPlayerTopChrome({
  title,
  onClose,
  variant = 'dark',
  closeLabel = 'Back',
  compact = false,
  visible = true,
  style,
}: Props) {
  const insets = useSafeAreaInsets();
  const light = variant === 'light';
  const topPad = chromeTopPad(insets);
  const sidePad = Math.max(insets.left, insets.right, 10);

  if (!visible) return null;

  if (compact) {
    return (
      <View
        style={[
          styles.compactWrap,
          {
            top: topPad,
            paddingLeft: sidePad + 8,
            paddingRight: sidePad + 8 + 52,
          },
          style,
        ]}
        pointerEvents="box-none"
      >
        <View style={[styles.compactRow, light && styles.compactRowLight]} pointerEvents="box-none">
          <Pressable
            onPress={onClose}
            hitSlop={14}
            style={[styles.compactBack, light && styles.compactBackLight]}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={28} color={light ? '#0B1F3A' : '#fff'} />
          </Pressable>
          <Text
            style={[styles.compactTitle, light && styles.compactTitleLight]}
            numberOfLines={1}
            accessibilityRole="header"
          >
            {title?.trim() || 'Video'}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingTop: Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0, 10),
          paddingLeft: Math.max(insets.left, 8),
          paddingRight: Math.max(insets.right, 8),
        },
        style,
      ]}
      pointerEvents="box-none"
    >
      <View style={[styles.bar, light && styles.barLight]}>
        <Pressable
          onPress={onClose}
          hitSlop={14}
          style={[styles.closeBtn, light && styles.closeBtnLight]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={light ? '#0B1F3A' : '#fff'} />
          <Text style={[styles.closeText, light && styles.closeTextLight]}>{closeLabel}</Text>
        </Pressable>
        <Text style={[styles.title, light && styles.titleLight]} numberOfLines={2}>
          {title?.trim() || 'Video'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  compactWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 300,
    elevation: 300,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  compactRowLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
  },
  compactBack: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  compactBackLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderColor: 'rgba(15, 23, 42, 0.12)',
  },
  compactTitle: {
    flex: 1,
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
    lineHeight: 20,
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  compactTitleLight: {
    color: '#0B1F3A',
    textShadowColor: 'transparent',
  },
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 300,
    elevation: 300,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
  },
  barLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(15, 23, 42, 0.08)',
  },
  closeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    minWidth: 92,
  },
  closeBtnLight: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.12)',
  },
  closeText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 15,
  },
  closeTextLight: {
    color: '#0B1F3A',
  },
  title: {
    flex: 1,
    color: '#fff',
    fontWeight: '600',
    fontSize: 15,
    lineHeight: 20,
  },
  titleLight: {
    color: '#0f172a',
  },
});
