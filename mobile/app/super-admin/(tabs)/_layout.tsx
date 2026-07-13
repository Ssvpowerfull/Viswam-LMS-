import { Tabs, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ForceLightMode } from '@/src/components/super-admin/ForceLightMode';
import { SuperAdminSwiggyTabBar } from '@/src/components/super-admin/SuperAdminSwiggyTabBar';
import { openSuperAdminNativeModule } from '@/src/lib/super-admin-navigation';
import { prefetchSuperAdminPathsData } from '@/src/lib/paths-prefetch';

export default function SuperAdminTabsLayout() {
  const router = useRouter();

  useEffect(() => {
    prefetchSuperAdminPathsData();
  }, []);

  return (
    <ForceLightMode>
    <Tabs
      tabBar={(props) => <SuperAdminSwiggyTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color, size }) => <Ionicons name="grid" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="modules"
        options={{
          title: 'Modules',
          tabBarIcon: ({ color, size }) => <Ionicons name="apps" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="paths"
        options={{
          title: 'Paths',
          tabBarIcon: ({ color, size }) => <Ionicons name="library-outline" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="ott"
        options={{
          title: 'OTT',
          tabBarIcon: ({ color, size }) => <Ionicons name="play-circle" size={size} color={color} />,
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            openSuperAdminNativeModule(router, 'viswam-ott-studio');
          },
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          tabBarIcon: ({ color, size }) => <Ionicons name="person" size={size} color={color} />,
        }}
      />
    </Tabs>
    </ForceLightMode>
  );
}
