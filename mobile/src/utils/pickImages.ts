import * as ImagePicker from 'expo-image-picker';
import type { UploadFile } from '../services/api';

let counter = 0;

/**
 * Opens the photo library and returns files ready for multipart upload.
 * quality < 1 makes iOS export JPEG (not HEIC), which the server accepts.
 */
export const pickImages = async (limit = 10): Promise<UploadFile[] | null> => {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return null;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: Math.max(1, limit),
    quality: 0.8,
  });
  if (result.canceled) return [];
  return result.assets.slice(0, limit).map((asset) => {
    const mime = asset.mimeType && asset.mimeType.startsWith('image/') ? asset.mimeType : 'image/jpeg';
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    counter += 1;
    // Unique name: the server matches the cover image by original filename.
    return { uri: asset.uri, type: mime, name: `photo-${Date.now()}-${counter}.${ext}` };
  });
};
