import { describe, expect, it } from 'vitest';
import {
  detectImageSignature,
  ImageLoadError,
  validateImageFile,
  validateImageSignature,
} from '../src/image/loadImage';

describe('upload file validation and magic-byte signatures', () => {
  it('detects valid JPEG, PNG, GIF, WebP, and AVIF signatures', () => {
    expect(detectImageSignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(
      detectImageSignature(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe('png');
    expect(detectImageSignature(new TextEncoder().encode('GIF89a'))).toBe('gif');
    expect(detectImageSignature(new TextEncoder().encode('RIFF\x00\x00\x00\x00WEBP'))).toBe('webp');
    expect(
      detectImageSignature(
        new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]),
      ),
    ).toBe('avif');
  });

  it('rejects spoofed HTML, SVG, and executable headers', async () => {
    const htmlBytes = new TextEncoder().encode('<!doctype html><script>alert(1)</script>');
    expect(detectImageSignature(htmlBytes)).toBe('unknown');

    const spoofedBlob = new Blob([htmlBytes], { type: 'image/jpeg' });
    await expect(validateImageSignature(spoofedBlob)).rejects.toThrow(ImageLoadError);
  });

  it('detects HEIC container signature and rejects cleanly', async () => {
    const heicBytes = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
    expect(detectImageSignature(heicBytes)).toBe('heic');
    await expect(validateImageSignature(new Blob([heicBytes]))).rejects.toThrow(/HEIC\/HEIF/);
  });

  it('rejects empty files and oversized files', () => {
    const empty = new File([], 'empty.jpg', { type: 'image/jpeg' });
    expect(() => validateImageFile(empty)).toThrow(/empty/i);

    const tooBig = {
      name: 'huge.png',
      type: 'image/png',
      size: 26 * 1024 * 1024,
    } as File;
    expect(() => validateImageFile(tooBig)).toThrow(/25 MB/);
  });
});
