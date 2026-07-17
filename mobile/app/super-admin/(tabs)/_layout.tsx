import { Tabs, useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ForceLightMode } from '@/src/components/super-admin/ForceLightMode';
import { SuperAdminSwiggyTabBar } from '@/src/components/super-admin/SuperAdminSwiggyTabBar';
import { TvRoleTabBar } from '@/src/navigation/TvRoleTabBar';
import { openSuperAdminNativeModule } from '@/src/lib/super-admin-navigation';
import { prefetchSuperAdminPathsData } from '@/src/lib/paths-prefetch';
import { superAdminCanAccessModule } from '@/src/lib/super-admin-access';
import { useAuth } from '@/src/lib/auth';

export default function SuperAdminTabsLayout() {
  const router = useRouter();
  const { user } = useAuth();
  const canPaths = superAdminCanAccessModule(user, 'subjects-and-content');
  const canOtt = superAdminCanAccessModule(user, 'viswam-ott-studio');

  useEffect(() => {
    if (canPaths) prefetchSuperAdminPathsData();
  }, [canPaths]);

  const hrefOpts = useMemo(
    () => ({
      paths: canPaths ? undefined : null,
      ott: canOtt ? undefined : null,
    }),
    [canPaths, canOtt],
  );

  return (
    <ForceLightMode>
      <Tabs
        tabBar={(props) =>
          Platform.isTV ? <TvRoleTabBar {...props} /> : <SuperAdminSwiggyTabBar {...props} />
        }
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
            href: hrefOpts.paths,
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="library-outline" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="ott"
          options={{
            title: 'OTT',
            href: hrefOpts.ott,
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="play-circle" size={size} color={color} />
            ),
          }}
          listeners={{
            tabPress: (e) => {
              if (!canOtt) {
                e.preventDefault();
                return;
              }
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
