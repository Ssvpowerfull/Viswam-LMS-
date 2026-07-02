import { Stack } from 'expo-router';

export default function TeacherLmsAbacusLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="practice" />
      <Stack.Screen name="physical" />
      <Stack.Screen name="tool" />
      <Stack.Screen name="about" />
    </Stack>
  );
}
