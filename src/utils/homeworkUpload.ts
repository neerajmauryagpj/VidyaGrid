import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '@/services/supabase';

export const HOMEWORK_BUCKET = 'homework-files';
export const MAX_HOMEWORK_PHOTO_BYTES = 150 * 1024; // 150 KB max per photo

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = (() => {
  const table = new Uint8Array(256);
  for (let i = 0; i < B64_CHARS.length; i++) {
    table[B64_CHARS.charCodeAt(i)] = i;
  }
  return table;
})();

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  let len = clean.length;
  while (len > 0 && clean[len - 1] === '=') len--;
  const outLen = Math.floor((len * 3) / 4);
  const bytes = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const a = B64_LOOKUP[clean.charCodeAt(i)];
    const b = i + 1 < len ? B64_LOOKUP[clean.charCodeAt(i + 1)] : 0;
    const c = i + 2 < len ? B64_LOOKUP[clean.charCodeAt(i + 2)] : 0;
    const d = i + 3 < len ? B64_LOOKUP[clean.charCodeAt(i + 3)] : 0;
    if (p < outLen) bytes[p++] = (a << 2) | (b >> 4);
    if (p < outLen) bytes[p++] = ((b & 15) << 4) | (c >> 2);
    if (p < outLen) bytes[p++] = ((c & 3) << 6) | d;
  }
  return bytes;
}

/**
 * Picks a homework photo from camera or gallery with crop/adjust enabled.
 */
export async function pickHomeworkPhoto(source: 'camera' | 'gallery'): Promise<string | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Camera permission is required to capture your homework photo.');
    }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 1,
      exif: false,
    });
    if (res.canceled || !res.assets?.[0]?.uri) return null;
    return res.assets[0].uri;
  }

  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Photo gallery permission is required to attach a homework photo.');
  }
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 1,
    exif: false,
  });
  if (res.canceled || !res.assets?.[0]?.uri) return null;
  return res.assets[0].uri;
}

/**
 * Compresses a homework page photo as JPEG <= 150 KB keeping handwriting readable.
 */
export async function compressHomeworkPhoto(localUri: string): Promise<{
  uri: string;
  bytes: Uint8Array;
  sizeBytes: number;
}> {
  const dimensionSteps = [1024, 860, 720, 600, 480];
  const qualitySteps = [0.76, 0.64, 0.52, 0.4, 0.28, 0.2];

  let last: { uri: string; bytes: Uint8Array; sizeBytes: number } | null = null;

  for (const width of dimensionSteps) {
    for (const quality of qualitySteps) {
      const manipulated = await manipulateAsync(
        localUri,
        [{ resize: { width } }],
        { compress: quality, format: SaveFormat.JPEG, base64: true }
      );
      if (!manipulated.base64) {
        throw new Error('Could not read the processed homework image.');
      }
      const bytes = base64ToUint8Array(manipulated.base64);
      last = { uri: manipulated.uri, bytes, sizeBytes: bytes.byteLength };
      if (bytes.byteLength <= MAX_HOMEWORK_PHOTO_BYTES) {
        return last;
      }
    }
  }

  if (last) return last;
  throw new Error('Could not process the selected homework photo.');
}

/**
 * Uploads a homework attachment under <authUserId>/<homeworkId>-<ts>.jpg (matches RLS policy).
 */
export async function uploadHomeworkAttachment(params: {
  authUserId: string;
  homeworkId: string;
  localUri: string;
  previousPath?: string | null;
}): Promise<{ path: string; sizeBytes: number }> {
  const compressed = await compressHomeworkPhoto(params.localUri);
  if (compressed.sizeBytes > MAX_HOMEWORK_PHOTO_BYTES) {
    throw new Error('Photo is still larger than 150 KB. Please crop closer or choose a clearer photo.');
  }

  const filePath = `${params.authUserId}/${params.homeworkId}-${Date.now()}.jpg`;

  const { error } = await supabase.storage
    .from(HOMEWORK_BUCKET)
    .upload(filePath, compressed.bytes, {
      contentType: 'image/jpeg',
      upsert: true,
      cacheControl: '31536000',
    });
  if (error) throw error;

  if (params.previousPath && params.previousPath !== filePath && !/^https?:\/\//i.test(params.previousPath)) {
    void supabase.storage.from(HOMEWORK_BUCKET).remove([params.previousPath]).catch(() => {});
  }

  return { path: filePath, sizeBytes: compressed.sizeBytes };
}

/**
 * Generates a temporary signed URL to view a private homework attachment.
 */
export async function getHomeworkAttachmentUrl(filePath: string): Promise<string> {
  if (/^https?:\/\//i.test(filePath)) return filePath;
  const { data, error } = await supabase.storage
    .from(HOMEWORK_BUCKET)
    .createSignedUrl(filePath, 3600);
  if (error || !data?.signedUrl) {
    throw error ?? new Error('Unable to open attached file.');
  }
  return data.signedUrl;
}
