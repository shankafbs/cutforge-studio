import { spawn, execFile, ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { app } from 'electron';
import { SFX_LIBRARY, synthesizeSfxWav } from '../src/utils/sfxEngine';
import { analyzePixelBufferColorStats, ClipColorStats } from '../src/utils/colorMatch';
import { fitTextForFfmpegExport } from '../src/utils/textLayout';
import { buildLocalMediaUrl } from './mediaServer';

let activeExportProcess: ChildProcess | null = null;
const pendingProxies = new Map<string, Promise<string>>();

const FFMPEG_FILTER_MAP: Record<string, string> = {
  cinematic: 'eq=contrast=1.18:saturation=1.22,colorbalance=rs=0.06:bs=-0.06',
  vivid: 'eq=saturation=1.45:contrast=1.12:brightness=0.04',
  noir: 'hue=s=0,eq=contrast=1.35:brightness=-0.05',
  vintage: 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131,eq=contrast=1.08',
  cyberpunk: 'eq=contrast=1.25:saturation=1.55,hue=h=15',
  warm_sunset: 'eq=saturation=1.3:brightness=0.05,colorbalance=rs=0.12:gs=0.04:bs=-0.1',
  cold_arctic: 'eq=saturation=0.85:contrast=1.15,colorbalance=rs=-0.08:bs=0.12',
  matte_fade: 'eq=contrast=0.88:brightness=0.08:saturation=0.9',
  hdr_punch: 'eq=contrast=1.3:saturation=1.32:brightness=0.02,unsharp=5:5:1.0:5:5:0.0',
  flashback_sepia: 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131,eq=contrast=0.92:brightness=0.06:saturation=0.72',
  dream_pastel: 'eq=brightness=0.09:contrast=0.88:saturation=1.15,colorbalance=rs=0.08:gs=-0.03:bs=0.1',
  old_cinema_1960: 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131,eq=contrast=1.14:brightness=-0.04:saturation=0.65',
  modern_4k_clean: 'eq=contrast=1.14:saturation=1.18:brightness=0.03,unsharp=5:5:0.75:5:5:0.0',
  future_scifi: 'eq=contrast=1.22:saturation=0.92:brightness=0.02,colorbalance=rs=-0.1:gs=0.04:bs=0.14',
  thriller_green: 'eq=contrast=1.26:saturation=0.82:brightness=-0.06,colorbalance=rs=-0.09:gs=0.11:bs=-0.04',
  blockbuster_action: 'eq=contrast=1.28:saturation=1.26:brightness=-0.02,colorbalance=rs=0.09:gs=-0.02:bs=-0.08,unsharp=5:5:0.8:5:5:0.0',
  golden_memory: 'eq=saturation=1.25:brightness=0.04:contrast=1.05,colorbalance=rs=0.14:gs=0.06:bs=-0.12',
  kodak_portra: 'eq=contrast=1.06:saturation=1.12:brightness=0.03,colorbalance=rs=0.05:gs=0.02:bs=-0.04',
  moody_dark: 'eq=brightness=-0.11:contrast=1.28:saturation=0.76,colorbalance=rs=-0.04:bs=0.06',
};

export function resolveBinary(name: 'ffmpeg' | 'ffprobe'): string {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', exe),
    path.join(app.getAppPath(), 'resources', 'bin', exe),
    path.join(process.cwd(), 'resources', 'bin', exe),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return exe;
}

export function resolveFontFile(bold = true, fontFamily?: string, italic = false): string | null {
  const fam = (fontFamily || '').toLowerCase();
  if (process.platform === 'win32') {
    const winDir = process.env.WINDIR || 'C:\\Windows';
    const fontsDir = path.join(winDir, 'Fonts');
    const familyCandidates: string[] = [];

    if (fam.includes('impact')) {
      familyCandidates.push('impact.ttf', 'ariblk.ttf');
    } else if (fam.includes('arial black')) {
      familyCandidates.push('ariblk.ttf', 'arialbd.ttf');
    } else if (fam.includes('georgia')) {
      if (bold && italic) familyCandidates.push('georgiaz.ttf', 'georgiab.ttf');
      else if (bold) familyCandidates.push('georgiab.ttf', 'georgia.ttf');
      else if (italic) familyCandidates.push('georgiai.ttf', 'georgia.ttf');
      else familyCandidates.push('georgia.ttf');
    } else if (fam.includes('times new roman')) {
      if (bold && italic) familyCandidates.push('timesbi.ttf', 'timesbd.ttf');
      else if (bold) familyCandidates.push('timesbd.ttf', 'times.ttf');
      else if (italic) familyCandidates.push('timesi.ttf', 'times.ttf');
      else familyCandidates.push('times.ttf');
    } else if (fam.includes('trebuchet')) {
      if (bold && italic) familyCandidates.push('trebucbi.ttf', 'trebucbd.ttf');
      else if (bold) familyCandidates.push('trebucbd.ttf', 'trebuc.ttf');
      else if (italic) familyCandidates.push('trebucit.ttf', 'trebuc.ttf');
      else familyCandidates.push('trebuc.ttf');
    } else if (fam.includes('verdana')) {
      if (bold && italic) familyCandidates.push('verdanaz.ttf', 'verdanab.ttf');
      else if (bold) familyCandidates.push('verdanab.ttf', 'verdana.ttf');
      else if (italic) familyCandidates.push('verdanai.ttf', 'verdana.ttf');
      else familyCandidates.push('verdana.ttf');
    } else if (fam.includes('tahoma')) {
      familyCandidates.push(bold ? 'tahomabd.ttf' : 'tahoma.ttf', 'tahoma.ttf');
    } else if (fam.includes('consolas')) {
      if (bold && italic) familyCandidates.push('consolaz.ttf', 'consolab.ttf');
      else if (bold) familyCandidates.push('consolab.ttf', 'consola.ttf');
      else if (italic) familyCandidates.push('consolai.ttf', 'consola.ttf');
      else familyCandidates.push('consola.ttf');
    } else if (fam.includes('courier')) {
      if (bold && italic) familyCandidates.push('courbi.ttf', 'courbd.ttf');
      else if (bold) familyCandidates.push('courbd.ttf', 'cour.ttf');
      else if (italic) familyCandidates.push('couri.ttf', 'cour.ttf');
      else familyCandidates.push('cour.ttf');
    } else if (fam.includes('comic')) {
      if (bold && italic) familyCandidates.push('comicz.ttf', 'comicbd.ttf');
      else if (bold) familyCandidates.push('comicbd.ttf', 'comic.ttf');
      else if (italic) familyCandidates.push('comici.ttf', 'comic.ttf');
      else familyCandidates.push('comic.ttf');
    } else if (fam.includes('inter') || fam.includes('segoe')) {
      if (bold && italic) familyCandidates.push('segoeuiz.ttf', 'segoeuib.ttf');
      else if (bold) familyCandidates.push('segoeuib.ttf', 'segoeui.ttf');
      else if (italic) familyCandidates.push('segoeuii.ttf', 'segoeui.ttf');
      else familyCandidates.push('segoeui.ttf');
    }

    const fallbacks = bold
      ? ['arialbd.ttf', 'segoeuib.ttf', 'calibrib.ttf', 'tahomabd.ttf', 'arial.ttf']
      : ['arial.ttf', 'segoeui.ttf', 'calibri.ttf', 'tahoma.ttf'];
    for (const f of [...familyCandidates, ...fallbacks]) {
      const full = path.join(fontsDir, f);
      if (fs.existsSync(full)) return full;
    }
  } else {
    // Linux / macOS fallback font lookup
    const linuxDirs = ['/usr/share/fonts/truetype/dejavu', '/usr/share/fonts/truetype/liberation'];
    const wantMono = fam.includes('courier') || fam.includes('consolas') || fam.includes('mono');
    const wantSerif = fam.includes('georgia') || fam.includes('times') || fam.includes('serif');
    const names = wantMono
      ? [bold ? 'DejaVuSansMono-Bold.ttf' : 'DejaVuSansMono.ttf', 'LiberationMono-Regular.ttf']
      : wantSerif
      ? [bold ? 'DejaVuSerif-Bold.ttf' : 'DejaVuSerif.ttf', 'LiberationSerif-Regular.ttf']
      : [bold ? 'DejaVuSans-Bold.ttf' : 'DejaVuSans.ttf', 'LiberationSans-Regular.ttf'];
    for (const dir of linuxDirs) {
      for (const n of names) {
        const full = path.join(dir, n);
        if (fs.existsSync(full)) return full;
      }
    }
  }
  return null;
}

export function escapeFfmpegPath(filePath: string): string {
  // FFmpeg filtergraph option paths require forward slashes and escaped colons (C\:/...)
  return filePath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

export function buildAtempoChain(speed: number): string[] {
  const clamped = Math.max(0.25, Math.min(8, speed));
  if (Math.abs(clamped - 1) < 0.01) return [];
  const filters: string[] = [];
  let remaining = clamped;
  while (remaining > 2.0) {
    filters.push('atempo=2.0');
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    filters.push('atempo=0.5');
    remaining /= 0.5;
  }
  if (Math.abs(remaining - 1) >= 0.01) {
    filters.push(`atempo=${remaining.toFixed(3)}`);
  }
  return filters;
}

export function checkFfmpegAvailable(): Promise<{ available: boolean; path: string }> {
  const bin = resolveBinary('ffmpeg');
  return new Promise((resolve) => {
    execFile(bin, ['-version'], (err) => {
      resolve({ available: !err, path: bin });
    });
  });
}

export type FilterComplexFileFlag = '-/filter_complex' | '-filter_complex_script';
const filterComplexFileFlagCache = new Map<string, FilterComplexFileFlag>();

/**
 * Detects whether the active FFmpeg binary supports `-/filter_complex <file>`
 * (FFmpeg 7.1 / 8 / 9+ master, where `-filter_complex_script` was removed in 9.0)
 * or falls back to `-filter_complex_script <file>` (FFmpeg 5 / 6).
 */
export async function detectFilterComplexFileFlag(ffmpegBin?: string): Promise<FilterComplexFileFlag> {
  const ffmpeg = ffmpegBin || resolveBinary('ffmpeg');
  const cached = filterComplexFileFlagCache.get(ffmpeg);
  if (cached) return cached;

  const probeFile = path.join(
    os.tmpdir(),
    `cf_fc_probe_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.txt`
  );
  try {
    fs.writeFileSync(probeFile, '[0:v]null[out]\n', 'utf-8');
    const supportsSlash = await new Promise<boolean>((resolve) => {
      try {
        const proc = spawn(
          ffmpeg,
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-f',
            'lavfi',
            '-i',
            'color=c=black:s=16x16:d=0.05',
            '-/filter_complex',
            probeFile,
            '-map',
            '[out]',
            '-f',
            'null',
            '-',
          ],
          { windowsHide: true }
        );
        proc.on('error', () => resolve(false));
        proc.on('close', (code) => resolve(code === 0));
      } catch {
        resolve(false);
      }
    });
    const flag: FilterComplexFileFlag = supportsSlash ? '-/filter_complex' : '-filter_complex_script';
    filterComplexFileFlagCache.set(ffmpeg, flag);
    return flag;
  } catch {
    return '-filter_complex_script';
  } finally {
    try {
      if (fs.existsSync(probeFile)) fs.unlinkSync(probeFile);
    } catch {
      // ignore
    }
  }
}

export function makeMediaUrl(filePath: string): string {
  return buildLocalMediaUrl(filePath);
}

/**
 * Creates a fast, cached, universally Chromium-playable WebM (VP8 + Opus) preview proxy
 * whenever a source video uses a codec/container Electron cannot decode natively (e.g. H.265/HEVC, MKV, AVI, 10-bit, or non-proprietary H.264 builds).
 * Export STILL uses the untouched full-resolution original filePath!
 */
export function createPreviewProxy(filePath: string, hasAudio = true): Promise<string> {
  if (!fs.existsSync(filePath)) {
    return Promise.reject(new Error(`Dosya bulunamadı: ${filePath}`));
  }
  const stat = fs.statSync(filePath);
  const hash = crypto
    .createHash('sha1')
    .update(`${filePath}|${stat.size}|${stat.mtimeMs}`)
    .digest('hex')
    .slice(0, 16);

  const proxyDir = path.join(app.getPath('userData'), 'proxies');
  fs.mkdirSync(proxyDir, { recursive: true });
  const proxyPath = path.join(proxyDir, `proxy_${hash}.webm`);

  if (fs.existsSync(proxyPath) && fs.statSync(proxyPath).size > 4096) {
    return Promise.resolve(buildLocalMediaUrl(proxyPath));
  }

  const existing = pendingProxies.get(hash);
  if (existing) return existing;

  const ffmpeg = resolveBinary('ffmpeg');
  const tempPath = path.join(proxyDir, `proxy_${hash}.tmp.webm`);

  const task = new Promise<string>((resolve, reject) => {
    const args: string[] = [
      '-y',
      '-i',
      filePath,
      '-map',
      '0:v:0',
      '-sn',
      '-vf',
      "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      '-c:v',
      'libvpx',
      '-deadline',
      'realtime',
      '-cpu-used',
      '8',
      '-crf',
      '26',
      '-b:v',
      '2500k',
      '-g',
      '30',
      '-pix_fmt',
      'yuv420p',
    ];
    if (hasAudio) {
      args.push('-map', '0:a:0?', '-c:a', 'libopus', '-b:a', '128k', '-ac', '2', '-ar', '48000');
    } else {
      args.push('-an');
    }
    args.push('-f', 'webm', tempPath);

    const proc = spawn(ffmpeg, args);
    let stderrTail = '';
    proc.stderr.on('data', (d: Buffer) => {
      stderrTail = (stderrTail + d.toString()).slice(-600);
    });
    proc.on('error', (err) => {
      pendingProxies.delete(hash);
      reject(err);
    });
    proc.on('close', (code) => {
      pendingProxies.delete(hash);
      if (code === 0 && fs.existsSync(tempPath) && fs.statSync(tempPath).size > 2048) {
        try {
          fs.renameSync(tempPath, proxyPath);
          resolve(buildLocalMediaUrl(proxyPath));
        } catch (err) {
          reject(err);
        }
      } else {
        try {
          if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
        } catch {
          // ignore
        }
        reject(new Error(`Önizleme proxy oluşturulamadı (kod ${code}): ${stderrTail.slice(-240)}`));
      }
    });
  });

  pendingProxies.set(hash, task);
  return task;
}

export async function extractWaveform(filePath: string, samples = 160): Promise<number[]> {
  const ffmpeg = resolveBinary('ffmpeg');
  return new Promise((resolve) => {
    const proc = spawn(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        filePath,
        '-t',
        '600',
        '-ac',
        '1',
        '-ar',
        '2000',
        '-f',
        's16le',
        '-vn',
        'pipe:1',
      ],
      { windowsHide: true }
    );
    const chunks: Buffer[] = [];
    let settled = false;
    const finish = (res: number[]) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      finish([]);
    }, 12000);

    // Always drain stderr so Windows pipe buffers never deadlock on MP3 ID3/VBR warnings!
    proc.stderr?.resume();
    proc.stdout.on('data', (d: Buffer) => chunks.push(d));
    proc.on('error', () => finish([]));
    proc.on('close', () => {
      const buf = Buffer.concat(chunks);
      if (buf.length < 4) return finish([]);
      const totalSamples = Math.floor(buf.length / 2);
      const step = Math.max(1, Math.floor(totalSamples / samples));
      const peaks: number[] = [];
      let maxPeak = 1;
      for (let i = 0; i < samples; i++) {
        const start = i * step;
        const end = Math.min(totalSamples, start + step);
        let peak = 0;
        for (let j = start; j < end; j += Math.max(1, Math.floor((end - start) / 16))) {
          const val = Math.abs(buf.readInt16LE(j * 2));
          if (val > peak) peak = val;
        }
        peaks.push(peak);
        if (peak > maxPeak) maxPeak = peak;
      }
      finish(peaks.map((p) => Number((p / maxPeak).toFixed(3))));
    });
  });
}

export function extractSingleThumbnail(
  filePath: string,
  atSeconds = 0.1,
  width = 240
): Promise<string | undefined> {
  const ffmpeg = resolveBinary('ffmpeg');
  return new Promise((resolve) => {
    const proc = spawn(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-ss',
        Math.max(0, atSeconds).toFixed(3),
        '-i',
        filePath,
        '-vframes',
        '1',
        '-vf',
        `scale=${width}:-2`,
        '-q:v',
        '6',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        'pipe:1',
      ],
      { windowsHide: true }
    );
    const chunks: Buffer[] = [];
    let settled = false;
    const finish = (res: string | undefined) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(res);
    };
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      finish(undefined);
    }, 10000);

    proc.stderr?.resume();
    proc.stdout.on('data', (d: Buffer) => chunks.push(d));
    proc.on('error', () => finish(undefined));
    proc.on('close', (code) => {
      const buf = Buffer.concat(chunks);
      if (code === 0 && buf.length > 100) {
        finish(`data:image/jpeg;base64,${buf.toString('base64')}`);
      } else {
        finish(undefined);
      }
    });
  });
}

export async function extractVideoFilmstrip(
  filePath: string,
  duration: number,
  count = 8
): Promise<string[]> {
  if (!fs.existsSync(filePath)) return [];
  const safeDur = Math.max(0.2, Number(duration) || 1);
  const frameCount = Math.max(1, Math.min(12, count));
  const timestamps: number[] = [];
  for (let i = 0; i < frameCount; i++) {
    const t = frameCount === 1 ? Math.min(0.1, safeDur * 0.5) : ((i + 0.5) / frameCount) * safeDur;
    timestamps.push(Math.max(0, Math.min(safeDur - 0.05, t)));
  }
  const results = await Promise.all(timestamps.map((t) => extractSingleThumbnail(filePath, t, 140)));
  return results.filter((u): u is string => Boolean(u));
}

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif']);
const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.aac', '.m4a', '.ogg', '.flac', '.opus', '.wma', '.aiff', '.aif']);

function probeDurationWithFfmpegFallback(filePath: string): Promise<number> {
  const ffmpeg = resolveBinary('ffmpeg');
  return new Promise((resolve) => {
    const proc = spawn(ffmpeg, ['-hide_banner', '-i', filePath, '-f', 'null', '-'], { windowsHide: true });
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve(0);
    }, 10000);
    proc.stdout?.resume();
    proc.stderr?.on('data', (d: Buffer) => {
      if (stderr.length < 32768) stderr += d.toString();
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(0);
    });
    proc.on('close', () => {
      clearTimeout(timer);
      // Match last "time=HH:MM:SS.xx" or header "Duration: HH:MM:SS.xx"
      const timeMatches = [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
      const lastTime = timeMatches[timeMatches.length - 1];
      if (lastTime) {
        const sec = Number(lastTime[1]) * 3600 + Number(lastTime[2]) * 60 + Number(lastTime[3]);
        if (Number.isFinite(sec) && sec > 0) return resolve(sec);
      }
      const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (durMatch) {
        const sec = Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]);
        if (Number.isFinite(sec) && sec > 0) return resolve(sec);
      }
      resolve(0);
    });
  });
}

export async function probeMediaFile(filePath: string) {
  const ffprobe = resolveBinary('ffprobe');
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const isImage = IMAGE_EXTENSIONS.has(ext);
  const isAudioExt = AUDIO_EXTENSIONS.has(ext);

  let info: any = {};
  try {
    const rawJson = await new Promise<string>((resolve, reject) => {
      execFile(
        ffprobe,
        ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
        { maxBuffer: 10 * 1024 * 1024, timeout: 20000, windowsHide: true },
        (err, stdout) => {
          if (err) reject(err);
          else resolve(stdout);
        }
      );
    });
    info = JSON.parse(rawJson || '{}');
  } catch (err) {
    // Some MP3s downloaded from the web have quirky ID3 headers or mismatched containers;
    // try FFmpeg duration probe before failing so valid audio files still import reliably!
    if (isAudioExt || isImage) {
      info = { streams: [], format: {} };
    } else {
      throw err;
    }
  }

  const streams: any[] = Array.isArray(info.streams) ? info.streams : [];
  // Ignore embedded album cover art streams (attached_pic / mjpeg / png) so MP3/M4A/FLAC files are NEVER misclassified as video!
  const videoStream = isAudioExt
    ? undefined
    : streams.find(
        (s) =>
          s.codec_type === 'video' &&
          !s.disposition?.attached_pic &&
          !['mjpeg', 'png', 'bmp', 'gif', 'webp'].includes(String(s.codec_name || '').toLowerCase())
      );
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  let type: 'video' | 'audio' | 'image' = 'video';
  if (isImage) type = 'image';
  else if (isAudioExt || (!videoStream && audioStream)) type = 'audio';

  let duration = isImage
    ? 5
    : Number(info.format?.duration || videoStream?.duration || audioStream?.duration || 0);
  if (!isImage && (!Number.isFinite(duration) || duration <= 0)) {
    duration = await probeDurationWithFfmpegFallback(filePath);
  }
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 5;

  let fps = 30;
  if (videoStream?.r_frame_rate && videoStream.r_frame_rate.includes('/')) {
    const [num, den] = videoStream.r_frame_rate.split('/').map(Number);
    if (den > 0 && num > 0) fps = Math.round(num / den);
  }

  const hasAudio = isAudioExt ? true : Boolean(audioStream);
  const [waveform, thumbnailUrl] = await Promise.all([
    hasAudio ? extractWaveform(filePath, 120) : Promise.resolve(undefined),
    type === 'video' ? extractSingleThumbnail(filePath, Math.min(0.25, safeDuration * 0.1), 240) : Promise.resolve(undefined),
  ]);

  return {
    filePath,
    name: path.basename(filePath),
    type,
    url: makeMediaUrl(filePath),
    duration: safeDuration,
    width: videoStream?.width,
    height: videoStream?.height,
    fps,
    size: stat.size,
    hasAudio,
    waveform,
    thumbnailUrl,
  };
}

export function detectSilence(
  filePath: string,
  noiseDb = -35,
  minDuration = 0.45
): Promise<{ start: number; end: number; duration: number }[]> {
  const ffmpeg = resolveBinary('ffmpeg');
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, [
      '-i',
      filePath,
      '-af',
      `silencedetect=noise=${noiseDb}dB:d=${minDuration}`,
      '-f',
      'null',
      '-',
    ]);

    let stderr = '';
    proc.stderr.on('data', (d: Buffer) => {
      stderr += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', () => {
      const intervals: { start: number; end: number; duration: number }[] = [];
      let currentStart: number | null = null;
      const lines = stderr.split(/\r?\n/);
      for (const line of lines) {
        const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
        if (startMatch) {
          currentStart = parseFloat(startMatch[1]);
        }
        const endMatch = line.match(/silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/);
        if (endMatch) {
          const end = parseFloat(endMatch[1]);
          const dur = parseFloat(endMatch[2]);
          intervals.push({
            start: currentStart ?? Math.max(0, end - dur),
            end,
            duration: dur,
          });
          currentStart = null;
        }
      }
      resolve(intervals);
    });
  });
}

function encodePowerShell(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

export function listWindowsVoices(): Promise<string[]> {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve([]);
    const script =
      'Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name }';
    execFile('powershell.exe', ['-NoProfile', '-EncodedCommand', encodePowerShell(script)], (err, stdout) => {
      if (err) return resolve([]);
      const voices = stdout
        .split(/\r?\n/)
        .map((v) => v.trim())
        .filter(Boolean);
      resolve(voices);
    });
  });
}

export async function generateWindowsTTS(text: string, voice: string, rate = 0) {
  const outDir = path.join(app.getPath('userData'), 'tts');
  fs.mkdirSync(outDir, { recursive: true });
  const wavPath = path.join(outDir, `tts_${Date.now()}.wav`);

  const safeText = text.replace(/'/g, "''");
  const safeVoice = voice.replace(/'/g, "''");
  const safePath = wavPath.replace(/'/g, "''");

  const psScript = [
    '$ErrorActionPreference = "Stop"',
    'Add-Type -AssemblyName System.Speech',
    '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
    safeVoice ? `try { $s.SelectVoice('${safeVoice}') } catch {}` : '',
    `$s.Rate = ${Math.max(-10, Math.min(10, Math.round(rate)))}`,
    `$s.SetOutputToWaveFile('${safePath}')`,
    `$s.Speak('${safeText}')`,
    '$s.Dispose()',
  ]
    .filter(Boolean)
    .join('\n');

  await new Promise<void>((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-EncodedCommand', encodePowerShell(psScript)], (err, _stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolve();
    });
  });

  if (!fs.existsSync(wavPath) || fs.statSync(wavPath).size < 100) {
    throw new Error('Windows TTS ses dosyası oluşturulamadı. Sisteminizde kurulu bir ses paketi olduğundan emin olun.');
  }

  return probeMediaFile(wavPath);
}

/**
 * Samples up to 5 evenly spaced 96x54 RGB24 frames from a video/image clip using FFmpeg
 * and computes exact Rec.709 luminance, contrast, saturation, warmth, and tint statistics
 * for Automatic Scene Color Matching.
 */
export async function analyzeClipColorStats(req: {
  filePath: string;
  sourceStart?: number;
  duration?: number;
  isImage?: boolean;
}): Promise<ClipColorStats> {
  const filePath = req?.filePath;
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Renk analizi için medya dosyası bulunamadı.');
  }
  const ffmpeg = resolveBinary('ffmpeg');
  const isImage =
    Boolean(req.isImage) || /\.(png|jpe?g|webp|bmp|gif)$/i.test(path.extname(filePath));
  const startSec = Math.max(0, Number(req.sourceStart || 0));
  const durSec = Math.max(0.25, Number(req.duration || 4));

  const args: string[] = ['-hide_banner', '-loglevel', 'error'];
  if (isImage) {
    args.push('-i', filePath, '-frames:v', '1', '-vf', 'scale=96:54:flags=area');
  } else {
    const sampleFps = Math.max(0.2, Math.min(2, 4.5 / durSec));
    args.push(
      '-ss',
      startSec.toFixed(3),
      '-t',
      Math.min(18, durSec).toFixed(3),
      '-i',
      filePath,
      '-vf',
      `fps=${sampleFps.toFixed(3)},scale=96:54:flags=area`,
      '-frames:v',
      '5'
    );
  }
  args.push('-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1');

  const rawBuf = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let errText = '';
    const proc = spawn(ffmpeg, args, { windowsHide: true });
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('Renk analizi zaman aşımına uğradı.'));
    }, 15000);

    proc.stdout.on('data', (d: Buffer) => chunks.push(d));
    proc.stderr.on('data', (d: Buffer) => {
      errText += d.toString();
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      const out = Buffer.concat(chunks);
      if (out.length >= 96 * 54 * 3) {
        resolve(out);
      } else if (code !== 0) {
        reject(new Error(`FFmpeg renk analizi başarısız: ${errText.slice(-200)}`));
      } else {
        resolve(out);
      }
    });
  });

  return analyzePixelBufferColorStats(new Uint8Array(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength), 3);
}

export interface HardwareEncoderInfo {
  h264: string | null;
  hevc: string | null;
  vendor: 'nvidia' | 'intel' | 'amd' | 'cpu';
  label: string;
}

let cachedHwInfo: HardwareEncoderInfo | null = null;

function probeSingleEncoder(ffmpeg: string, encoderName: string): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=256x256:r=30:d=0.1',
        '-frames:v',
        '2',
        '-c:v',
        encoderName,
        '-pix_fmt',
        'yuv420p',
        '-f',
        'null',
        '-',
      ],
      { windowsHide: true }
    );
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve(false);
    }, 3500);
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

/**
 * Probes actual hardware GPU encoders (NVIDIA NVENC, Intel QSV, AMD AMF) with a 2-frame null test encode
 * so CutForge Studio only enables GPU acceleration when the driver & GPU genuinely work on this PC.
 */
export async function detectHardwareEncoders(): Promise<HardwareEncoderInfo> {
  if (cachedHwInfo) return cachedHwInfo;
  const ffmpeg = resolveBinary('ffmpeg');
  const candidates: Array<{
    vendor: 'nvidia' | 'intel' | 'amd';
    h264: string;
    hevc: string;
    label: string;
  }> = [
    { vendor: 'nvidia', h264: 'h264_nvenc', hevc: 'hevc_nvenc', label: 'NVIDIA NVENC GPU (8-15x Hızlı)' },
    { vendor: 'intel', h264: 'h264_qsv', hevc: 'hevc_qsv', label: 'Intel QuickSync GPU (5-8x Hızlı)' },
    { vendor: 'amd', h264: 'h264_amf', hevc: 'hevc_amf', label: 'AMD AMF GPU (5-8x Hızlı)' },
  ];

  for (const c of candidates) {
    const h264Ok = await probeSingleEncoder(ffmpeg, c.h264);
    if (h264Ok) {
      const hevcOk = await probeSingleEncoder(ffmpeg, c.hevc);
      cachedHwInfo = {
        h264: c.h264,
        hevc: hevcOk ? c.hevc : null,
        vendor: c.vendor,
        label: c.label,
      };
      return cachedHwInfo;
    }
  }

  cachedHwInfo = {
    h264: null,
    hevc: null,
    vendor: 'cpu',
    label: 'Çoklu Çekirdek CPU (Optimize)',
  };
  return cachedHwInfo;
}

const VOICE_EFFECT_SEMITONES: Record<string, number> = {
  deep: -4.5,
  chipmunk: 7.5,
  demon: -7.5,
  helium: 10.0,
};

/**
 * Builds an FFmpeg audio filter chain supporting speed, preservesPitch, pitchSemitones (-12..+12),
 * 10 CapCut Pro voice changer presets, 3-band EQ, stereo pan, auto loudness normalization,
 * noise reduction, reverse, volume boost up to 300%, fade in/out, and timeline delay.
 */
export function buildClipAudioFilterChain(clip: any): string[] {
  const speed = Math.max(0.25, Math.min(8, Number(clip.speed || 1)));
  const srcEnd = Number(clip.sourceStart || 0) + Number(clip.duration || 1) * speed;
  const aud = clip.audio || {};
  const voiceEffect: string = aud.voiceEffect || 'none';
  const preservesPitch = aud.preservesPitch !== false;
  const userSemitones = Math.max(-12, Math.min(12, Number(aud.pitchSemitones || 0)));
  const effectSemitones = VOICE_EFFECT_SEMITONES[voiceEffect] || 0;
  const totalSemitones = Math.max(-14, Math.min(14, userSemitones + effectSemitones));
  const pitchRatio = Math.pow(2, totalSemitones / 12);

  const safeSrcStart = Math.max(0, Number(clip.sourceStart || 0));
  const safeSrcEnd = Math.max(safeSrcStart + 0.05, srcEnd);
  const aChain: string[] = [
    `atrim=start=${safeSrcStart.toFixed(3)}:end=${safeSrcEnd.toFixed(3)}`,
    'asetpts=PTS-STARTPTS',
    'aresample=48000:async=1:first_pts=0',
    'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo',
  ];

  // Speed & Pitch Shift (with preservesPitch toggle!)
  if (!preservesPitch) {
    // Natural tape speed-up/slow-down: speed directly shifts pitch too!
    const combinedRate = Math.max(0.25, Math.min(4.0, speed * pitchRatio));
    if (Math.abs(combinedRate - 1) >= 0.01) {
      aChain.push(`asetrate=${Math.round(48000 * combinedRate)}`, 'aresample=48000');
    }
    const residualTempo = speed / combinedRate;
    if (Math.abs(residualTempo - 1) >= 0.015) {
      aChain.push(...buildAtempoChain(residualTempo));
    }
  } else if (Math.abs(pitchRatio - 1) >= 0.01) {
    // Shift pitch while preserving clip duration at target `speed`
    aChain.push(`asetrate=${Math.round(48000 * pitchRatio)}`, 'aresample=48000');
    aChain.push(...buildAtempoChain(speed / pitchRatio));
  } else {
    aChain.push(...buildAtempoChain(speed));
  }

  if (clip.reversed) {
    aChain.push('areverse');
  }

  // CapCut Pro Voice Changer Effects (FFmpeg 7 verified parameter formats)
  switch (voiceEffect) {
    case 'deep':
      aChain.push('bass=g=7:f=110:w=0.8', 'treble=g=-3:f=5000');
      break;
    case 'chipmunk':
      aChain.push('highpass=f=220', 'treble=g=4:f=4000');
      break;
    case 'helium':
      aChain.push('highpass=f=320', 'treble=g=6:f=5000');
      break;
    case 'demon':
      aChain.push('bass=g=10:f=90:w=0.8', 'aecho=0.8:0.75:45|90:0.45|0.25', 'treble=g=-4:f=4500');
      break;
    case 'robot':
      aChain.push('tremolo=f=48:d=0.68', 'aecho=0.8:0.88:18:0.55', 'highpass=f=180', 'lowpass=f=4200');
      break;
    case 'megaphone':
      aChain.push('highpass=f=520', 'lowpass=f=2600', 'acompressor=threshold=0.1:ratio=6:attack=5:release=60', 'volume=1.35');
      break;
    case 'echo':
      aChain.push('aecho=0.85:0.8:160|320:0.45|0.22');
      break;
    case 'radio':
      aChain.push('highpass=f=340', 'lowpass=f=2900', 'equalizer=f=1400:width_type=o:width=1.2:g=5');
      break;
    case 'podcast':
      aChain.push(
        'highpass=f=80',
        'equalizer=f=160:width_type=o:width=1.2:g=3.5',
        'equalizer=f=3200:width_type=o:width=1.3:g=2.5',
        'acompressor=threshold=0.125:ratio=3.5:attack=10:release=120'
      );
      break;
  }

  // 3-Band Equalizer (Bas / Orta / Tiz)
  const eqBass = Math.max(-12, Math.min(12, Number(aud.eqBass || 0)));
  const eqMid = Math.max(-12, Math.min(12, Number(aud.eqMid || 0)));
  const eqTreble = Math.max(-12, Math.min(12, Number(aud.eqTreble || 0)));
  if (Math.abs(eqBass) >= 0.5) {
    aChain.push(`equalizer=f=110:width_type=o:width=1.3:g=${eqBass.toFixed(1)}`);
  }
  if (Math.abs(eqMid) >= 0.5) {
    aChain.push(`equalizer=f=1000:width_type=o:width=1.5:g=${eqMid.toFixed(1)}`);
  }
  if (Math.abs(eqTreble) >= 0.5) {
    aChain.push(`equalizer=f=6500:width_type=o:width=1.4:g=${eqTreble.toFixed(1)}`);
  }

  if (aud.noiseReduction) {
    aChain.push('afftdn');
  }
  if (aud.autoNormalize) {
    aChain.push('dynaudnorm=f=150:g=15:p=0.92:m=10');
  }

  // Stereo Pan (-1 Left .. +1 Right)
  const pan = Math.max(-1, Math.min(1, Number(aud.pan || 0)));
  if (Math.abs(pan) >= 0.03) {
    aChain.push(`stereotools=balance_out=${pan.toFixed(2)}`);
  }

  // Volume Boost up to 300%
  if (aud.volume !== undefined && Math.abs(aud.volume - 1) > 0.01) {
    aChain.push(`volume=${Math.max(0, Math.min(3, Number(aud.volume))).toFixed(2)}`);
  }

  if (aud.fadeIn > 0) {
    aChain.push(`afade=t=in:st=0:d=${Math.min(clip.duration, Number(aud.fadeIn)).toFixed(2)}`);
  }
  if (aud.fadeOut > 0 && clip.duration > aud.fadeOut) {
    aChain.push(`afade=t=out:st=${Math.max(0, clip.duration - aud.fadeOut).toFixed(2)}:d=${Number(aud.fadeOut).toFixed(2)}`);
  }

  // Guarantee exact sample rate & monotonic sample clock BEFORE adelay
  aChain.push('aresample=48000:async=1:first_pts=0', 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo');

  const delayMs = Math.max(0, Math.min(36000000, Math.round(Number(clip.startTime || 0) * 1000)));
  if (delayMs > 0) {
    aChain.push(`adelay=${delayMs}|${delayMs}`);
  }
  aChain.push('asetpts=N/SR/TB');
  return aChain;
}

function resolveBundledSfxPath(sfxId: string): string | null {
  const candidates = [
    path.join(process.resourcesPath || '', 'sfx', `${sfxId}.mp3`),
    path.join(app.getAppPath(), 'resources', 'sfx', `${sfxId}.mp3`),
    path.join(process.cwd(), 'resources', 'sfx', `${sfxId}.mp3`),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p) && fs.statSync(p).size > 1024) return p;
  }
  return null;
}

async function ensureRealSfxFile(sfxId: string): Promise<{ filePath: string; realAudio: boolean }> {
  const preset = SFX_LIBRARY.find((p) => p.id === sfxId);
  if (!preset) {
    throw new Error(`Ses efekti bulunamadı: ${sfxId}`);
  }

  // 1. First check bundled offline CC0 studio MP3 shipped inside Portable EXE
  const bundled = resolveBundledSfxPath(preset.id);
  if (bundled) {
    return { filePath: bundled, realAudio: true };
  }

  // 2. Check local userData cache of downloaded CC0 real audio
  const cacheDir = path.join(app.getPath('userData'), 'sfx_real_cc0');
  fs.mkdirSync(cacheDir, { recursive: true });
  const extFromUrl = (() => {
    try {
      return path.extname(new URL(preset.sourceUrl).pathname) || '.mp3';
    } catch {
      return '.mp3';
    }
  })();
  const cachedReal = path.join(cacheDir, `${preset.id}${extFromUrl}`);
  if (fs.existsSync(cachedReal) && fs.statSync(cachedReal).size > 1024) {
    return { filePath: cachedReal, realAudio: true };
  }

  // 3. On-demand download from verified CC0 GitHub raw URL (e.g. in dev mode)
  if (preset.sourceUrl) {
    try {
      const res = await fetch(preset.sourceUrl, {
        headers: { 'User-Agent': 'CutForgeStudio/1.5' },
        redirect: 'follow',
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 1024) {
          fs.writeFileSync(cachedReal, buf);
          return { filePath: cachedReal, realAudio: true };
        }
      }
    } catch {
      // Offline fallback below
    }
  }

  // 4. Emergency offline fallback (only if neither bundled nor online)
  const fallbackDir = path.join(app.getPath('userData'), 'sfx_library');
  fs.mkdirSync(fallbackDir, { recursive: true });
  const wavPath = path.join(fallbackDir, `${preset.id}_v1.wav`);
  if (!fs.existsSync(wavPath) || fs.statSync(wavPath).size < 256) {
    const generated = synthesizeSfxWav(preset.id, 44100);
    fs.writeFileSync(wavPath, Buffer.from(generated.wavBytes));
  }
  return { filePath: wavPath, realAudio: false };
}

export async function getBuiltInSfxPreview(sfxId: string): Promise<{ url: string; realAudio: boolean }> {
  const { filePath, realAudio } = await ensureRealSfxFile(sfxId);
  return { url: makeMediaUrl(filePath), realAudio };
}

export async function materializeBuiltInSfx(sfxId: string) {
  const preset = SFX_LIBRARY.find((p) => p.id === sfxId);
  if (!preset) {
    throw new Error(`Ses efekti bulunamadı: ${sfxId}`);
  }
  const { filePath, realAudio } = await ensureRealSfxFile(sfxId);

  if (realAudio) {
    try {
      const probed = await probeMediaFile(filePath);
      return {
        ...probed,
        name: preset.name,
        type: 'audio' as const,
        hasAudio: true,
      };
    } catch {
      const waveform = await extractWaveform(filePath, 120).catch(() => undefined);
      return {
        filePath,
        name: preset.name,
        type: 'audio' as const,
        url: makeMediaUrl(filePath),
        duration: preset.duration,
        size: fs.statSync(filePath).size,
        hasAudio: true,
        waveform,
      };
    }
  }

  const generated = synthesizeSfxWav(preset.id, 44100);
  return {
    filePath,
    name: preset.name,
    type: 'audio' as const,
    url: makeMediaUrl(filePath),
    duration: generated.duration,
    size: fs.statSync(filePath).size,
    hasAudio: true,
    waveform: generated.waveform,
  };
}

function getTargetDimensions(
  aspectRatio: { width: number; height: number },
  resolution: string,
  customWidth?: number,
  customHeight?: number
): [number, number] {
  if (customWidth && customHeight && customWidth >= 320 && customHeight >= 320) {
    const w = Math.max(2, Math.round(customWidth) - (Math.round(customWidth) % 2));
    const h = Math.max(2, Math.round(customHeight) - (Math.round(customHeight) % 2));
    return [w, h];
  }
  const heightMap: Record<string, number> = {
    '1080p': 1080,
    '2k': 1440,
    '4k': 2160,
  };
  const targetShort = heightMap[resolution] || 1080;
  const isLandscape = aspectRatio.width >= aspectRatio.height;
  let w: number;
  let h: number;
  if (isLandscape) {
    h = targetShort;
    w = Math.round((targetShort * aspectRatio.width) / aspectRatio.height);
  } else {
    w = targetShort;
    h = Math.round((targetShort * aspectRatio.height) / aspectRatio.width);
  }
  w = Math.max(2, w - (w % 2));
  h = Math.max(2, h - (h % 2));
  return [w, h];
}

export function cancelActiveExport() {
  if (activeExportProcess) {
    activeExportProcess.kill('SIGKILL');
    activeExportProcess = null;
  }
}

export function exportProjectWithFfmpeg(
  project: any,
  settings: any,
  onProgress: (ev: { percent: number; timeText: string; status: string }) => void
): Promise<{ success: boolean; outputPath?: string; encoderUsed?: string; elapsedSec?: number; error?: string }> {
  const ffmpeg = resolveBinary('ffmpeg');
  const [outW, outH] = getTargetDimensions(
    project.aspectRatio || { width: 1920, height: 1080 },
    settings.resolution,
    settings.customWidth,
    settings.customHeight
  );
  const fps = settings.fps || 30;
  const totalDuration = Math.max(0.5, Number(project.totalDuration || 5));

  const assetsById = new Map<string, any>();
  for (const a of project.mediaAssets || []) assetsById.set(a.id, a);

  const orderedTracks: any[] = [...(project.tracks || [])].reverse();
  const visualClips: any[] = [];
  const audioClips: any[] = [];
  const textClips: any[] = [];

  for (const track of orderedTracks) {
    const tClips = (project.clips || [])
      .filter((c: any) => c.trackId === track.id && !c.disabled)
      .sort((a: any, b: any) => a.startTime - b.startTime);

    for (const c of tClips) {
      if ((c.type === 'video' || c.type === 'image') && !track.hidden && (c.assetId || c.sourceFilePath)) {
        const asset = c.assetId ? assetsById.get(c.assetId) : null;
        const fp = asset?.filePath || c.sourceFilePath;
        if (fp && fs.existsSync(fp)) {
          visualClips.push({ clip: c, asset: asset || { filePath: fp, width: outW, height: outH, hasAudio: c.type === 'video' }, track });
        }
      }
      if ((c.type === 'audio' || c.type === 'video') && settings.includeAudio && !track.muted && !c.audio?.muted && (c.assetId || c.sourceFilePath)) {
        const asset = c.assetId ? assetsById.get(c.assetId) : null;
        const fp = asset?.filePath || c.sourceFilePath;
        const hasAudio = asset ? asset.hasAudio !== false : true;
        if (fp && hasAudio && fs.existsSync(fp)) {
          audioClips.push({ clip: c, asset: asset || { filePath: fp, hasAudio: true }, track });
        }
      }
      if ((c.type === 'text' || c.type === 'caption' || c.type === 'sticker') && !track.hidden && c.text?.content) {
        textClips.push(c);
      }
    }
  }

  const tempTextFiles: string[] = [];
  const cleanupTempFiles = () => {
    for (const f of tempTextFiles) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {
        // ignore
      }
    }
  };

  const bgColorHex =
    project.backgroundMode === 'color' && /^#[0-9a-fA-F]{6}$/.test(project.backgroundColor || '')
      ? `0x${project.backgroundColor.slice(1)}`
      : 'black';

  const args: string[] = ['-y'];
  args.push('-f', 'lavfi', '-i', `color=c=${bgColorHex}:s=${outW}x${outH}:r=${fps}:d=${totalDuration.toFixed(3)}`);

  let nextInputIdx = 1;
  let nextMovieIdx = 0;
  // Keep total CLI args well below Windows CreateProcessW's 32,767-char limit (ENAMETOOLONG)
  const MAX_CLI_INPUT_CHARS = 18000;
  let estimatedCliChars = 1500 + (ffmpeg.length || 40) + String(settings.outputPath || '').length;
  const clipVideoInputIdx = new Map<string, number>();

  const filterParts: string[] = [];
  let currentVideoLabel = '0:v';

  // Allocate an FFmpeg input per clip consumer (reusing a clip's own video input for its audio to halve CLI args/handles,
  // and spilling to movie=/amovie= inside the filtergraph script file if hundreds of clips would ever exceed Windows' CLI limit)
  const allocateMediaStream = (
    filePath: string,
    isImage: boolean,
    kind: 'v' | 'a',
    reuseInputIdx?: number
  ): { streamTag: string; inputIdx?: number; viaMovieFilter: boolean } => {
    if (reuseInputIdx !== undefined) {
      return { streamTag: `[${reuseInputIdx}:${kind}]`, inputIdx: reuseInputIdx, viaMovieFilter: false };
    }
    const argCost = filePath.length + (isImage ? 18 : 8);
    if (estimatedCliChars + argCost <= MAX_CLI_INPUT_CHARS) {
      if (isImage) {
        args.push('-loop', '1', '-i', filePath);
      } else {
        args.push('-i', filePath);
      }
      estimatedCliChars += argCost;
      const idx = nextInputIdx++;
      return { streamTag: `[${idx}:${kind}]`, inputIdx: idx, viaMovieFilter: false };
    }
    const mvId = nextMovieIdx++;
    const label = kind === 'v' ? `mv${mvId}` : `amv${mvId}`;
    const filterName = kind === 'v' ? 'movie' : 'amovie';
    filterParts.push(`${filterName}=filename='${escapeFfmpegPath(filePath)}'[${label}]`);
    return { streamTag: `[${label}]`, viaMovieFilter: true };
  };

  // Auto-Blurred Fill Background behind video clips (CapCut/OpenCut signature Reels feature!)
  if (project.backgroundMode === 'blur') {
    visualClips.forEach((item, idx) => {
      const { clip, asset } = item;
      const isImg = clip.type === 'image';
      const src = allocateMediaStream(asset.filePath, isImg, 'v');
      const bgLabel = `bg${idx}`;
      const speed = Math.max(0.25, Math.min(8, Number(clip.speed || 1)));
      const bgChain: string[] = [];
      if (isImg) {
        if (src.viaMovieFilter) {
          bgChain.push(`fps=${fps}`, `tpad=stop_mode=clone:stop_duration=${clip.duration.toFixed(3)}`);
        }
        bgChain.push(`trim=duration=${clip.duration.toFixed(3)}`, 'setpts=PTS-STARTPTS');
      } else if (clip.frozen) {
        bgChain.push(
          `trim=start=${clip.sourceStart.toFixed(3)}:end=${(clip.sourceStart + 0.08).toFixed(3)}`,
          'setpts=PTS-STARTPTS',
          `tpad=stop_mode=clone:stop_duration=${clip.duration.toFixed(3)}`,
          `trim=duration=${clip.duration.toFixed(3)}`
        );
      } else {
        const srcEnd = clip.sourceStart + clip.duration * speed;
        bgChain.push(`trim=start=${clip.sourceStart.toFixed(3)}:end=${srcEnd.toFixed(3)}`);
        bgChain.push(`setpts=(PTS-STARTPTS)/${speed.toFixed(3)}`);
        if (clip.reversed) bgChain.push('reverse');
      }
      bgChain.push(
        `scale=${outW}:${outH}:force_original_aspect_ratio=increase:flags=fast_bilinear`,
        `crop=${outW}:${outH}`,
        'boxblur=20:2',
        'eq=brightness=-0.06',
        `setpts=PTS+${clip.startTime.toFixed(3)}/TB`
      );
      filterParts.push(`${src.streamTag}${bgChain.join(',')}[${bgLabel}]`);
      const nextLabel = `bgov${idx}`;
      const startT = clip.startTime.toFixed(3);
      const endT = (clip.startTime + clip.duration).toFixed(3);
      filterParts.push(
        `[${currentVideoLabel}][${bgLabel}]overlay=0:0:enable='between(t,${startT},${endT})':eof_action=pass[${nextLabel}]`
      );
      currentVideoLabel = nextLabel;
    });
  }

  // Detect true A->B seam transitions between adjacent visual clips on the same track
  interface SeamExportMeta {
    id: string;
    halfD: number;
    cutT: number;
    isDip: boolean;
  }
  const seamInMap = new Map<string, SeamExportMeta>();
  const seamOutMap = new Map<string, SeamExportMeta>();

  for (let i = 0; i < visualClips.length - 1; i++) {
    const a = visualClips[i];
    const b = visualClips[i + 1];
    if (a.track.id !== b.track.id) continue;
    const seamTr = b.clip.transitionIn?.mode === 'seam' ? b.clip.transitionIn : null;
    if (!seamTr) continue;
    if (Math.abs(a.clip.startTime + a.clip.duration - b.clip.startTime) > 0.08) continue;

    const halfD = Math.max(
      0.08,
      Math.min(Number(seamTr.duration || 0.7) / 2, a.clip.duration * 0.45, b.clip.duration * 0.45)
    );
    const isDip =
      seamTr.id === 'dip_black' ||
      seamTr.id === 'flash_white' ||
      seamTr.id === 'flashback_white' ||
      seamTr.id === 'film_burn' ||
      seamTr.id === 'camera_shutter';
    const meta: SeamExportMeta = { id: seamTr.id, halfD, cutT: b.clip.startTime, isDip };
    seamOutMap.set(a.clip.id, meta);
    seamInMap.set(b.clip.id, meta);
  }

  visualClips.forEach((item, idx) => {
    const { clip, asset } = item;
    const isImg = clip.type === 'image';
    const src = allocateMediaStream(asset.filePath, isImg, 'v');
    if (!isImg && !clip.frozen && src.inputIdx !== undefined) {
      clipVideoInputIdx.set(clip.id, src.inputIdx);
    }
    const vLabel = `vc${idx}`;

    const seamIn = seamInMap.get(clip.id);
    const seamOut = seamOutMap.get(clip.id);
    const padStart = seamIn && !seamIn.isDip ? seamIn.halfD : 0;
    const padEnd = seamOut && !seamOut.isDip ? seamOut.halfD : 0;
    const effectiveStart = Math.max(0, clip.startTime - padStart);
    const effectiveEnd = clip.startTime + clip.duration + padEnd;
    const paddedTotalDur = clip.duration + padStart + padEnd;

    const chain: string[] = [];
    const speed = Math.max(0.25, Math.min(8, Number(clip.speed || 1)));

    if (isImg) {
      if (src.viaMovieFilter) {
        chain.push(`fps=${fps}`, `tpad=stop_mode=clone:stop_duration=${paddedTotalDur.toFixed(3)}`);
      }
      chain.push(`trim=duration=${paddedTotalDur.toFixed(3)}`, 'setpts=PTS-STARTPTS');
    } else if (clip.frozen) {
      chain.push(
        `trim=start=${clip.sourceStart.toFixed(3)}:end=${(clip.sourceStart + 0.08).toFixed(3)}`,
        'setpts=PTS-STARTPTS',
        `tpad=stop_mode=clone:stop_duration=${paddedTotalDur.toFixed(3)}`,
        `trim=duration=${paddedTotalDur.toFixed(3)}`
      );
    } else {
      const srcEnd = clip.sourceStart + clip.duration * speed;
      chain.push(`trim=start=${clip.sourceStart.toFixed(3)}:end=${srcEnd.toFixed(3)}`);
      chain.push(`setpts=(PTS-STARTPTS)/${speed.toFixed(3)}`);
      if (clip.reversed) {
        chain.push('reverse');
      }
      if (padStart > 0 || padEnd > 0) {
        const tpadOpts: string[] = [];
        if (padStart > 0) tpadOpts.push(`start_mode=clone:start_duration=${padStart.toFixed(3)}`);
        if (padEnd > 0) tpadOpts.push(`stop_mode=clone:stop_duration=${padEnd.toFixed(3)}`);
        chain.push(`tpad=${tpadOpts.join(':')}`, 'setpts=PTS-STARTPTS');
      }
    }

    let streamIn = src.streamTag;
    const scaleMult = Math.max(0.1, Number(clip.transform?.scale || 1));
    const sw = Math.max(2, Math.round(outW * scaleMult));
    const sh = Math.max(2, Math.round(outH * scaleMult));
    const alreadyExactSize =
      Math.abs(scaleMult - 1) < 0.005 &&
      Number(asset.width) === outW &&
      Number(asset.height) === outH;
    if (!alreadyExactSize) {
      chain.push(`scale=${sw}:${sh}:force_original_aspect_ratio=decrease:flags=bicubic`, 'setsar=1');
    } else {
      chain.push('setsar=1');
    }

    // Precision User Crop (Üst / Alt / Sol / Sağ %) — matches VideoPreview pixel-for-pixel
    const cTop = Math.max(0, Math.min(45, Number(clip.crop?.top || 0))) / 100;
    const cBot = Math.max(0, Math.min(45, Number(clip.crop?.bottom || 0))) / 100;
    const cLeft = Math.max(0, Math.min(45, Number(clip.crop?.left || 0))) / 100;
    const cRight = Math.max(0, Math.min(45, Number(clip.crop?.right || 0))) / 100;
    if (cTop > 0.001 || cBot > 0.001 || cLeft > 0.001 || cRight > 0.001) {
      const cwFrac = Math.max(0.1, 1 - cLeft - cRight);
      const chFrac = Math.max(0.1, 1 - cTop - cBot);
      chain.push(
        `crop=max(2\\,trunc(iw*${cwFrac.toFixed(4)}/2)*2):max(2\\,trunc(ih*${chFrac.toFixed(4)}/2)*2):trunc(iw*${cLeft.toFixed(4)}):trunc(ih*${cTop.toFixed(4)})`
      );
    }

    if (clip.transform?.flipH) chain.push('hflip');
    if (clip.transform?.flipV) chain.push('vflip');

    // Preset filter (Sinematik, Noir, Vintage, Cyberpunk, etc.)
    if (clip.filterId && FFMPEG_FILTER_MAP[clip.filterId]) {
      chain.push(FFMPEG_FILTER_MAP[clip.filterId]);
    }

    // Advanced Color & Visual Adjustments (Exposure, Highlights, Shadows, Fade, Temperature, Tint, Sharpen, Blur, Vignette, Grain)
    const adj = clip.adjustments || {};
    const br = ((adj.brightness || 0) + (adj.exposure || 0) * 0.7 + (adj.highlights || 0) * 0.2 + (adj.shadows || 0) * 0.2) / 100;
    const ct = Math.max(0.2, 1 + ((adj.contrast || 0) - (adj.fade || 0) * 0.25) / 100);
    const sat = Math.max(0, 1 + (adj.saturation || 0) / 100);
    if (Math.abs(br) > 0.005 || Math.abs(ct - 1) > 0.005 || Math.abs(sat - 1) > 0.005) {
      chain.push(`eq=brightness=${br.toFixed(2)}:contrast=${ct.toFixed(2)}:saturation=${sat.toFixed(2)}`);
    }
    if ((adj.temperature && Math.abs(adj.temperature) > 1) || (adj.tint && Math.abs(adj.tint) > 1)) {
      const temp = Math.max(-1, Math.min(1, (adj.temperature || 0) / 100)) * 0.28;
      const tintVal = Math.max(-1, Math.min(1, (adj.tint || 0) / 100)) * 0.24;
      const ts = (temp * 0.7).toFixed(3);
      const tm = temp.toFixed(3);
      const th = (temp * 0.85).toFixed(3);
      const gs = (-tintVal * 0.7).toFixed(3);
      const gm = (-tintVal).toFixed(3);
      const gh = (-tintVal * 0.85).toFixed(3);
      chain.push(
        `colorbalance=rs=${ts}:rm=${tm}:rh=${th}:gs=${gs}:gm=${gm}:gh=${gh}:bs=${(-temp * 0.7).toFixed(3)}:bm=${(-temp).toFixed(3)}:bh=${(-temp * 0.85).toFixed(3)}`
      );
    }
    if (adj.hue && Math.abs(adj.hue) > 0.5) {
      chain.push(`hue=h=${adj.hue}`);
    }

    // Cinematic 3D/1D .cube LUT Grading (with exact 0..100% intensity blending)
    const lutPath = clip.lut?.filePath;
    const lutIntensity = Math.max(0, Math.min(100, Number(clip.lut?.intensity ?? 100))) / 100;
    if (lutPath && fs.existsSync(lutPath) && lutIntensity > 0.005) {
      const escLut = escapeFfmpegPath(lutPath);
      if (lutIntensity >= 0.99) {
        chain.push(`lut3d=file='${escLut}':interp=trilinear`);
      } else {
        const preLbl = `prelut${idx}`;
        const origLbl = `luta${idx}`;
        const gradedLbl = `lutb${idx}`;
        const outLutLbl = `lutc${idx}`;
        chain.push('format=rgb24');
        filterParts.push(`${streamIn}${chain.join(',')}[${preLbl}]`);
        filterParts.push(`[${preLbl}]split=2[${origLbl}][${gradedLbl}]`);
        filterParts.push(`[${gradedLbl}]lut3d=file='${escLut}':interp=trilinear[${gradedLbl}g]`);
        filterParts.push(
          `[${origLbl}][${gradedLbl}g]blend=all_expr='A*${(1 - lutIntensity).toFixed(3)}+B*${lutIntensity.toFixed(3)}'[${outLutLbl}]`
        );
        streamIn = `[${outLutLbl}]`;
        chain.length = 0;
      }
    }

    if (adj.sharpen > 0) {
      const amt = Math.min(1.8, (adj.sharpen / 100) * 1.5).toFixed(2);
      chain.push(`unsharp=5:5:${amt}:5:5:0.0`);
    }
    if (adj.blur > 0) {
      chain.push(`boxblur=${Math.min(20, Math.round(adj.blur))}:1`);
    }
    if (adj.vignette > 0) {
      const angle = ((adj.vignette / 100) * (Math.PI / 3)).toFixed(3);
      chain.push(`vignette=angle=${angle}`);
    }
    if (adj.grain > 0) {
      const strength = Math.max(1, Math.min(35, Math.round((adj.grain / 100) * 28)));
      chain.push(`noise=alls=${strength}:allf=t`);
    }

    // Visual Effects Stack Parity (clip.effects -> FFmpeg filters)
    const clipEffects: Array<{ id: string }> = Array.isArray(clip.effects) ? clip.effects : [];
    const hasEf = (id: string) => clipEffects.some((e) => e.id === id);
    if (hasEf('bloom') || hasEf('dream_haze')) {
      chain.push('eq=brightness=0.05:contrast=0.93', 'gblur=sigma=0.85');
    }
    if (hasEf('light_leak')) {
      chain.push('colorbalance=rs=0.14:gs=0.05:bs=-0.08');
    }
    if (hasEf('chromatic') || hasEf('vhs')) {
      chain.push('chromashift=cbh=-4:crh=4');
    }
    if (hasEf('old_film_scratch')) {
      chain.push('noise=alls=22:allf=t+u');
    } else if ((hasEf('film_grain') || hasEf('vhs')) && !(adj.grain > 18)) {
      chain.push('noise=alls=14:allf=t');
    }
    if ((hasEf('vignette_dark') || hasEf('heartbeat_pulse')) && !(adj.vignette > 55)) {
      chain.push(`vignette=angle=${hasEf('heartbeat_pulse') ? '0.96' : '0.84'}`);
    } else if (hasEf('edge_blur_focus') && !(adj.vignette > 30)) {
      chain.push('vignette=angle=0.58');
    }
    if (hasEf('pixelate')) {
      chain.push('scale=max(16\\,iw/12):max(16\\,ih/12):flags=neighbor', `scale=${sw}:${sh}:force_original_aspect_ratio=decrease:flags=neighbor`);
    }
    if (hasEf('cinema_bars')) {
      chain.push(
        'drawbox=x=0:y=0:w=iw:h=ih*0.12:color=black:t=fill',
        'drawbox=x=0:y=ih*0.88:w=iw:h=ih*0.12:color=black:t=fill'
      );
    }
    if (hasEf('warm_glow')) {
      chain.push('colorbalance=rs=0.12:gs=0.06:bs=-0.08', 'eq=brightness=0.04:contrast=0.96');
    }
    if (hasEf('cold_mist')) {
      chain.push('colorbalance=rs=-0.06:gs=0.0:bs=0.10', 'eq=brightness=0.05:contrast=0.92:saturation=0.82');
    }
    if (hasEf('red_alert_pulse')) {
      chain.push('colorbalance=rs=0.18:gs=-0.08:bs=-0.08', 'vignette=angle=0.88');
    }
    if (hasEf('scanlines_crt')) {
      chain.push('drawgrid=w=iw:h=4:t=1:c=black@0.28', 'eq=contrast=1.12');
    }
    if (hasEf('rain_overlay') || hasEf('snow_overlay') || hasEf('dust_particles')) {
      chain.push('noise=alls=8:allf=t');
    }
    if (hasEf('strobe_flash')) {
      chain.push('eq=brightness=0.03:contrast=1.08');
    }

    // Optional Shape Masking (Letterbox 2.35:1, Split Horizontal/Vertical)
    if (clip.mask?.shape === 'letterbox') {
      chain.push('crop=iw:ih*0.76:0:ih*0.12');
    } else if (clip.mask?.shape === 'splitH') {
      chain.push('crop=iw:ih*0.5:0:0');
    } else if (clip.mask?.shape === 'splitV') {
      chain.push('crop=iw*0.5:ih:0:0');
    }

    const opacity = clip.transform?.opacity ?? 1;
    const hasRotation = Boolean(clip.transform?.rotation && Math.abs(clip.transform.rotation) > 0.1);
    const alphaFadeIds = [
      'fade',
      'dissolve',
      'blur',
      'dream_dissolve',
      'zoom_in',
      'zoom_out',
      'zoom_blur',
      'spin',
      'glitch_cut',
      'iris_circle',
    ];
    const dipColorMap: Record<string, string> = {
      flash_white: 'white',
      flashback_white: '0xfff8eb',
      dip_black: 'black',
      camera_shutter: 'black',
      film_burn: '0xff7a18',
    };
    const needsSeamAlpha = Boolean(seamIn && alphaFadeIds.includes(seamIn.id));
    const needsEdgeInAlpha = Boolean(
      !seamIn && clip.transitionIn && clip.transitionIn.mode !== 'seam' && alphaFadeIds.includes(clip.transitionIn.id)
    );
    const needsEdgeOutAlpha = Boolean(
      !seamOut && clip.transitionOut && alphaFadeIds.includes(clip.transitionOut.id)
    );
    const needsRgba = Boolean(
      clip.chromaKey?.enabled ||
        hasRotation ||
        opacity < 0.99 ||
        needsSeamAlpha ||
        needsEdgeInAlpha ||
        needsEdgeOutAlpha ||
        isImg
    );

    // Only convert to RGBA when alpha-aware filters are actually active (huge speedup on opaque video clips!)
    if (needsRgba) {
      chain.push('format=rgba');
    }

    if (clip.chromaKey?.enabled) {
      const hex = (clip.chromaKey.color || '#00ff00').replace('#', '0x');
      const sim = Math.max(0.05, Math.min(0.8, (clip.chromaKey.similarity || 35) / 100));
      const blend = Math.max(0.01, Math.min(0.5, (clip.chromaKey.smoothness || 15) / 100));
      chain.push(`colorkey=${hex}:${sim.toFixed(2)}:${blend.toFixed(2)}`);
    }

    if (hasRotation) {
      const rad = ((clip.transform.rotation * Math.PI) / 180).toFixed(4);
      chain.push(`rotate=${rad}:c=none:ow=rotw(${rad}):oh=roth(${rad})`);
    }

    if (opacity < 0.99) {
      chain.push(`colorchannelmixer=aa=${Math.max(0, opacity).toFixed(2)}`);
    }

    // True Seam IN vs Edge Transition IN
    if (seamIn) {
      if (dipColorMap[seamIn.id]) {
        chain.push(`fade=t=in:st=0:d=${seamIn.halfD.toFixed(3)}:color=${dipColorMap[seamIn.id]}`);
      } else if (needsSeamAlpha) {
        // Pure A->B crossfade over opaque outgoing Clip A (zero black gap!)
        chain.push(`fade=t=in:st=0:d=${(2 * seamIn.halfD).toFixed(3)}:alpha=1`);
      }
    } else if (clip.transitionIn && clip.transitionIn.mode !== 'seam') {
      const d = Math.min(clip.duration * 0.48, Math.max(0.1, Number(clip.transitionIn.duration || 0.5)));
      if (dipColorMap[clip.transitionIn.id]) {
        chain.push(`fade=t=in:st=0:d=${d.toFixed(2)}:color=${dipColorMap[clip.transitionIn.id]}`);
      } else if (needsEdgeInAlpha) {
        chain.push(`fade=t=in:st=0:d=${d.toFixed(2)}:alpha=1`);
      }
    }

    // True Seam OUT (only dip/flash/burn/shutter need fade on A; crossfade/slide/wipe keep A opaque underneath!) vs Edge Transition OUT
    if (seamOut) {
      if (dipColorMap[seamOut.id]) {
        const stOut = Math.max(0, padStart + clip.duration - seamOut.halfD);
        chain.push(`fade=t=out:st=${stOut.toFixed(3)}:d=${seamOut.halfD.toFixed(3)}:color=${dipColorMap[seamOut.id]}`);
      }
    } else if (clip.transitionOut) {
      const d = Math.min(clip.duration * 0.48, Math.max(0.1, Number(clip.transitionOut.duration || 0.5)));
      const stOut = Math.max(0, padStart + clip.duration - d);
      if (dipColorMap[clip.transitionOut.id]) {
        chain.push(`fade=t=out:st=${stOut.toFixed(2)}:d=${d.toFixed(2)}:color=${dipColorMap[clip.transitionOut.id]}`);
      } else if (needsEdgeOutAlpha) {
        chain.push(`fade=t=out:st=${stOut.toFixed(2)}:d=${d.toFixed(2)}:alpha=1`);
      }
    }

    // Shift presentation timestamps to effective timeline start
    chain.push(`setpts=PTS+${effectiveStart.toFixed(3)}/TB`);

    filterParts.push(`${streamIn}${chain.join(',')}[${vLabel}]`);

    const offsetX = Math.round(((clip.transform?.x || 0) / 100) * outW);
    const offsetY = Math.round(((clip.transform?.y || 0) / 100) * outH);
    const nextLabel = `ov${idx}`;
    const startT = effectiveStart.toFixed(3);
    const endT = effectiveEnd.toFixed(3);

    const baseX = `(W-w)/2+${offsetX}`;
    const baseY = `(H-h)/2+${offsetY}`;
    let xExpr = baseX;
    let yExpr = baseY;

    // Outgoing seam push motion (Clip A slides out synchronously while Clip B slides in!)
    if (seamOut && ['slide_left', 'slide_right', 'whip_left', 'whip_right', 'slide_up', 'slide_down'].includes(seamOut.id)) {
      const tOut0 = (seamOut.cutT - seamOut.halfD).toFixed(3);
      const dOut = (2 * seamOut.halfD).toFixed(3);
      if (seamOut.id === 'slide_left' || seamOut.id === 'whip_left') {
        xExpr = `if(gt(t,${tOut0}),${baseX}-W*min(1,(t-${tOut0})/${dOut}),${baseX})`;
      } else if (seamOut.id === 'slide_right' || seamOut.id === 'whip_right') {
        xExpr = `if(gt(t,${tOut0}),${baseX}+W*min(1,(t-${tOut0})/${dOut}),${baseX})`;
      } else if (seamOut.id === 'slide_up') {
        yExpr = `if(gt(t,${tOut0}),${baseY}-H*min(1,(t-${tOut0})/${dOut}),${baseY})`;
      } else if (seamOut.id === 'slide_down') {
        yExpr = `if(gt(t,${tOut0}),${baseY}+H*min(1,(t-${tOut0})/${dOut}),${baseY})`;
      }
    }

    // Incoming seam slide/whip/wipe motion (nests cleanly on top of any outgoing motion)
    if (
      seamIn &&
      ['slide_left', 'slide_right', 'whip_left', 'whip_right', 'slide_up', 'slide_down', 'wipe_left', 'wipe_right', 'wipe_up'].includes(
        seamIn.id
      )
    ) {
      const tIn0 = (seamIn.cutT - seamIn.halfD).toFixed(3);
      const dIn = (2 * seamIn.halfD).toFixed(3);
      if (seamIn.id === 'slide_left' || seamIn.id === 'whip_left' || seamIn.id === 'wipe_right') {
        xExpr = `if(lt(t-${tIn0},${dIn}),${baseX}+W*(1-(t-${tIn0})/${dIn}),${xExpr})`;
      } else if (seamIn.id === 'slide_right' || seamIn.id === 'whip_right' || seamIn.id === 'wipe_left') {
        xExpr = `if(lt(t-${tIn0},${dIn}),${baseX}-W*(1-(t-${tIn0})/${dIn}),${xExpr})`;
      } else if (seamIn.id === 'slide_up' || seamIn.id === 'wipe_up') {
        yExpr = `if(lt(t-${tIn0},${dIn}),${baseY}+H*(1-(t-${tIn0})/${dIn}),${yExpr})`;
      } else if (seamIn.id === 'slide_down') {
        yExpr = `if(lt(t-${tIn0},${dIn}),${baseY}-H*(1-(t-${tIn0})/${dIn}),${yExpr})`;
      }
    } else if (
      !seamIn &&
      clip.transitionIn &&
      clip.transitionIn.mode !== 'seam' &&
      ['slide_left', 'slide_right', 'whip_left', 'whip_right', 'slide_up', 'slide_down', 'wipe_up'].includes(clip.transitionIn.id)
    ) {
      const d = Math.min(clip.duration * 0.48, Math.max(0.1, Number(clip.transitionIn.duration || 0.5))).toFixed(3);
      if (clip.transitionIn.id === 'slide_left' || clip.transitionIn.id === 'whip_left') {
        xExpr = `if(lt(t-${startT},${d}),${baseX}+W*(1-(t-${startT})/${d}),${xExpr})`;
      } else if (clip.transitionIn.id === 'slide_right' || clip.transitionIn.id === 'whip_right') {
        xExpr = `if(lt(t-${startT},${d}),${baseX}-W*(1-(t-${startT})/${d}),${xExpr})`;
      } else if (clip.transitionIn.id === 'slide_up' || clip.transitionIn.id === 'wipe_up') {
        yExpr = `if(lt(t-${startT},${d}),${baseY}+H*(1-(t-${startT})/${d}),${yExpr})`;
      } else if (clip.transitionIn.id === 'slide_down') {
        yExpr = `if(lt(t-${startT},${d}),${baseY}-H*(1-(t-${startT})/${d}),${yExpr})`;
      }
    }

    filterParts.push(
      `[${currentVideoLabel}][${vLabel}]overlay=x='${xExpr}':y='${yExpr}':enable='between(t,${startT},${endT})':eof_action=pass[${nextLabel}]`
    );
    currentVideoLabel = nextLabel;
  });

  // Burn in text / captions / stickers via drawtext with CapCut Pro entrance, exit, and loop animations
  const boldFont = resolveFontFile(true);
  const regFont = resolveFontFile(false);
  const tmpDir = os.tmpdir();

  textClips.forEach((clip, idx) => {
    const t = clip.text;
    const nextLabel = `txt${idx}`;
    const rawStr = t.uppercase ? String(t.content).toLocaleUpperCase('tr') : String(t.content);
    const clipScale = Math.max(0.15, Number(clip.transform?.scale ?? 1));
    const isBold = t.fontWeight !== 'normal';

    const fitted = fitTextForFfmpegExport({
      text: rawStr,
      baseFontSize: Number(t.fontSize || 54),
      outWidth: outW,
      outHeight: outH,
      clipScale,
      isBold,
      boxPadding: Number(t.boxPadding ?? 14),
      strokeWidth: Number(t.strokeWidth || 0),
    });

    const fontSize = fitted.fontSize;
    const boxPad = fitted.boxPadPx;
    const marginX = Math.max(12, Math.round(outW * 0.04));
    const marginY = Math.max(12, Math.round(outH * 0.04));
    const targetX = `(w-text_w)/2+${Math.round(((clip.transform?.x || 0) / 100) * outW)}`;
    const targetY = `(h-text_h)/2+${Math.round(((clip.transform?.y || 0) / 100) * outH)}`;
    // Keep resting text clamped inside safe frame bounds so enlarging or nudging never clips it off-screen
    const baseTxtX = `max(${marginX},min(w-text_w-${marginX},${targetX}))`;
    const baseTxtY = `max(${marginY},min(h-text_h-${marginY},${targetY}))`;
    const startT = clip.startTime.toFixed(3);
    const endT = (clip.startTime + clip.duration).toFixed(3);
    const animDur = Math.min(clip.duration * 0.42, Math.max(0.15, Number(t.transitionDuration || 0.4)));
    const animDStr = animDur.toFixed(3);
    const exitStartT = (clip.startTime + clip.duration - animDur).toFixed(3);

    const slidePxX = Math.round(outW * 0.22);
    const slidePxY = Math.round(outH * 0.14);
    const flyPxX = Math.round(outW * 0.65);
    const flyPxY = Math.round(outH * 0.45);

    let xExpr = baseTxtX;
    let yExpr = baseTxtY;

    // Entrance motion expressions
    if (t.animation === 'slideUp') {
      yExpr = `${yExpr}+if(lt(t-${startT},${animDStr}),${slidePxY}*(1-(t-${startT})/${animDStr}),0)`;
    } else if (t.animation === 'slideDown') {
      yExpr = `${yExpr}-if(lt(t-${startT},${animDStr}),${slidePxY}*(1-(t-${startT})/${animDStr}),0)`;
    } else if (t.animation === 'slideLeft') {
      xExpr = `${xExpr}+if(lt(t-${startT},${animDStr}),${slidePxX}*(1-(t-${startT})/${animDStr}),0)`;
    } else if (t.animation === 'slideRight') {
      xExpr = `${xExpr}-if(lt(t-${startT},${animDStr}),${slidePxX}*(1-(t-${startT})/${animDStr}),0)`;
    } else if (t.animation === 'flyInLeft') {
      xExpr = `${xExpr}-if(lt(t-${startT},${animDStr}),${flyPxX}*(1-(t-${startT})/${animDStr}),0)`;
    } else if (t.animation === 'flyInRight') {
      xExpr = `${xExpr}+if(lt(t-${startT},${animDStr}),${flyPxX}*(1-(t-${startT})/${animDStr}),0)`;
    }

    // Exit motion expressions (Uçarak kaybolma / Düşerek çıkma / Kayarak çıkma)
    if (t.exitAnimation === 'slideDown') {
      yExpr = `${yExpr}+if(gt(t,${exitStartT}),${slidePxY}*(t-${exitStartT})/${animDStr},0)`;
    } else if (t.exitAnimation === 'dropOut') {
      yExpr = `${yExpr}+if(gt(t,${exitStartT}),${flyPxY}*pow((t-${exitStartT})/${animDStr},2),0)`;
    } else if (t.exitAnimation === 'flyOutUp') {
      yExpr = `${yExpr}-if(gt(t,${exitStartT}),${flyPxY}*(t-${exitStartT})/${animDStr},0)`;
    } else if (t.exitAnimation === 'flyOutRight') {
      xExpr = `${xExpr}+if(gt(t,${exitStartT}),${flyPxX}*(t-${exitStartT})/${animDStr},0)`;
    } else if (t.exitAnimation === 'flyOutLeft') {
      xExpr = `${xExpr}-if(gt(t,${exitStartT}),${flyPxX}*(t-${exitStartT})/${animDStr},0)`;
    }

    // Loop motion expressions
    if (t.loopAnimation === 'float') {
      yExpr = `${yExpr}+${Math.round(outH * 0.012)}*sin(t*4)`;
    } else if (t.loopAnimation === 'shake') {
      xExpr = `${xExpr}+${Math.round(outW * 0.005)}*sin(t*36)`;
    }

    const txtPath = path.join(tmpDir, `cutforge_txt_${Date.now()}_${idx}.txt`);
    fs.writeFileSync(txtPath, fitted.wrappedText, 'utf-8');
    tempTextFiles.push(txtPath);

    const fontPath =
      (t.fontFilePath && fs.existsSync(t.fontFilePath) ? t.fontFilePath : null) ||
      resolveFontFile(isBold, t.fontFamily, Boolean(t.italic)) ||
      (t.fontWeight === 'normal' ? regFont || boldFont : boldFont || regFont);
    const fontColor = t.color || 'white';
    const borderW = t.strokeWidth > 0 ? Math.max(1, Math.round((t.strokeWidth * outW * clipScale) / 1280)) : 0;
    const borderColor = t.strokeColor || 'black';
    const baseOpacity = Math.max(0, Math.min(1, Number(clip.transform?.opacity ?? 1)));
    const textAlignMode = t.align === 'left' ? 'L' : t.align === 'right' ? 'R' : 'C';

    const opts: string[] = [];
    if (fontPath) opts.push(`fontfile='${escapeFfmpegPath(fontPath)}'`);
    opts.push(`textfile='${escapeFfmpegPath(txtPath)}'`);
    opts.push('expansion=none');
    opts.push(`fontsize=${fontSize}`);
    opts.push(`fontcolor=${fontColor}`);
    opts.push(`text_align=${textAlignMode}`);
    opts.push(`line_spacing=${Math.round(fontSize * 0.22)}`);
    opts.push(`borderw=${borderW}`);
    opts.push(`bordercolor=${borderColor}`);
    if (t.shadowOffsetX || t.shadowOffsetY || (t.shadowBlur || 0) > 4) {
      opts.push(`shadowx=${Math.round(((t.shadowOffsetX || 2) * outW) / 1280)}`);
      opts.push(`shadowy=${Math.round(((t.shadowOffsetY || 2) * outW) / 1280)}`);
      opts.push(`shadowcolor=black@0.75`);
    }
    opts.push(`x='${xExpr}'`);
    opts.push(`y='${yExpr}'`);
    opts.push(`enable='between(t,${startT},${endT})'`);

    const hasFadeIn = t.animation && t.animation !== 'none' && t.animation !== 'typewriter' && t.animation !== 'karaoke';
    const hasFadeOut = Boolean(t.exitAnimation && t.exitAnimation !== 'none');
    const opStr = baseOpacity.toFixed(2);
    if (hasFadeIn && hasFadeOut) {
      opts.push(
        `alpha='${opStr}*max(0,min(1,if(lt(t-${startT},${animDStr}),(t-${startT})/${animDStr},if(gt(t,${exitStartT}),(${endT}-t)/${animDStr},1))))'`
      );
    } else if (hasFadeIn) {
      opts.push(`alpha='${opStr}*max(0,min(1,(t-${startT})/${animDStr}))'`);
    } else if (hasFadeOut) {
      opts.push(`alpha='${opStr}*max(0,min(1,(${endT}-t)/${animDStr}))'`);
    } else if (baseOpacity < 0.99) {
      opts.push(`alpha='${opStr}'`);
    }

    if (t.backgroundOpacity > 0) {
      const effBoxOp = (t.backgroundOpacity * baseOpacity).toFixed(2);
      opts.push(`box=1`);
      opts.push(`boxcolor=${t.backgroundColor || 'black'}@${effBoxOp}`);
      opts.push(`boxborderw=${boxPad}`);
    }

    filterParts.push(`[${currentVideoLabel}]drawtext=${opts.join(':')}[${nextLabel}]`);
    currentVideoLabel = nextLabel;
  });

  // Full CapCut Pro Audio Mixing (Dedicated audio inputs + continuous 48kHz stereo clock bed
  // prevents FFmpeg 8/9 INT64_MAX DTS muxer crashes and silent exports on multi-clip timelines!)
  const audioLabels: string[] = [];
  if (settings.includeAudio) {
    audioClips.forEach((item, idx) => {
      const { clip, asset } = item;
      if (clip.frozen) return; // frozen frames are silent
      // Always allocate a dedicated FFmpeg input for audio so video/audio trim/tpad divergence never corrupts DTS or drops audio
      const src = allocateMediaStream(asset.filePath, false, 'a');
      const aLabel = `ac${idx}`;
      const aChain = buildClipAudioFilterChain(clip);
      filterParts.push(`${src.streamTag}${aChain.join(',')}[${aLabel}]`);
      audioLabels.push(`[${aLabel}]`);
    });
  }

  let finalAudioLabel: string | null = null;
  if (audioLabels.length > 0) {
    filterParts.push(
      `anullsrc=r=48000:cl=stereo,atrim=0:${totalDuration.toFixed(3)},asetpts=N/SR/TB[abed]`
    );
    const mixInputs = ['[abed]', ...audioLabels];
    filterParts.push(
      `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,aresample=48000:async=1:first_pts=0,asetpts=N/SR/TB,alimiter=limit=0.98:attack=5:release=50[aout]`
    );
    finalAudioLabel = '[aout]';
  }

  const mappedVideo = currentVideoLabel === '0:v' ? '0:v' : `[${currentVideoLabel}]`;

  const buildCodecArgs = (encoderName: string): string[] => {
    const cArgs: string[] = [];
    const audioBitrate = settings.audioBitrate === '256k' ? '256k' : '320k';

    if (encoderName === 'h264_nvenc' || encoderName === 'hevc_nvenc') {
      const cq = settings.quality === 'master' ? '12' : settings.quality === 'high' ? '18' : '15';
      cArgs.push('-c:v', encoderName, '-preset', 'p4', '-rc', 'vbr', '-cq', cq, '-b:v', '0', '-spatial-aq', '1');
    } else if (encoderName === 'h264_qsv' || encoderName === 'hevc_qsv') {
      const gq = settings.quality === 'master' ? '13' : settings.quality === 'high' ? '19' : '16';
      cArgs.push('-c:v', encoderName, '-preset', 'faster', '-global_quality', gq);
    } else if (encoderName === 'h264_amf' || encoderName === 'hevc_amf') {
      const qp = settings.quality === 'master' ? '13' : settings.quality === 'high' ? '19' : '16';
      cArgs.push('-c:v', encoderName, '-quality', 'balanced', '-rc', 'cqp', '-qp_i', qp, '-qp_p', qp);
    } else {
      // Optimized CPU x264 / x265 (2.5x faster than medium/slow at identical CRF perceptual quality!)
      const qualityConfig: Record<string, { crf: string; preset: string }> = {
        high: { crf: '17', preset: 'veryfast' },
        ultra: { crf: '14', preset: 'faster' },
        master: { crf: '11', preset: 'medium' },
      };
      const q = qualityConfig[settings.quality] || qualityConfig.ultra;
      cArgs.push('-c:v', encoderName, '-preset', q.preset, '-crf', q.crf);
      if (encoderName === 'libx264') {
        cArgs.push('-profile:v', 'high');
      }
    }

    cArgs.push(
      '-pix_fmt',
      'yuv420p',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-colorspace',
      'bt709',
      '-movflags',
      '+faststart'
    );
    if (encoderName.includes('hevc') || encoderName === 'libx265') {
      cArgs.push('-tag:v', 'hvc1');
    }

    if (finalAudioLabel) {
      cArgs.push('-c:a', 'aac', '-b:a', audioBitrate, '-ar', '48000', '-ac', '2', '-max_muxing_queue_size', '4096');
    }
    cArgs.push(settings.outputPath);
    return cArgs;
  };

  return (async () => {
    try {
      const startTs = Date.now();
      const wantsHevc = settings.codec === 'libx265';
      const cpuEncoder = wantsHevc ? 'libx265' : 'libx264';
      const useHw = settings.useHardwareAccel !== false;

      // Base arguments shared between GPU attempt and automatic CPU fallback.
      // Always pass the complex filtergraph via a temp UTF-8 script file so Windows NEVER hits
      // CreateProcessW's 32,767-char CLI limit (ENAMETOOLONG) on multi-minute/multi-caption projects!
      const baseArgs = [...args];
      baseArgs.push('-threads', '0', '-filter_threads', '0', '-filter_complex_threads', '0');

      if (filterParts.length > 0) {
        const filterFileFlag = await detectFilterComplexFileFlag(ffmpeg);
        const filterScriptPath = path.join(
          tmpDir,
          `cutforge_fc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.txt`
        );
        fs.writeFileSync(filterScriptPath, filterParts.join(';\n'), 'utf-8');
        tempTextFiles.push(filterScriptPath);
        baseArgs.push(filterFileFlag, filterScriptPath);
      }

      baseArgs.push('-map', mappedVideo);
      if (finalAudioLabel) {
        baseArgs.push('-map', finalAudioLabel);
      }
      baseArgs.push('-t', totalDuration.toFixed(3), '-r', String(fps));

      const runEncode = (
        encoderName: string,
        encoderDisplay: string
      ): Promise<{ success: boolean; code: number | null; detail: string }> =>
        new Promise((resolve) => {
          const fullArgs = [...baseArgs, ...buildCodecArgs(encoderName)];
          let proc: ChildProcess;
          try {
            proc = spawn(ffmpeg, fullArgs, { windowsHide: true });
          } catch (err: any) {
            activeExportProcess = null;
            resolve({ success: false, code: -1, detail: err?.message || String(err) });
            return;
          }
          activeExportProcess = proc;
          let stderrTail = '';
          const errorLines: string[] = [];

          proc.stderr?.on('data', (chunk: Buffer) => {
            const txt = chunk.toString();
            stderrTail = (stderrTail + txt).slice(-1400);
            for (const line of txt.split(/\r?\n/)) {
              if (/error|invalid|failed|unable|no such|cannot/i.test(line)) {
                errorLines.push(line.trim());
              }
            }
            const match = txt.match(/time=(\d+):(\d+):(\d+\.\d+)/);
            if (match) {
              const secs = parseInt(match[1], 10) * 3600 + parseInt(match[2], 10) * 60 + parseFloat(match[3]);
              const pct = Math.min(99, Math.max(2, (secs / totalDuration) * 100));
              onProgress({
                percent: pct,
                timeText: `${secs.toFixed(1)}s / ${totalDuration.toFixed(1)}s`,
                status: `${encoderDisplay} • Render (${secs.toFixed(1)}s / ${totalDuration.toFixed(1)}s)...`,
              });
            }
          });

          proc.on('error', (err) => {
            activeExportProcess = null;
            resolve({ success: false, code: -1, detail: err.message });
          });

          proc.on('close', (code) => {
            activeExportProcess = null;
            if (code === 0) {
              resolve({ success: true, code: 0, detail: '' });
            } else {
              const detail = errorLines.slice(-6).join(' | ') || stderrTail.slice(-400);
              resolve({ success: false, code, detail });
            }
          });
        });

      let hwEncoder: string | null = null;
      let hwLabel = 'CPU';
      if (useHw) {
        const hw = await detectHardwareEncoders();
        hwEncoder = wantsHevc ? hw.hevc : hw.h264;
        hwLabel =
          hw.vendor === 'nvidia'
            ? '⚡ NVIDIA NVENC'
            : hw.vendor === 'intel'
            ? '⚡ Intel QSV'
            : hw.vendor === 'amd'
            ? '⚡ AMD AMF'
            : 'CPU';
      }

      if (hwEncoder) {
        onProgress({ percent: 3, timeText: '0.0s', status: `${hwLabel} donanım hızlandırma başlatılıyor...` });
        const gpuAttempt = await runEncode(hwEncoder, hwLabel);
        if (gpuAttempt.success) {
          const elapsedSec = Number(((Date.now() - startTs) / 1000).toFixed(1));
          return { success: true, outputPath: settings.outputPath, encoderUsed: hwEncoder, elapsedSec };
        }
        // If user explicitly cancelled, don't retry
        if (gpuAttempt.code === null) {
          return { success: false, error: 'Dışa aktarma iptal edildi.' };
        }
        // Automatic seamless fallback to optimized multi-core CPU!
        onProgress({
          percent: 4,
          timeText: '0.0s',
          status: 'GPU profili uyuşmadı, optimize çoklu çekirdek CPU ile devam ediliyor...',
        });
      }

      const cpuAttempt = await runEncode(cpuEncoder, 'CPU Hızlı');
      if (cpuAttempt.success) {
        const elapsedSec = Number(((Date.now() - startTs) / 1000).toFixed(1));
        return { success: true, outputPath: settings.outputPath, encoderUsed: cpuEncoder, elapsedSec };
      }
      return {
        success: false,
        error: `FFmpeg çıkış kodu ${cpuAttempt.code}: ${cpuAttempt.detail}`,
      };
    } finally {
      cleanupTempFiles();
    }
  })();
}
