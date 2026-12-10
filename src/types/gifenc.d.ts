declare module 'gifenc' {
  export type RgbTriplet = [number, number, number];

  export interface GifFrameOptions {
    palette?: RgbTriplet[];
    delay?: number;
    repeat?: number;
    transparent?: boolean;
    transparentIndex?: number;
    colorDepth?: number;
    dispose?: number;
    first?: boolean;
  }

  export interface GifEncoderInstance {
    reset(): void;
    finish(): void;
    bytes(): Uint8Array;
    bytesView(): Uint8Array;
    writeFrame(index: Uint8Array, width: number, height: number, opts?: GifFrameOptions): void;
  }

  export function GIFEncoder(opt?: {
    initialCapacity?: number;
    auto?: boolean;
  }): GifEncoderInstance;
  export function applyPalette(
    rgba: Uint8ClampedArray | Uint8Array,
    palette: RgbTriplet[],
    format?: string,
  ): Uint8Array;
}
