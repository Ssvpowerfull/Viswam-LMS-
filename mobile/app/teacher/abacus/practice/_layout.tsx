import { Stack } from 'expo-router';

export default function TeacherLmsAbacusPracticeLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="digital" />
      <Stack.Screen name="physical" />
      <Stack.Screen name="teacher-tool" />
      <Stack.Screen name="results" />
    </Stack>
  );
}
