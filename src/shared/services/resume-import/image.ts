/**
 * Turns a rendered page or a photo into a grayscale PNG that OCR reads well.
 *
 * A plain `normalize()` is not safe here: it picks its range by percentile, so
 * on a mostly blank page (the last page of a resume) the range lands on the
 * background and the text disappears. The stretch below is chosen from the
 * median instead and only applied when the image really is faint.
 */

const FAINT_CONTRAST = 45;
const MIN_RANGE = 50;
const SAMPLE_WIDTH = 128;

export interface ContrastStretch {
  slope: number;
  intercept: number;
}

/** `samples` are grayscale bytes of a small thumbnail of the page. */
export function planContrastStretch(
  samples: ArrayLike<number>
): ContrastStretch | null {
  const sorted = Array.from(samples).sort((a, b) => a - b);
  if (sorted.length < 2) return null;
  const at = (quantile: number) =>
    sorted[
      Math.min(sorted.length - 1, Math.floor(quantile * (sorted.length - 1)))
    ];
  const median = at(0.5);
  // The 0.2% quantile still lands on text when a page is mostly blank, where
  // the 1% quantile would sit on the paper and cry "low contrast".
  const dark = at(0.002);
  const contrast = median - dark;
  // Nothing to stretch: a blank page, or text that is already dark enough.
  if (contrast <= 2 || contrast >= FAINT_CONTRAST) return null;
  // Never let the black point creep up to the background: faint paper noise
  // would be amplified into speckles around sparse text.
  const black = Math.min(dark, median - MIN_RANGE);
  const white = Math.max(median, black + 1);
  const slope = 255 / (white - black);
  return { slope, intercept: -black * slope };
}

interface SharpImage {
  rotate(): SharpImage;
  flatten(options: { background: string }): SharpImage;
  resize(options: { width: number; withoutEnlargement?: boolean }): SharpImage;
  grayscale(): SharpImage;
  linear(a: number, b: number): SharpImage;
  png(): SharpImage;
  raw(): SharpImage;
  toBuffer(): Promise<Buffer>;
}

type SharpModule = (
  input?: Buffer,
  options?: { limitInputPixels?: number }
) => SharpImage;

let sharpCache: SharpModule | null = null;
function loadSharp(): SharpModule {
  if (!sharpCache) {
    // Lazy: a top-level native require crashes the whole route module on
    // serverless bundles where the sharp binary is excluded or mismatched.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharpModule = require('sharp') as
      | SharpModule
      | { default: SharpModule };
    sharpCache =
      typeof sharpModule === 'function' ? sharpModule : sharpModule.default;
  }
  return sharpCache;
}

export async function prepareImageForOcr(input: Buffer) {
  let sharp: SharpModule;
  try {
    sharp = loadSharp();
  } catch {
    // Sharp's native libvips may not be traced into the serverless bundle.
    // OCR still works on the raw page image (rendered PNGs are already at
    // OCR width); only EXIF rotation/grayscale/contrast prep is skipped.
    return input;
  }
  // rotate() honours EXIF orientation; flattening removes transparency.
  const gray = await sharp(input, { limitInputPixels: 60_000_000 })
    .rotate()
    .flatten({ background: '#ffffff' })
    .resize({ width: 2000, withoutEnlargement: true })
    .grayscale()
    .toBuffer();
  const thumbnail = await sharp(gray)
    .resize({ width: SAMPLE_WIDTH })
    .raw()
    .toBuffer();
  const stretch = planContrastStretch(thumbnail);
  // No sharpening: it tripled the character error rate on Latin text.
  return stretch
    ? sharp(gray).linear(stretch.slope, stretch.intercept).png().toBuffer()
    : sharp(gray).png().toBuffer();
}
