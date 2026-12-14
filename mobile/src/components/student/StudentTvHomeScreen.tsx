import { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LmsHomeHeader } from '@/src/components/dashboard/StreamingDashboardShell';
import { TvFocusablePressable } from '@/src/components/tv/TvFocusablePressable';
import { TvHorizontalRow, type TvRowItem } from '@/src/components/tv/TvHorizontalRow';
import { tvTabBarBottomInset } from '@/src/navigation/TvRoleTabBar';
import { TV, tvScale } from '@/src/theme/tv';
import type { DashboardBootstrap, DashboardSubject } from '@/src/lib/student';
import { fetchContinueWatchingIds, type OttVideo } from '@/src/lib/ott';
import { MY_CLASSES_LABEL, openPathsBrowse } from '@/src/lib/paths-navigation';

type Props = {
  welcomeName: string;
  roleCaption: string;
  bootstrap: DashboardBootstrap;
  subjects: DashboardSubject[];
  ottVideos: OttVideo[];
};

function toRowItem(video: OttVideo, onPress: () => void): TvRowItem {
  return {
    id: video.id,
    title: video.title,
    subtitle: [video.subjectName, video.classLabel].filter(Boolean).join(' · '),
    thumbnailUrl: video.thumbnailUrl,
    onPress,
  };
}

/** Android TV home - horizontal rows readable from 10 feet. */
export function StudentTvHomeScreen({
  welcomeName,
  roleCaption,
  bootstrap,
  subjects,
  ottVideos,
}: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const openOtt = () => router.push('/student/ott');
  const openLearn = () => openPathsBrowse(router, 'student');

  const featured = ottVideos[0] ?? null;

  // Continue Watching = videos with saved progress (server order: last watched first),
  // not simply the first catalog videos (HUI-102).
  const [continueIds, setContinueIds] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    void fetchContinueWatchingIds().then((ids) => {
      if (!cancelled) setContinueIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const continueWatching = useMemo(() => {
    const byId = new Map(ottVideos.map((v) => [v.id, v]));
    return continueIds
      .map((id) => byId.get(id))
      .filter((v): v is OttVideo => Boolean(v))
      .slice(0, 8)
      .map((v) => toRowItem(v, openOtt));
  }, [continueIds, ottVideos, openOtt]);

  const recentlyAdded = useMemo(
    () =>
      [...ottVideos]
        .filter((v) => v.createdAt)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, 10)
        .map((v) => toRowItem(v, openOtt)),
    [ottVideos, openOtt],
  );

  const categories = useMemo(() => {
    const seen = new Map<string, OttVideo>();
    for (const v of ottVideos) {
      const key = v.subjectName || 'General';
      if (!seen.has(key)) seen.set(key, v);
    }
    return Array.from(seen.entries()).map(([name, video]) =>
      toRowItem(
        { ...video, title: name, id: `cat-${name}` },
        openOtt,
      ),
    );
  }, [ottVideos, openOtt]);

  const myLearning = useMemo(
    () =>
      subjects.slice(0, 10).map((s) => ({
        id: String(s.id || s._id || s.name),
        title: s.name,
        subtitle: `${s.contentCount ?? 0} items`,
        thumbnailUrl: undefined,
        onPress: () => {
          const subjectId = String(s.id || s._id || '').trim();
          if (subjectId) {
            router.push(`/student/subject/${subjectId}` as '/student/subject/1');
            return;
          }
          openLearn();
        },
      })),
    [subjects, router, openLearn],
  );

  const programsCount = bootstrap?.productScope?.products?.length ?? 0;

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: tvTabBarBottomInset(insets.bottom) + TV.spacing },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <LmsHomeHeader
          welcomeName={welcomeName}
          roleCaption={roleCaption}
        />

        {featured ? (
          <TvFocusablePressable
            focusable
            hasTVPreferredFocus
            onPress={openOtt}
            style={styles.heroWrap}
            accessibilityRole="button"
            accessibilityLabel={`Featured: ${featured.title}`}
          >
            <LinearGradient
              colors={['#0B1F3A', '#153456', '#1e4a7a']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.hero}
            >
              {featured.thumbnailUrl ? (
                <Image source={{ uri: featured.thumbnailUrl }} style={styles.heroImage} />
              ) : null}
              <LinearGradient
                colors={['transparent', 'rgba(11,31,58,0.92)']}
                style={styles.heroOverlay}
              />
              <View style={styles.heroContent}>
                <View style={styles.heroBadge}>
                  <Ionicons name="star" size={tvScale(14)} color={TV.focusColor} />
                  <Text style={styles.heroBadgeText}>Featured</Text>
                </View>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {featured.title}
                </Text>
                <Text style={styles.heroSub} numberOfLines={2}>
                  {[featured.subjectName, featured.classLabel].filter(Boolean).join(' · ') ||
                    'Watch on Viswam OTT'}
                </Text>
                <View style={styles.heroCta}>
                  <Ionicons name="play" size={tvScale(20)} color="#0B1F3A" />
                  <Text style={styles.heroCtaText}>Watch now</Text>
                </View>
              </View>
            </LinearGradient>
          </TvFocusablePressable>
        ) : (
          <TvFocusablePressable
            focusable
            hasTVPreferredFocus
            onPress={openOtt}
            style={styles.heroWrap}
          >
            <LinearGradient colors={['#0B1F3A', '#1e4a7a']} style={styles.hero}>
              <Text style={styles.heroTitle}>Explore Viswam OTT</Text>
              <Text style={styles.heroSub}>Your class videos and offline lessons</Text>
            </LinearGradient>
          </TvFocusablePressable>
        )}

        <TvHorizontalRow
          title="Continue Watching"
          subtitle="Pick up where you left off"
          items={continueWatching}
        />

        <TvHorizontalRow
          title="Categories"
          subtitle="Browse by subject"
          items={categories}
        />

        <TvHorizontalRow
          title="Recently Added"
          subtitle="New lessons from your school"
          items={recentlyAdded}
        />

        <TvHorizontalRow
          title="My Learning"
          subtitle={
            programsCount > 0
              ? `${MY_CLASSES_LABEL} · ${subjects.length} subjects`
              : `${subjects.length} subjects assigned`
          }
          items={myLearning}
        />

        <View style={styles.quickActions}>
          <TvFocusablePressable
            focusable
            onPress={openLearn}
            style={styles.quickBtn}
            accessibilityLabel="Continue learning"
          >
            <Ionicons name="book-outline" size={tvScale(22)} color="#fff" />
            <Text style={styles.quickBtnText}>Continue learning</Text>
          </TvFocusablePressable>
          <TvFocusablePressable
            focusable
            onPress={() => router.push('/student/exams' as '/student/exams')}
            style={styles.quickBtn}
            accessibilityLabel="Online exams"
          >
            <Ionicons name="document-text-outline" size={tvScale(22)} color="#fff" />
            <Text style={styles.quickBtnText}>Online exams</Text>
          </TvFocusablePressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#060f1c',
  },
  scroll: {
    paddingTop: Platform.isTV ? 8 : 0,
  },
  heroWrap: {
    marginHorizontal: TV.spacing,
    marginTop: TV.spacing,
    marginBottom: TV.rowGap,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: 'transparent',
  },
  hero: {
    minHeight: TV.heroHeight,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  heroImage: {
    ...StyleSheet.absoluteFill,
    opacity: 0.45,
  },
  heroOverlay: {
    ...StyleSheet.absoluteFill,
  },
  heroContent: {
    padding: TV.spacing,
    zIndex: 2,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(52,211,153,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.45)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 12,
  },
  heroBadgeText: {
    color: TV.focusColor,
    fontSize: tvScale(12),
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontSize: tvScale(28),
    fontWeight: '800',
    color: '#fff',
    lineHeight: tvScale(34),
  },
  heroSub: {
    marginTop: 8,
    fontSize: tvScale(16),
    color: 'rgba(255,255,255,0.75)',
    lineHeight: tvScale(22),
  },
  heroCta: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: TV.focusColor,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  heroCtaText: {
    color: '#0B1F3A',
    fontWeight: '800',
    fontSize: tvScale(16),
  },
  quickActions: {
    flexDirection: 'row',
    gap: TV.spacing,
    paddingHorizontal: TV.spacing,
    marginTop: 8,
  },
  quickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 3,
    borderColor: 'transparent',
    borderRadius: 14,
    paddingVertical: 16,
    minHeight: TV.buttonMinHeight,
  },
  quickBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: tvScale(15),
  },
});
