import type { ResultOverride } from '@/data/types';

/** Images are scaled to this width at most before they are kept (D99). */
const MAX_IMAGE_WIDTH = 1280;
/** Other files (PDF, video…) are kept whole up to this size; larger ones keep their name, type and size only. */
export const MAX_KEPT_FILE_BYTES = 300 * 1024;

const readAsDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the file."));
    reader.readAsDataURL(file);
  });

/** An image as a smaller JPEG data URL (white behind transparency), or the original when it can't be drawn. */
async function scaledImage(file: File): Promise<string> {
  const original = await readAsDataUrl(file);
  try {
    const img = new Image();
    img.src = original;
    await img.decode();
    const scale = Math.min(1, MAX_IMAGE_WIDTH / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return original;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const scaled = canvas.toDataURL('image/jpeg', 0.8);
    return scaled.length < original.length ? scaled : original;
  } catch {
    return original;
  }
}

/**
 * D99: the proof file as it is kept with the override. An image is scaled down; another file is kept whole when it is
 * small enough. The prototype keeps files in the browser, so a large file keeps its name, type and size only; the real
 * product stores every proof file (16-cloud.md).
 */
export async function readProofFile(file: File): Promise<NonNullable<ResultOverride['proofFile']>> {
  const type = file.type || 'application/octet-stream';
  if (type.startsWith('image/')) return { type, size: file.size, data: await scaledImage(file) };
  if (file.size <= MAX_KEPT_FILE_BYTES) return { type, size: file.size, data: await readAsDataUrl(file) };
  return { type, size: file.size };
}
