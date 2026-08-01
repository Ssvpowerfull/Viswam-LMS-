import { Stack } from 'expo-router';

export default function AdminLmsAbacusLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="about" />
      <Stack.Screen name="videos" />
    </Stack>
  );
}
