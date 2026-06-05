import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { videoPlayerScreenOptions } from '../../App';
import { LoadingView } from '@/src/components/LoadingView';
import { useAuth } from '@/src/lib/auth';
import { useRoleTabBarOptions } from '@/src/navigation/useRoleTabBarOptions';

export default function StudentLayout() {
  const { user, loading } = useAuth();
  const screenOptions = useRoleTabBarOptions();

  if (loading) {
    return <LoadingView label="Checking session…" />;
  }

  if (!user || user.role !== 'student') {
    return <Redirect href="/login" />;
  }

  return (
    <Tabs screenOptions={screenOptions}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Ionicons name="home" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="ott"
        options={{
          title: 'OTT',
          tabBarIcon: ({ color, size }) => <Ionicons name="play-circle" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="periods"
        options={{
          title: 'Periods',
          tabBarIcon: ({ color, size }) => <Ionicons name="time" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="learn"
        options={{
          title: 'Learn',
          tabBarIcon: ({ color, size }) => <Ionicons name="book" size={size} color={color} />,
        }}
      />
      <Tabs.Screen name="period/[id]" options={{ href: null }} />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => <Ionicons name="person" size={size} color={color} />,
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
