import { supabase, isSupabaseConfigured } from '../supabase/client';
import { MediaType, SelectedMediaAsset, UploadedMediaResult } from '../../types/communityTypes';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_VIDEO_DURATION_SEC = 120; // 2 minutes

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
]);

export const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
]);

export const ALLOWED_EXTENSIONS: Record<MediaType, Set<string>> = {
  image: new Set(['jpg', 'jpeg', 'png', 'webp', 'heic']),
  video: new Set(['mp4', 'mov', 'webm']),
};

export class MediaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaValidationError';
  }
}

export function extractFileExtension(fileName: string, mimeType: string): string {
  const cleanName = (fileName || '').split('?')[0];
  const dotIdx = cleanName.lastIndexOf('.');
  if (dotIdx !== -1 && dotIdx < cleanName.length - 1) {
    return cleanName.slice(dotIdx + 1).toLowerCase();
  }
  const mimeSub = (mimeType || '').split('/')[1]?.toLowerCase();
  if (mimeSub === 'jpeg') return 'jpg';
  if (mimeSub === 'quicktime') return 'mov';
  return mimeSub || 'bin';
}

export function validateMediaAsset(asset: SelectedMediaAsset): void {
  if (!asset || !asset.localUri) {
    throw new MediaValidationError('No media file selected.');
  }

  const normalizedMime = (asset.mimeType || '').toLowerCase();
  const ext = extractFileExtension(asset.fileName, normalizedMime);

  if (asset.mediaType === 'image') {
    if (!ALLOWED_IMAGE_MIMES.has(normalizedMime)) {
      throw new MediaValidationError(`Unsupported image format (${normalizedMime || 'unknown'}). Use JPEG, PNG, WebP, or HEIC.`);
    }
    if (!ALLOWED_EXTENSIONS.image.has(ext)) {
      throw new MediaValidationError(`Unsupported image extension (.${ext}).`);
    }
    if (asset.fileSize > MAX_IMAGE_BYTES) {
      throw new MediaValidationError('Image exceeds the 10 MB limit.');
    }
  } else if (asset.mediaType === 'video') {
    if (!ALLOWED_VIDEO_MIMES.has(normalizedMime)) {
      throw new MediaValidationError(`Unsupported video format (${normalizedMime || 'unknown'}). Use MP4, MOV, or WebM.`);
    }
    if (!ALLOWED_EXTENSIONS.video.has(ext)) {
      throw new MediaValidationError(`Unsupported video extension (.${ext}).`);
    }
    if (asset.fileSize > MAX_VIDEO_BYTES) {
      throw new MediaValidationError('Video exceeds the 50 MB limit.');
    }
    if (typeof asset.durationSec === 'number' && asset.durationSec > MAX_VIDEO_DURATION_SEC) {
      throw new MediaValidationError(`Video must be ${MAX_VIDEO_DURATION_SEC} seconds or shorter.`);
    }
  } else {
    throw new MediaValidationError('Unsupported media type.');
  }
}

export function buildCommunityStoragePath(params: {
  userId: string;
  postId: string;
  mediaType: MediaType;
  fileName: string;
  mimeType: string;
  uniqueId?: string;
}): string {
  const { userId, postId, mediaType, fileName, mimeType, uniqueId } = params;
  if (!userId || userId.startsWith('guest_')) {
    throw new MediaValidationError('Authenticated user is required to upload media.');
  }
  const ext = extractFileExtension(fileName, mimeType);
  const folder = mediaType === 'image' ? 'images' : 'videos';
  const suffix = uniqueId || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `users/${userId}/posts/${postId}/${folder}/${suffix}.${ext}`;
}

export function buildEvidenceStoragePath(params: {
  userId: string;
  sessionId: string;
  fileName: string;
  mimeType: string;
  uniqueId?: string;
}): string {
  const { userId, sessionId, fileName, mimeType, uniqueId } = params;
  if (!userId || userId.startsWith('guest_')) {
    throw new MediaValidationError('Authenticated user is required to upload challenge evidence.');
  }
  const ext = extractFileExtension(fileName, mimeType);
  const suffix = uniqueId || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `users/${userId}/challenge-evidence/${sessionId}/${suffix}.${ext}`;
}

export interface UploadOptions {
  bucket: 'community-media' | 'challenge-evidence';
  storagePath: string;
  asset: SelectedMediaAsset;
  userId: string;
  signal?: AbortSignal;
  onProgress?: (progress: number) => void;
}

/**
 * Streams a local file URI to Supabase Storage using FormData + XMLHttpRequest/fetch
 * without loading large video files into JS memory. Supports cancellation via AbortSignal
 * and never returns a local `file://` URI as an uploaded URL.
 */
export async function uploadMediaToStorage(options: UploadOptions): Promise<UploadedMediaResult> {
  const { bucket, storagePath, asset, userId, signal, onProgress } = options;

  if (!isSupabaseConfigured) {
    throw new Error('Supabase storage is not configured.');
  }
  if (!userId || userId.startsWith('guest_')) {
    throw new MediaValidationError('Sign in to upload media.');
  }
  validateMediaAsset(asset);

  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  const authUid = sessionData?.session?.user?.id;
  if (sessionErr || !accessToken || !authUid || authUid !== userId) {
    throw new Error('Authenticated session mismatch. Please sign in again.');
  }

  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;
  const uploadUrl = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${bucket}/${storagePath}`;

  if (signal?.aborted) {
    throw new Error('Upload cancelled.');
  }

  onProgress?.(0.05);

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      xhr.abort();
      cleanup();
      reject(new Error('Upload cancelled.'));
    };

    if (signal) {
      signal.addEventListener('abort', onAbort);
    }

    xhr.open('POST', uploadUrl, true);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', anonKey);
    xhr.setRequestHeader('x-upsert', 'false');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(0.95, event.loaded / event.total));
      }
    };

    xhr.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve();
      } else {
        let errMsg = `Upload failed with status ${xhr.status}`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (parsed?.message || parsed?.error) {
            errMsg = parsed.message || parsed.error;
          }
        } catch {
          // keep default message
        }
        reject(new Error(errMsg));
      }
    };

    xhr.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Network error during media upload.'));
    };

    const formData = new FormData();
    formData.append('file', {
      uri: asset.localUri,
      name: asset.fileName || `upload.${extractFileExtension(asset.fileName, asset.mimeType)}`,
      type: asset.mimeType,
    } as any);

    xhr.send(formData);
  });

  let resolvedUrl = storagePath;
  if (bucket === 'community-media') {
    const { data: pub } = supabase.storage.from(bucket).getPublicUrl(storagePath);
    if (!pub?.publicUrl || pub.publicUrl.startsWith('file://')) {
      throw new Error('Failed to resolve public media URL.');
    }
    resolvedUrl = pub.publicUrl;
  } else {
    const { data: signed, error: signErr } = await supabase.storage
      .from(bucket)
      .createSignedUrl(storagePath, 3600);
    if (signErr || !signed?.signedUrl) {
      resolvedUrl = storagePath;
    } else {
      resolvedUrl = signed.signedUrl;
    }
  }

  return {
    mediaType: asset.mediaType,
    storagePath,
    mediaUrl: resolvedUrl,
    fileSize: asset.fileSize,
    mimeType: asset.mimeType,
    videoDurationSec: asset.durationSec ?? null,
    uploadStatus: 'uploaded',
  };
}
