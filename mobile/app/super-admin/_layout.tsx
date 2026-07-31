import { Stack } from 'expo-router';
import { ForceLightMode } from '@/src/components/super-admin/ForceLightMode';

/** Tabs for main sections; module web screens open full-screen (no duplicate bottom bars). */
export default function SuperAdminRootLayout() {
  return (
    <ForceLightMode>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="web/[view]" options={{ presentation: 'card', animation: 'slide_from_right' }} />
        <Stack.Screen name="schools" />
        <Stack.Screen name="schools/[id]" />
        <Stack.Screen name="products" />
        <Stack.Screen name="program-covers" />
        <Stack.Screen name="periods" />
        <Stack.Screen name="analytics" />
        <Stack.Screen name="analytics/[schoolId]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="subscriptions" />
        <Stack.Screen name="calendar" />
        <Stack.Screen name="daily-dose" />
        <Stack.Screen name="banners" />
        <Stack.Screen name="content" />
        <Stack.Screen name="ott-studio" />
        <Stack.Screen name="ott-access" />
        <Stack.Screen name="quota-requests" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="operators" />
        <Stack.Screen name="exams" />
        <Stack.Screen name="omr" />
      </Stack>
    </ForceLightMode>
  );
}
