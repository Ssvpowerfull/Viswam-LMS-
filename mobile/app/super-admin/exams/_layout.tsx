import { Stack } from 'expo-router';

export default function SuperAdminExamsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="create" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="[examId]" options={{ animation: 'slide_from_right' }} />
    </Stack>
  );
}
