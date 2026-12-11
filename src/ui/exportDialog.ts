import { computeGifDimensions, estimateGifSizeBytes, exportLoopingGif } from '../export/gif';
import { computePngDimensions, exportOffscreenPng } from '../export/png';
import { copyPlainText, downloadPlainText } from '../export/text';
import { exportLoopingVideo, type VideoAspect } from '../export/video';
import type { LoopSeconds, PreparedSource, Renderer, Settings } from '../render/types';

export type ExportFormat = 'png' | 'txt' | 'video' | 'gif';

interface ExportPreferences {
  format: ExportFormat;
  pngScale: 1 | 2 | 4;
  videoAspect: VideoAspect;
  gifWidth: number;
}

const EXPORT_PREFS_KEY = 'living-ascii-export-prefs-v1';

function loadPrefs(): ExportPreferences {
  const fallback: ExportPreferences = {
    format: 'video',
    pngScale: 2,
    videoAspect: '1:1',
    gifWidth: 480,
  };
  try {
    const raw = window.localStorage.getItem(EXPORT_PREFS_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<ExportPreferences>;
    return {
      format:
        p.format === 'png' || p.format === 'txt' || p.format === 'video' || p.format === 'gif'
          ? p.format
          : fallback.format,
      pngScale:
        p.pngScale === 1 || p.pngScale === 2 || p.pngScale === 4 ? p.pngScale : fallback.pngScale,
      videoAspect:
        p.videoAspect === 'original' ||
        p.videoAspect === '1:1' ||
        p.videoAspect === '4:5' ||
        p.videoAspect === '9:16' ||
        p.videoAspect === '16:9'
          ? p.videoAspect
          : fallback.videoAspect,
      gifWidth:
        typeof p.gifWidth === 'number' && p.gifWidth >= 240 && p.gifWidth <= 600
          ? p.gifWidth
          : fallback.gifWidth,
    };
  } catch {
    return fallback;
  }
}

function savePrefs(prefs: ExportPreferences): void {
  try {
    window.localStorage.setItem(EXPORT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export interface ExportDialogContext {
  getSource: () => PreparedSource | null;
  getSettings: () => Settings;
  getClock: () => number;
  getStageSize: () => { w: number; h: number };
  getRenderer: () => Renderer;
  onLoopSecondsChange: (secs: LoopSeconds) => void;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean> = {},
  children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === true) node.setAttribute(k, '');
    else if (v !== false) node.setAttribute(k, v);
  }
  for (const child of children) {
    node.append(child);
  }
  return node;
}

function makeSelectRow(
  labelText: string,
  selectId: string,
  options: ReadonlyArray<readonly [string, string]>,
): HTMLLabelElement {
  const select = el(
    'select',
    { id: selectId },
    options.map(([value, text]) => el('option', { value }, [text])),
  );
  return el('label', { class: 'control' }, [labelText, select]);
}

export class ExportDialogController {
  private readonly dialog: HTMLDialogElement;
  private prefs: ExportPreferences;
  private abortController: AbortController | null = null;
  private busy = false;

  constructor(private readonly ctx: ExportDialogContext) {
    this.prefs = loadPrefs();
    this.dialog = this.buildDialog();
    document.body.appendChild(this.dialog);
    this.syncUi();
  }

  open(initialFormat?: ExportFormat): void {
    if (initialFormat) {
      this.prefs.format = initialFormat;
      savePrefs(this.prefs);
    }
    this.syncUi();
    if (!this.dialog.open) {
      this.dialog.showModal();
    }
  }

  private buildDialog(): HTMLDialogElement {
    const dlg = el('dialog', {
      class: 'export-dialog',
      'aria-labelledby': 'exportDialogTitle',
    });

    const loopOptions = [
      ['4', '4 seconds'],
      ['6', '6 seconds'],
      ['8', '8 seconds'],
      ['12', '12 seconds'],
    ] as const;

    const form = el('form', { method: 'dialog', class: 'export-dialog-inner' }, [
      el('div', { class: 'export-header' }, [
        el('h2', { id: 'exportDialogTitle' }, ['Export Portrait']),
        el(
          'button',
          {
            type: 'button',
            class: 'btn',
            id: 'exportCloseBtn',
            'aria-label': 'Close export dialog',
          },
          ['Close'],
        ),
      ]),
      el('div', { class: 'export-formats', role: 'tablist', 'aria-label': 'Export format' }, [
        el('button', { type: 'button', class: 'tab-btn', 'data-fmt': 'video' }, ['Video']),
        el('button', { type: 'button', class: 'tab-btn', 'data-fmt': 'gif' }, ['GIF']),
        el('button', { type: 'button', class: 'tab-btn', 'data-fmt': 'png' }, ['PNG']),
        el('button', { type: 'button', class: 'tab-btn', 'data-fmt': 'txt' }, ['TXT']),
      ]),
      el('div', { class: 'export-section', 'data-section': 'video' }, [
        makeSelectRow('Aspect ratio', 'exportAspect', [
          ['original', 'Original stage'],
          ['1:1', '1:1 (1080×1080)'],
          ['4:5', '4:5 (1080×1350)'],
          ['9:16', '9:16 (1080×1920)'],
          ['16:9', '16:9 (1280×720)'],
        ]),
        makeSelectRow('Loop length', 'exportVideoLoop', loopOptions),
        el('p', { class: 'export-note', id: 'exportVideoNote' }, [
          '30 fps seamless loop. Uses hardware WebCodecs (MP4/WebM) when available.',
        ]),
      ]),
      el('div', { class: 'export-section', 'data-section': 'gif' }, [
        makeSelectRow('Width (max 600 px)', 'exportGifWidth', [
          ['360', '360 px'],
          ['480', '480 px'],
          ['600', '600 px'],
        ]),
        makeSelectRow('Loop length', 'exportGifLoop', loopOptions),
        el('p', { class: 'export-note', id: 'exportGifEstimate' }, [
          '15 fps, fixed theme palette, glow off.',
        ]),
      ]),
      el('div', { class: 'export-section', 'data-section': 'png' }, [
        makeSelectRow('Resolution scale', 'exportPngScale', [
          ['1', '1x stage'],
          ['2', '2x stage'],
          ['4', '4x stage (capped at 16 MP)'],
        ]),
        el('p', { class: 'export-note', id: 'exportPngEstimate' }),
      ]),
      el('div', { class: 'export-section', 'data-section': 'txt' }, [
        el('p', { class: 'export-note' }, [
          'Exports plain monospace ASCII text with trailing spaces trimmed on each line.',
        ]),
      ]),
      el('div', { class: 'export-progress-wrap', id: 'exportProgressWrap', hidden: true }, [
        el('progress', { id: 'exportProgressBar', max: '1', value: '0' }),
        el('span', { class: 'export-note', id: 'exportProgressText' }, ['Preparing…']),
      ]),
      el('div', { class: 'export-actions' }, [
        el('button', { type: 'button', class: 'btn', id: 'exportCancelBtn', hidden: true }, [
          'Cancel',
        ]),
        el('button', { type: 'button', class: 'btn', id: 'exportSecondaryBtn', hidden: true }, [
          'Copy to Clipboard',
        ]),
        el('button', { type: 'button', class: 'btn btn-primary', id: 'exportStartBtn' }, [
          'Export',
        ]),
      ]),
    ]);

    dlg.appendChild(form);

    dlg.querySelector('#exportCloseBtn')!.addEventListener('click', () => {
      if (this.busy) {
        this.abortController?.abort();
      } else {
        dlg.close();
      }
    });

    dlg.addEventListener('cancel', (e) => {
      if (this.busy) {
        e.preventDefault();
        this.abortController?.abort();
      }
    });

    for (const btn of dlg.querySelectorAll<HTMLButtonElement>('[data-fmt]')) {
      btn.addEventListener('click', () => {
        if (this.busy) return;
        this.prefs.format = btn.dataset.fmt as ExportFormat;
        savePrefs(this.prefs);
        this.syncUi();
      });
    }

    const aspectSelect = dlg.querySelector<HTMLSelectElement>('#exportAspect')!;
    const videoLoopSelect = dlg.querySelector<HTMLSelectElement>('#exportVideoLoop')!;
    const gifWidthSelect = dlg.querySelector<HTMLSelectElement>('#exportGifWidth')!;
    const gifLoopSelect = dlg.querySelector<HTMLSelectElement>('#exportGifLoop')!;
    const pngScaleSelect = dlg.querySelector<HTMLSelectElement>('#exportPngScale')!;

    aspectSelect.addEventListener('change', () => {
      this.prefs.videoAspect = aspectSelect.value as VideoAspect;
      savePrefs(this.prefs);
    });

    const onLoopChange = (val: string): void => {
      const secs = Number(val) as LoopSeconds;
      this.ctx.onLoopSecondsChange(secs);
      this.syncUi();
    };
    videoLoopSelect.addEventListener('change', () => onLoopChange(videoLoopSelect.value));
    gifLoopSelect.addEventListener('change', () => onLoopChange(gifLoopSelect.value));

    gifWidthSelect.addEventListener('change', () => {
      this.prefs.gifWidth = Number(gifWidthSelect.value);
      savePrefs(this.prefs);
      this.syncUi();
    });

    pngScaleSelect.addEventListener('change', () => {
      this.prefs.pngScale = Number(pngScaleSelect.value) as 1 | 2 | 4;
      savePrefs(this.prefs);
      this.syncUi();
    });

    dlg.querySelector('#exportCancelBtn')!.addEventListener('click', () => {
      this.abortController?.abort();
    });

    dlg.querySelector('#exportSecondaryBtn')!.addEventListener('click', async () => {
      try {
        await copyPlainText(this.ctx.getRenderer(), {
          t: this.ctx.getClock(),
          settings: this.ctx.getSettings(),
          pointer: { x: 0, y: 0 },
        });
        this.ctx.onToast('Copied plain ASCII text to clipboard.');
      } catch {
        this.ctx.onToast('Could not access clipboard.', 'error');
      }
    });

    dlg.querySelector('#exportStartBtn')!.addEventListener('click', () => {
      void this.runExport();
    });

    return dlg;
  }

  private syncUi(): void {
    const s = this.ctx.getSettings();
    const { w, h } = this.ctx.getStageSize();

    for (const btn of this.dialog.querySelectorAll<HTMLButtonElement>('[data-fmt]')) {
      btn.classList.toggle('active', btn.dataset.fmt === this.prefs.format);
    }
    for (const sec of this.dialog.querySelectorAll<HTMLElement>('[data-section]')) {
      sec.hidden = sec.dataset.section !== this.prefs.format;
    }

    this.dialog.querySelector<HTMLSelectElement>('#exportAspect')!.value = this.prefs.videoAspect;
    this.dialog.querySelector<HTMLSelectElement>('#exportVideoLoop')!.value = String(s.loopSeconds);
    this.dialog.querySelector<HTMLSelectElement>('#exportGifLoop')!.value = String(s.loopSeconds);
    this.dialog.querySelector<HTMLSelectElement>('#exportGifWidth')!.value = String(
      this.prefs.gifWidth,
    );
    this.dialog.querySelector<HTMLSelectElement>('#exportPngScale')!.value = String(
      this.prefs.pngScale,
    );

    const gifDims = computeGifDimensions(w, h, this.prefs.gifWidth);
    const estMb = (
      estimateGifSizeBytes(gifDims.width, gifDims.height, s.loopSeconds) /
      (1024 * 1024)
    ).toFixed(1);
    this.dialog.querySelector('#exportGifEstimate')!.textContent =
      `${gifDims.width}×${gifDims.height} at 15 fps, fixed palette, glow off. Estimated size: ~${estMb} MB.`;

    const pngDims = computePngDimensions(w, h, this.prefs.pngScale);
    this.dialog.querySelector('#exportPngEstimate')!.textContent =
      `Output resolution: ${pngDims.width}×${pngDims.height} px.`;

    const secondaryBtn = this.dialog.querySelector<HTMLButtonElement>('#exportSecondaryBtn')!;
    secondaryBtn.hidden = this.prefs.format !== 'txt' || this.busy;

    const startBtn = this.dialog.querySelector<HTMLButtonElement>('#exportStartBtn')!;
    startBtn.disabled = this.busy;
    startBtn.textContent =
      this.prefs.format === 'txt' ? 'Download .txt' : `Export ${this.prefs.format.toUpperCase()}`;

    const cancelBtn = this.dialog.querySelector<HTMLButtonElement>('#exportCancelBtn')!;
    cancelBtn.hidden = !this.busy;
  }

  private setProgress(fraction: number, label: string): void {
    const wrap = this.dialog.querySelector<HTMLElement>('#exportProgressWrap')!;
    const bar = this.dialog.querySelector<HTMLProgressElement>('#exportProgressBar')!;
    const text = this.dialog.querySelector<HTMLElement>('#exportProgressText')!;
    wrap.hidden = false;
    bar.value = Math.min(1, Math.max(0, fraction));
    text.textContent = label;
  }

  private async runExport(): Promise<void> {
    const source = this.ctx.getSource();
    if (!source) {
      this.ctx.onToast('Photo is still loading.', 'error');
      return;
    }

    const settings = this.ctx.getSettings();
    const { w, h } = this.ctx.getStageSize();
    const t = this.ctx.getClock();

    if (this.prefs.format === 'txt') {
      downloadPlainText(this.ctx.getRenderer(), { t, settings, pointer: { x: 0, y: 0 } });
      this.ctx.onToast('Downloaded .txt file.');
      return;
    }

    if (this.prefs.format === 'png') {
      this.busy = true;
      this.syncUi();
      this.setProgress(0.4, 'Rendering offscreen PNG…');
      try {
        const dims = await exportOffscreenPng(source, settings, w, h, t, this.prefs.pngScale);
        this.ctx.onToast(`Saved ${dims.width}×${dims.height} PNG.`);
      } catch (err) {
        this.ctx.onToast(err instanceof Error ? err.message : 'PNG export failed.', 'error');
      } finally {
        this.busy = false;
        this.dialog.querySelector<HTMLElement>('#exportProgressWrap')!.hidden = true;
        this.syncUi();
      }
      return;
    }

    this.busy = true;
    this.abortController = new AbortController();
    this.syncUi();

    try {
      if (this.prefs.format === 'video') {
        this.setProgress(0, 'Preparing video encoder…');
        await exportLoopingVideo({
          source,
          settings,
          stageWidth: w,
          stageHeight: h,
          aspect: this.prefs.videoAspect,
          loopSeconds: settings.loopSeconds,
          signal: this.abortController.signal,
          onMode: (mode, label) => {
            const note = this.dialog.querySelector('#exportVideoNote')!;
            if (mode === 'mediarecorder') {
              note.textContent = `Fallback MediaRecorder (${label}) — recording in real time; quality depends on device speed.`;
            } else {
              note.textContent = `Offline WebCodecs ${label} encode at 30 fps (seamless loop).`;
            }
          },
          onProgress: (f) => {
            this.setProgress(f, `Encoding video… ${Math.round(f * 100)}%`);
          },
        });
        this.ctx.onToast('Exported seamless looping video.');
      } else {
        this.setProgress(0, 'Encoding GIF in worker…');
        const blob = await exportLoopingGif({
          source,
          settings,
          stageWidth: w,
          stageHeight: h,
          maxWidth: this.prefs.gifWidth,
          loopSeconds: settings.loopSeconds,
          signal: this.abortController.signal,
          onProgress: (f) => {
            this.setProgress(f, `Encoding GIF… ${Math.round(f * 100)}%`);
          },
        });
        const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
        this.ctx.onToast(`Exported looping GIF (${sizeMb} MB).`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        this.ctx.onToast('Export cancelled.');
      } else {
        this.ctx.onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
      }
    } finally {
      this.busy = false;
      this.abortController = null;
      this.dialog.querySelector<HTMLElement>('#exportProgressWrap')!.hidden = true;
      this.syncUi();
    }
  }
}
