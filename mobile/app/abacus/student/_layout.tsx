import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CustomTabBar } from '@/src/components/CustomTabBar';
import { useTheme } from '@/src/design-system';
import { useCurvedTabBarOptions } from '@/src/navigation/useCurvedTabBarOptions';

export default function AbacusStudentLayout() {
  const { theme } = useTheme();
  const curved = useCurvedTabBarOptions({
    center: 'viswam',
    sceneBackgroundColor: theme.colors.background,
    tabBarColor: theme.colors.tabBar,
  });

  return (
    <Tabs
      screenOptions={curved.screenOptions}
      safeAreaInsets={curved.safeAreaInsets}
      tabBar={(props) => <CustomTabBar {...props} center="viswam" />}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Overview',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'grid' : 'grid-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen name="practice" options={{ href: null }} />
      <Tabs.Screen name="physical" options={{ href: null }} />
      <Tabs.Screen name="assessment" options={{ href: null }} />
      <Tabs.Screen
        name="results"
        options={{
          title: 'Results',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'bar-chart' : 'bar-chart-outline'} size={22} color={color} />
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
        name="about"
        options={{
          title: 'About',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'book' : 'book-outline'} size={22} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
