/**
 * Adobe / DaVinci Resolve standard .cube 3D & 1D LUT parser, fast Canvas trilinear renderer,
 * and built-in cinematic .cube LUT generator (100% compatible with FFmpeg `lut3d`).
 */

export interface ParsedCubeLut {
  title: string;
  size: number;
  is3D: boolean;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  data: Float32Array;
}

export interface BuiltInLutPreset {
  id: string;
  name: string;
  description: string;
  swatch: string;
}

export const BUILTIN_CUBE_LUTS: BuiltInLutPreset[] = [
  {
    id: 'teal_orange',
    name: 'Teal & Orange',
    description: 'Hollywood aksiyon sinema renk profili',
    swatch: 'linear-gradient(135deg, #0d5c63, #e07a22)',
  },
  {
    id: 'cinema_2383',
    name: 'Sinema 2383',
    description: 'Kodak 2383 baskı filmi derin kontrast',
    swatch: 'linear-gradient(135deg, #1b2838, #c8965c)',
  },
  {
    id: 'kodak_warm',
    name: 'Kodak Sıcak',
    description: 'Altın saat & sıcak nostaljik film tonu',
    swatch: 'linear-gradient(135deg, #7c3a17, #f4c06a)',
  },
  {
    id: 'moody_dark',
    name: 'Moody Koyu',
    description: 'Mat siyahlar & dramatik düşük doygunluk',
    swatch: 'linear-gradient(135deg, #12161f, #4c5b6e)',
  },
  {
    id: 'nordic_cold',
    name: 'Kuzey Soğuk',
    description: 'Buz mavisi gölgeler & temiz beyazlar',
    swatch: 'linear-gradient(135deg, #132a46, #6ec4e8)',
  },
  {
    id: 'fuji_vivid',
    name: 'Fuji Canlı',
    description: 'Zümrüt yeşilleri & canlı seyahat renkleri',
    swatch: 'linear-gradient(135deg, #0f5c43, #ff6b6b)',
  },
];

const lutCache = new Map<string, ParsedCubeLut>();

export function getCachedCubeLut(filePath: string): ParsedCubeLut | null {
  return lutCache.get(filePath) || null;
}

export function setCachedCubeLut(filePath: string, lut: ParsedCubeLut): void {
  lutCache.set(filePath, lut);
}

export function cacheCubeLutFromText(filePath: string, raw: string): ParsedCubeLut | null {
  const parsed = parseCubeLut(raw);
  if (parsed) {
    lutCache.set(filePath, parsed);
  }
  return parsed;
}

/**
 * Parses standard .cube LUT text (3D or 1D) into a tight Float32Array.
 */
export function parseCubeLut(raw: string): ParsedCubeLut | null {
  if (!raw || typeof raw !== 'string') return null;
  const lines = raw.replace(/^\uFEFF/, '').split(/\r?\n/);

  let title = 'Custom LUT';
  let size3D = 0;
  let size1D = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const values: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('TITLE')) {
      const m = line.match(/TITLE\s+"([^"]+)"/i) || line.match(/TITLE\s+(.+)/i);
      if (m) title = m[1].trim();
      continue;
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      const parts = line.split(/\s+/);
      size3D = parseInt(parts[1] || '0', 10) || 0;
      continue;
    }
    if (line.startsWith('LUT_1D_SIZE')) {
      const parts = line.split(/\s+/);
      size1D = parseInt(parts[1] || '0', 10) || 0;
      continue;
    }
    if (line.startsWith('DOMAIN_MIN')) {
      const p = line.split(/\s+/).slice(1).map(Number);
      if (p.length >= 3 && p.every(Number.isFinite)) domainMin = [p[0], p[1], p[2]];
      continue;
    }
    if (line.startsWith('DOMAIN_MAX')) {
      const p = line.split(/\s+/).slice(1).map(Number);
      if (p.length >= 3 && p.every(Number.isFinite)) domainMax = [p[0], p[1], p[2]];
      continue;
    }
    if (/^[A-Za-z_]/.test(line)) {
      // Skip other metadata keywords (e.g. LUT_1D_INPUT_RANGE)
      continue;
    }

    const parts = line.split(/\s+/);
    if (parts.length >= 3) {
      const r = Number(parts[0]);
      const g = Number(parts[1]);
      const b = Number(parts[2]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        values.push(r, g, b);
      }
    }
  }

  if (size3D >= 2 && size3D <= 129) {
    const expected = size3D * size3D * size3D * 3;
    if (values.length < expected) return null;
    return {
      title,
      size: size3D,
      is3D: true,
      domainMin,
      domainMax,
      data: new Float32Array(values.slice(0, expected)),
    };
  }

  if (size1D >= 2 && size1D <= 65536) {
    const expected = size1D * 3;
    if (values.length < expected) return null;
    return {
      title,
      size: size1D,
      is3D: false,
      domainMin,
      domainMax,
      data: new Float32Array(values.slice(0, expected)),
    };
  }

  return null;
}

/**
 * Applies a parsed .cube 3D or 1D LUT directly onto Canvas ImageData using fast trilinear interpolation.
 */
export function applyCubeLutToImageData(
  imgData: ImageData,
  lut: ParsedCubeLut,
  intensity01: number
): void {
  const mix = Math.max(0, Math.min(1, intensity01));
  if (mix <= 0.001) return;

  const pixels = imgData.data;
  const table = lut.data;
  const size = lut.size;
  const maxIdx = size - 1;
  const dMinR = lut.domainMin[0];
  const dMinG = lut.domainMin[1];
  const dMinB = lut.domainMin[2];
  const dSpanR = Math.max(1e-5, lut.domainMax[0] - dMinR);
  const dSpanG = Math.max(1e-5, lut.domainMax[1] - dMinG);
  const dSpanB = Math.max(1e-5, lut.domainMax[2] - dMinB);
  const invMix = 1 - mix;

  if (!lut.is3D) {
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] === 0) continue;
      const r0 = pixels[i] / 255;
      const g0 = pixels[i + 1] / 255;
      const b0 = pixels[i + 2] / 255;

      const fr = Math.max(0, Math.min(1, (r0 - dMinR) / dSpanR)) * maxIdx;
      const fg = Math.max(0, Math.min(1, (g0 - dMinG) / dSpanG)) * maxIdx;
      const fb = Math.max(0, Math.min(1, (b0 - dMinB) / dSpanB)) * maxIdx;

      const ir = Math.min(maxIdx - 1, fr | 0);
      const ig = Math.min(maxIdx - 1, fg | 0);
      const ib = Math.min(maxIdx - 1, fb | 0);
      const tr = fr - ir;
      const tg = fg - ig;
      const tb = fb - ib;

      const outR = table[ir * 3] * (1 - tr) + table[(ir + 1) * 3] * tr;
      const outG = table[ig * 3 + 1] * (1 - tg) + table[(ig + 1) * 3 + 1] * tg;
      const outB = table[ib * 3 + 2] * (1 - tb) + table[(ib + 1) * 3 + 2] * tb;

      pixels[i] = Math.max(0, Math.min(255, Math.round((r0 * invMix + outR * mix) * 255)));
      pixels[i + 1] = Math.max(0, Math.min(255, Math.round((g0 * invMix + outG * mix) * 255)));
      pixels[i + 2] = Math.max(0, Math.min(255, Math.round((b0 * invMix + outB * mix) * 255)));
    }
    return;
  }

  // 3D LUT trilinear interpolation (standard .cube layout: R fastest, G middle, B slowest)
  const strideG = size * 3;
  const strideB = size * size * 3;

  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 0) continue;
    const r0 = pixels[i] / 255;
    const g0 = pixels[i + 1] / 255;
    const b0 = pixels[i + 2] / 255;

    const fr = Math.max(0, Math.min(1, (r0 - dMinR) / dSpanR)) * maxIdx;
    const fg = Math.max(0, Math.min(1, (g0 - dMinG) / dSpanG)) * maxIdx;
    const fb = Math.max(0, Math.min(1, (b0 - dMinB) / dSpanB)) * maxIdx;

    const rL = Math.min(maxIdx - 1, fr | 0);
    const gL = Math.min(maxIdx - 1, fg | 0);
    const bL = Math.min(maxIdx - 1, fb | 0);
    const rF = fr - rL;
    const gF = fg - gL;
    const bF = fb - bL;

    const c000 = bL * strideB + gL * strideG + rL * 3;
    const c100 = c000 + 3;
    const c010 = c000 + strideG;
    const c110 = c010 + 3;
    const c001 = c000 + strideB;
    const c101 = c001 + 3;
    const c011 = c001 + strideG;
    const c111 = c011 + 3;

    const r1F = 1 - rF;
    const g1F = 1 - gF;
    const b1F = 1 - bF;

    for (let ch = 0; ch < 3; ch++) {
      const c00 = table[c000 + ch] * r1F + table[c100 + ch] * rF;
      const c10 = table[c010 + ch] * r1F + table[c110 + ch] * rF;
      const c01 = table[c001 + ch] * r1F + table[c101 + ch] * rF;
      const c11 = table[c011 + ch] * r1F + table[c111 + ch] * rF;
      const c0 = c00 * g1F + c10 * gF;
      const c1 = c01 * g1F + c11 * gF;
      const lutVal = c0 * b1F + c1 * bF;
      const orig = ch === 0 ? r0 : ch === 1 ? g0 : b0;
      pixels[i + ch] = Math.max(0, Math.min(255, Math.round((orig * invMix + lutVal * mix) * 255)));
    }
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function sCurve(v: number, strength: number): number {
  // Smooth cinematic S-curve contrast around midtones
  const s = v * v * (3 - 2 * v);
  return v + (s - v) * strength;
}

/**
 * Generates a real Adobe .cube 3D LUT file string for our 6 built-in cinematic LUT presets.
 * Both Canvas Preview and FFmpeg `lut3d` consume this exact .cube file for 100% color parity.
 */
export function generateBuiltInCubeText(presetId: string, size = 17): string {
  const preset = BUILTIN_CUBE_LUTS.find((p) => p.id === presetId) || BUILTIN_CUBE_LUTS[0];
  const lines: string[] = [
    `TITLE "${preset.name}"`,
    `LUT_3D_SIZE ${size}`,
    'DOMAIN_MIN 0.0 0.0 0.0',
    'DOMAIN_MAX 1.0 1.0 1.0',
  ];

  const denom = Math.max(1, size - 1);
  for (let bi = 0; bi < size; bi++) {
    const bIn = bi / denom;
    for (let gi = 0; gi < size; gi++) {
      const gIn = gi / denom;
      for (let ri = 0; ri < size; ri++) {
        const rIn = ri / denom;
        let r = rIn;
        let g = gIn;
        let b = bIn;
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const shadowW = Math.pow(1 - luma, 1.6);
        const highW = Math.pow(luma, 1.4);

        switch (preset.id) {
          case 'teal_orange': {
            r = sCurve(r, 0.28);
            g = sCurve(g, 0.22);
            b = sCurve(b, 0.26);
            // Push shadows toward cool teal, highlights & skin tones toward warm orange
            r = r - shadowW * 0.09 + highW * 0.11;
            g = g + shadowW * 0.03 + highW * 0.02;
            b = b + shadowW * 0.12 - highW * 0.11;
            // Subtle vibrancy boost
            const nl = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = nl + (r - nl) * 1.16;
            g = nl + (g - nl) * 1.12;
            b = nl + (b - nl) * 1.18;
            break;
          }
          case 'cinema_2383': {
            // Classic Kodak 2383 print stock: deep crisp blacks, rich golden highlights, cyan-leaning shadows
            r = sCurve(r, 0.42);
            g = sCurve(g, 0.4);
            b = sCurve(b, 0.44);
            r = r * 0.96 + 0.025 + highW * 0.06 - shadowW * 0.04;
            g = g * 0.96 + 0.022 + highW * 0.02;
            b = b * 0.93 + 0.032 + shadowW * 0.06 - highW * 0.07;
            break;
          }
          case 'kodak_warm': {
            // Golden hour film warmth + gently lifted matte blacks
            r = sCurve(r, 0.2) * 0.94 + 0.045 + highW * 0.08;
            g = sCurve(g, 0.18) * 0.92 + 0.035 + highW * 0.04;
            b = sCurve(b, 0.22) * 0.84 + 0.035 - highW * 0.07;
            break;
          }
          case 'moody_dark': {
            // Desaturated moody cinema with matte lifted blacks and compressed highlights
            const ml = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = ml + (r - ml) * 0.68;
            g = ml + (g - ml) * 0.72;
            b = ml + (b - ml) * 0.78;
            r = sCurve(r, 0.35) * 0.86 + 0.045 - shadowW * 0.03;
            g = sCurve(g, 0.35) * 0.88 + 0.048;
            b = sCurve(b, 0.35) * 0.91 + 0.055 + shadowW * 0.04;
            break;
          }
          case 'nordic_cold': {
            // Crisp cool Scandinavian blue-slate grade
            r = sCurve(r, 0.25) * 0.91 + 0.015 - shadowW * 0.05;
            g = sCurve(g, 0.24) * 0.96 + 0.02;
            b = sCurve(b, 0.22) * 1.04 + 0.035 + shadowW * 0.07;
            const cl = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = cl + (r - cl) * 0.88;
            g = cl + (g - cl) * 0.94;
            b = cl + (b - cl) * 1.08;
            break;
          }
          case 'fuji_vivid': {
            // Fuji Velvia / Eterna vivid greens, clean reds, punchy travel color
            r = sCurve(r, 0.32);
            g = sCurve(g, 0.28);
            b = sCurve(b, 0.3);
            const fl = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            r = fl + (r - fl) * 1.24;
            g = fl + (g - fl) * 1.28 + shadowW * 0.025;
            b = fl + (b - fl) * 1.18 + shadowW * 0.03;
            break;
          }
        }

        lines.push(`${clamp01(r).toFixed(5)} ${clamp01(g).toFixed(5)} ${clamp01(b).toFixed(5)}`);
      }
    }
  }

  return `${lines.join('\n')}\n`;
}
