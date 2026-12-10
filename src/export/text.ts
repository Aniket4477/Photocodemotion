import type { Renderer, RenderParams } from '../render/types';
import { buildExportFilename, downloadBlob } from './filename';

export function trimTrailingSpacesPerLine(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n');
}

export function renderPlainText(renderer: Renderer, params: RenderParams): string {
  const raw = renderer.toText(params);
  return trimTrailingSpacesPerLine(raw);
}

export async function copyPlainText(renderer: Renderer, params: RenderParams): Promise<void> {
  const text = renderPlainText(renderer, params);
  if (!text) return;
  await navigator.clipboard.writeText(text);
}

export function downloadPlainText(renderer: Renderer, params: RenderParams): void {
  const text = renderPlainText(renderer, params);
  if (!text) return;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  downloadBlob(blob, buildExportFilename('txt'));
}
