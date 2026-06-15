import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const ANDROID_DOWNLOADS_DIR_KEY = 'superAdminCsvDownloadsDir';

/** Save CSV on device — Android writes to Downloads (pick folder once); iOS exports in-app. */
export async function saveCsvToDevice(
  filename: string,
  content: string,
  iosDialogTitle = 'Save CSV file',
): Promise<void> {
  if (Platform.OS === 'android') {
    await saveCsvAndroid(filename, content);
    return;
  }

  if (Platform.OS === 'ios') {
    await saveCsvIos(filename, content, iosDialogTitle);
    return;
  }

  throw new Error('Download is only supported on Android and iOS.');
}

async function saveCsvAndroid(filename: string, content: string): Promise<void> {
  const SAF = FileSystem.StorageAccessFramework;
  if (!SAF?.requestDirectoryPermissionsAsync || !SAF?.createFileAsync) {
    throw new Error('File save is not supported on this Android version.');
  }

  let dirUri = await AsyncStorage.getItem(ANDROID_DOWNLOADS_DIR_KEY);
  if (!dirUri) {
    const downloadsHint =
      'content://com.android.externalstorage.documents/document/primary:Download';
    const perms = await SAF.requestDirectoryPermissionsAsync(downloadsHint);
    if (!perms.granted) {
      throw new Error('Allow folder access and choose Downloads to save the template.');
    }
    dirUri = perms.directoryUri;
    await AsyncStorage.setItem(ANDROID_DOWNLOADS_DIR_KEY, dirUri);
  }

  const baseName = filename.replace(/\.csv$/i, '') || 'schools-template';

  try {
    const fileUri = await SAF.createFileAsync(dirUri, baseName, 'text/csv');
    await FileSystem.writeAsStringAsync(fileUri, content, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  } catch {
    await AsyncStorage.removeItem(ANDROID_DOWNLOADS_DIR_KEY);
    throw new Error('Save failed. Tap Download again and re-select the Downloads folder.');
  }
}

async function saveCsvIos(filename: string, content: string, dialogTitle: string): Promise<void> {
  const dest = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(dest, content, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Sharing is not available on this device.');
  }

  await Sharing.shareAsync(dest, {
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
    dialogTitle,
  });
}
