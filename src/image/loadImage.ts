export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const MIN_IMAGE_SIDE = 32;
export const MAX_IMAGE_SIDE = 16_384;
export const MAX_IMAGE_PIXELS = 100_000_000;

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|avif|gif)$/i;
const HEIC_EXTENSION = /\.(heic|heif)$/i;

export type DetectedSignature = 'jpeg' | 'png' | 'webp' | 'gif' | 'avif' | 'heic' | 'unknown';

export class ImageLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageLoadError';
  }
}

function isHeicFile(file: File): boolean {
  const type = file.type.toLowerCase();
  return type === 'image/heic' || type === 'image/heif' || HEIC_EXTENSION.test(file.name);
}

export function detectImageSignature(header: Uint8Array): DetectedSignature {
  if (header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return 'jpeg';
  }
  if (
    header.length >= 8 &&
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    header.length >= 6 &&
    header[0] === 0x47 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x38 &&
    (header[4] === 0x37 || header[4] === 0x39) &&
    header[5] === 0x61
  ) {
    return 'gif';
  }
  if (
    header.length >= 12 &&
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50
  ) {
    return 'webp';
  }
  if (
    header.length >= 12 &&
    header[4] === 0x66 &&
    header[5] === 0x74 &&
    header[6] === 0x79 &&
    header[7] === 0x70
  ) {
    const brand = String.fromCharCode(
      header[8] ?? 0,
      header[9] ?? 0,
      header[10] ?? 0,
      header[11] ?? 0,
    );
    if (brand === 'avif' || brand === 'avis') return 'avif';
    if (
      brand === 'heic' ||
      brand === 'heix' ||
      brand === 'hevc' ||
      brand === 'hevx' ||
      brand === 'mif1' ||
      brand === 'msf1'
    ) {
      return 'heic';
    }
  }
  return 'unknown';
}

export async function validateImageSignature(blob: Blob): Promise<DetectedSignature> {
  const slice = blob.slice(0, 16);
  const bytes = new Uint8Array(await slice.arrayBuffer());
  const sig = detectImageSignature(bytes);
  if (sig === 'heic') {
    throw new ImageLoadError(
      'HEIC/HEIF photos cannot be decoded in most browsers. Please export or convert it to JPEG or PNG.',
    );
  }
  if (sig === 'unknown') {
    throw new ImageLoadError(
      'File contents do not match a supported JPEG, PNG, WebP, AVIF, or GIF image.',
    );
  }
  return sig;
}

export function validateImageFile(file: File): void {
  if (isHeicFile(file)) {
    throw new ImageLoadError(
      'HEIC/HEIF photos cannot be decoded in most browsers. Please export or convert it to JPEG or PNG.',
    );
  }

  if (file.size <= 0) {
    throw new ImageLoadError('That file is empty. Please choose a valid photo.');
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new ImageLoadError('That file is larger than 25 MB. Please choose a smaller photo.');
  }

  const mimeOk = file.type ? ALLOWED_TYPES.has(file.type.toLowerCase()) : false;
  const extOk = ALLOWED_EXTENSIONS.test(file.name);
  if (!mimeOk && !extOk) {
    throw new ImageLoadError(
      'Unsupported file type. Please choose a JPEG, PNG, WebP, AVIF, or GIF image.',
    );
  }
}

async function decodeWithObjectUrl(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new ImageLoadError('Could not decode that image file.'));
      el.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function decodeImageBlob(
  blob: Blob,
  name = '',
): Promise<ImageBitmap | HTMLImageElement> {
  try {
    if (typeof createImageBitmap === 'function') {
      return await createImageBitmap(blob, { imageOrientation: 'from-image' });
    }
  } catch {
    if (
      HEIC_EXTENSION.test(name) ||
      blob.type.toLowerCase().includes('heic') ||
      blob.type.toLowerCase().includes('heif')
    ) {
      throw new ImageLoadError(
        'HEIC/HEIF photos cannot be decoded in this browser. Please convert it to JPEG or PNG.',
      );
    }
    // Fall back to HTMLImageElement + object URL if createImageBitmap rejects options
  }
  return decodeWithObjectUrl(blob);
}

export async function loadImageFile(file: File): Promise<ImageBitmap | HTMLImageElement> {
  validateImageFile(file);
  await validateImageSignature(file);
  const decoded = await decodeImageBlob(file, file.name);
  if (decoded.width < MIN_IMAGE_SIDE || decoded.height < MIN_IMAGE_SIDE) {
    if ('close' in decoded) decoded.close();
    throw new ImageLoadError(
      `Image is too small (${decoded.width}x${decoded.height} px). Minimum side is ${MIN_IMAGE_SIDE} px.`,
    );
  }
  if (
    decoded.width > MAX_IMAGE_SIDE ||
    decoded.height > MAX_IMAGE_SIDE ||
    decoded.width * decoded.height > MAX_IMAGE_PIXELS
  ) {
    if ('close' in decoded) decoded.close();
    throw new ImageLoadError(
      `Image dimensions (${decoded.width}x${decoded.height} px) exceed safe browser limits.`,
    );
  }
  return decoded;
}

export async function loadDemoImage(url: string): Promise<ImageBitmap | HTMLImageElement> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new ImageLoadError(`Failed to load demo photo (${response.status}).`);
  }
  const blob = await response.blob();
  return decodeImageBlob(blob, url);
}
