import { Tabs, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/src/theme';
import {
  TEACHER_TAB_ICON_SIZE,
  teacherTabBarBottomInset,
  teacherTabBarStyle,
} from '@/src/lib/abacus/teacher-tab-bar';

export default function AbacusTeacherLayout() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const tabBarBottom = teacherTabBarBottomInset(insets.bottom);
  const onToolScreen = /\/tool\/?$/.test(pathname) || pathname.endsWith('/tool');

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: teacherTabBarStyle(tabBarBottom, onToolScreen ? 'hidden' : 'default'),
        tabBarActiveTintColor: colors.emerald,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 9, fontWeight: '600', marginBottom: 1 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Overview',
          tabBarIcon: ({ color }) => (
            <Ionicons name="grid-outline" size={TEACHER_TAB_ICON_SIZE} color={color} />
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
          tabBarIcon: ({ color }) => (
            <Ionicons name="people-outline" size={TEACHER_TAB_ICON_SIZE} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="tool"
        options={{
          title: 'Tool',
          tabBarIcon: ({ color }) => (
            <Ionicons name="construct-outline" size={TEACHER_TAB_ICON_SIZE} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="practice"
        options={{
          title: 'Digital',
          tabBarIcon: ({ color }) => (
            <Ionicons name="calculator-outline" size={TEACHER_TAB_ICON_SIZE} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="physical"
        options={{
          title: 'Physical',
          tabBarIcon: ({ color }) => (
            <Ionicons name="hand-left-outline" size={TEACHER_TAB_ICON_SIZE} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="about"
        options={{
          title: 'About',
          tabBarIcon: ({ color }) => (
            <Ionicons name="book-outline" size={TEACHER_TAB_ICON_SIZE} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
