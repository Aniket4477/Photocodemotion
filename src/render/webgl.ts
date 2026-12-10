import { buildMonochromeGlyphStrip } from './glyphAtlas';
import {
  CONTRAST_SCALE,
  GAMMA_POST,
  GAMMA_PRE,
  RIPPLE_DECAY,
  RIPPLE_DISPLACE_SCALE,
  RIPPLE_MIN_AMP,
  RIPPLE_SPATIAL_FREQ,
  RIPPLE_TIME_FREQ,
  SHIMMER_AMP,
  SWEEP_AMP,
  SWEEP_SPATIAL_FREQ,
  WAVE_X_AMP_1,
  WAVE_X_AMP_2,
  WAVE_X_VX_1,
  WAVE_X_VY_1,
  WAVE_X_VY_2,
  WAVE_Y_AMP_1,
  WAVE_Y_AMP_2,
  WAVE_Y_VX_1,
  WAVE_Y_VX_2,
  WAVE_Y_VY_1,
  computeAspectScale,
  computeFrameMotion,
  computeGrid,
} from './motion';
import { RAMPS } from './ramps';
import { renderAsciiText } from './textRenderer';
import { BRIGHT_SHADES, THEMES } from './themes';
import type { PreparedSource, RenderParams, Renderer } from './types';

const QUAD_VERT = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const ASCII_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uSourceTex;
uniform sampler2D uGlyphTex;

uniform vec2 uViewSize;
uniform vec2 uSrcSize;
uniform float uDpr;
uniform float uCols;
uniform float uRows;
uniform float uCharW;
uniform float uCharH;
uniform float uYOffset;
uniform float uRampLen;
uniform vec2 uMapScale;
uniform float uZoom;
uniform vec2 uPan;
uniform float uContain;

uniform float uTime;
uniform float uAmpScale;
uniform float uBreathZoom;
uniform vec2 uDrift;
uniform vec2 uSweepDir;
uniform float uWaveXFreq1;
uniform float uWaveXFreq2;
uniform float uWaveYFreq1;
uniform float uWaveYFreq2;
uniform float uSweepPhaseFreq;
uniform float uShimmerFreq;

uniform vec3 uRipple; // x, y, amp
uniform float uContrast;
uniform float uInvert;

uniform vec3 uBgColor;
uniform vec3 uPalette[${BRIGHT_SHADES}];
uniform float uCompositeBg;

out vec4 outColor;

float hash2(float x, float y) {
  return fract(sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

float sampleLum(vec2 s) {
  vec2 clamped = clamp(s, vec2(0.0), vec2(1.0));
  vec2 texCoord = (clamped * max(vec2(1.0), uSrcSize - vec2(1.0)) + 0.5) / uSrcSize;
  vec4 texel = texture(uSourceTex, texCoord);
  float edge = (texel.g - 0.5) * 2.0;
  return texel.r + edge * 0.65;
}

void main() {
  float px = gl_FragCoord.x / uDpr;
  float py = uViewSize.y - (gl_FragCoord.y / uDpr);

  float c = floor(px / uCharW);
  float r = floor((py - uYOffset) / uCharH);

  if (c < 0.0 || c >= uCols || r < 0.0 || r >= uRows) {
    outColor = uCompositeBg > 0.5 ? vec4(uBgColor, 1.0) : vec4(0.0);
    return;
  }

  float vx = (c + 0.5) / uCols;
  float vy = (r + 0.5) / uRows;
  vec2 dCenter = vec2(vx - 0.5, vy - 0.5);

  float radial = min(1.0, length(dCenter) * 1.6);
  float sway = uAmpScale > 0.0 ? (0.35 + 0.65 * radial) * uAmpScale : 0.0;

  float waveX = sway == 0.0 ? 0.0 : (
    sin(vy * ${WAVE_X_VY_1.toFixed(1)} - uTime * uWaveXFreq1 + vx * ${WAVE_X_VX_1.toFixed(1)}) * ${WAVE_X_AMP_1.toFixed(4)} +
    sin(vy * ${WAVE_X_VY_2.toFixed(1)} + uTime * uWaveXFreq2) * ${WAVE_X_AMP_2.toFixed(4)}
  ) * sway;

  float waveY = sway == 0.0 ? 0.0 : (
    cos(vx * ${WAVE_Y_VX_1.toFixed(1)} - uTime * uWaveYFreq1 + vy * ${WAVE_Y_VY_1.toFixed(1)}) * ${WAVE_Y_AMP_1.toFixed(4)} +
    sin(vx * ${WAVE_Y_VX_2.toFixed(1)} - uTime * uWaveYFreq2) * ${WAVE_Y_AMP_2.toFixed(4)}
  ) * sway;

  vec2 ripD = vec2(0.0);
  if (uRipple.z > ${RIPPLE_MIN_AMP.toFixed(3)}) {
    vec2 rv = vec2(vx, vy) - uRipple.xy;
    float rDist = length(rv) + 0.001;
    float pulse = sin(rDist * ${RIPPLE_SPATIAL_FREQ.toFixed(1)} - uTime * ${RIPPLE_TIME_FREQ.toFixed(1)})
                * exp(-rDist * ${RIPPLE_DECAY.toFixed(1)}) * uRipple.z;
    ripD = (rv / rDist) * pulse * ${RIPPLE_DISPLACE_SCALE.toFixed(3)};
  }

  vec2 s = vec2(0.5) + (dCenter * uMapScale) / (uBreathZoom * uZoom) + uPan + uDrift + vec2(waveX, waveY) + ripD;

  float rawLum = 0.0;
  if (uContain < 0.5 || (s.x >= 0.0 && s.x <= 1.0 && s.y >= 0.0 && s.y <= 1.0)) {
    rawLum = sampleLum(s);
  }

  float lum = clamp(rawLum, 0.0, 1.0);
  lum = pow(lum, ${GAMMA_PRE.toFixed(2)});
  if (abs(uContrast - 1.0) > 0.001) {
    float k = uContrast * ${CONTRAST_SCALE.toFixed(1)};
    float loS = tanh(-0.5 * k);
    float hiS = tanh(0.5 * k);
    lum = (tanh((lum - 0.5) * k) - loS) / (hiS - loS);
  }

  if (uAmpScale > 0.0) {
    float sweep = sin(dot(vec2(vx, vy), uSweepDir) * ${SWEEP_SPATIAL_FREQ.toFixed(1)} - uTime * uSweepPhaseFreq) * ${SWEEP_AMP.toFixed(3)} * uAmpScale;
    float phase = hash2(c, r) * 6.28318530718;
    float shimmer = sin(uTime * uShimmerFreq + phase) * ${SHIMMER_AMP.toFixed(3)} * uAmpScale;
    lum += sweep + shimmer;
  }

  lum = clamp(lum, 0.0, 1.0);
  if (uInvert > 0.5) lum = 1.0 - lum;

  float shaped = pow(lum, ${GAMMA_POST.toFixed(2)});
  float charIdx = floor(clamp(shaped, 0.0, 1.0) * (uRampLen - 1.0) + 0.5);

  if (charIdx < 0.5) {
    outColor = uCompositeBg > 0.5 ? vec4(uBgColor, 1.0) : vec4(0.0);
    return;
  }

  float localX = clamp((px - c * uCharW) / uCharW, 0.0, 1.0);
  float localY = clamp((py - (uYOffset + r * uCharH)) / uCharH, 0.0, 1.0);
  float glyphAlpha = texture(uGlyphTex, vec2((charIdx + localX) / uRampLen, localY)).a;

  int shadeIdx = int(clamp(floor(shaped * ${BRIGHT_SHADES - 1}.0 + 0.5), 0.0, ${BRIGHT_SHADES - 1}.0));
  vec3 fg = uPalette[shadeIdx];

  if (uCompositeBg > 0.5) {
    outColor = vec4(mix(uBgColor, fg, glyphAlpha), 1.0);
  } else {
    outColor = vec4(fg * glyphAlpha, glyphAlpha);
  }
}
`;

const GLOW_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uBaseTex;
uniform vec2 uTexelSize;
uniform vec3 uBgColor;
uniform vec4 uGlowColor;
out vec4 outColor;

void main() {
  vec4 base = texture(uBaseTex, vUv);
  vec4 blur = vec4(0.0);
  vec2 offsets[8] = vec2[](
    vec2(-2.0, 0.0), vec2(2.0, 0.0), vec2(0.0, -2.0), vec2(0.0, 2.0),
    vec2(-1.5, -1.5), vec2(1.5, -1.5), vec2(-1.5, 1.5), vec2(1.5, 1.5)
  );
  for (int i = 0; i < 8; i++) {
    blur += texture(uBaseTex, vUv + offsets[i] * uTexelSize);
  }
  blur /= 8.0;

  vec3 glowAdd = blur.rgb * uGlowColor.a * 0.95;
  vec3 composited = uBgColor * (1.0 - base.a) + base.rgb + glowAdd * (1.0 - base.a * 0.45);
  outColor = vec4(clamp(composited, 0.0, 1.0), 1.0);
}
`;

function parseCssColorVec3(color: string): [number, number, number] {
  if (color.startsWith('#')) {
    const hex = color.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex;
    const n = parseInt(full, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(color);
  if (m) {
    return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  }
  return [1, 1, 1];
}

function parseCssColorVec4(color: string): [number, number, number, number] {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(color);
  if (m) {
    return [
      Number(m[1]) / 255,
      Number(m[2]) / 255,
      Number(m[3]) / 255,
      m[4] !== undefined ? Number(m[4]) : 1,
    ];
  }
  return [1, 1, 1, 0.4];
}

function compileProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram {
  const compile = (type: number, src: string): WebGLShader => {
    const sh = gl.createShader(type);
    if (!sh) throw new Error('Could not allocate WebGL shader.');
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) ?? 'Shader compile error';
      gl.deleteShader(sh);
      throw new Error(log);
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, vertSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Could not allocate WebGL program.');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) ?? 'Program link error';
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  return prog;
}

export class WebGL2Renderer implements Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly asciiProg: WebGLProgram;
  private readonly glowProg: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly sourceTex: WebGLTexture;
  private readonly glyphTex: WebGLTexture;
  private readonly fbo: WebGLFramebuffer;
  private readonly fboTex: WebGLTexture;

  private source: PreparedSource | null = null;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;
  private glyphKey = '';

  constructor(canvas: HTMLCanvasElement, onContextLost?: () => void) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 is not supported.');
    }
    this.gl = gl;

    if (onContextLost) {
      canvas.addEventListener(
        'webglcontextlost',
        (e) => {
          e.preventDefault();
          onContextLost();
        },
        { once: true },
      );
    }

    this.asciiProg = compileProgram(gl, QUAD_VERT, ASCII_FRAG);
    this.glowProg = compileProgram(gl, QUAD_VERT, GLOW_FRAG);

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const sourceTex = gl.createTexture();
    const glyphTex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    const fboTex = gl.createTexture();

    if (!vao || !vbo || !sourceTex || !glyphTex || !fbo || !fboTex) {
      throw new Error('Failed to create WebGL2 resources.');
    }

    this.vao = vao;
    this.sourceTex = sourceTex;
    this.glyphTex = glyphTex;
    this.fbo = fbo;
    this.fboTex = fboTex;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.asciiProg, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    gl.bindTexture(gl.TEXTURE_2D, sourceTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindTexture(gl.TEXTURE_2D, glyphTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindTexture(gl.TEXTURE_2D, fboTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  setSource(src: PreparedSource): void {
    this.source = src;
    const gl = this.gl;
    const total = src.width * src.height;
    const rgba = new Uint8Array(total * 4);
    for (let i = 0; i < total; i++) {
      const p = i * 4;
      rgba[p] = Math.min(255, Math.max(0, Math.round((src.lum[i] ?? 0) * 255)));
      rgba[p + 1] = Math.min(255, Math.max(0, Math.round(((src.edge[i] ?? 0) * 0.5 + 0.5) * 255)));
      rgba[p + 2] = 0;
      rgba[p + 3] = 255;
    }

    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      src.width,
      src.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      rgba,
    );
  }

  resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.dpr = Math.min(dpr || 1, 2);
    this.viewW = Math.max(1, cssWidth);
    this.viewH = Math.max(1, cssHeight);
    const pw = Math.floor(this.viewW * this.dpr);
    const ph = Math.floor(this.viewH * this.dpr);
    this.canvas.width = pw;
    this.canvas.height = ph;

    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, pw, ph, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private ensureGlyphStrip(p: RenderParams, charW: number, charH: number, fontSize: number): void {
    const key = `${p.settings.ramp}|${p.settings.cols}|${this.viewW}|${this.dpr}`;
    if (this.glyphKey === key) return;
    this.glyphKey = key;

    const strip = buildMonochromeGlyphStrip(p.settings.ramp, charW, charH, fontSize, this.dpr);
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.glyphTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, strip.canvas);
    strip.canvas.width = 0;
    strip.canvas.height = 0;
  }

  render(p: RenderParams): void {
    const gl = this.gl;
    if (gl.isContextLost()) return;

    const theme = THEMES[p.settings.theme];
    const bg = parseCssColorVec3(theme.background);

    if (!this.source) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(bg[0], bg[1], bg[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }

    const grid = computeGrid(this.viewW, this.viewH, p.settings.cols);
    this.ensureGlyphStrip(p, grid.charW, grid.charH, grid.fontSize);

    const { mapScaleX, mapScaleY } = computeAspectScale(
      this.source.width,
      this.source.height,
      this.viewW,
      this.viewH,
      p.settings.fit,
    );
    const fm = computeFrameMotion(p.t, p.settings, p.pointer);
    const rampLen = RAMPS[p.settings.ramp].length;
    const useGlow = p.settings.glow;

    gl.bindFramebuffer(gl.FRAMEBUFFER, useGlow ? this.fbo : null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.asciiProg);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uSourceTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.glyphTex);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uGlyphTex'), 1);

    const u = (name: string): WebGLUniformLocation | null =>
      gl.getUniformLocation(this.asciiProg, name);
    gl.uniform2f(u('uViewSize'), this.viewW, this.viewH);
    gl.uniform2f(u('uSrcSize'), this.source.width, this.source.height);
    gl.uniform1f(u('uDpr'), this.dpr);
    gl.uniform1f(u('uCols'), grid.cols);
    gl.uniform1f(u('uRows'), grid.rows);
    gl.uniform1f(u('uCharW'), grid.charW);
    gl.uniform1f(u('uCharH'), grid.charH);
    gl.uniform1f(u('uYOffset'), grid.yOffset);
    gl.uniform1f(u('uRampLen'), rampLen);
    gl.uniform2f(u('uMapScale'), mapScaleX, mapScaleY);
    gl.uniform1f(u('uZoom'), Math.max(1, p.settings.zoom));
    gl.uniform2f(u('uPan'), p.settings.panX, p.settings.panY);
    gl.uniform1f(u('uContain'), p.settings.fit === 'contain' ? 1 : 0);

    gl.uniform1f(u('uTime'), fm.t);
    gl.uniform1f(u('uAmpScale'), fm.ampScale);
    gl.uniform1f(u('uBreathZoom'), fm.breathZoom);
    gl.uniform2f(u('uDrift'), fm.driftX, fm.driftY);
    gl.uniform2f(u('uSweepDir'), fm.sweepAngleX, fm.sweepAngleY);
    gl.uniform1f(u('uWaveXFreq1'), fm.waveXFreq1);
    gl.uniform1f(u('uWaveXFreq2'), fm.waveXFreq2);
    gl.uniform1f(u('uWaveYFreq1'), fm.waveYFreq1);
    gl.uniform1f(u('uWaveYFreq2'), fm.waveYFreq2);
    gl.uniform1f(u('uSweepPhaseFreq'), fm.sweepPhaseFreq);
    gl.uniform1f(u('uShimmerFreq'), fm.shimmerFreq);

    const rip = p.ripple;
    gl.uniform3f(u('uRipple'), rip?.x ?? 0.5, rip?.y ?? 0.5, rip?.amp ?? 0);
    gl.uniform1f(u('uContrast'), p.settings.contrast);
    gl.uniform1f(u('uInvert'), p.settings.invert ? 1 : 0);

    gl.uniform3f(u('uBgColor'), bg[0], bg[1], bg[2]);
    const paletteFlat = new Float32Array(BRIGHT_SHADES * 3);
    for (let i = 0; i < BRIGHT_SHADES; i++) {
      const c = parseCssColorVec3(theme.colors[i] ?? '#ffffff');
      paletteFlat[i * 3] = c[0];
      paletteFlat[i * 3 + 1] = c[1];
      paletteFlat[i * 3 + 2] = c[2];
    }
    gl.uniform3fv(u('uPalette'), paletteFlat);
    gl.uniform1f(u('uCompositeBg'), useGlow ? 0 : 1);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (useGlow) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.glowProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
      gl.uniform1i(gl.getUniformLocation(this.glowProg, 'uBaseTex'), 0);
      gl.uniform2f(
        gl.getUniformLocation(this.glowProg, 'uTexelSize'),
        1 / Math.max(1, this.canvas.width),
        1 / Math.max(1, this.canvas.height),
      );
      gl.uniform3f(gl.getUniformLocation(this.glowProg, 'uBgColor'), bg[0], bg[1], bg[2]);
      const gc = parseCssColorVec4(theme.glowColor);
      gl.uniform4f(gl.getUniformLocation(this.glowProg, 'uGlowColor'), gc[0], gc[1], gc[2], gc[3]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  toText(p: RenderParams): string {
    return renderAsciiText(this.source, this.viewW, this.viewH, p);
  }
}
