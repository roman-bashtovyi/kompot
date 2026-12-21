import { targetSize } from '../shared/pictures';

const MAX_BYTES = 1_400_000; // The server takes up to 1.5 MB.

/**
 * Shrinks a picture (usually a screenshot) on the phone before upload, as a JPEG.
 * The shorter side is capped, not the longer one, so a long screenshot keeps
 * its width and text instead of turning into a thin strip. When the file is
 * still too big, the picture is made smaller step by step.
 */
export async function compressImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  let { width, height } = targetSize(bitmap.width, bitmap.height);
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff'; // Transparent PNGs get a white background, not black.
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      for (const quality of [0.85, 0.7]) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (blob && blob.size <= MAX_BYTES) return blob;
      }
      width = Math.round(width * 0.8);
      height = Math.round(height * 0.8);
    }
  } finally {
    bitmap.close();
  }
  throw new Error('Picture is too large even after compression');
}
