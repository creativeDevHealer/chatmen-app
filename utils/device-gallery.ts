import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

export type PickedDeviceImage = {
  base64: string | null;
  fileName: string;
  height: number | null;
  id: string;
  mimeType: string;
  uri: string;
  width: number | null;
};

type PickImagesFromDeviceOptions = {
  includeBase64?: boolean;
  maxSelection: number;
  quality?: number;
};

export async function pickImagesFromDevice({
  includeBase64 = false,
  maxSelection,
  quality = 0.84,
}: PickImagesFromDeviceOptions): Promise<PickedDeviceImage[] | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: maxSelection > 1,
    selectionLimit: maxSelection,
    quality,
    base64: includeBase64,
    defaultTab: 'photos',
  });

  if (result.canceled || !result.assets?.length) {
    return null;
  }

  const pickedImages = result.assets.map<PickedDeviceImage>((asset, index) => ({
    base64: includeBase64 ? asset.base64 ?? null : null,
    fileName: asset.fileName ?? `screenshot-${index + 1}.jpg`,
    height: asset.height ?? null,
    id: asset.assetId ?? asset.uri,
    mimeType: asset.mimeType ?? guessMimeType(asset.fileName, asset.uri),
    uri: asset.uri,
    width: asset.width ?? null,
  }));

  if (includeBase64 && pickedImages.some((image) => !image.base64)) {
    Alert.alert(
      'Screenshots Unavailable',
      'Some selected screenshots could not be prepared. Please choose them again.',
    );
    return null;
  }

  return pickedImages;
}

function guessMimeType(fileName?: string | null, uri?: string) {
  const source = (fileName || uri || '').toLowerCase();

  if (source.endsWith('.png')) {
    return 'image/png';
  }

  if (source.endsWith('.webp')) {
    return 'image/webp';
  }

  return 'image/jpeg';
}
