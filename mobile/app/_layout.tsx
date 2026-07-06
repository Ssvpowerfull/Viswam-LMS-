import { AppUpdateGate } from '@/src/components/AppUpdateGate';
import '@/src/lib/suppress-expo-go-noise';
import 'react-native-gesture-handler';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '@/src/lib/auth';
import { ThemeProvider } from '@/src/design-system';
import { defaultScreenOptions } from '../App';
import { Colors } from '@/constants/Colors';
import { DeviceOrientationManager } from '@/src/components/DeviceOrientationManager';
import { syncDefaultOrientation } from '@/src/lib/app-orientation';

SplashScreen.preventAutoHideAsync();

function RootNavigation() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          ...defaultScreenOptions,
          headerStyle: { backgroundColor: Colors.surface },
          headerTintColor: Colors.primary,
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="home" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="choose-product" options={{ headerShown: false }} />
        <Stack.Screen name="design-system" options={{ headerShown: false }} />
        <Stack.Screen name="student" options={{ headerShown: false }} />
        <Stack.Screen name="admin" options={{ headerShown: false }} />
        <Stack.Screen name="teacher" options={{ headerShown: false }} />
        <Stack.Screen name="super-admin" options={{ headerShown: false }} />
        <Stack.Screen name="abacus" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
    const timer = setTimeout(() => {
      void syncDefaultOrientation();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <AppUpdateGate>
            <DeviceOrientationManager />
            <RootNavigation />
          </AppUpdateGate>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
