import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ListRenderItem,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { PortalNavButton } from '@/src/components/portal/PortalNavButton';
import { PathsVideoRow } from '@/src/components/learning-paths/PathsVideoRow';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';
import type { OttCatalogItem } from '@/src/lib/ott-api';
import { resolveMediaUrl } from '@/src/lib/media-url';
import type { DashboardProgramTile } from '@/src/lib/product-catalog';
import type { AppAppearanceColors } from '@/src/theme/app-appearance';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const BANNER_HEIGHT = 200;
const POSTER_WIDTH = 118;
const POSTER_HEIGHT = 176;
const VIDEO_CARD_WIDTH = 168;
const AUTO_SCROLL_MS = 5500;

const ShellColorsCtx = createContext<AppAppearanceColors | null>(null);

function useShellColors(): AppAppearanceColors {
  const colors = useContext(ShellColorsCtx);
  if (!colors) throw new Error('useShellColors requires ShellColorsCtx');
  return colors;
}

export type WelcomeBannerSlide = {
  id: string;
  eyebrow?: string;
  title: string;
  subtitle: string;
  gradient: [string, string, ...string[]];
  icon: keyof typeof Ionicons.glyphMap;
  ctaLabel?: string;
  onCta?: () => void;
};

type LogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

const logoMaxWidth: Record<LogoSize, number> = {
  xs: 96,
  sm: 168,
  md: 228,
  lg: 280,
  xl: 320,
  '2xl': 400,
};

type Props = {
  welcomeName: string;
  roleCaption: string;
  logoSize?: LogoSize;
  slides: WelcomeBannerSlide[];
  myPrograms: DashboardProgramTile[];
  allPrograms: DashboardProgramTile[];
  recentVideos?: OttCatalogItem[];
  recentVideosLoading?: boolean;
  /** @deprecated download-only mode — kept for cache compatibility */
  continueVideos?: OttCatalogItem[];
  continueVideosLoading?: boolean;
  progressById?: Record<string, number>;
  onLogout: () => void;
  onOpenAbacus?: () => void;
  onOpenPaths?: () => void;
  onOpenVideo?: (contentId: string, productCode?: string) => void;
  onOpenProduct?: (productCode: string) => void;
  statsLine?: string;
  afterStats?: React.ReactNode;
  children?: React.ReactNode;
  /** @deprecated use onOpenPaths */
  onOpenOtt?: () => void;
};

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function RecentVideosRow({
  videos,
  loading,
  onOpenBrowse,
  onOpenVideo,
}: {
  videos: OttCatalogItem[];
  loading?: boolean;
  onOpenBrowse: () => void;
  onOpenVideo?: (contentId: string, productCode?: string) => void;
}) {
  const c = useShellColors();
  if (loading) {
    return (
      <View style={styles.rowSection}>
        <View style={styles.rowHeader}>
          <Text style={[styles.rowTitle, { color: c.text }]}>Recently uploaded</Text>
        </View>
        <ActivityIndicator color={c.accent} style={{ marginLeft: 16, marginBottom: 8 }} />
      </View>
    );
  }

  if (!videos.length) return null;

  return (
    <View style={styles.rowSection}>
      <Pressable style={styles.rowHeader} onPress={onOpenBrowse}>
        <View style={styles.rowHeaderText}>
          <Text style={[styles.rowTitle, { color: c.text }]}>Recently uploaded</Text>
          <Text style={[styles.rowSubtitle, { color: c.textMuted }]}>
            Latest lessons from your school library
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowScroll}>
        {videos.map((video) => {
          const thumb = video.thumbnailUrl ? resolveMediaUrl(video.thumbnailUrl) : null;
          return (
            <Pressable
              key={video._id}
              style={styles.videoCard}
              onPress={() =>
                onOpenVideo ? onOpenVideo(video._id, video.productCode) : onOpenBrowse()
              }
            >
              <View style={[styles.videoThumb, { backgroundColor: c.surface }]}>
                {thumb ? (
                  <Image source={{ uri: thumb }} style={styles.videoImage} />
                ) : (
                  <LinearGradient colors={['#1A3557', '#254A73']} style={styles.videoPlaceholder}>
                    <Ionicons name="play-circle" size={32} color="rgba(255,255,255,0.85)" />
                  </LinearGradient>
                )}
                <View style={styles.videoPlayBadge}>
                  <Ionicons name="play" size={12} color="#fff" />
                </View>
                {video.duration ? (
                  <View style={styles.videoDuration}>
                    <Text style={styles.videoDurationText}>{formatDuration(video.duration)}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.videoTitle, { color: c.text }]} numberOfLines={2}>
                {video.title || 'Untitled lesson'}
              </Text>
              {video.subjectName || video.productCode ? (
                <Text style={[styles.videoMeta, { color: c.textMuted }]} numberOfLines={1}>
                  {[video.subjectName, video.productCode].filter(Boolean).join(' · ')}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function DashboardHeader({
  welcomeName,
  roleCaption,
  logoSize = 'md',
  onLogout,
  onOpenAbacus,
}: {
  welcomeName: string;
  roleCaption: string;
  logoSize?: LogoSize;
  onLogout: () => void;
  onOpenAbacus?: () => void;
}) {
  const c = useShellColors();
  return (
    <View style={[styles.header, { backgroundColor: c.bg, borderBottomColor: c.border }]}>
      <View style={styles.headerTopRow}>
        <ViswamLogo
          size={logoSize}
          variant="light"
          showCompany={false}
          style={[styles.headerLogo, { maxWidth: logoMaxWidth[logoSize] }]}
        />
        {onOpenAbacus ? (
          <View style={styles.headerCenter} pointerEvents="box-none">
            <PortalNavButton portal="abacus" onPress={onOpenAbacus} />
          </View>
        ) : null}
        <View style={styles.headerActions}>
          <Pressable
            style={[styles.logoutBtn, { backgroundColor: c.logoutBtnBg, borderColor: c.logoutBtnBorder }]}
            onPress={onLogout}
            accessibilityLabel="Sign out"
            hitSlop={8}
          >
            <Ionicons name="log-out-outline" size={20} color={c.text} />
          </Pressable>
        </View>
      </View>
      <Text style={[styles.headerWelcome, { color: c.text }]} numberOfLines={2}>
        Welcome back, {welcomeName}
      </Text>
      <Text style={[styles.headerCaption, { color: c.textMuted }]} numberOfLines={2}>
        {roleCaption}
      </Text>
    </View>
  );
}

/** Shared Viswam LMS home top bar — logo, choose-your-space, logout, welcome line. */
export function LmsHomeHeader({
  welcomeName,
  roleCaption,
  logoSize,
  onLogout,
  onOpenAbacus,
}: {
  welcomeName: string;
  roleCaption: string;
  logoSize?: LogoSize;
  onLogout: () => void;
  onOpenAbacus?: () => void;
}) {
  const { colors } = useAppAppearance();
  return (
    <ShellColorsCtx.Provider value={colors}>
      <DashboardHeader
        welcomeName={welcomeName}
        roleCaption={roleCaption}
        logoSize={logoSize}
        onLogout={onLogout}
        onOpenAbacus={onOpenAbacus}
      />
    </ShellColorsCtx.Provider>
  );
}

function WelcomeBannerCarousel({ slides }: { slides: WelcomeBannerSlide[] }) {
  const listRef = useRef<FlatList<WelcomeBannerSlide>>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const restartAutoScroll = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (slides.length <= 1) return;
    timerRef.current = setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % slides.length;
        listRef.current?.scrollToIndex({ index: next, animated: true });
        return next;
      });
    }, AUTO_SCROLL_MS);
  }, [slides.length]);

  useEffect(() => {
    restartAutoScroll();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [restartAutoScroll]);

  const onMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / SCREEN_WIDTH);
    setActiveIndex(index);
    restartAutoScroll();
  };

  const renderSlide: ListRenderItem<WelcomeBannerSlide> = ({ item }) => (
    <Pressable style={styles.bannerSlide} onPress={item.onCta} disabled={!item.onCta}>
      <LinearGradient
        colors={item.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={['rgba(0,0,0,0.15)', 'rgba(0,0,0,0.55)']}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.bannerContent}>
        {item.eyebrow ? (
          <View style={styles.bannerBadge}>
            <Ionicons name={item.icon} size={12} color="#fff" />
            <Text style={styles.bannerBadgeText}>{item.eyebrow}</Text>
          </View>
        ) : null}
        <Text style={styles.bannerTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.bannerSub} numberOfLines={2}>
          {item.subtitle}
        </Text>
        {item.ctaLabel ? (
          <View style={styles.bannerCta}>
            <Ionicons name="play" size={14} color="#0B1F3A" />
            <Text style={styles.bannerCtaText}>{item.ctaLabel}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );

  return (
    <View style={styles.bannerWrap}>
      <FlatList
        ref={listRef}
        data={slides}
        keyExtractor={(item) => item.id}
        renderItem={renderSlide}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onMomentumEnd}
        getItemLayout={(_, index) => ({
          length: SCREEN_WIDTH,
          offset: SCREEN_WIDTH * index,
          index,
        })}
        onScrollToIndexFailed={() => {}}
      />
      {slides.length > 1 ? (
        <View style={styles.dotsRow}>
          {slides.map((slide, index) => (
            <View key={slide.id} style={[styles.dot, index === activeIndex && styles.dotActive]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function ProgramPoster({
  tile,
  onPress,
  locked,
}: {
  tile: DashboardProgramTile;
  onPress?: () => void;
  locked?: boolean;
}) {
  const c = useShellColors();
  const [posterFailed, setPosterFailed] = useState(false);
  const showPoster = Boolean(tile.image) && !posterFailed;

  return (
    <Pressable style={[styles.posterCard, locked && styles.posterLocked]} onPress={onPress} disabled={locked || !onPress}>
      <View style={[styles.posterGradient, showPoster && styles.posterArtboard]}>
        {!showPoster ? (
          <LinearGradient
            colors={tile.gradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        {!showPoster ? <Ionicons name={tile.icon} size={26} color="rgba(255,255,255,0.9)" /> : null}
        {showPoster ? (
          <Image
            source={tile.image!}
            style={styles.posterImage}
            resizeMode="contain"
            onError={() => setPosterFailed(true)}
          />
        ) : null}
        {locked ? (
          <View style={styles.lockBadge}>
            <Ionicons name="lock-closed" size={12} color="#fff" />
          </View>
        ) : null}
      </View>
      <Text style={[styles.posterTitle, { color: c.text }]} numberOfLines={2}>
        {tile.name}
      </Text>
      <Text style={[styles.posterSub, { color: c.textMuted }]} numberOfLines={2}>
        {tile.subtitle}
      </Text>
    </Pressable>
  );
}

function ProgramRowRail({
  title,
  subtitle,
  products,
  onPressProduct,
  showLocked,
}: {
  title: string;
  subtitle?: string;
  products: DashboardProgramTile[];
  onPressProduct?: (tile: DashboardProgramTile) => void;
  showLocked?: boolean;
}) {
  const c = useShellColors();
  if (!products.length) return null;

  return (
    <View style={styles.rowSection}>
      <View style={styles.rowHeader}>
        <View style={styles.rowHeaderText}>
          <Text style={[styles.rowTitle, { color: c.text }]}>{title}</Text>
          {subtitle ? (
            <Text style={[styles.rowSubtitle, { color: c.textMuted }]}>{subtitle}</Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowScroll}>
        {products.map((tile) => {
          const locked = showLocked && !tile.assigned;
          return (
            <ProgramPoster
              key={tile.key}
              tile={tile}
              locked={locked}
              onPress={locked || !tile.productCode ? undefined : () => onPressProduct?.(tile)}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

export function buildWelcomeBannerSlides(
  myPrograms: DashboardProgramTile[],
  actions: { onOpenPaths: () => void },
): WelcomeBannerSlide[] {
  const welcome: WelcomeBannerSlide = {
    id: 'welcome',
    title: 'Discover ideas to success everyday',
    subtitle: 'Stream lessons, download offline, and learn smarter — built for schools.',
    gradient: ['#0B1F3A', '#153456', '#1e4a7a'],
    icon: 'school-outline',
    ctaLabel: `Open ${MY_CLASSES_LABEL}`,
    onCta: actions.onOpenPaths,
  };

  const featured = myPrograms.slice(0, 5).map((program) => ({
    id: program.key,
    eyebrow: 'Featured program',
    title: program.name,
    subtitle: program.subtitle,
    gradient: program.gradient,
    icon: program.icon,
    ctaLabel: `Open ${MY_CLASSES_LABEL}`,
    onCta: actions.onOpenPaths,
  }));

  return [welcome, ...featured];
}

export function StreamingDashboardShell({
  welcomeName,
  roleCaption,
  logoSize = 'md',
  slides,
  myPrograms,
  allPrograms,
  recentVideos = [],
  recentVideosLoading,
  continueVideos = [],
  continueVideosLoading,
  progressById,
  onLogout,
  onOpenAbacus,
  onOpenPaths,
  onOpenOtt,
  onOpenVideo,
  onOpenProduct,
  statsLine,
  afterStats,
  children,
}: Props) {
  const { colors } = useAppAppearance();
  const openBrowse = onOpenPaths || onOpenOtt || (() => {});
  const handleProductPress = (tile: DashboardProgramTile) => {
    if (tile.productCode && onOpenProduct) {
      onOpenProduct(tile.productCode);
      return;
    }
    openBrowse();
  };

  return (
    <ShellColorsCtx.Provider value={colors}>
      <View style={[styles.shell, { backgroundColor: colors.bg }]}>
        <DashboardHeader
          welcomeName={welcomeName}
          roleCaption={roleCaption}
          logoSize={logoSize}
          onLogout={onLogout}
          onOpenAbacus={onOpenAbacus}
        />

        <WelcomeBannerCarousel slides={slides} />

        {statsLine ? (
          <View
            style={[
              styles.statsStrip,
              { backgroundColor: colors.statsStripBg, borderColor: colors.border },
            ]}
          >
            <Ionicons name="stats-chart-outline" size={14} color={colors.accent} />
            <Text style={[styles.statsStripText, { color: colors.textMuted }]} numberOfLines={2}>
              {statsLine}
            </Text>
          </View>
        ) : null}

        {afterStats}

      {continueVideos.length > 0 ? (
        <PathsVideoRow
          title="Continue watching"
          subtitle="Pick up where you left off"
          videos={continueVideos}
          loading={continueVideosLoading}
          progressById={progressById}
          onPressVideo={(contentId, productCode) =>
            onOpenVideo ? onOpenVideo(contentId, productCode) : openBrowse()
          }
        />
      ) : null}

      <RecentVideosRow
        videos={recentVideos}
        loading={recentVideosLoading}
        onOpenBrowse={openBrowse}
        onOpenVideo={onOpenVideo}
      />

      <ProgramRowRail title="My Programs" products={myPrograms} onPressProduct={handleProductPress} />

      <ProgramRowRail
        title="21st Century Skills"
        subtitle="All programs"
        products={allPrograms}
        showLocked
        onPressProduct={handleProductPress}
      />

      {children}
      </View>
    </ShellColorsCtx.Provider>
  );
}

const styles = StyleSheet.create({
  shell: {
    paddingBottom: 24,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerTopRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    minHeight: 52,
  },
  headerCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  headerLogo: {
    flexShrink: 1,
    maxWidth: 228,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 'auto',
    zIndex: 2,
  },
  headerWelcome: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    lineHeight: 28,
  },
  headerCaption: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
  },
  logoutBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  bannerWrap: {
    height: BANNER_HEIGHT,
  },
  bannerSlide: {
    width: SCREEN_WIDTH,
    height: BANNER_HEIGHT,
    justifyContent: 'flex-end',
  },
  bannerContent: {
    paddingHorizontal: 18,
    paddingBottom: 32,
    paddingTop: 12,
  },
  bannerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 8,
  },
  bannerBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  bannerTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
    letterSpacing: -0.3,
    maxWidth: '92%',
  },
  bannerSub: {
    marginTop: 4,
    color: 'rgba(255,255,255,0.78)',
    fontSize: 13,
    lineHeight: 18,
    maxWidth: '88%',
  },
  bannerCta: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
  },
  bannerCtaText: {
    color: '#0B1F3A',
    fontWeight: '800',
    fontSize: 13,
  },
  dotsRow: {
    position: 'absolute',
    bottom: 10,
    right: 18,
    flexDirection: 'row',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  dotActive: {
    width: 18,
    backgroundColor: '#fff',
  },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  statsStripText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
  },
  rowSection: {
    marginTop: 18,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  rowHeaderText: { flex: 1, gap: 2 },
  rowTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  rowSubtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  rowScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  videoCard: {
    width: VIDEO_CARD_WIDTH,
    marginRight: 12,
  },
  videoThumb: {
    width: VIDEO_CARD_WIDTH,
    height: VIDEO_CARD_WIDTH * 0.56,
    borderRadius: 10,
    overflow: 'hidden',
  },
  videoImage: { width: '100%', height: '100%' },
  videoPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoPlayBadge: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  videoDuration: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    backgroundColor: 'rgba(0,0,0,0.72)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  videoDurationText: { color: '#fff', fontSize: 10, fontWeight: '600' },
  videoTitle: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 17,
  },
  videoMeta: {
    marginTop: 2,
    fontSize: 11,
  },
  posterCard: {
    width: POSTER_WIDTH,
    marginRight: 12,
  },
  posterLocked: { opacity: 0.45 },
  posterGradient: {
    width: POSTER_WIDTH,
    height: POSTER_HEIGHT,
    borderRadius: 10,
    padding: 12,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  posterArtboard: {
    backgroundColor: '#F8F6F1',
    padding: 8,
  },
  posterImage: {
    width: '100%',
    height: '100%',
  },
  lockBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterTitle: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 16,
  },
  posterSub: {
    marginTop: 3,
    fontSize: 11,
    lineHeight: 14,
  },
});
