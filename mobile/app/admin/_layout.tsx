import { useMemo, useCallback } from 'react';
import type { ComponentProps } from 'react';
import type { ViewStyle } from 'react-native';
import { Tabs, Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppStatusBar } from '@/src/components/AppStatusBar';
import { LoadingView } from '@/src/components/LoadingView';
import { CustomTabBar } from '@/src/components/CustomTabBar';
import { useMobilePending } from '@/src/components/ui/MobilePendingOverlay';
import { useAuth } from '@/src/lib/auth';
import { useStreamingTabBarOptions } from '@/src/navigation/useStreamingTabBarOptions';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';

export default function AdminLayout() {
  const { user, loading } = useAuth();
  const { useCurvedBar, screenOptions, tvTabBar, center, safeAreaInsets } = useStreamingTabBarOptions();
  const { runPending } = useMobilePending();

  const renderTabBar = useCallback(
    (props: ComponentProps<typeof CustomTabBar>) => {
      if (tvTabBar) {
        const TvBar = tvTabBar;
        return <TvBar {...props} />;
      }
      if (useCurvedBar) return <CustomTabBar {...props} center={center} />;
      return null;
    },
    [center, tvTabBar, useCurvedBar],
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

  const adminTabOptions = useMemo(
    () => {
      if (tvTabBar) return screenOptions;
      const rawTabBarStyle = screenOptions.tabBarStyle;
      const baseStyle: ViewStyle =
        typeof rawTabBarStyle === 'object' && rawTabBarStyle !== null && !Array.isArray(rawTabBarStyle)
          ? rawTabBarStyle
          : {};
      return {
        ...screenOptions,
        tabBarAllowFontScaling: false,
        tabBarStyle: {
          ...baseStyle,
          height: typeof baseStyle.height === 'number' ? baseStyle.height + 6 : undefined,
          paddingTop: 4,
        },
        tabBarLabelStyle: {
          ...(typeof screenOptions.tabBarLabelStyle === 'object'
            ? screenOptions.tabBarLabelStyle
            : {}),
          fontSize: 11,
          letterSpacing: 0,
          marginTop: 0,
        },
        tabBarIconStyle: { marginBottom: 2 },
      };
    },
    [screenOptions, tvTabBar],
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
        screenListeners={tabScreenListeners}
        screenOptions={{
          ...adminTabOptions,
          lazy: true,
          freezeOnBlur: true,
        }}
        safeAreaInsets={useCurvedBar ? safeAreaInsets : undefined}
        tabBar={tvTabBar || useCurvedBar ? renderTabBar : undefined}
      >
      <Tabs.Screen
        name="(home)"
        options={{
          title: 'Dashboard',
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, size }) => <Ionicons name="grid" size={(size ?? 22) + 2} color={color} />,
        }}
      />
      <Tabs.Screen
        name="teachers"
        options={{
          title: 'Teachers',
          tabBarLabel: 'Teachers',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="people-outline" size={(size ?? 22) + 2} color={color} />
          ),
        }}
      />      <Tabs.Screen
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
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="school-outline" size={(size ?? 22) + 2} color={color} />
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
        name="downloads"
        options={{
          title: 'Downloads',
          tabBarLabel: 'Download',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="download-outline" size={(size ?? 22) + 2} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="daily-dose"
        options={{
          title: 'Daily Dose',
          tabBarLabel: 'Daily Dose',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="sunny-outline" size={(size ?? 22) + 2} color={color} />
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
          tabBarIcon: ({ color, size }) => <Ionicons name="person" size={(size ?? 22) + 2} color={color} />,
        }}
      />
      <Tabs.Screen name="period/[id]" options={{ href: null }} />
    </Tabs>
    </>
  );
}
