import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const ANDROID_DOWNLOADS_DIR_KEY = 'superAdminXlsxDownloadsDir';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Write a base64-encoded .xlsx workbook to device storage (Downloads on Android, share sheet elsewhere). */
export async function saveXlsxToDevice(
  filename: string,
  base64Content: string,
  dialogTitle = 'Save Excel report',
): Promise<void> {
  const baseName = filename.replace(/\.xlsx$/i, '') || 'report';
  const xlsxFilename = `${baseName}.xlsx`;

  if (Platform.OS === 'android') {
    try {
      await saveXlsxAndroid(base64Content, xlsxFilename);
      return;
    } catch {
      await shareXlsx(base64Content, xlsxFilename, dialogTitle);
      return;
    }
  }

  if (Platform.OS === 'ios') {
    await shareXlsx(base64Content, xlsxFilename, dialogTitle);
    return;
  }

  throw new Error('Download is only supported on Android and iOS.');
}

async function saveXlsxAndroid(base64Content: string, filename: string): Promise<void> {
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

  const baseName = filename.replace(/\.xlsx$/i, '') || 'report';

  try {
    const fileUri = await SAF.createFileAsync(dirUri, baseName, XLSX_MIME);
    await FileSystem.writeAsStringAsync(fileUri, base64Content, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    await AsyncStorage.removeItem(ANDROID_DOWNLOADS_DIR_KEY);
    throw new Error('Save to Downloads failed.');
  }
}

async function shareXlsx(base64Content: string, filename: string, dialogTitle: string): Promise<void> {
  const dest = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(dest, base64Content, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(dest, {
    mimeType: XLSX_MIME,
    UTI: 'org.openxmlformats.spreadsheetml.sheet',
    dialogTitle,
  });
}
