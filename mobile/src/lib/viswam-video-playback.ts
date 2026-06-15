import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** expo-video + orientation lock can crash Expo Go on iOS — use WebView HTML5 instead. */
export function shouldUseWebVideoFallback(): boolean {
  return Platform.OS === 'ios';
}

export function isExpoGo(): boolean {
  return Constants.appOwnership === 'expo';
}
