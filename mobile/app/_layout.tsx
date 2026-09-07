import { AppUpdateGate } from '@/src/components/AppUpdateGate';
import { PushNotificationsBootstrap } from '@/src/components/PushNotificationsBootstrap';
import '@/src/lib/suppress-expo-go-noise';
import 'react-native-gesture-handler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import Constants from 'expo-constants';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TvPointerProvider } from '@/src/components/tv/TvPointerContext';
import { TvPointerRoot } from '@/src/components/tv/TvPointerOverlay';
import { AuthProvider } from '@/src/lib/auth';
import { ModuleUsageTracker } from '@/src/components/ModuleUsageTracker';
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

/**
 * Root-level crash guard. expo-router wraps the whole app in a Try/catch and
 * renders this instead of letting a render-time exception close the app.
 * Without this, any uncaught error anywhere in the tree kills the process.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={errorStyles.container}>
      <Text style={errorStyles.title}>Something went wrong</Text>
      <Text style={errorStyles.message}>{error.message}</Text>
      <Pressable style={errorStyles.button} onPress={retry}>
        <Text style={errorStyles.buttonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: Colors.background,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: 8,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginBottom: 20,
    textAlign: 'center',
  },
  button: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },
  buttonText: {
    color: Colors.primaryForeground,
    fontWeight: '700',
  },
});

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
    // Lock landscape on IFP / TV before first interactive frame; retry — some
    // boxes report portrait metrics until after the first layout pass.
    void syncDefaultOrientation();
    const t0 = setTimeout(() => void syncDefaultOrientation(), 0);
    const t1 = setTimeout(() => void syncDefaultOrientation(), 500);
    const t2 = setTimeout(() => {
      void syncDefaultOrientation();
      void ensureOttCastDiscovery();
      disablePerfMonitorOverlay();
    }, 1500);
    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <ModuleUsageTracker>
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
            </ModuleUsageTracker>
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
