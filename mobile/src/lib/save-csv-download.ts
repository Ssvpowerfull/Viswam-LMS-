import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const ANDROID_DOWNLOADS_DIR_KEY = 'superAdminCsvDownloadsDir';

/** `share` = system share sheet (best for templates). `downloads` = Android SAF → Downloads folder. */
export type CsvSaveStrategy = 'downloads' | 'share';

/** Save CSV on device - Android can write to Downloads or open share sheet; iOS uses share sheet. */
export async function saveCsvToDevice(
  filename: string,
  content: string,
  dialogTitle = 'Save CSV file',
  strategy: CsvSaveStrategy = 'downloads',
): Promise<void> {
  if (strategy === 'share') {
    await saveCsvViaShare(filename, content, dialogTitle);
    return;
  }

  if (Platform.OS === 'android') {
    try {
      await saveCsvAndroid(filename, content);
    } catch {
      await saveCsvViaShare(filename, content, dialogTitle);
    }
    return;
  }

  if (Platform.OS === 'ios') {
    await saveCsvViaShare(filename, content, dialogTitle);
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
      throw new Error('Downloads folder access was not granted.');
    }
    dirUri = perms.directoryUri;
    await AsyncStorage.setItem(ANDROID_DOWNLOADS_DIR_KEY, dirUri);
  }

  const baseName = (filename.replace(/\.csv$/i, '') || 'template').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');

  try {
    const fileUri = await SAF.createFileAsync(dirUri, `${baseName}.csv`, 'text/csv');
    await FileSystem.writeAsStringAsync(fileUri, `\uFEFF${content}`, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  } catch {
    await AsyncStorage.removeItem(ANDROID_DOWNLOADS_DIR_KEY);
    throw new Error('Save to Downloads failed.');
  }
}

async function saveCsvViaShare(filename: string, content: string, dialogTitle: string): Promise<void> {
  const fileName = filename.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'report.csv';
  const destName = fileName.toLowerCase().endsWith('.csv') ? fileName : `${fileName}.csv`;
  const dest = `${FileSystem.cacheDirectory}${destName}`;
  await FileSystem.writeAsStringAsync(dest, `\uFEFF${content}`, {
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
  }).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err || '');
    if (/cancel|dismiss|did not share/i.test(message)) return;
    throw err;
  });
}
