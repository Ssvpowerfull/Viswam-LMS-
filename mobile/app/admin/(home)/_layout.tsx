import { Stack } from 'expo-router';

const SCREEN_OPTIONS = { headerShown: false } as const;

/** Dashboard tab stack - home hub + in-tab paths drill-down (keeps Dashboard tab active). */
export default function AdminHomeStackLayout() {
  // Do not pass inline <Stack.Screen> children or inline screenOptions — new element
  // identities each render can schedule navigation state updates and infinite-loop.
  return <Stack screenOptions={SCREEN_OPTIONS} />;
}
