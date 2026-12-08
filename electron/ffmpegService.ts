import { spawn, execFile, ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { app } from 'electron';
import { SFX_LIBRARY, synthesizeSfxWav } from '../src/utils/sfxEngine';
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

export function resolveFontFile(bold = true): string | null {
  if (process.platform === 'win32') {
    const winDir = process.env.WINDIR || 'C:\\Windows';
    const fontsDir = path.join(winDir, 'Fonts');
    const candidates = bold
      ? ['arialbd.ttf', 'segoeuib.ttf', 'calibrib.ttf', 'tahomabd.ttf', 'arial.ttf']
      : ['arial.ttf', 'segoeui.ttf', 'calibri.ttf', 'tahoma.ttf'];
    for (const f of candidates) {
      const full = path.join(fontsDir, f);
      if (fs.existsSync(full)) return full;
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
    const proc = spawn(ffmpeg, [
      '-i',
      filePath,
      '-ac',
      '1',
      '-ar',
      '2000',
      '-f',
      's16le',
      '-vn',
      'pipe:1',
    ]);
    const chunks: Buffer[] = [];
    proc.stdout.on('data', (d: Buffer) => chunks.push(d));
    proc.on('error', () => resolve([]));
    proc.on('close', () => {
      const buf = Buffer.concat(chunks);
      if (buf.length < 4) return resolve([]);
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
      resolve(peaks.map((p) => Number((p / maxPeak).toFixed(3))));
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
    const proc = spawn(ffmpeg, [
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
    ]);
    const chunks: Buffer[] = [];
    proc.stdout.on('data', (d: Buffer) => chunks.push(d));
    proc.on('error', () => resolve(undefined));
    proc.on('close', (code) => {
      const buf = Buffer.concat(chunks);
      if (code === 0 && buf.length > 100) {
        resolve(`data:image/jpeg;base64,${buf.toString('base64')}`);
      } else {
        resolve(undefined);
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

export async function probeMediaFile(filePath: string) {
  const ffprobe = resolveBinary('ffprobe');
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const isImage = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'].includes(ext);

  const rawJson = await new Promise<string>((resolve, reject) => {
    execFile(
      ffprobe,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      (err, stdout) => {
        if (err) reject(err);
        else resolve(stdout);
      }
    );
  });

  const info = JSON.parse(rawJson || '{}');
  const streams: any[] = info.streams || [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  let type: 'video' | 'audio' | 'image' = 'video';
  if (isImage) type = 'image';
  else if (!videoStream && audioStream) type = 'audio';

  const duration = isImage ? 5 : Number(info.format?.duration || videoStream?.duration || audioStream?.duration || 5);
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 5;

  let fps = 30;
  if (videoStream?.r_frame_rate && videoStream.r_frame_rate.includes('/')) {
    const [num, den] = videoStream.r_frame_rate.split('/').map(Number);
    if (den > 0 && num > 0) fps = Math.round(num / den);
  }

  const [waveform, thumbnailUrl] = await Promise.all([
    audioStream ? extractWaveform(filePath, 120) : Promise.resolve(undefined),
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
    hasAudio: Boolean(audioStream),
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

export async function materializeBuiltInSfx(sfxId: string) {
  const preset = SFX_LIBRARY.find((p) => p.id === sfxId);
  if (!preset) {
    throw new Error(`Ses efekti bulunamadı: ${sfxId}`);
  }
  const sfxDir = path.join(app.getPath('userData'), 'sfx_library');
  fs.mkdirSync(sfxDir, { recursive: true });
  const wavPath = path.join(sfxDir, `${preset.id}_v1.wav`);

  const generated = synthesizeSfxWav(preset.id, 44100);
  if (!fs.existsSync(wavPath) || fs.statSync(wavPath).size < 256) {
    fs.writeFileSync(wavPath, Buffer.from(generated.wavBytes));
  }

  return {
    filePath: wavPath,
    name: preset.name,
    type: 'audio' as const,
    url: makeMediaUrl(wavPath),
    duration: generated.duration,
    size: fs.statSync(wavPath).size,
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
): Promise<{ success: boolean; outputPath?: string; error?: string }> {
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
      if ((c.type === 'video' || c.type === 'image') && !track.hidden && c.assetId) {
        const asset = assetsById.get(c.assetId);
        if (asset && fs.existsSync(asset.filePath)) {
          visualClips.push({ clip: c, asset, track });
        }
      }
      if ((c.type === 'audio' || c.type === 'video') && settings.includeAudio && !track.muted && !c.audio?.muted && c.assetId) {
        const asset = assetsById.get(c.assetId);
        if (asset && asset.hasAudio && fs.existsSync(asset.filePath)) {
          audioClips.push({ clip: c, asset, track });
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

  // Allocate a dedicated FFmpeg input per clip consumer to prevent stream-reuse deadlocks on split clips & blur backgrounds
  const ensureInput = (filePath: string, isImage: boolean): number => {
    if (isImage) {
      args.push('-loop', '1', '-i', filePath);
    } else {
      args.push('-i', filePath);
    }
    return nextInputIdx++;
  };

  const filterParts: string[] = [];
  let currentVideoLabel = '0:v';

  // Auto-Blurred Fill Background behind video clips (CapCut/OpenCut signature Reels feature!)
  if (project.backgroundMode === 'blur') {
    visualClips.forEach((item, idx) => {
      const { clip, asset } = item;
      const isImg = clip.type === 'image';
      const inIdx = ensureInput(asset.filePath, isImg);
      const bgLabel = `bg${idx}`;
      const speed = Math.max(0.25, Math.min(8, Number(clip.speed || 1)));
      const bgChain: string[] = [];
      if (isImg) {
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
      filterParts.push(`[${inIdx}:v]${bgChain.join(',')}[${bgLabel}]`);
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
    const isDip = seamTr.id === 'dip_black' || seamTr.id === 'flash_white';
    const meta: SeamExportMeta = { id: seamTr.id, halfD, cutT: b.clip.startTime, isDip };
    seamOutMap.set(a.clip.id, meta);
    seamInMap.set(b.clip.id, meta);
  }

  visualClips.forEach((item, idx) => {
    const { clip, asset } = item;
    const isImg = clip.type === 'image';
    const inIdx = ensureInput(asset.filePath, isImg);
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

    const scaleMult = Math.max(0.1, Number(clip.transform?.scale || 1));
    const sw = Math.max(2, Math.round(outW * scaleMult));
    const sh = Math.max(2, Math.round(outH * scaleMult));
    chain.push(`scale=${sw}:${sh}:force_original_aspect_ratio=decrease:flags=lanczos`, 'setsar=1');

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
      const temp = Math.max(-1, Math.min(1, (adj.temperature || 0) / 100)) * 0.22;
      const tintVal = Math.max(-1, Math.min(1, (adj.tint || 0) / 100)) * 0.2;
      chain.push(`colorbalance=rs=${temp.toFixed(3)}:gs=${(-tintVal).toFixed(3)}:bs=${(-temp).toFixed(3)}`);
    }
    if (adj.hue && Math.abs(adj.hue) > 0.5) {
      chain.push(`hue=h=${adj.hue}`);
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

    // Optional Shape Masking (Letterbox 2.35:1, Split Horizontal/Vertical)
    if (clip.mask?.shape === 'letterbox') {
      chain.push('crop=iw:ih*0.76:0:ih*0.12');
    } else if (clip.mask?.shape === 'splitH') {
      chain.push('crop=iw:ih*0.5:0:0');
    } else if (clip.mask?.shape === 'splitV') {
      chain.push('crop=iw*0.5:ih:0:0');
    }

    // Convert to RGBA right before alpha-aware filters (colorkey, rotate, opacity, fade in/out, overlay)
    chain.push('format=rgba');

    if (clip.chromaKey?.enabled) {
      const hex = (clip.chromaKey.color || '#00ff00').replace('#', '0x');
      const sim = Math.max(0.05, Math.min(0.8, (clip.chromaKey.similarity || 35) / 100));
      const blend = Math.max(0.01, Math.min(0.5, (clip.chromaKey.smoothness || 15) / 100));
      chain.push(`colorkey=${hex}:${sim.toFixed(2)}:${blend.toFixed(2)}`);
    }

    if (clip.transform?.rotation && Math.abs(clip.transform.rotation) > 0.1) {
      const rad = ((clip.transform.rotation * Math.PI) / 180).toFixed(4);
      chain.push(`rotate=${rad}:c=none:ow=rotw(${rad}):oh=roth(${rad})`);
    }

    const opacity = clip.transform?.opacity ?? 1;
    if (opacity < 0.99) {
      chain.push(`colorchannelmixer=aa=${Math.max(0, opacity).toFixed(2)}`);
    }

    // True Seam IN vs Edge Transition IN
    if (seamIn) {
      if (seamIn.id === 'flash_white') {
        chain.push(`fade=t=in:st=0:d=${seamIn.halfD.toFixed(3)}:color=white`);
      } else if (seamIn.id === 'dip_black') {
        chain.push(`fade=t=in:st=0:d=${seamIn.halfD.toFixed(3)}:color=black`);
      } else if (
        seamIn.id === 'fade' ||
        seamIn.id === 'dissolve' ||
        seamIn.id === 'blur' ||
        seamIn.id === 'zoom_in' ||
        seamIn.id === 'zoom_out' ||
        seamIn.id === 'spin'
      ) {
        // Pure A->B crossfade over opaque outgoing Clip A (zero black gap!)
        chain.push(`fade=t=in:st=0:d=${(2 * seamIn.halfD).toFixed(3)}:alpha=1`);
      }
    } else if (clip.transitionIn && clip.transitionIn.mode !== 'seam') {
      const d = Math.min(clip.duration * 0.48, Math.max(0.1, Number(clip.transitionIn.duration || 0.5)));
      if (clip.transitionIn.id === 'flash_white') {
        chain.push(`fade=t=in:st=0:d=${d.toFixed(2)}:color=white`);
      } else if (clip.transitionIn.id === 'dip_black') {
        chain.push(`fade=t=in:st=0:d=${d.toFixed(2)}:color=black`);
      } else if (
        clip.transitionIn.id === 'fade' ||
        clip.transitionIn.id === 'dissolve' ||
        clip.transitionIn.id === 'blur' ||
        clip.transitionIn.id === 'zoom_in' ||
        clip.transitionIn.id === 'zoom_out' ||
        clip.transitionIn.id === 'spin'
      ) {
        chain.push(`fade=t=in:st=0:d=${d.toFixed(2)}:alpha=1`);
      }
    }

    // True Seam OUT (only dip/flash need fade on A; crossfade/slide/wipe keep A opaque underneath!) vs Edge Transition OUT
    if (seamOut) {
      if (seamOut.id === 'flash_white' || seamOut.id === 'dip_black') {
        const stOut = Math.max(0, padStart + clip.duration - seamOut.halfD);
        const col = seamOut.id === 'flash_white' ? 'white' : 'black';
        chain.push(`fade=t=out:st=${stOut.toFixed(3)}:d=${seamOut.halfD.toFixed(3)}:color=${col}`);
      }
    } else if (clip.transitionOut) {
      const d = Math.min(clip.duration * 0.48, Math.max(0.1, Number(clip.transitionOut.duration || 0.5)));
      const stOut = Math.max(0, padStart + clip.duration - d);
      if (clip.transitionOut.id === 'flash_white') {
        chain.push(`fade=t=out:st=${stOut.toFixed(2)}:d=${d.toFixed(2)}:color=white`);
      } else if (clip.transitionOut.id === 'dip_black') {
        chain.push(`fade=t=out:st=${stOut.toFixed(2)}:d=${d.toFixed(2)}:color=black`);
      } else if (
        clip.transitionOut.id === 'fade' ||
        clip.transitionOut.id === 'dissolve' ||
        clip.transitionOut.id === 'blur' ||
        clip.transitionOut.id === 'zoom_in' ||
        clip.transitionOut.id === 'zoom_out' ||
        clip.transitionOut.id === 'spin'
      ) {
        chain.push(`fade=t=out:st=${stOut.toFixed(2)}:d=${d.toFixed(2)}:alpha=1`);
      }
    }

    // Shift presentation timestamps to effective timeline start
    chain.push(`setpts=PTS+${effectiveStart.toFixed(3)}/TB`);

    filterParts.push(`[${inIdx}:v]${chain.join(',')}[${vLabel}]`);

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
    if (seamOut && ['slide_left', 'slide_right', 'slide_up', 'slide_down'].includes(seamOut.id)) {
      const tOut0 = (seamOut.cutT - seamOut.halfD).toFixed(3);
      const dOut = (2 * seamOut.halfD).toFixed(3);
      if (seamOut.id === 'slide_left') {
        xExpr = `if(gt(t,${tOut0}),${baseX}-W*min(1,(t-${tOut0})/${dOut}),${baseX})`;
      } else if (seamOut.id === 'slide_right') {
        xExpr = `if(gt(t,${tOut0}),${baseX}+W*min(1,(t-${tOut0})/${dOut}),${baseX})`;
      } else if (seamOut.id === 'slide_up') {
        yExpr = `if(gt(t,${tOut0}),${baseY}-H*min(1,(t-${tOut0})/${dOut}),${baseY})`;
      } else if (seamOut.id === 'slide_down') {
        yExpr = `if(gt(t,${tOut0}),${baseY}+H*min(1,(t-${tOut0})/${dOut}),${baseY})`;
      }
    }

    // Incoming seam slide/wipe motion (nests cleanly on top of any outgoing motion)
    if (seamIn && ['slide_left', 'slide_right', 'slide_up', 'slide_down', 'wipe_left', 'wipe_right'].includes(seamIn.id)) {
      const tIn0 = (seamIn.cutT - seamIn.halfD).toFixed(3);
      const dIn = (2 * seamIn.halfD).toFixed(3);
      if (seamIn.id === 'slide_left' || seamIn.id === 'wipe_right') {
        xExpr = `if(lt(t-${tIn0},${dIn}),${baseX}+W*(1-(t-${tIn0})/${dIn}),${xExpr})`;
      } else if (seamIn.id === 'slide_right' || seamIn.id === 'wipe_left') {
        xExpr = `if(lt(t-${tIn0},${dIn}),${baseX}-W*(1-(t-${tIn0})/${dIn}),${xExpr})`;
      } else if (seamIn.id === 'slide_up') {
        yExpr = `if(lt(t-${tIn0},${dIn}),${baseY}+H*(1-(t-${tIn0})/${dIn}),${yExpr})`;
      } else if (seamIn.id === 'slide_down') {
        yExpr = `if(lt(t-${tIn0},${dIn}),${baseY}-H*(1-(t-${tIn0})/${dIn}),${yExpr})`;
      }
    } else if (
      !seamIn &&
      clip.transitionIn &&
      clip.transitionIn.mode !== 'seam' &&
      ['slide_left', 'slide_right', 'slide_up', 'slide_down'].includes(clip.transitionIn.id)
    ) {
      const d = Math.min(clip.duration * 0.48, Math.max(0.1, Number(clip.transitionIn.duration || 0.5))).toFixed(3);
      if (clip.transitionIn.id === 'slide_left') {
        xExpr = `if(lt(t-${startT},${d}),${baseX}+W*(1-(t-${startT})/${d}),${xExpr})`;
      } else if (clip.transitionIn.id === 'slide_right') {
        xExpr = `if(lt(t-${startT},${d}),${baseX}-W*(1-(t-${startT})/${d}),${xExpr})`;
      } else if (clip.transitionIn.id === 'slide_up') {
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

  // Burn in text / captions / stickers via drawtext with fade-in / fade-out animation support
  const boldFont = resolveFontFile(true);
  const regFont = resolveFontFile(false);
  const tmpDir = os.tmpdir();

  textClips.forEach((clip, idx) => {
    const t = clip.text;
    const nextLabel = `txt${idx}`;
    const fontSize = Math.max(14, Math.round(((t.fontSize || 54) * outW) / 1280));
    const xExpr = `(w-text_w)/2+${Math.round(((clip.transform?.x || 0) / 100) * outW)}`;
    const yExpr = `(h-text_h)/2+${Math.round(((clip.transform?.y || 0) / 100) * outH)}`;
    const startT = clip.startTime.toFixed(3);
    const endT = (clip.startTime + clip.duration).toFixed(3);

    const txtPath = path.join(tmpDir, `cutforge_txt_${Date.now()}_${idx}.txt`);
    const rawStr = t.uppercase ? String(t.content).toLocaleUpperCase('tr') : String(t.content);
    fs.writeFileSync(txtPath, rawStr, 'utf-8');
    tempTextFiles.push(txtPath);

    const fontPath = t.fontWeight === 'normal' ? regFont || boldFont : boldFont || regFont;
    const fontColor = t.color || 'white';
    const borderW = Math.round(t.strokeWidth || 0);
    const borderColor = t.strokeColor || 'black';
    const baseOpacity = Math.max(0, Math.min(1, Number(clip.transform?.opacity ?? 1)));

    const opts: string[] = [];
    if (fontPath) opts.push(`fontfile='${escapeFfmpegPath(fontPath)}'`);
    opts.push(`textfile='${escapeFfmpegPath(txtPath)}'`);
    opts.push('expansion=none');
    opts.push(`fontsize=${fontSize}`);
    opts.push(`fontcolor=${fontColor}`);
    opts.push(`borderw=${borderW}`);
    opts.push(`bordercolor=${borderColor}`);
    if (t.shadowOffsetX || t.shadowOffsetY || (t.shadowBlur || 0) > 4) {
      opts.push(`shadowx=${Math.round(((t.shadowOffsetX || 2) * outW) / 1280)}`);
      opts.push(`shadowy=${Math.round(((t.shadowOffsetY || 2) * outW) / 1280)}`);
      opts.push(`shadowcolor=black@0.75`);
    }
    opts.push(`x=${xExpr}`);
    opts.push(`y=${yExpr}`);
    opts.push(`enable='between(t,${startT},${endT})'`);

    const animDur = Math.min(clip.duration * 0.4, Math.max(0.15, Number(t.transitionDuration || 0.4)));
    const hasFadeIn = t.animation === 'fade' || t.animation === 'slideUp' || t.animation === 'cinematic';
    const hasFadeOut = t.exitAnimation === 'fade' || t.exitAnimation === 'slideDown' || t.exitAnimation === 'zoomOut';
    const opStr = baseOpacity.toFixed(2);
    if (hasFadeIn && hasFadeOut) {
      opts.push(
        `alpha='${opStr}*max(0,min(1,if(lt(t-${startT},${animDur.toFixed(2)}),(t-${startT})/${animDur.toFixed(2)},if(gt(t,${(clip.startTime + clip.duration - animDur).toFixed(2)}),(${endT}-t)/${animDur.toFixed(2)},1))))'`
      );
    } else if (hasFadeIn) {
      opts.push(`alpha='${opStr}*max(0,min(1,(t-${startT})/${animDur.toFixed(2)}))'`);
    } else if (hasFadeOut) {
      opts.push(`alpha='${opStr}*max(0,min(1,(${endT}-t)/${animDur.toFixed(2)}))'`);
    } else if (baseOpacity < 0.99) {
      opts.push(`alpha='${opStr}'`);
    }

    if (t.backgroundOpacity > 0) {
      const effBoxOp = (t.backgroundOpacity * baseOpacity).toFixed(2);
      opts.push(`box=1`);
      opts.push(`boxcolor=${t.backgroundColor || 'black'}@${effBoxOp}`);
      opts.push(`boxborderw=${Math.max(6, Math.round(((t.boxPadding || 14) * outW) / 1280))}`);
    }

    filterParts.push(`[${currentVideoLabel}]drawtext=${opts.join(':')}[${nextLabel}]`);
    currentVideoLabel = nextLabel;
  });

  // Audio mixing with atempo speed sync, reverse, noise reduction, fade, and delay
  const audioLabels: string[] = [];
  if (settings.includeAudio) {
    audioClips.forEach((item, idx) => {
      const { clip, asset } = item;
      if (clip.frozen) return; // frozen frames are silent
      const inIdx = ensureInput(asset.filePath, false);
      const aLabel = `ac${idx}`;
      const speed = Math.max(0.25, Math.min(8, Number(clip.speed || 1)));
      const srcEnd = clip.sourceStart + clip.duration * speed;

      const aChain: string[] = [
        `atrim=start=${clip.sourceStart.toFixed(3)}:end=${srcEnd.toFixed(3)}`,
        'asetpts=PTS-STARTPTS',
      ];
      const tempoFilters = buildAtempoChain(speed);
      aChain.push(...tempoFilters);

      if (clip.reversed) {
        aChain.push('areverse');
      }
      if (clip.audio?.noiseReduction) {
        aChain.push('afftdn');
      }
      if (clip.audio?.volume !== undefined && Math.abs(clip.audio.volume - 1) > 0.01) {
        aChain.push(`volume=${clip.audio.volume.toFixed(2)}`);
      }
      if (clip.audio?.fadeIn > 0) {
        aChain.push(`afade=t=in:st=0:d=${clip.audio.fadeIn.toFixed(2)}`);
      }
      if (clip.audio?.fadeOut > 0 && clip.duration > clip.audio.fadeOut) {
        aChain.push(`afade=t=out:st=${(clip.duration - clip.audio.fadeOut).toFixed(2)}:d=${clip.audio.fadeOut.toFixed(2)}`);
      }
      const delayMs = Math.max(0, Math.round(clip.startTime * 1000));
      if (delayMs > 0) {
        aChain.push(`adelay=${delayMs}|${delayMs}`);
      }
      filterParts.push(`[${inIdx}:a]${aChain.join(',')}[${aLabel}]`);
      audioLabels.push(`[${aLabel}]`);
    });
  }

  let finalAudioLabel: string | null = null;
  if (audioLabels.length === 1) {
    finalAudioLabel = audioLabels[0];
  } else if (audioLabels.length > 1) {
    filterParts.push(`${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=0[aout]`);
    finalAudioLabel = '[aout]';
  }

  if (filterParts.length > 0) {
    args.push('-filter_complex', filterParts.join(';'));
  }

  const mappedVideo = currentVideoLabel === '0:v' ? '0:v' : `[${currentVideoLabel}]`;
  args.push('-map', mappedVideo);
  if (finalAudioLabel) {
    args.push('-map', finalAudioLabel);
  }

  args.push('-t', totalDuration.toFixed(3), '-r', String(fps));

  // Pro-only quality tiers (no low/blurry output)
  const qualityConfig: Record<string, { crf: string; preset: string }> = {
    high: { crf: '17', preset: 'medium' },
    ultra: { crf: '14', preset: 'medium' },
    master: { crf: '11', preset: 'slow' },
  };
  const q = qualityConfig[settings.quality] || qualityConfig.ultra;
  const audioBitrate = settings.audioBitrate === '256k' ? '256k' : '320k';

  const videoCodec = settings.codec === 'libx265' ? 'libx265' : 'libx264';
  args.push(
    '-c:v',
    videoCodec,
    '-preset',
    q.preset,
    '-crf',
    q.crf,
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
  if (videoCodec === 'libx264') {
    args.push('-profile:v', 'high');
  } else {
    args.push('-tag:v', 'hvc1');
  }

  if (finalAudioLabel) {
    args.push('-c:a', 'aac', '-b:a', audioBitrate, '-ar', '48000', '-ac', '2');
  }

  args.push(settings.outputPath);

  return new Promise((resolve) => {
    const proc = spawn(ffmpeg, args);
    activeExportProcess = proc;
    let stderrTail = '';
    const errorLines: string[] = [];

    proc.stderr.on('data', (chunk: Buffer) => {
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
          status: `Render ediliyor (${secs.toFixed(1)}s / ${totalDuration.toFixed(1)}s)...`,
        });
      }
    });

    proc.on('error', (err) => {
      activeExportProcess = null;
      cleanupTempFiles();
      resolve({ success: false, error: err.message });
    });

    proc.on('close', (code) => {
      activeExportProcess = null;
      cleanupTempFiles();
      if (code === 0) {
        resolve({ success: true, outputPath: settings.outputPath });
      } else {
        const detail = errorLines.slice(-6).join(' | ') || stderrTail.slice(-400);
        resolve({ success: false, error: `FFmpeg çıkış kodu ${code}: ${detail}` });
      }
    });
  });
}
