import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItem,
} from 'react-native';
import { Image } from 'expo-image';
import { useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { PortalNavButton } from '@/src/components/portal/PortalNavButton';
import { PathsVideoRow } from '@/src/components/learning-paths/PathsVideoRow';
import type { OttCatalogItem } from '@/src/lib/ott-api';
import type { DashboardProgramTile } from '@/src/lib/product-catalog';
import { CENTURY_SKILLS_LABEL, CENTURY_SKILLS_SUBTITLE } from '@/src/lib/product-catalog';
import type { AppAppearanceColors } from '@/src/theme/app-appearance';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { formatWelcomeGreeting } from '@/src/lib/time-greeting';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const BANNER_INSET = 16;
const BANNER_WIDTH = SCREEN_WIDTH - BANNER_INSET * 2;
const BANNER_HEIGHT = 200;
const POSTER_WIDTH = 118;
const POSTER_HEIGHT = 176;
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
  bannerImageUrl?: string;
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
  /** Show skeleton posters in My Programs while the first fetch is in flight. */
  programsLoading?: boolean;
  /** Admin home — catalog programs the school has not licensed yet. */
  centurySkillsPrograms?: DashboardProgramTile[];
  /** @deprecated download-only mode — kept for cache compatibility */
  continueVideos?: OttCatalogItem[];
  continueVideosLoading?: boolean;
  progressById?: Record<string, number>;
  /** Open Account / Profile tab (sign-out lives on the account screen). */
  onOpenAccount: () => void;
  onOpenAbacus?: () => void;
  onOpenPaths?: () => void;
  onOpenVideo?: (contentId: string, productCode?: string) => void;
  onOpenProduct?: (productCode: string) => void;
  afterStats?: React.ReactNode;
  children?: React.ReactNode;
  /** @deprecated use onOpenPaths */
  onOpenOtt?: () => void;
};

function DashboardHeader({
  welcomeName,
  roleCaption,
  logoSize = 'sm',
  onOpenAccount,
  onOpenAbacus,
}: {
  welcomeName: string;
  roleCaption: string;
  logoSize?: LogoSize;
  onOpenAccount: () => void;
  onOpenAbacus?: () => void;
}) {
  const c = useShellColors();
  const isDark = c.statusBar === 'light';
  return (
    <View style={[styles.header, { backgroundColor: c.bg }]}>
      <View style={styles.headerTopRow}>
        <View style={[styles.logoChip, isDark && styles.logoChipDark]}>
          <ViswamLogo
            size={logoSize}
            variant="dark"
            showCompany={false}
            style={[styles.headerLogo, { maxWidth: logoMaxWidth[logoSize] }]}
          />
        </View>
        {onOpenAbacus ? (
          <View style={styles.headerCenter} pointerEvents="box-none">
            <PortalNavButton portal="abacus" onPress={onOpenAbacus} />
          </View>
        ) : null}
        <View style={styles.headerActions}>
          <Pressable
            style={({ pressed }) => [
              styles.accountBtn,
              {
                backgroundColor: c.surface,
                borderColor: c.border,
              },
              pressed && styles.pressedControl,
            ]}
            onPress={onOpenAccount}
            delayPressIn={0}
            accessibilityLabel="Account"
            accessibilityRole="button"
            hitSlop={8}
          >
            <View style={[styles.accountAvatar, { backgroundColor: c.accentMuted }]}>
              <Ionicons name="person" size={14} color={c.accent} />
            </View>
            <Text style={[styles.accountLabel, { color: c.text }]}>Account</Text>
          </Pressable>
        </View>
      </View>
      <Text style={[styles.headerWelcome, { color: c.text }]} numberOfLines={2}>
        {formatWelcomeGreeting(welcomeName)}
      </Text>
      <Text style={[styles.headerCaption, { color: c.textMuted }]} numberOfLines={2}>
        {roleCaption}
      </Text>
    </View>
  );
}

/** Shared Viswam LMS home top bar — compact logo, account, welcome line. */
export function LmsHomeHeader({
  welcomeName,
  roleCaption,
  logoSize = 'sm',
  onOpenAccount,
  onOpenAbacus,
}: {
  welcomeName: string;
  roleCaption: string;
  logoSize?: LogoSize;
  onOpenAccount: () => void;
  onOpenAbacus?: () => void;
}) {
  const { colors } = useAppAppearance();
  return (
    <ShellColorsCtx.Provider value={colors}>
      <DashboardHeader
        welcomeName={welcomeName}
        roleCaption={roleCaption}
        logoSize={logoSize}
        onOpenAccount={onOpenAccount}
        onOpenAbacus={onOpenAbacus}
      />
    </ShellColorsCtx.Provider>
  );
}

function WelcomeBannerCarousel({ slides }: { slides: WelcomeBannerSlide[] }) {
  const listRef = useRef<FlatList<WelcomeBannerSlide>>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isFocused = useIsFocused();

  const restartAutoScroll = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!isFocused || slides.length <= 1) return;
    timerRef.current = setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % slides.length;
        listRef.current?.scrollToIndex({ index: next, animated: true });
        return next;
      });
    }, AUTO_SCROLL_MS);
  }, [isFocused, slides.length]);

  useEffect(() => {
    restartAutoScroll();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [restartAutoScroll]);

  const onMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / BANNER_WIDTH);
    setActiveIndex(index);
    restartAutoScroll();
  };

  const renderSlide: ListRenderItem<WelcomeBannerSlide> = ({ item }) => (
    <Pressable
      style={({ pressed }) => [styles.bannerSlide, pressed && item.onCta && styles.pressedControl]}
      onPress={item.onCta}
      disabled={!item.onCta}
      delayPressIn={0}
    >
      <LinearGradient
        colors={item.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {item.bannerImageUrl ? (
        <Image source={{ uri: item.bannerImageUrl }} style={styles.bannerImageBg} contentFit="cover" cachePolicy="memory-disk" />
      ) : null}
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
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        windowSize={3}
        removeClippedSubviews
        getItemLayout={(_, index) => ({
          length: BANNER_WIDTH,
          offset: BANNER_WIDTH * index,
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

const ProgramPoster = memo(function ProgramPoster({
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
    <Pressable
      style={({ pressed }) => [
        styles.posterCard,
        locked && styles.posterLocked,
        pressed && !locked && onPress && styles.pressedControl,
      ]}
      onPress={onPress}
      disabled={locked || !onPress}
      delayPressIn={0}
    >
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
            contentFit="contain"
            cachePolicy="memory-disk"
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
});

const POSTER_STRIDE = POSTER_WIDTH + 12;

function ProgramRailSkeleton() {
  const c = useShellColors();
  return (
    <View style={[styles.rowScroll, styles.skeletonRow]}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.skeletonPoster, { backgroundColor: c.border }]} />
      ))}
    </View>
  );
}

function ProgramRowRail({
  title,
  subtitle,
  products,
  onPressProduct,
  onPressHeader,
  showLocked,
  loading,
}: {
  title: string;
  subtitle?: string;
  products: DashboardProgramTile[];
  onPressProduct?: (tile: DashboardProgramTile) => void;
  onPressHeader?: () => void;
  showLocked?: boolean;
  loading?: boolean;
}) {
  const c = useShellColors();

  const renderPoster: ListRenderItem<DashboardProgramTile> = useCallback(
    ({ item: tile }) => {
      const locked = Boolean(showLocked && !tile.assigned);
      return (
        <ProgramPoster
          tile={tile}
          locked={locked}
          onPress={locked || !tile.productCode ? undefined : () => onPressProduct?.(tile)}
        />
      );
    },
    [onPressProduct, showLocked],
  );

  const keyExtractor = useCallback(
    (tile: DashboardProgramTile) => tile.productCode || tile.key,
    [],
  );

  if (!products.length && !loading) return null;

  const headerText = (
    <View style={styles.rowHeaderText}>
      <Text style={[styles.rowTitle, { color: c.text }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.rowSubtitle, { color: c.textMuted }]}>{subtitle}</Text>
      ) : null}
    </View>
  );

  return (
    <View style={styles.rowSection}>
      {onPressHeader ? (
        <Pressable style={styles.rowHeader} onPress={onPressHeader}>
          {headerText}
          <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
        </Pressable>
      ) : (
        <View style={styles.rowHeader}>
          {headerText}
          <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
        </View>
      )}
      {!products.length ? (
        <ProgramRailSkeleton />
      ) : (
      <FlatList
        horizontal
        data={products}
        keyExtractor={keyExtractor}
        renderItem={renderPoster}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rowScroll}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews
        getItemLayout={(_, index) => ({
          length: POSTER_STRIDE,
          offset: POSTER_STRIDE * index,
          index,
        })}
      />
      )}
    </View>
  );
}

export { buildWelcomeBannerSlides } from '@/src/lib/dashboard-banners';

export function StreamingDashboardShell({
  welcomeName,
  roleCaption,
  logoSize = 'sm',
  slides,
  myPrograms,
  programsLoading,
  centurySkillsPrograms,
  continueVideos = [],
  continueVideosLoading,
  progressById,
  onOpenAccount,
  onOpenAbacus,
  onOpenPaths,
  onOpenOtt,
  onOpenVideo,
  onOpenProduct,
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
          onOpenAccount={onOpenAccount}
          onOpenAbacus={onOpenAbacus}
        />

        <WelcomeBannerCarousel slides={slides} />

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

      {children}

      <ProgramRowRail
        title="My Programs"
        products={myPrograms}
        loading={programsLoading}
        onPressProduct={handleProductPress}
        onPressHeader={onOpenPaths || onOpenOtt ? openBrowse : undefined}
      />
      {centurySkillsPrograms?.length ? (
        <ProgramRowRail
          title={CENTURY_SKILLS_LABEL}
          subtitle={CENTURY_SKILLS_SUBTITLE}
          products={centurySkillsPrograms}
          showLocked
        />
      ) : null}
      </View>
    </ShellColorsCtx.Provider>
  );
}

const styles = StyleSheet.create({
  shell: {
    paddingBottom: 28,
  },
  pressedControl: {
    opacity: 0.75,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 14,
  },
  headerTopRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    minHeight: 54,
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
    maxWidth: 110,
  },
  logoChip: {
    flexShrink: 1,
    borderRadius: 14,
  },
  logoChipDark: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 'auto',
    zIndex: 2,
  },
  headerWelcome: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    lineHeight: 30,
  },
  headerCaption: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
  },
  accountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    shadowColor: '#0B1F3A',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  accountAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  bannerWrap: {
    height: BANNER_HEIGHT,
    marginHorizontal: BANNER_INSET,
    marginTop: 4,
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#0B1F3A',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  bannerSlide: {
    width: BANNER_WIDTH,
    height: BANNER_HEIGHT,
    justifyContent: 'flex-end',
  },
  bannerImageBg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  bannerContent: {
    paddingHorizontal: 18,
    paddingBottom: 28,
    paddingTop: 12,
  },
  bannerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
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
    color: 'rgba(255,255,255,0.82)',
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
    borderRadius: 10,
  },
  bannerCtaText: {
    color: '#0B1F3A',
    fontWeight: '800',
    fontSize: 13,
  },
  dotsRow: {
    position: 'absolute',
    bottom: 10,
    right: 16,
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
  rowSection: {
    marginTop: 22,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  rowHeaderText: { flex: 1, gap: 2 },
  rowTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  rowSubtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  rowScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  skeletonRow: {
    flexDirection: 'row',
  },
  skeletonPoster: {
    width: POSTER_WIDTH,
    height: POSTER_HEIGHT,
    borderRadius: 16,
    opacity: 0.55,
  },
  posterCard: {
    width: POSTER_WIDTH,
    marginRight: 12,
  },
  posterLocked: { opacity: 0.45 },
  posterGradient: {
    width: POSTER_WIDTH,
    height: POSTER_HEIGHT,
    borderRadius: 16,
    padding: 12,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    shadowColor: '#0B1F3A',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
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
    marginTop: 10,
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
