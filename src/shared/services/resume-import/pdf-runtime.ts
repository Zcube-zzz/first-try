/**
 * pdf.js (inside pdf-parse) reads DOMMatrix/Path2D/ImageData globals at
 * module load. Node on Netlify provides none of them, and the native
 * @napi-rs/canvas package is only a transitive dependency of pdf-parse, so
 * a plain require from app code can fail under pnpm's strict layout —
 * which used to surface online as
 * "Failed to load external module pdf-parse: DOMMatrix is not defined".
 *
 * Strategy: prefer the real canvas implementations when they load, and
 * always fall back to small pure-JS polyfills so text extraction never
 * depends on a native binary being traced into the function bundle.
 * The pdf.js worker is likewise handed over as an inline data: URL
 * (pdf-parse/worker getData) instead of a relative file path that may
 * not exist in the deployed bundle layout.
 */

class DOMMatrixPolyfill {
  a = 1;
  b = 0;
  c = 0;
  d = 1;
  e = 0;
  f = 0;
  m11 = 1;
  m12 = 0;
  m13 = 0;
  m14 = 0;
  m21 = 0;
  m22 = 1;
  m23 = 0;
  m24 = 0;
  m31 = 0;
  m32 = 0;
  m33 = 1;
  m34 = 0;
  m41 = 0;
  m42 = 0;
  m43 = 0;
  m44 = 1;
  is2D = true;
  isIdentity = true;

  constructor(init?: number[] | string) {
    if (Array.isArray(init) && init.length >= 6) {
      [this.a, this.b, this.c, this.d, this.e, this.f] = init;
      this.sync();
    }
  }

  private sync() {
    this.m11 = this.a;
    this.m12 = this.b;
    this.m21 = this.c;
    this.m22 = this.d;
    this.m41 = this.e;
    this.m42 = this.f;
    this.isIdentity =
      this.a === 1 &&
      this.b === 0 &&
      this.c === 0 &&
      this.d === 1 &&
      this.e === 0 &&
      this.f === 0;
    return this;
  }

  static fromMatrix(other: DOMMatrixPolyfill) {
    const m = new DOMMatrixPolyfill();
    Object.assign(m, other);
    return m.sync();
  }

  multiply(other: DOMMatrixPolyfill) {
    const m = new DOMMatrixPolyfill();
    m.a = this.a * other.a + this.c * other.b;
    m.b = this.b * other.a + this.d * other.b;
    m.c = this.a * other.c + this.c * other.d;
    m.d = this.b * other.c + this.d * other.d;
    m.e = this.a * other.e + this.c * other.f + this.e;
    m.f = this.b * other.e + this.d * other.f + this.f;
    return m.sync();
  }

  translate(tx = 0, ty = 0) {
    return this.multiply(
      new DOMMatrixPolyfill([1, 0, 0, 1, tx, ty])
    );
  }

  scale(sx = 1, sy = sx) {
    return this.multiply(new DOMMatrixPolyfill([sx, 0, 0, sy, 0, 0]));
  }

  rotate(angleDeg = 0) {
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return this.multiply(
      new DOMMatrixPolyfill([cos, sin, -sin, cos, 0, 0])
    );
  }

  inverse() {
    const det = this.a * this.d - this.b * this.c;
    if (!det) return new DOMMatrixPolyfill();
    const m = new DOMMatrixPolyfill();
    m.a = this.d / det;
    m.b = -this.b / det;
    m.c = -this.c / det;
    m.d = this.a / det;
    m.e = (this.c * this.f - this.d * this.e) / det;
    m.f = (this.b * this.e - this.a * this.f) / det;
    return m.sync();
  }

  transformPoint(point: { x?: number; y?: number } = {}) {
    const x = point.x ?? 0;
    const y = point.y ?? 0;
    return {
      x: this.a * x + this.c * y + this.e,
      y: this.b * x + this.d * y + this.f,
      z: 0,
      w: 1,
    };
  }

  toFloat64Array() {
    return new Float64Array([
      this.m11, this.m12, this.m13, this.m14,
      this.m21, this.m22, this.m23, this.m24,
      this.m31, this.m32, this.m33, this.m34,
      this.m41, this.m42, this.m43, this.m44,
    ]);
  }
}

class Path2DPolyfill {
  // pdf.js only constructs Path2D while rendering vector graphics; text
  // extraction never reads it back. No-op methods keep module load and
  // non-rendering paths working without the native canvas package.
  addPath() {}
  closePath() {}
  moveTo() {}
  lineTo() {}
  bezierCurveTo() {}
  quadraticCurveTo() {}
  arc() {}
  arcTo() {}
  ellipse() {}
  rect() {}
  roundRect() {}
}

class ImageDataPolyfill {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  colorSpace = 'srgb';

  constructor(
    dataOrWidth: Uint8ClampedArray | number,
    widthOrHeight: number,
    maybeHeight?: number
  ) {
    if (typeof dataOrWidth === 'number') {
      this.width = dataOrWidth;
      this.height = widthOrHeight;
      this.data = new Uint8ClampedArray(this.width * this.height * 4);
    } else {
      this.data = dataOrWidth;
      this.width = widthOrHeight;
      this.height =
        maybeHeight ?? dataOrWidth.length / 4 / Math.max(1, widthOrHeight);
    }
  }
}

function loadCanvas(): Record<string, unknown> | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@napi-rs/canvas') as Record<string, unknown>;
  } catch {
    // pnpm strict layout: canvas is pdf-parse's dependency, not ours.
    // Resolve it from pdf-parse's own location instead.
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { createRequire } = require('node:module') as typeof import('node:module');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const pdfParseEntry = require.resolve('pdf-parse');
      if (typeof pdfParseEntry === 'string' && pdfParseEntry.startsWith('/')) {
        return createRequire(pdfParseEntry)('@napi-rs/canvas') as Record<
          string,
          unknown
        >;
      }
    } catch {
      // Fall through to polyfills.
    }
    return null;
  }
}

let runtimeReady = false;

/** Installs canvas globals and the inline pdf.js worker, once. */
export function ensurePdfRuntime() {
  if (runtimeReady) return;
  runtimeReady = true;

  const g = globalThis as Record<string, unknown>;
  if (typeof g.DOMMatrix === 'undefined') {
    const canvas = loadCanvas();
    const fallbacks: Record<string, unknown> = {
      DOMMatrix: DOMMatrixPolyfill,
      Path2D: Path2DPolyfill,
      ImageData: ImageDataPolyfill,
    };
    for (const key of Object.keys(fallbacks)) {
      if (typeof g[key] === 'undefined') {
        g[key] = canvas?.[key] ?? fallbacks[key];
      }
    }
  }
}

interface PdfParseModule {
  PDFParse: {
    setWorker(workerSrc?: string): string;
    new (options: { data: Uint8Array }): unknown;
  };
}

/**
 * Loads pdf-parse with globals installed and the worker pinned to the
 * inline data: URL, so neither depends on bundle file layout.
 */
export function loadPdfParse<T>(): T {
  ensurePdfRuntime();
  // Literal requires keep the external CJS entries traceable.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('pdf-parse') as PdfParseModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const worker = require('pdf-parse/worker') as {
      getData?: () => string;
    };
    const dataUrl = worker.getData?.();
    if (dataUrl) mod.PDFParse.setWorker(dataUrl);
  } catch {
    // Keep pdf-parse's default relative worker path as a fallback.
  }
  return mod as T;
}
