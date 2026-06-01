import { Stack } from 'expo-router';

export default function AbacusLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="teacher" />
      <Stack.Screen name="student" />
    </Stack>
  );
}
