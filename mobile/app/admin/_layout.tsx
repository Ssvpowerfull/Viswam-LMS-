import { useCallback } from 'react';
import type { ComponentProps } from 'react';
import { Tabs, Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppStatusBar } from '@/src/components/AppStatusBar';
import { LoadingView } from '@/src/components/LoadingView';
import { CustomTabBar } from '@/src/components/CustomTabBar';
import { useAuth } from '@/src/lib/auth';
import { useStreamingTabBarOptions } from '@/src/navigation/useStreamingTabBarOptions';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';

export default function AdminLayout() {
  const { user, loading } = useAuth();
  const { useGlassBar, screenOptions, tvTabBar, center, safeAreaInsets } = useStreamingTabBarOptions();

  const renderTabBar = useCallback(
    (props: ComponentProps<typeof CustomTabBar>) => {
      if (tvTabBar) {
        const TvBar = tvTabBar;
        return <TvBar {...props} />;
      }
      if (useGlassBar) return <CustomTabBar {...props} center={center} />;
      return null;
    },
    [center, tvTabBar, useGlassBar],
  );

  if (loading && !user) {
    return <LoadingView label="Checking session…" />;
  }

  if (!user || user.role !== 'admin') {
    return <Redirect href="/home" />;
  }

  return (
    <>
      <AppStatusBar />
      <Tabs
        screenOptions={{
          ...screenOptions,
          lazy: true,
          freezeOnBlur: true,
        }}
        safeAreaInsets={useGlassBar ? safeAreaInsets : undefined}
        tabBar={tvTabBar || useGlassBar ? renderTabBar : undefined}
      >
        <Tabs.Screen
          name="(home)"
          options={{
            title: 'Dashboard',
            tabBarLabel: 'Home',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'grid' : 'grid-outline'} size={20} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="teachers"
          options={{
            title: 'Teachers',
            tabBarLabel: 'Teachers',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'people' : 'people-outline'} size={20} color={color} />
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
          name="learning-paths"
          options={{
            title: MY_CLASSES_LABEL,
            tabBarLabel: MY_CLASSES_LABEL,
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'school' : 'school-outline'} size={20} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="ott"
          options={{
            href: null,
          }}
        />
        <Tabs.Screen
          name="search"
          options={{
            title: 'Search',
            tabBarLabel: 'Search',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'search' : 'search-outline'} size={20} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="downloads"
          options={{
            title: 'Downloads',
            tabBarLabel: 'Download',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'download' : 'download-outline'} size={20} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="daily-dose"
          options={{
            title: 'Daily Dose',
            tabBarLabel: 'Daily Dose',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'sunny' : 'sunny-outline'} size={20} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="classes"
          options={{
            href: null,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Account',
            href: null,
          }}
        />
        <Tabs.Screen name="period/[id]" options={{ href: null }} />
      </Tabs>
    </>
  );
}
