import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { videoPlayerScreenOptions } from '../../App';
import { LoadingView } from '@/src/components/LoadingView';
import { CustomTabBar } from '@/src/components/CustomTabBar';
import { useAuth } from '@/src/lib/auth';
import { useRoleTabBarOptions } from '@/src/navigation/useRoleTabBarOptions';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';

export default function StudentLayout() {
  const { user, loading } = useAuth();
  const { useCurvedBar, screenOptions, tvTabBar, center, safeAreaInsets } = useRoleTabBarOptions();

  if (loading) {
    return <LoadingView label="Checking session…" />;
  }

  if (!user || user.role !== 'student') {
    return <Redirect href="/home" />;
  }

  return (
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
