import { Redirect, Tabs } from 'expo-router';
import { useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { AppStatusBar } from '@/src/components/AppStatusBar';
import { LoadingView } from '@/src/components/LoadingView';
import { CustomTabBar } from '@/src/components/CustomTabBar';
import { useAuth } from '@/src/lib/auth';
import { useStreamingTabBarOptions } from '@/src/navigation/useStreamingTabBarOptions';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';
import { prefetchPathsBrowseData } from '@/src/lib/paths-prefetch';

export default function TeacherLayout() {
  const { user, loading } = useAuth();
  const { useCurvedBar, screenOptions, tvTabBar, center, safeAreaInsets } = useStreamingTabBarOptions();

  useEffect(() => {
    prefetchPathsBrowseData('teacher');
  }, []);

  if (loading) {
    return <LoadingView label="Checking session…" />;
  }

  if (!user || user.role !== 'teacher') {
    return <Redirect href="/home" />;
  }

  return (
    <>
      <AppStatusBar />
      <Tabs
        screenOptions={screenOptions}
        safeAreaInsets={useCurvedBar ? safeAreaInsets : undefined}
        tabBar={
          tvTabBar
            ? (props) => {
                const TvBar = tvTabBar;
                return <TvBar {...props} />;
              }
            : useCurvedBar
              ? (props) => <CustomTabBar {...props} center={center} />
              : undefined
        }
      >
        <Tabs.Screen
          name="(home)"
          options={{
            title: 'Home',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'home' : 'home-outline'} size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="content"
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
              <Ionicons name={focused ? 'school' : 'school-outline'} size={22} color={color} />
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
        <Tabs.Screen name="abacus" options={{ href: null }} />
        <Tabs.Screen
          name="ott"
          options={{
            href: null,
          }}
        />
        <Tabs.Screen
          name="periods"
          options={{
            href: null,
          }}
        />
        <Tabs.Screen
          name="downloads"
          options={{
            title: 'Downloads',
            tabBarLabel: 'Download',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'download' : 'download-outline'} size={22} color={color} />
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
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? 'person' : 'person-outline'} size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen name="period/[id]" options={{ href: null }} />
        <Tabs.Screen name="subject/[id]" options={{ href: null }} />
      </Tabs>
    </>
  );
}
