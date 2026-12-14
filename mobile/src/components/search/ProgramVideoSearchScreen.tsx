import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import {
  hydrateStreamingLearningPathCatalog,
  loadStreamingLearningPathCatalog,
  peekStreamingLearningPathCatalog,
  resolvePathRowProductCode,
} from '@/src/lib/learning-paths-catalog';
import {
  isLearningPathVideoContent,
  isOttVideoContent,
  normalizeLearningPathItem,
} from '@/src/lib/learning-path-content';
import {
  matchPlatformProduct,
  productCodesMatchCatalog,
} from '@/src/lib/product-catalog';
import { getProductPoster } from '@/src/lib/product-posters';
import {
  navigateToPathsContent,
  navigateToPathsProduct,
  type PathsAudience,
} from '@/src/lib/paths-navigation';
import type {
  AdminLearningPathRow,
  AdminProductAssignment,
} from '@/src/lib/admin-api';
import { adminLearningPathSubjectName } from '@/src/lib/admin-api';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';

type SearchAudience = Extract<PathsAudience, 'admin' | 'teacher' | 'student'>;

type ProgramResult = {
  kind: 'program';
  key: string;
  product: AdminProductAssignment;
};

type VideoResult = {
  kind: 'video';
  key: string;
  row: AdminLearningPathRow;
  productCode: string;
  productName: string;
  subjectName: string;
};

type SearchResult = ProgramResult | VideoResult;
type SearchSection = { title: string; data: SearchResult[] };

function normalizeSearch(value?: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function scoreMatch(query: string, primary: string, searchable: string): number {
  if (!query) return 1;
  const tokens = query.split(/\s+/).filter(Boolean);
  if (!tokens.length || !tokens.every((token) => searchable.includes(token))) return 0;
  if (primary === query) return 1000;
  if (primary.startsWith(query)) return 800;
  if (primary.includes(query)) return 650;
  if (tokens.every((token) => primary.includes(token))) return 500;
  return 250 + tokens.reduce((score, token) => score + (primary.startsWith(token) ? 20 : 0), 0);
}

function productForCode(
  code: string,
  products: AdminProductAssignment[],
  subjectName?: string,
): AdminProductAssignment | undefined {
  return (
    products.find((product) => normalizeSearch(product.productCode) === normalizeSearch(code)) ||
    products.find((product) =>
      productCodesMatchCatalog(code, product.productCode, product.productName || subjectName),
    )
  );
}

export function ProgramVideoSearchScreen({ audience }: { audience: SearchAudience }) {
  const router = useRouter();
  const { colors } = useAppAppearance();
  const tabBarInset = useTabBarBottomInset();
  const cached = useMemo(() => peekStreamingLearningPathCatalog(audience), [audience]);
  const [products, setProducts] = useState<AdminProductAssignment[]>(cached?.products ?? []);
  const [items, setItems] = useState<AdminLearningPathRow[]>(cached?.items ?? []);
  const [loading, setLoading] = useState(!cached);
  const [query, setQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(query), 160);
    return () => clearTimeout(timer);
  }, [query]);

  // A failed catalog must not read as "No matches found" (HUI-040).
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoadError('');
    void hydrateStreamingLearningPathCatalog(audience).then(() => {
      if (cancelled) return;
      const warm = peekStreamingLearningPathCatalog(audience);
      if (warm) {
        setProducts(warm.products);
        setItems(warm.items);
        setLoading(false);
      }
      void loadStreamingLearningPathCatalog(audience)
        .then((catalog) => {
          if (cancelled) return;
          setProducts(catalog.products);
          setItems(catalog.items);
        })
        .catch((err: unknown) => {
          // keep any warm catalog on screen; only say so when there is nothing to search
          if (!cancelled && !warm?.items.length) setLoadError(loadErrorMessage(err, 'your programs'));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [audience, reloadKey]);

  const videoIndex = useMemo<VideoResult[]>(() => {
    const results: VideoResult[] = [];
    for (const row of items) {
      const normalized = normalizeLearningPathItem(row);
      if (!isLearningPathVideoContent(normalized) && !isOttVideoContent(normalized)) continue;
      const productCode = resolvePathRowProductCode(row);
      const subjectName = adminLearningPathSubjectName(row);
      const product = productForCode(productCode, products, subjectName);
      results.push({
        kind: 'video',
        key: `video:${String(row._id)}`,
        row,
        productCode: product?.productCode || productCode,
        productName: product?.productName || productCode || 'Program',
        subjectName,
      });
    }
    return results;
  }, [items, products]);

  const sections = useMemo<SearchSection[]>(() => {
    const normalizedQuery = normalizeSearch(searchQuery);
    const programResults = products
      .map((product) => {
        const primary = normalizeSearch(product.productName || product.name || product.productCode);
        const searchable = normalizeSearch(
          `${product.productName || ''} ${product.name || ''} ${product.productCode}`,
        );
        return {
          result: {
            kind: 'program' as const,
            key: `program:${product.productCode}`,
            product,
          },
          score: scoreMatch(normalizedQuery, primary, searchable),
        };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.result);

    if (!normalizedQuery) {
      return programResults.length ? [{ title: 'Explore your programs', data: programResults }] : [];
    }

    const videoResults = videoIndex
      .map((result) => {
        const title = normalizeSearch(result.row.title);
        const searchable = normalizeSearch(
          `${result.row.title || ''} ${result.productName} ${result.productCode} ${result.subjectName} ${result.row.classNumber || ''}`,
        );
        return { result, score: scoreMatch(normalizedQuery, title, searchable) };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 40)
      .map((entry) => entry.result);

    const next: SearchSection[] = [];
    if (programResults.length) next.push({ title: 'Programs', data: programResults });
    if (videoResults.length) next.push({ title: 'Videos', data: videoResults });
    return next;
  }, [products, searchQuery, videoIndex]);

  const resultCount = sections.reduce((count, section) => count + section.data.length, 0);

  const openResult = (result: SearchResult) => {
    Keyboard.dismiss();
    if (result.kind === 'program') {
      navigateToPathsProduct(router, audience, result.product.productCode);
      return;
    }
    navigateToPathsContent(router, audience, String(result.row._id), result.productCode);
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarInset + 28 }]}
        ListHeaderComponent={
          <View>
            <LinearGradient
              colors={['#071422', '#122D49', '#154D66']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.hero}
            >
              <View style={styles.heroOrb} pointerEvents="none" />
              <Text style={styles.heroKicker}>FIND YOUR NEXT LESSON</Text>
              <Text style={styles.heroTitle}>Search</Text>
              <Text style={styles.heroSub}>
                Search across every licensed program and video in your learning library.
              </Text>
              <View style={styles.searchBar}>
                <Ionicons name="search" size={21} color="#6B7280" />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Programs, videos, subjects…"
                  placeholderTextColor="#8A93A2"
                  style={styles.input}
                  autoCorrect={false}
                  autoCapitalize="none"
                  returnKeyType="search"
                  clearButtonMode="while-editing"
                />
                {query && !loading ? (
                  <Pressable onPress={() => setQuery('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={20} color="#8A93A2" />
                  </Pressable>
                ) : loading ? (
                  <ActivityIndicator size="small" color="#1A3557" />
                ) : null}
              </View>
            </LinearGradient>

            <View style={styles.resultSummary}>
              <View>
                <Text style={[styles.summaryTitle, { color: colors.text }]}>
                  {searchQuery.trim() ? 'Top matches' : 'Browse programs'}
                </Text>
                <Text style={[styles.summarySub, { color: colors.textMuted }]}>
                  {searchQuery.trim()
                    ? `${resultCount} relevant result${resultCount === 1 ? '' : 's'}`
                    : 'Your complete licensed collection'}
                </Text>
              </View>
              <View style={[styles.libraryBadge, { backgroundColor: colors.accentMuted }]}>
                <Ionicons name="library-outline" size={17} color={colors.accent} />
              </View>
            </View>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{section.title}</Text>
        )}
        renderItem={({ item }) => {
          if (item.kind === 'program') {
            const catalog = matchPlatformProduct(
              item.product.productCode,
              item.product.productName,
            );
            const poster = getProductPoster(
              catalog?.key || item.product.productCode,
              item.product.posterUrl,
              item.product.updatedAt,
            );
            return (
              <Pressable
                style={({ pressed }) => [styles.programCard, pressed && styles.pressed]}
                onPress={() => openResult(item)}
              >
                <View style={styles.programArtwork}>
                  {poster ? (
                    <Image
                      source={poster}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <LinearGradient
                      colors={catalog?.gradient || ['#1A3557', '#2563EB']}
                      style={StyleSheet.absoluteFill}
                    />
                  )}
                  <LinearGradient
                    colors={['transparent', 'rgba(5,12,23,0.78)']}
                    style={StyleSheet.absoluteFill}
                  />
                  <Ionicons name={catalog?.icon || 'cube-outline'} size={24} color="#fff" />
                </View>
                <View style={styles.resultCopy}>
                  <Text style={styles.resultKicker}>PROGRAM</Text>
                  <Text style={styles.resultTitle} numberOfLines={2}>
                    {item.product.productName || item.product.name || item.product.productCode}
                  </Text>
                  <Text style={styles.resultMeta}>Open learning journey</Text>
                </View>
                <View style={styles.resultArrow}>
                  <Ionicons name="arrow-forward" size={16} color="#fff" />
                </View>
              </Pressable>
            );
          }

          const catalog = matchPlatformProduct(item.productCode, item.productName);
          return (
            <Pressable
              style={({ pressed }) => [styles.videoCard, pressed && styles.pressed]}
              onPress={() => openResult(item)}
            >
              <LinearGradient
                colors={catalog?.gradient || ['#102743', '#1C4A76']}
                style={styles.videoArtwork}
              >
                <View style={styles.playCircle}>
                  <Ionicons name="play" size={18} color="#132A45" />
                </View>
              </LinearGradient>
              <View style={styles.resultCopy}>
                <Text style={styles.videoKicker}>
                  VIDEO  ·  {item.productName.toUpperCase()}
                </Text>
                <Text style={styles.resultTitle} numberOfLines={2}>
                  {item.row.title || 'Untitled video'}
                </Text>
                <Text style={styles.resultMeta} numberOfLines={1}>
                  {[item.subjectName, item.row.classNumber ? `Class ${item.row.classNumber}` : '']
                    .filter(Boolean)
                    .join(' · ') || 'Ready to watch'}
                </Text>
              </View>
              <View style={styles.resultArrow}>
                <Ionicons name="play" size={14} color="#fff" />
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          !loading && loadError ? (
            <LoadErrorView message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />
          ) : !loading ? (
            <View style={[styles.empty, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.emptyIcon, { backgroundColor: colors.accentMuted }]}>
                <Ionicons name="search-outline" size={27} color={colors.accent} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No matches found</Text>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                Try a program name, video title, subject, or class.
              </Text>
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16 },
  pressed: { opacity: 0.72 },
  hero: {
    minHeight: 285,
    marginTop: 6,
    marginBottom: 22,
    padding: 21,
    borderRadius: 28,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  heroOrb: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    top: -125,
    right: -80,
    backgroundColor: 'rgba(246,217,141,0.12)',
  },
  heroKicker: { color: '#F6D98D', fontSize: 8, fontWeight: '900', letterSpacing: 1.4 },
  heroTitle: { color: '#fff', fontSize: 37, fontWeight: '900', letterSpacing: -1.1, marginTop: 5 },
  heroSub: { color: 'rgba(255,255,255,0.7)', fontSize: 12.5, lineHeight: 18, marginTop: 6 },
  searchBar: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 22,
    paddingHorizontal: 15,
    borderRadius: 17,
    backgroundColor: '#fff',
  },
  input: { flex: 1, color: '#172033', fontSize: 15, fontWeight: '600', paddingVertical: 0 },
  resultSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 17,
  },
  summaryTitle: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  summarySub: { fontSize: 11, marginTop: 3 },
  libraryBadge: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { fontSize: 14, fontWeight: '900', marginBottom: 11, marginTop: 3 },
  programCard: {
    minHeight: 108,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 11,
    marginBottom: 12,
    borderRadius: 20,
    backgroundColor: '#111D2E',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  programArtwork: {
    width: 112,
    height: 84,
    borderRadius: 15,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1A3557',
  },
  videoCard: {
    minHeight: 105,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 11,
    marginBottom: 11,
    borderRadius: 20,
    backgroundColor: '#111D2E',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  videoArtwork: { width: 104, height: 81, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  playCircle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingLeft: 2, backgroundColor: '#F6D98D' },
  resultCopy: { flex: 1 },
  resultKicker: { color: '#F6D98D', fontSize: 7.5, fontWeight: '900', letterSpacing: 1 },
  videoKicker: { color: '#6EE7B7', fontSize: 7.5, fontWeight: '900', letterSpacing: 0.85 },
  resultTitle: { color: '#fff', fontSize: 14.5, fontWeight: '800', lineHeight: 19, marginTop: 4 },
  resultMeta: { color: '#9CA6B7', fontSize: 10.5, marginTop: 4 },
  resultArrow: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.09)' },
  empty: { alignItems: 'center', padding: 28, marginTop: 8, borderRadius: 22, borderWidth: 1 },
  emptyIcon: { width: 58, height: 58, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 17, fontWeight: '900', marginTop: 13 },
  emptyText: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 5 },
});
