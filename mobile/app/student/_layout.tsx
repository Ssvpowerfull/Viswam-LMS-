import { Redirect, Tabs, usePathname } from 'expo-router';
import type { ComponentProps } from 'react';
import { useCallback, useMemo } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { videoPlayerScreenOptions } from '../../App';
import { LoadingView } from '@/src/components/LoadingView';
import { CustomTabBar } from '@/src/components/CustomTabBar';
import { useAuth } from '@/src/lib/auth';
import { useRoleTabBarOptions } from '@/src/navigation/useRoleTabBarOptions';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';
import { needsProfileCompletion } from '@/src/lib/product-access';
import { HIDDEN_TAB_ITEM } from '@/src/navigation/hidden-tab-screen';
import { useExamTaking } from '@/src/lib/exam-taking';

export default function StudentLayout() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const { useGlassBar, screenOptions, tvTabBar, center, safeAreaInsets } = useRoleTabBarOptions();

  const onCompleteProfile = pathname.includes('complete-profile');
  const examTaking = useExamTaking();
  const hideTabBar = onCompleteProfile || pathname.includes('/omr') || examTaking;

  const renderTabBar = useCallback(
    (props: ComponentProps<typeof CustomTabBar>) => {
      if (hideTabBar) return null;
      if (tvTabBar) {
        const TvBar = tvTabBar;
        return <TvBar {...props} />;
      }
      if (useGlassBar) return <CustomTabBar {...props} center={center} />;
      return null;
    },
    [center, hideTabBar, tvTabBar, useGlassBar],
  );

  const tabsScreenOptions = useMemo(
    () => ({
      ...screenOptions,
      lazy: true,
      freezeOnBlur: false,
    }),
    [screenOptions],
  );

  if (loading && !user) {
    return <LoadingView label="Checking session…" />;
  }

  if (!user || user.role !== 'student') {
    return <Redirect href="/home" />;
  }

  if (needsProfileCompletion(user) && !onCompleteProfile) {
    return <Redirect href="/student/complete-profile" />;
  }

  return (
    <Tabs
      screenOptions={tabsScreenOptions}
      safeAreaInsets={useGlassBar && !hideTabBar ? safeAreaInsets : undefined}
      tabBar={hideTabBar || tvTabBar || useGlassBar ? renderTabBar : undefined}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={20} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="learn"
        options={{
          title: MY_CLASSES_LABEL,
          tabBarLabel: MY_CLASSES_LABEL,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'school' : 'school-outline'} size={20} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="daily-dose"
        options={{
          title: 'Daily Dose',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'sunny' : 'sunny-outline'} size={20} color={color} />
          ),
        }}
      />
      <Tabs.Screen name="ott" options={HIDDEN_TAB_ITEM} />
      <Tabs.Screen name="periods" options={HIDDEN_TAB_ITEM} />
      <Tabs.Screen name="search" options={HIDDEN_TAB_ITEM} />
      <Tabs.Screen name="abacus" options={HIDDEN_TAB_ITEM} />
      <Tabs.Screen name="period/[id]" options={HIDDEN_TAB_ITEM} />
      <Tabs.Screen name="subject/[id]" options={HIDDEN_TAB_ITEM} />
      <Tabs.Screen
        name="exams"
        options={{
          title: 'Exams',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'document-text' : 'document-text-outline'} size={20} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="downloads"
        options={{
          title: 'Downloads',
          tabBarLabel: 'Downloads',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'download' : 'download-outline'} size={20} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Account',
          tabBarLabel: 'Account',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={20} color={color} />
          ),
        }}
      />
      <Tabs.Screen name="complete-profile" options={HIDDEN_TAB_ITEM} />
      <Tabs.Screen name="omr" options={{ title: 'OMR Results', ...HIDDEN_TAB_ITEM }} />
      <Tabs.Screen
        name="watch/[id]"
        options={{
          ...HIDDEN_TAB_ITEM,
          ...videoPlayerScreenOptions,
          title: 'Video',
        }}
      />
    </Tabs>
  );
}
