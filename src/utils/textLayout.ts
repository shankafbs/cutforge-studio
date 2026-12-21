export interface WrappedTextLayout {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  maxLineWidth: number;
  boxPadX: number;
  boxPadY: number;
  boxWidth: number;
  boxHeight: number;
  scaleApplied: number;
}

/**
 * Computes a responsive horizontal safe width based on canvas dimensions
 * and aspect ratio so subtitles always sit neatly inside the frame.
 */
export function getSafeTextWidth(canvasWidth: number, canvasHeight: number): number {
  const isPortrait = canvasHeight > canvasWidth;
  // Slightly tighter horizontal margin on vertical Reels/Shorts (84%) vs landscape (88%)
  const ratio = isPortrait ? 0.84 : 0.88;
  return Math.max(80, canvasWidth * ratio);
}

/**
 * Wraps text into lines using a supplied measurement function (real Canvas measureText in preview,
 * calibrated character estimator in Node/FFmpeg export). Preserves explicit newlines.
 */
export function wrapTextLines(
  text: string,
  maxWidth: number,
  measureWidth: (str: string) => number
): string[] {
  const safeMax = Math.max(24, maxWidth);
  const rawParagraphs = String(text || '').split('\n');
  const out: string[] = [];

  for (const para of rawParagraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }

    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (measureWidth(candidate) <= safeMax) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          out.push(currentLine);
          currentLine = '';
        }
        // If a single word is wider than maxWidth, break it cleanly by characters
        if (measureWidth(word) > safeMax && word.length > 1) {
          let chunk = '';
          for (const ch of word) {
            const nextChunk = chunk + ch;
            if (chunk && measureWidth(nextChunk) > safeMax) {
              out.push(chunk);
              chunk = ch;
            } else {
              chunk = nextChunk;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    }

    if (currentLine) {
      out.push(currentLine);
    }
  }

  return out.length > 0 ? out : [''];
}

/**
 * Canvas 2D smart subtitle/text layout:
 * 1. Scales font size, stroke, and padding relative to the active video width.
 * 2. Accounts for clip.transform.scale so enlarging a caption wraps cleanly instead of clipping off-screen.
 * 3. Automatically shrinks effective fontSize only when a wrapped block would still exceed safe width/height.
 */
export function computeCanvasTextLayout(opts: {
  ctx: CanvasRenderingContext2D;
  text: string;
  baseFontSize: number;
  fontWeight: string;
  fontFamily: string;
  italic?: boolean;
  canvasWidth: number;
  canvasHeight: number;
  clipScale?: number;
  boxPadding?: number;
  strokeWidth?: number;
  letterSpacingPx?: number;
  isCaptionOrText?: boolean;
}): WrappedTextLayout {
  const {
    ctx,
    text,
    baseFontSize,
    fontWeight,
    fontFamily,
    italic,
    canvasWidth,
    canvasHeight,
    clipScale = 1,
    boxPadding = 18,
    strokeWidth = 0,
    letterSpacingPx = 0,
  } = opts;

  const resFactor = canvasWidth / 1280;
  const effScale = Math.max(0.15, Number(clipScale) || 1);
  const fontStylePrefix = italic ? 'italic ' : '';

  // Safe inner dimensions expressed in the clip's LOCAL (pre-ctx.scale) coordinate space
  const safeOuterW = getSafeTextWidth(canvasWidth, canvasHeight);
  const safeOuterH = canvasHeight * 0.80;
  const localSafeW = safeOuterW / effScale;
  const localSafeH = safeOuterH / effScale;

  let fontSize = Math.max(8, baseFontSize * resFactor);
  let padX = Math.max(4, boxPadding * resFactor);
  let padY = Math.max(3, padX * 0.56);
  const strokeAllowance = Math.max(0, strokeWidth * resFactor * 1.5);

  const measureWithFont = (fs: number) => {
    ctx.font = `${fontStylePrefix}${fontWeight} ${fs}px ${fontFamily}`;
    if ('letterSpacing' in ctx) {
      (ctx as unknown as { letterSpacing: string }).letterSpacing = `${letterSpacingPx.toFixed(1)}px`;
    }
    return (s: string) => ctx.measureText(s).width;
  };

  let lines: string[] = [''];
  let maxLineWidth = 0;
  let boxWidth = 0;
  let boxHeight = 0;
  let lineHeight = fontSize * 1.24;

  // Iteratively wrap and auto-fit if text exceeds horizontal or vertical safe bounds
  for (let attempt = 0; attempt < 6; attempt++) {
    const measure = measureWithFont(fontSize);
    const innerMaxW = Math.max(24, localSafeW - padX * 2 - strokeAllowance);
    lines = wrapTextLines(text, innerMaxW, measure);
    maxLineWidth = lines.reduce((m, line) => Math.max(m, measure(line)), 0);
    lineHeight = fontSize * 1.24;
    boxWidth = Math.max(24, maxLineWidth + padX * 2);
    boxHeight = lines.length * lineHeight + padY * 2;

    const overflowW = boxWidth + strokeAllowance > localSafeW * 1.01;
    const overflowH = boxHeight + strokeAllowance > localSafeH * 1.01;
    if (!overflowW && !overflowH) {
      break;
    }

    const ratioW = overflowW ? localSafeW / (boxWidth + strokeAllowance) : 1;
    const ratioH = overflowH ? localSafeH / (boxHeight + strokeAllowance) : 1;
    const shrink = Math.max(0.45, Math.min(ratioW, ratioH) * 0.94);
    const nextFontSize = Math.max(7, fontSize * shrink);
    if (Math.abs(nextFontSize - fontSize) < 0.4) break;
    fontSize = nextFontSize;
    padX = Math.max(3, padX * shrink);
    padY = Math.max(2, padX * 0.56);
  }

  // Final font binding so caller draws with the exact fitted font
  measureWithFont(fontSize);

  return {
    lines,
    fontSize,
    lineHeight,
    maxLineWidth,
    boxPadX: padX,
    boxPadY: padY,
    boxWidth,
    boxHeight,
    scaleApplied: effScale,
  };
}

/**
 * Estimates character pixel width for FFmpeg drawtext (Liberation/DejaVu/Arial/Segoe UI bold metrics).
 * Slightly conservative so wrapped lines never clip past the frame edge in any font fallback.
 */
function estimateCharWidth(ch: string, fontSize: number, isBold: boolean): number {
  const boldMul = isBold ? 1.07 : 1.0;
  if (ch === ' ') return fontSize * 0.30 * boldMul;
  if (/[iIlj1!.,:;'"|`()\[\]]/.test(ch)) return fontSize * 0.31 * boldMul;
  if (/[ftrJ-]/.test(ch)) return fontSize * 0.41 * boldMul;
  if (/[mwMW@%#]/.test(ch)) return fontSize * 0.88 * boldMul;
  if (/[A-ZÇĞİÖŞÜ]/.test(ch)) return fontSize * 0.69 * boldMul;
  return fontSize * 0.56 * boldMul;
}

/**
 * Node / FFmpeg drawtext responsive text wrapper & auto-fitter.
 * Guarantees exported MP4 subtitles wrap cleanly and never overflow at 9:16, 16:9, 1:1, 4K, etc.
 */
export function fitTextForFfmpegExport(opts: {
  text: string;
  baseFontSize: number;
  outWidth: number;
  outHeight: number;
  clipScale?: number;
  isBold?: boolean;
  boxPadding?: number;
  strokeWidth?: number;
}): { wrappedText: string; fontSize: number; boxPadPx: number; lineCount: number } {
  const {
    text,
    baseFontSize,
    outWidth,
    outHeight,
    clipScale = 1,
    isBold = true,
    boxPadding = 14,
    strokeWidth = 0,
  } = opts;

  const resFactor = outWidth / 1280;
  const effScale = Math.max(0.15, Number(clipScale) || 1);
  const safeW = getSafeTextWidth(outWidth, outHeight);
  const safeH = outHeight * 0.80;

  let fontSize = Math.max(14, Math.round(baseFontSize * resFactor * effScale));
  let boxPadPx = Math.max(4, Math.round(boxPadding * resFactor * effScale));
  const strokeAllowance = Math.max(0, Math.round(strokeWidth * resFactor * effScale * 1.6));

  let lines: string[] = [''];
  for (let attempt = 0; attempt < 6; attempt++) {
    const measure = (s: string) => {
      let w = 0;
      for (const ch of s) w += estimateCharWidth(ch, fontSize, isBold);
      return w;
    };
    const innerMaxW = Math.max(40, safeW - boxPadPx * 2 - strokeAllowance);
    lines = wrapTextLines(text, innerMaxW, measure);
    const maxLineW = lines.reduce((m, line) => Math.max(m, measure(line)), 0);
    const totalH = lines.length * fontSize * 1.28 + boxPadPx * 2;

    const overflowW = maxLineW + boxPadPx * 2 + strokeAllowance > safeW * 1.02;
    const overflowH = totalH + strokeAllowance > safeH * 1.02;
    if (!overflowW && !overflowH) break;

    const ratioW = overflowW ? safeW / (maxLineW + boxPadPx * 2 + strokeAllowance) : 1;
    const ratioH = overflowH ? safeH / (totalH + strokeAllowance) : 1;
    const shrink = Math.max(0.45, Math.min(ratioW, ratioH) * 0.94);
    const nextFs = Math.max(12, Math.round(fontSize * shrink));
    if (nextFs === fontSize) break;
    fontSize = nextFs;
    boxPadPx = Math.max(3, Math.round(boxPadPx * shrink));
  }

  return {
    wrappedText: lines.join('\n'),
    fontSize,
    boxPadPx,
    lineCount: lines.length,
  };
}
