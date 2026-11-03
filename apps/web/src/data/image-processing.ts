import { DataValidationError, MAX_MEDIA_BYTES } from '@avaz/domain';

export const MAX_IMAGE_SIDE = 4096;
export const MAX_IMAGE_PIXELS = 16 * 1024 * 1024;
export interface ImageInfo { width: number; height: number; mime: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' }
export interface CropRect { x: number; y: number; width: number; height: number }
export interface DecodedImage extends ImageInfo { source: CanvasImageSource; dispose: () => void }

/** Inspect bounded local bytes before asking the browser to allocate decoded pixels. */
export function inspectImageHeader(bytes: Uint8Array): ImageInfo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (offset: number, text: string) => text.split('').every((char, index) => bytes[offset + index] === char.charCodeAt(0));
  let result: ImageInfo | undefined;
  if (bytes.length >= 24 && bytes[0] === 137 && ascii(1, 'PNG\r\n\x1a\n') && ascii(12, 'IHDR')) {
    result = { width: view.getUint32(16), height: view.getUint32(20), mime: 'image/png' };
  } else if (bytes.length >= 10 && (ascii(0, 'GIF87a') || ascii(0, 'GIF89a'))) {
    result = { width: view.getUint16(6, true), height: view.getUint16(8, true), mime: 'image/gif' };
  } else if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216) {
    let offset = 2;
    while (offset + 3 < bytes.length) {
      if (bytes[offset++] !== 255) throw new DataValidationError('The JPEG header is invalid.');
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || marker >= 0xd0 && marker <= 0xd7) continue;
      if (offset + 2 > bytes.length) break;
      const length = view.getUint16(offset);
      if (length < 2 || offset + length > bytes.length) throw new DataValidationError('The JPEG header is incomplete.');
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        if (length < 8) throw new DataValidationError('The JPEG dimensions are missing.');
        result = { width: view.getUint16(offset + 5), height: view.getUint16(offset + 3), mime: 'image/jpeg' }; break;
      }
      offset += length;
    }
  } else if (bytes.length >= 30 && ascii(0, 'RIFF') && ascii(8, 'WEBP')) {
    const uint24 = (offset: number) => bytes[offset] + bytes[offset + 1] * 256 + bytes[offset + 2] * 65536;
    if (ascii(12, 'VP8X')) result = { width: uint24(24) + 1, height: uint24(27) + 1, mime: 'image/webp' };
    else if (ascii(12, 'VP8 ') && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) result = { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff, mime: 'image/webp' };
    else if (ascii(12, 'VP8L') && bytes[20] === 0x2f) result = { width: 1 + bytes[21] + ((bytes[22] & 0x3f) << 8), height: 1 + (bytes[22] >> 6) + (bytes[23] << 2) + ((bytes[24] & 0x0f) << 10), mime: 'image/webp' };
  }
  if (!result) throw new DataValidationError('Choose a valid PNG, JPEG, WebP or GIF image.');
  validateImageDimensions(result.width, result.height);
  return result;
}

export function validateImageDimensions(width: number, height: number): void {
  if (![width, height].every(value => Number.isSafeInteger(value) && value > 0) || width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE || width * height > MAX_IMAGE_PIXELS) {
    throw new DataValidationError('Choose an image no larger than 4096 × 4096 pixels. Resize larger photographs before importing.');
  }
}

/** Position sliders run from -1 (left/top) to 1 (right/bottom). */
export function cropRectangle(width: number, height: number, zoom: number, horizontal: number, vertical: number): CropRect {
  validateImageDimensions(width, height);
  if (![zoom, horizontal, vertical].every(Number.isFinite)) throw new DataValidationError('Invalid crop position.');
  const side = Math.min(width, height) / Math.max(1, Math.min(5, zoom));
  const clamp = (value: number) => Math.max(-1, Math.min(1, value));
  return { x: (width - side) * (clamp(horizontal) + 1) / 2, y: (height - side) * (clamp(vertical) + 1) / 2, width: side, height: side };
}

export async function decodeLocalImage(blob: Blob): Promise<DecodedImage> {
  if (blob.size < 1 || blob.size > MAX_MEDIA_BYTES) throw new DataValidationError('Choose an image up to 32 MiB.');
  const info = inspectImageHeader(new Uint8Array(await blob.arrayBuffer()));
  const typed = blob.slice(0, blob.size, info.mime);
  if (typeof createImageBitmap === 'function') {
    const image = await createImageBitmap(typed);
    try { validateImageDimensions(image.width, image.height); } catch (error) { image.close(); throw error; }
    return { ...info, width: image.width, height: image.height, source: image, dispose: () => image.close() };
  }
  const url = URL.createObjectURL(typed);
  try {
    const image = new Image(); image.src = url; await image.decode();
    validateImageDimensions(image.naturalWidth, image.naturalHeight);
    return { ...info, width: image.naturalWidth, height: image.naturalHeight, source: image, dispose: () => URL.revokeObjectURL(url) };
  } catch (error) { URL.revokeObjectURL(url); throw error; }
}

export async function encodeCrop(image: DecodedImage, rect: CropRect, mime: 'image/png' | 'image/jpeg'): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const edge = Math.max(1, Math.min(1024, Math.round(rect.width))); canvas.width = edge; canvas.height = edge;
  const context = canvas.getContext('2d'); if (!context) throw new Error('Image editing is unavailable in this browser.');
  if (mime === 'image/jpeg') { context.fillStyle = '#ffffff'; context.fillRect(0, 0, edge, edge); }
  context.drawImage(image.source, rect.x, rect.y, rect.width, rect.height, 0, 0, edge, edge);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The cropped image could not be saved.')), mime, .9));
}
