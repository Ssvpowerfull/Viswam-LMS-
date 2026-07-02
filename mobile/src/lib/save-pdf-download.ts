import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const ANDROID_DOWNLOADS_DIR_KEY = 'superAdminPdfDownloadsDir';

export type PdfSaveStrategy = 'downloads' | 'share';

/** Generate PDF from HTML and save on device. */
export async function savePdfToDevice(
  filename: string,
  html: string,
  dialogTitle = 'Save PDF report',
  strategy: PdfSaveStrategy = 'downloads',
): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html });
  const baseName = filename.replace(/\.pdf$/i, '') || 'report';
  const pdfFilename = `${baseName}.pdf`;

  if (strategy === 'share') {
    await sharePdf(uri, pdfFilename, dialogTitle);
    return;
  }

  if (Platform.OS === 'android') {
    try {
      await savePdfAndroid(uri, pdfFilename);
      return;
    } catch {
      await sharePdf(uri, pdfFilename, dialogTitle);
      return;
    }
  }

  if (Platform.OS === 'ios') {
    await sharePdf(uri, pdfFilename, dialogTitle);
    return;
  }

  throw new Error('Download is only supported on Android and iOS.');
}

async function savePdfAndroid(sourceUri: string, filename: string): Promise<void> {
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

  const baseName = filename.replace(/\.pdf$/i, '') || 'report';

  try {
    const fileUri = await SAF.createFileAsync(dirUri, baseName, 'application/pdf');
    const base64 = await FileSystem.readAsStringAsync(sourceUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    await FileSystem.writeAsStringAsync(fileUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch {
    await AsyncStorage.removeItem(ANDROID_DOWNLOADS_DIR_KEY);
    throw new Error('Save to Downloads failed.');
  }
}

async function sharePdf(sourceUri: string, filename: string, dialogTitle: string): Promise<void> {
  const dest = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.copyAsync({ from: sourceUri, to: dest });
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(dest, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle,
  });
}
