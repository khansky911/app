import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useFrameworkReady } from '@/hooks/useFrameworkReady';
import { AppProvider, useApp } from '@/context/AppContext';
import { LoadingScreen } from '@/screens/LoadingScreen';
import { StartupErrorScreen } from '@/screens/StartupErrorScreen';
import { OnboardingScreen } from '@/screens/OnboardingScreen';
import { LockScreen } from '@/screens/LockScreen';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useFrameworkReady();

  const [fontsLoaded, fontError] = useFonts({
    'Inter-Regular': Inter_400Regular,
    'Inter-Medium': Inter_500Medium,
    'Inter-SemiBold': Inter_600SemiBold,
    'Inter-Bold': Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppProvider>
          <RootNavigator />
        </AppProvider>
        <StatusBar style="dark" />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const { state, migrationError, retryStartup } = useApp();

  if (state === 'loading') {
    return <LoadingScreen />;
  }

  if (state === 'migration_error') {
    return (
      <StartupErrorScreen message={migrationError} onRetry={retryStartup} />
    );
  }

  if (state === 'onboarding') {
    return <OnboardingScreen />;
  }

  if (state === 'locked') {
    return <LockScreen />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="thaan/[id]"
        options={{ presentation: 'card', headerShown: false }}
      />
      <Stack.Screen
        name="receipt"
        options={{ presentation: 'modal', headerShown: false }}
      />
      <Stack.Screen name="+not-found" />
    </Stack>
  );
}
