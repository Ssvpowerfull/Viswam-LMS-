import { Redirect, Tabs, usePathname } from 'expo-router';
import type { ComponentProps } from 'react';
import { useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { videoPlayerScreenOptions } from '../../App';
import { LoadingView } from '@/src/components/LoadingView';
import { CustomTabBar } from '@/src/components/CustomTabBar';
import { useAuth } from '@/src/lib/auth';
import { useRoleTabBarOptions } from '@/src/navigation/useRoleTabBarOptions';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';
import { needsProfileCompletion } from '@/src/lib/product-access';
import { prefetchPathsBrowseData } from '@/src/lib/paths-prefetch';

export default function StudentLayout() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const { useCurvedBar, screenOptions, tvTabBar, center, safeAreaInsets } = useRoleTabBarOptions();

  useEffect(() => {
    prefetchPathsBrowseData('student');
  }, []);

  if (loading) {
    return <LoadingView label="Checking session…" />;
  }

  if (!user || user.role !== 'student') {
    return <Redirect href="/home" />;
  }

  const onCompleteProfile = pathname.includes('complete-profile');
  if (needsProfileCompletion(user) && !onCompleteProfile) {
    return <Redirect href="/student/complete-profile" />;
  }

  const tabBarRenderer = onCompleteProfile
    ? () => null
    : tvTabBar
      ? (props: Record<string, unknown>) => {
          const TvBar = tvTabBar;
          return <TvBar {...props} />;
        }
      : useCurvedBar
        ? (props: ComponentProps<typeof CustomTabBar>) => (
            <CustomTabBar {...props} center={center} />
          )
        : undefined;

  return (
    <Tabs
      screenOptions={screenOptions}
      safeAreaInsets={useCurvedBar && !onCompleteProfile ? safeAreaInsets : undefined}
      tabBar={tabBarRenderer}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="daily-dose"
        options={{
          title: 'Daily Dose',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'sunny' : 'sunny-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="ott"
        options={{
          title: 'OTT',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'play-circle' : 'play-circle-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="periods"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="learn"
        options={{
          title: MY_CLASSES_LABEL,
          tabBarLabel: MY_CLASSES_LABEL,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'school' : 'school-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen name="abacus" options={{ href: null }} />
      <Tabs.Screen name="period/[id]" options={{ href: null }} />
      <Tabs.Screen name="subject/[id]" options={{ href: null }} />
      <Tabs.Screen
        name="exams"
        options={{
          title: 'Exams',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'document-text' : 'document-text-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen name="complete-profile" options={{ href: null }} />
      <Tabs.Screen
        name="watch/[id]"
        options={{
          href: null,
          ...videoPlayerScreenOptions,
          title: 'Video',
        }}
      />
    </Tabs>
  );
}
