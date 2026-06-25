import { Tabs, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CustomTabBar } from '@/src/components/CustomTabBar';
import { useTheme } from '@/src/design-system';
import { useCurvedTabBarOptions } from '@/src/navigation/useCurvedTabBarOptions';
import { hiddenTabBarStyle } from '@/src/navigation/tabBarVisibility';

export default function AbacusTeacherLayout() {
  const { theme } = useTheme();
  const pathname = usePathname();
  const onToolScreen = /\/tool\/?$/.test(pathname) || pathname.endsWith('/tool');
  const curved = useCurvedTabBarOptions({
    center: 'viswam',
    sceneBackgroundColor: theme.colors.background,
    tabBarColor: theme.colors.tabBar,
  });

  return (
    <Tabs
      screenOptions={{
        ...curved.screenOptions,
        tabBarStyle: onToolScreen
          ? hiddenTabBarStyle()
          : curved.screenOptions.tabBarStyle,
        sceneStyle: onToolScreen
          ? { backgroundColor: theme.colors.background }
          : curved.screenOptions.sceneStyle,
      }}
      safeAreaInsets={onToolScreen ? undefined : curved.safeAreaInsets}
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
      <Tabs.Screen
        name="teachers"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="students"
        options={{
          title: 'Students',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'people' : 'people-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="tool"
        options={{
          title: 'Tool',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'construct' : 'construct-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="practice"
        options={{
          title: 'Digital',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'calculator' : 'calculator-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="physical"
        options={{
          title: 'Physical',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'hand-left' : 'hand-left-outline'} size={22} color={color} />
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
