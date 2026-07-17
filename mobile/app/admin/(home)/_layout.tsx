import { Stack } from 'expo-router';

/** Dashboard tab stack - home hub + in-tab paths drill-down (keeps Dashboard tab active). */
export default function AdminHomeStackLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="paths" />
    </Stack>
  );
}
