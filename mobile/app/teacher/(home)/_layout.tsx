import { Stack } from 'expo-router';

const SCREEN_OPTIONS = { headerShown: false } as const;

/** Home tab stack - dashboard + in-tab paths drill-down (keeps Home tab active). */
export default function TeacherHomeStackLayout() {
  // Do not pass inline <Stack.Screen> children or inline screenOptions — new element
  // identities each render can schedule navigation state updates and infinite-loop.
  return <Stack screenOptions={SCREEN_OPTIONS} />;
}
