export const DEFAULT_AUTO_COMPRESS_THRESHOLD_BYTES = 1_500_000;
export const DEFAULT_AUTO_COMPRESS_MAX_DIM = 1600;
export const DEFAULT_AUTO_COMPRESS_QUALITY = 0.84;

const COMPRESSIBLE_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function shouldAutoCompressImage(
  file: Pick<File, 'type' | 'size'>,
  thresholdBytes = DEFAULT_AUTO_COMPRESS_THRESHOLD_BYTES,
): boolean {
  if (!file || typeof file.size !== 'number') return false;
  if (!COMPRESSIBLE_IMAGE_TYPES.has((file.type || '').toLowerCase())) {
    return false;
  }
  return file.size > thresholdBytes;
}

export interface AutoCompressResult {
  file: File;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
}

export async function autoCompressImageFile(
  file: File,
  options?: {
    thresholdBytes?: number;
    maxDimension?: number;
    quality?: number;
  },
): Promise<AutoCompressResult> {
  const originalBytes = file.size;
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !shouldAutoCompressImage(file, options?.thresholdBytes)
  ) {
    return {
      file,
      compressed: false,
      originalBytes,
      finalBytes: originalBytes,
    };
  }

  const maxDim = options?.maxDimension ?? DEFAULT_AUTO_COMPRESS_MAX_DIM;
  const quality = options?.quality ?? DEFAULT_AUTO_COMPRESS_QUALITY;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image.'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) {
      return { file, compressed: false, originalBytes, finalBytes: originalBytes };
    }

    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, compressed: false, originalBytes, finalBytes: originalBytes };
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality),
    );
    if (!blob || blob.size >= originalBytes) {
      return { file, compressed: false, originalBytes, finalBytes: originalBytes };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    const compressedFile = new File([blob], `${baseName}.webp`, {
      type: 'image/webp',
      lastModified: Date.now(),
    });
    return {
      file: compressedFile,
      compressed: true,
      originalBytes,
      finalBytes: compressedFile.size,
    };
  } catch {
    return { file, compressed: false, originalBytes, finalBytes: originalBytes };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
