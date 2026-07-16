import { Redirect, Tabs, usePathname } from 'expo-router';
import type { ComponentProps } from 'react';
import { useCallback } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { videoPlayerScreenOptions } from '../../App';
import { LoadingView } from '@/src/components/LoadingView';
import { CustomTabBar } from '@/src/components/CustomTabBar';
import { useMobilePending } from '@/src/components/ui/MobilePendingOverlay';
import { useAuth } from '@/src/lib/auth';
import { useRoleTabBarOptions } from '@/src/navigation/useRoleTabBarOptions';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';
import { needsProfileCompletion } from '@/src/lib/product-access';

export default function StudentLayout() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const { useCurvedBar, screenOptions, tvTabBar, center, safeAreaInsets } = useRoleTabBarOptions();
  const { runPending } = useMobilePending();

  const onCompleteProfile = pathname.includes('complete-profile');

  const renderTabBar = useCallback(
    (props: ComponentProps<typeof CustomTabBar>) => {
      if (onCompleteProfile) return null;
      if (tvTabBar) {
        const TvBar = tvTabBar;
        return <TvBar {...props} />;
      }
      if (useCurvedBar) return <CustomTabBar {...props} center={center} />;
      return null;
    },
    [center, onCompleteProfile, tvTabBar, useCurvedBar],
  );

  const tabScreenListeners = useCallback(
    ({ navigation }: { navigation: { isFocused: () => boolean } }) => ({
      tabPress: () => {
        if (navigation.isFocused()) return;
        void runPending(async () => {
          await new Promise((resolve) => setTimeout(resolve, 400));
        });
      },
    }),
    [runPending],
  );

  if (loading && !user) {
    return <LoadingView label="Checking session…" />;
  }

  if (!user || user.role !== 'student') {
    return <Redirect href="/home" />;
  }

  if (needsProfileCompletion(user) && !onCompleteProfile) {
    return <Redirect href="/student/complete-profile" />;
  }

  return (
    <Tabs
      screenListeners={tabScreenListeners}
      screenOptions={{
        ...screenOptions,
        lazy: true,
        freezeOnBlur: true,
      }}
      safeAreaInsets={useCurvedBar && !onCompleteProfile ? safeAreaInsets : undefined}
      tabBar={onCompleteProfile ? () => null : tvTabBar || useCurvedBar ? renderTabBar : undefined}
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
