import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CustomTabBar } from '@/src/components/CustomTabBar';
import { useAuth } from '@/src/lib/auth';
import { isLmsAbacusEmbed } from '@/src/lib/product-access';
import { useTheme } from '@/src/design-system';
import { useCurvedTabBarOptions } from '@/src/navigation/useCurvedTabBarOptions';
import { HIDDEN_TAB_ITEM } from '@/src/navigation/hidden-tab-screen';

const hidden = HIDDEN_TAB_ITEM;

export default function AbacusStudentLayout() {
  const { user } = useAuth();
  const lmsEmbed = isLmsAbacusEmbed(user);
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
        options={
          lmsEmbed
            ? hidden
            : {
                title: 'Overview',
                tabBarIcon: ({ color, focused }) => (
                  <Ionicons name={focused ? 'grid' : 'grid-outline'} size={22} color={color} />
                ),
              }
        }
      />
      <Tabs.Screen name="practice" options={hidden} />
      <Tabs.Screen name="physical" options={hidden} />
      <Tabs.Screen name="assessment" options={hidden} />
      <Tabs.Screen
        name="results"
        options={
          lmsEmbed
            ? hidden
            : {
                title: 'Results',
                tabBarIcon: ({ color, focused }) => (
                  <Ionicons name={focused ? 'bar-chart' : 'bar-chart-outline'} size={22} color={color} />
                ),
              }
        }
      />
      <Tabs.Screen
        name="profile"
        options={
          lmsEmbed
            ? hidden
            : {
                title: 'Profile',
                tabBarIcon: ({ color, focused }) => (
                  <Ionicons name={focused ? 'person' : 'person-outline'} size={22} color={color} />
                ),
              }
        }
      />
      <Tabs.Screen
        name="about"
        options={
          lmsEmbed
            ? hidden
            : {
                title: 'About',
                tabBarIcon: ({ color, focused }) => (
                  <Ionicons name={focused ? 'book' : 'book-outline'} size={22} color={color} />
                ),
              }
        }
      />
    </Tabs>
  );
}
