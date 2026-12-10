import { Canvas2DRenderer } from '../render/canvas2d';
import type { PreparedSource, Settings } from '../render/types';
import { buildExportFilename, downloadBlob } from './filename';

export const MAX_PNG_SIDE = 8192;
export const MAX_PNG_AREA = 16_000_000;

export function computePngDimensions(
  stageWidth: number,
  stageHeight: number,
  scale: 1 | 2 | 4,
): { width: number; height: number } {
  const baseW = Math.max(1, Math.round(stageWidth * scale));
  const baseH = Math.max(1, Math.round(stageHeight * scale));

  const sideLimit = Math.min(1, MAX_PNG_SIDE / Math.max(baseW, baseH));
  const areaLimit = Math.min(1, Math.sqrt(MAX_PNG_AREA / (baseW * baseH)));
  const factor = Math.min(sideLimit, areaLimit);

  return {
    width: Math.max(1, Math.floor(baseW * factor)),
    height: Math.max(1, Math.floor(baseH * factor)),
  };
}

export async function exportOffscreenPng(
  source: PreparedSource,
  settings: Settings,
  stageWidth: number,
  stageHeight: number,
  t: number,
  scale: 1 | 2 | 4,
): Promise<{ width: number; height: number }> {
  const { width, height } = computePngDimensions(stageWidth, stageHeight, scale);
  const offscreen = document.createElement('canvas');
  const renderer = new Canvas2DRenderer(offscreen);
  renderer.setSource(source);
  renderer.resize(width, height, 1);
  renderer.render({
    t,
    settings,
    pointer: { x: 0, y: 0 },
  });

  const blob = await new Promise<Blob>((resolve, reject) => {
    offscreen.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Could not encode PNG image.'));
    }, 'image/png');
  });

  downloadBlob(blob, buildExportFilename('png'));
  offscreen.width = 0;
  offscreen.height = 0;
  return { width, height };
}
