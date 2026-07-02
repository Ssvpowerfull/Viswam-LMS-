import { Stack } from 'expo-router';

export default function StudentLmsAbacusLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="practice" />
      <Stack.Screen name="physical" />
      <Stack.Screen name="assessment" />
      <Stack.Screen name="about" />
    </Stack>
  );
}
