import { Stack } from 'expo-router';

export default function StudentLmsAbacusPracticeLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="digital" />
      <Stack.Screen name="physical" />
      <Stack.Screen name="assessment" />
      <Stack.Screen name="results" />
    </Stack>
  );
}
