export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const MIN_IMAGE_SIDE = 32;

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

export function validateImageFile(file: File): void {
  if (isHeicFile(file)) {
    throw new ImageLoadError(
      'HEIC/HEIF photos cannot be decoded in most browsers. Please export or convert it to JPEG or PNG.',
    );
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
  const decoded = await decodeImageBlob(file, file.name);
  if (decoded.width < MIN_IMAGE_SIDE || decoded.height < MIN_IMAGE_SIDE) {
    if ('close' in decoded) decoded.close();
    throw new ImageLoadError(
      `Image is too small (${decoded.width}x${decoded.height} px). Minimum side is ${MIN_IMAGE_SIDE} px.`,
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
