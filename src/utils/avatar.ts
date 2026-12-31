import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '@/services/supabase';

export const AVATAR_BUCKET = 'user-avatars';
export const MAX_AVATAR_BYTES = 40 * 1024; // 40 KB max upload size

export interface CompressedAvatar {
  uri: string;
  sizeBytes: number;
  width: number;
  height: number;
  bytes: Uint8Array;
}

/**
 * Returns the public URL for a stored profile avatar path, or null if empty.
 */
export function getAvatarPublicUrl(avatarPath: string | null | undefined): string | null {
  if (!avatarPath) return null;
  if (/^https?:\/\//i.test(avatarPath)) return avatarPath;
  const { data } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(avatarPath);
  return data?.publicUrl ?? null;
}

/**
 * Opens either the camera or photo library with native 1:1 crop/adjust UI enabled.
 * Returns the cropped local image URI, or null if the user cancelled.
 */
export async function pickProfilePhoto(source: 'camera' | 'gallery'): Promise<string | null> {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Camera permission is required to take a profile photo.');
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
      exif: false,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return null;
    return result.assets[0].uri;
  }

  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Photo gallery permission is required to choose a profile photo.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets?.[0]?.uri) return null;
  return result.assets[0].uri;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = (() => {
  const table = new Uint8Array(256);
  for (let i = 0; i < B64_CHARS.length; i++) {
    table[B64_CHARS.charCodeAt(i)] = i;
  }
  return table;
})();

/**
 * Pure-JS base64 decoder safe across Hermes (Android/iOS), JSC, Node, and Web.
 */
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
 * Resizes and iteratively compresses the image as JPEG until it is <= 40 KB.
 * Uses base64 output directly from ImageManipulator to avoid Android file:// fetch issues.
 */
export async function compressAvatarToMax40Kb(localUri: string): Promise<CompressedAvatar> {
  const dimensionSteps = [400, 320, 256, 192, 160];
  const qualitySteps = [0.72, 0.58, 0.45, 0.34, 0.24, 0.16];

  let lastResult: CompressedAvatar | null = null;

  for (const dim of dimensionSteps) {
    for (const quality of qualitySteps) {
      const manipulated = await manipulateAsync(
        localUri,
        [{ resize: { width: dim } }],
        { compress: quality, format: SaveFormat.JPEG, base64: true }
      );
      if (!manipulated.base64) {
        throw new Error('Could not read the processed image data.');
      }
      const bytes = base64ToUint8Array(manipulated.base64);
      lastResult = {
        uri: manipulated.uri,
        sizeBytes: bytes.byteLength,
        width: manipulated.width,
        height: manipulated.height,
        bytes,
      };
      if (bytes.byteLength <= MAX_AVATAR_BYTES) {
        return lastResult;
      }
    }
  }

  if (lastResult) return lastResult;
  throw new Error('Could not process the selected image.');
}

/**
 * Compresses the avatar to <= 40 KB, uploads to Supabase Storage, removes the
 * previous avatar best-effort, and updates public.profiles.avatar_path.
 */
export async function uploadProfileAvatar(params: {
  authUserId: string;
  profileId: string;
  localUri: string;
  previousPath?: string | null;
}): Promise<{ path: string; publicUrl: string | null; sizeBytes: number }> {
  const compressed = await compressAvatarToMax40Kb(params.localUri);
  if (compressed.sizeBytes > MAX_AVATAR_BYTES) {
    throw new Error('Image is still larger than 40 KB after compression. Please try another photo.');
  }

  const filePath = `${params.authUserId}/avatar-${Date.now()}.jpg`;

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(filePath, compressed.bytes, {
      contentType: 'image/jpeg',
      upsert: true,
      cacheControl: '31536000',
    });

  if (uploadError) throw uploadError;

  const { error: profileError } = await supabase
    .from('profiles')
    .update({ avatar_path: filePath })
    .eq('id', params.profileId);

  if (profileError) {
    // Clean up orphaned upload if DB update fails
    await supabase.storage.from(AVATAR_BUCKET).remove([filePath]).catch(() => {});
    throw profileError;
  }

  // Best-effort cleanup of old avatar file
  if (params.previousPath && params.previousPath !== filePath && !/^https?:\/\//i.test(params.previousPath)) {
    void supabase.storage.from(AVATAR_BUCKET).remove([params.previousPath]).catch(() => {});
  }

  return {
    path: filePath,
    publicUrl: getAvatarPublicUrl(filePath),
    sizeBytes: compressed.sizeBytes,
  };
}

/**
 * Removes the current avatar from storage and clears public.profiles.avatar_path.
 */
export async function removeProfileAvatar(params: {
  profileId: string;
  currentPath?: string | null;
}): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ avatar_path: null })
    .eq('id', params.profileId);
  if (error) throw error;

  if (params.currentPath && !/^https?:\/\//i.test(params.currentPath)) {
    await supabase.storage.from(AVATAR_BUCKET).remove([params.currentPath]).catch(() => {});
  }
}

export function formatKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
