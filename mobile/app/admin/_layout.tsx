import { useMemo } from 'react';
import { Tabs, Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppStatusBar } from '@/src/components/AppStatusBar';
import { LoadingView } from '@/src/components/LoadingView';
import { useAuth } from '@/src/lib/auth';
import { useStreamingTabBarOptions } from '@/src/navigation/useStreamingTabBarOptions';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';

export default function AdminLayout() {
  const { user, loading } = useAuth();
  const { screenOptions } = useStreamingTabBarOptions();

  const adminTabOptions = useMemo(
    () => {
      const baseStyle =
        typeof screenOptions.tabBarStyle === 'object' ? screenOptions.tabBarStyle : {};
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
    [screenOptions],
  );

  if (loading) {
    return <LoadingView label="Checking session…" />;
  }

  if (!user || user.role !== 'admin') {
    return <Redirect href="/home" />;
  }

  return (
    <>
      <AppStatusBar />
      <Tabs screenOptions={adminTabOptions}>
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
          tabBarLabel: 'Classes',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="school-outline" size={(size ?? 22) + 2} color={color} />
          ),
        }}
      />      <Tabs.Screen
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
      />      <Tabs.Screen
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
