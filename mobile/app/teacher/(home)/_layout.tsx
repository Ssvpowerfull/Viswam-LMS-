import { Stack } from 'expo-router';

/** Home tab stack — dashboard + in-tab paths drill-down (keeps Home tab active). */
export default function TeacherHomeStackLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="paths" />
    </Stack>
  );
}
