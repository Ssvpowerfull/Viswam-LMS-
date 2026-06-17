import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** WebView HTML5 fallback only in iOS Expo Go (native expo-video + fullscreen in dev/EAS builds). */
export function shouldUseWebVideoFallback(): boolean {
  return Platform.OS === 'ios' && Constants.appOwnership === 'expo';
}

export function isExpoGo(): boolean {
  return Constants.appOwnership === 'expo';
}
