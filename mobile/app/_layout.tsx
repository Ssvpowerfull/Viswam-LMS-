import { AppUpdateGate } from '@/src/components/AppUpdateGate';
import { PushNotificationsBootstrap } from '@/src/components/PushNotificationsBootstrap';
import '@/src/lib/suppress-expo-go-noise';
import 'react-native-gesture-handler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Stack } from 'expo-router';
import Constants from 'expo-constants';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TvPointerProvider } from '@/src/components/tv/TvPointerContext';
import { TvPointerRoot } from '@/src/components/tv/TvPointerOverlay';
import { AuthProvider } from '@/src/lib/auth';
import { ThemeProvider } from '@/src/design-system';
import { defaultScreenOptions } from '../App';
import { Colors } from '@/constants/Colors';
import { AppStatusBar } from '@/src/components/AppStatusBar';
import { DeviceOrientationManager } from '@/src/components/DeviceOrientationManager';
import { MobilePendingProvider } from '@/src/components/ui/MobilePendingOverlay';
import { syncDefaultOrientation } from '@/src/lib/app-orientation';
import { ensureOttCastDiscovery } from '@/src/lib/ott-cast-discovery';
import { ensureOttDownloadLifecycle } from '@/src/lib/ott-offline';
import { disablePerfMonitorOverlay } from '@/src/lib/dev-perf';

disablePerfMonitorOverlay();

/** Expo Go often has no splash VC after Fast Refresh — calling hide/prevent throws. */
const isExpoGo = Constants.appOwnership === 'expo';

if (!isExpoGo) {
  void SplashScreen.preventAutoHideAsync().catch(() => undefined);
}

function RootNavigation() {
  return (
    <>
      <AppStatusBar />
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
    if (!isExpoGo) {
      void SplashScreen.hideAsync().catch(() => undefined);
    }
    disablePerfMonitorOverlay();
    ensureOttDownloadLifecycle();
    // Defer non-critical native work until after first paint.
    const timer = setTimeout(() => {
      void syncDefaultOrientation();
      void ensureOttCastDiscovery();
      disablePerfMonitorOverlay();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <PushNotificationsBootstrap />
            <MobilePendingProvider>
              <TvPointerProvider>
                <TvPointerRoot>
                  <AppUpdateGate>
                    <DeviceOrientationManager />
                    <RootNavigation />
                  </AppUpdateGate>
                </TvPointerRoot>
              </TvPointerProvider>
            </MobilePendingProvider>
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
