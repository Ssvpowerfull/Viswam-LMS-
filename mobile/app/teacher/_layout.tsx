import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppStatusBar } from '@/src/components/AppStatusBar';
import { LoadingView } from '@/src/components/LoadingView';
import { useAuth } from '@/src/lib/auth';
import { useStreamingTabBarOptions } from '@/src/navigation/useStreamingTabBarOptions';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';

export default function TeacherLayout() {
  const { user, loading } = useAuth();
  const screenOptions = useStreamingTabBarOptions();

  if (loading) {
    return <LoadingView label="Checking session…" />;
  }

  if (!user || user.role !== 'teacher') {
    return <Redirect href="/home" />;
  }

  return (
    <>
      <AppStatusBar />
      <Tabs screenOptions={screenOptions}>
      <Tabs.Screen
        name="(home)"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Ionicons name="home" size={size} color={color} />,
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
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="school-outline" size={size} color={color} />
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
        name="periods"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="downloads"
        options={{
          title: 'Downloads',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="download-outline" size={size} color={color} />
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
          tabBarIcon: ({ color, size }) => <Ionicons name="person" size={size} color={color} />,
        }}
      />
      <Tabs.Screen name="period/[id]" options={{ href: null }} />
      <Tabs.Screen name="subject/[id]" options={{ href: null }} />
    </Tabs>
    </>
  );
}
