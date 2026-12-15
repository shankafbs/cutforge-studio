import { ColorAdjustments } from '../types/editor';

export interface ClipColorStats {
  meanR: number; // 0..255
  meanG: number; // 0..255
  meanB: number; // 0..255
  meanLuma: number; // 0..255 (Rec.709 luminance)
  lumaStd: number; // 0..128 (scene contrast spread)
  p10Luma: number; // 0..255 (shadow floor)
  p90Luma: number; // 0..255 (highlight ceiling)
  meanSat: number; // 0..1 (HSV saturation)
  warmth: number; // -1..+1 ((R - B) / 255)
  greenTint: number; // -1..+1 ((G - (R + B)/2) / 255)
  dominantHex: string; // e.g. #8a7c6d
  sampleCount: number;
}

export interface ColorDifferenceReport {
  diffPercent: number; // 0..100 overall perceptual mismatch score
  lumaDelta: number; // ref - src (-255..255)
  contrastRatio: number; // refStd / srcStd
  satDelta: number; // refSat - srcSat (-1..1)
  warmthDelta: number; // refWarmth - srcWarmth (-2..2)
  summaryTags: string[]; // Turkish diagnostic badges
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function toHexByte(v: number): string {
  return Math.round(clamp(v, 0, 255))
    .toString(16)
    .padStart(2, '0');
}

/**
 * Computes rich Rec.709 colorimetry statistics from a raw packed RGB24 or RGBA32 pixel buffer.
 * Automatically ignores near-pure-black letterbox borders (< 6 luma) when non-black pixels exist.
 */
export function analyzePixelBufferColorStats(
  bytes: Uint8Array,
  channels: 3 | 4 = 3
): ClipColorStats {
  const totalPixels = Math.floor(bytes.length / channels);
  if (totalPixels <= 0) {
    return {
      meanR: 128,
      meanG: 128,
      meanB: 128,
      meanLuma: 128,
      lumaStd: 42,
      p10Luma: 32,
      p90Luma: 215,
      meanSat: 0.3,
      warmth: 0,
      greenTint: 0,
      dominantHex: '#808080',
      sampleCount: 0,
    };
  }

  // First pass: check how many pixels are non-black (to skip letterbox bars cleanly)
  let nonBlackCount = 0;
  for (let i = 0; i < totalPixels; i++) {
    const off = i * channels;
    const r = bytes[off];
    const g = bytes[off + 1];
    const b = bytes[off + 2];
    if (r > 7 || g > 7 || b > 7) nonBlackCount++;
  }
  const ignoreBlackBars = nonBlackCount > totalPixels * 0.08;

  const lumaHist = new Uint32Array(256);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLuma = 0;
  let sumLumaSq = 0;
  let sumSat = 0;
  let count = 0;

  for (let i = 0; i < totalPixels; i++) {
    const off = i * channels;
    const r = bytes[off];
    const g = bytes[off + 1];
    const b = bytes[off + 2];
    if (ignoreBlackBars && r <= 7 && g <= 7 && b <= 7) continue;

    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    const sat = maxC > 1 ? (maxC - minC) / maxC : 0;

    sumR += r;
    sumG += g;
    sumB += b;
    sumLuma += luma;
    sumLumaSq += luma * luma;
    sumSat += sat;
    lumaHist[Math.min(255, Math.max(0, Math.round(luma)))]++;
    count++;
  }

  const n = Math.max(1, count);
  const meanR = sumR / n;
  const meanG = sumG / n;
  const meanB = sumB / n;
  const meanLuma = sumLuma / n;
  const variance = Math.max(0, sumLumaSq / n - meanLuma * meanLuma);
  const lumaStd = Math.sqrt(variance);
  const meanSat = sumSat / n;

  // Compute 10th and 90th percentile luma from histogram
  let acc = 0;
  let p10Luma = 0;
  let p90Luma = 255;
  let foundP10 = false;
  const target10 = n * 0.1;
  const target90 = n * 0.9;
  for (let bin = 0; bin < 256; bin++) {
    acc += lumaHist[bin];
    if (!foundP10 && acc >= target10) {
      p10Luma = bin;
      foundP10 = true;
    }
    if (acc >= target90) {
      p90Luma = bin;
      break;
    }
  }

  const warmth = (meanR - meanB) / 255;
  const greenTint = (meanG - (meanR + meanB) * 0.5) / 255;
  const dominantHex = `#${toHexByte(meanR)}${toHexByte(meanG)}${toHexByte(meanB)}`;

  return {
    meanR,
    meanG,
    meanB,
    meanLuma,
    lumaStd,
    p10Luma,
    p90Luma,
    meanSat,
    warmth,
    greenTint,
    dominantHex,
    sampleCount: n,
  };
}

/**
 * Quantifies perceptual lighting, contrast, saturation, and white-balance mismatch between two scenes.
 */
export function computeColorDifference(
  src: ClipColorStats,
  ref: ClipColorStats
): ColorDifferenceReport {
  const lumaDelta = ref.meanLuma - src.meanLuma;
  const contrastRatio = ref.lumaStd / Math.max(10, src.lumaStd);
  const satDelta = ref.meanSat - src.meanSat;
  const warmthDelta = ref.warmth - src.warmth;
  const tintDelta = ref.greenTint - src.greenTint;

  // Weighted perceptual mismatch score (0..100%)
  const lumaScore = Math.min(1, Math.abs(lumaDelta) / 95) * 34;
  const wbScore = Math.min(1, (Math.abs(warmthDelta) * 2.4 + Math.abs(tintDelta) * 1.8) / 0.45) * 32;
  const satScore = Math.min(1, Math.abs(satDelta) / 0.38) * 20;
  const ctScore = Math.min(1, Math.abs(Math.log(Math.max(0.25, Math.min(4, contrastRatio)))) / 0.65) * 14;
  const diffPercent = Math.round(clamp(lumaScore + wbScore + satScore + ctScore, 0, 100));

  const summaryTags: string[] = [];
  if (lumaDelta > 14) summaryTags.push('Daha karanlık');
  else if (lumaDelta < -14) summaryTags.push('Daha aydınlık');

  if (warmthDelta > 0.045) summaryTags.push('Daha soğuk ton');
  else if (warmthDelta < -0.045) summaryTags.push('Daha sıcak ton');

  if (satDelta > 0.07) summaryTags.push('Daha soluk renk');
  else if (satDelta < -0.07) summaryTags.push('Daha doygun renk');

  if (contrastRatio > 1.2) summaryTags.push('Düşük kontrast');
  else if (contrastRatio < 0.82) summaryTags.push('Yüksek kontrast');

  if (summaryTags.length === 0) {
    summaryTags.push('Renk dengesi yakın');
  }

  return {
    diffPercent,
    lumaDelta,
    contrastRatio,
    satDelta,
    warmthDelta,
    summaryTags,
  };
}

/**
 * Computes natural, clamped ColorAdjustments that bring `src` scene to match `ref` scene's
 * exposure, contrast, shadow/highlight range, saturation, and white balance.
 *
 * Writes directly into CutForge's ColorAdjustments schema so both live Canvas preview and
 * FFmpeg export render the matched look identically and stay editable / undoable.
 */
export function computeColorMatchAdjustments(
  src: ClipColorStats,
  ref: ClipColorStats,
  strengthPct = 85
): Partial<ColorAdjustments> {
  const s = clamp(strengthPct, 0, 100) / 100;
  if (s <= 0.001) {
    return {
      brightness: 0,
      exposure: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      tint: 0,
      highlights: 0,
      shadows: 0,
    };
  }

  // 1. Luminance / Exposure match (FFmpeg eq=brightness uses (brightness + 0.7*exposure)/100)
  // Moving luma by deltaLuma/255 needs ~100 * deltaLuma / 255 combined brightness units
  const totalLumaUnits = ((ref.meanLuma - src.meanLuma) / 255) * 95 * s;
  const exposure = Math.round(clamp(totalLumaUnits * 0.65, -42, 42));
  const brightness = Math.round(clamp(totalLumaUnits * 0.55, -36, 36));

  // 2. Shadows & Highlights micro-alignment
  const shadowDelta = ((ref.p10Luma - src.p10Luma) / 255) * 65 * s;
  const highlightDelta = ((ref.p90Luma - src.p90Luma) / 255) * 65 * s;
  const shadows = Math.round(clamp(shadowDelta - totalLumaUnits * 0.4, -30, 30));
  const highlights = Math.round(clamp(highlightDelta - totalLumaUnits * 0.4, -30, 30));

  // 3. Contrast match (via luma standard deviation ratio)
  const rawContrastRatio = ref.lumaStd / Math.max(12, src.lumaStd);
  const contrast = Math.round(clamp((rawContrastRatio - 1) * 58 * s, -38, 44));

  // 4. Saturation match (combining ratio + direct difference for low-sat safety)
  const satRatioTerm = (ref.meanSat / Math.max(0.08, src.meanSat) - 1) * 55;
  const satDiffTerm = (ref.meanSat - src.meanSat) * 140;
  const saturation = Math.round(clamp((satRatioTerm * 0.55 + satDiffTerm * 0.45) * s, -45, 52));

  // 5. White balance Temperature (warmth = (R-B)/255; FFmpeg full-range colorbalance shifts R-B ~ 0.36 * temp/100)
  const warmthDiff = ref.warmth - src.warmth;
  const temperature = Math.round(clamp((warmthDiff / 0.34) * 100 * s, -88, 88));

  // 6. Green / Magenta Tint
  const tintDiff = ref.greenTint - src.greenTint;
  const tint = Math.round(clamp((-tintDiff / 0.28) * 100 * s, -55, 55));

  return {
    brightness,
    exposure,
    contrast,
    saturation,
    temperature,
    tint,
    highlights,
    shadows,
  };
}
