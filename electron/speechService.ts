import { app } from 'electron';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

export interface TranscribeRequest {
  filePath: string;
  sourceStart: number;
  clipDuration: number;
  clipStartTime: number;
  speed: number;
  language?: string; // default 'tr'
  model?: 'base' | 'small' | 'turbo';
  provider?: 'whisper' | 'gemini' | 'groq' | 'openai';
  geminiApiKey?: string;
  geminiModel?: string;
  groqApiKey?: string;
  openaiApiKey?: string;
}

export interface TranscribeProgress {
  stage: 'extracting' | 'downloading' | 'transcribing' | 'done';
  percent: number;
  message: string;
}

export interface TranscribedSegment {
  start: number;
  end: number;
  text: string;
}

export interface TranscribeResult {
  segments: TranscribedSegment[];
  engine: string;
  audioPeakDb?: number;
  diagnostic?: string;
}

const WHISPER_MODELS: Record<'base' | 'small' | 'turbo', { file: string; url: string; sizeMb: number; minBytes: number }> = {
  base: {
    file: 'ggml-base.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin',
    sizeMb: 141,
    minBytes: 135_000_000,
  },
  small: {
    file: 'ggml-small.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin',
    sizeMb: 466,
    minBytes: 440_000_000,
  },
  turbo: {
    file: 'ggml-large-v3-turbo-q5_0.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',
    sizeMb: 547,
    minBytes: 545_000_000,
  },
};

function resolveFfmpegBin(): string {
  const ext = process.platform === 'win32' ? '.exe' : '';
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', `ffmpeg${ext}`),
    path.join(__dirname, '../resources/bin', `ffmpeg${ext}`),
    path.join(process.cwd(), 'resources/bin', `ffmpeg${ext}`),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return `ffmpeg${ext}`;
}

function resolveFfprobeBin(): string {
  const ext = process.platform === 'win32' ? '.exe' : '';
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', `ffprobe${ext}`),
    path.join(__dirname, '../resources/bin', `ffprobe${ext}`),
    path.join(process.cwd(), 'resources/bin', `ffprobe${ext}`),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return `ffprobe${ext}`;
}

export function resolveWhisperBinary(): string | null {
  const ext = process.platform === 'win32' ? '.exe' : '';
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', 'whisper', `whisper-cli${ext}`),
    path.join(process.resourcesPath || '', 'bin', `whisper-cli${ext}`),
    path.join(__dirname, '../resources/bin/whisper', `whisper-cli${ext}`),
    path.join(process.cwd(), 'resources/bin/whisper', `whisper-cli${ext}`),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

function hasNonAscii(p: string): boolean {
  return /[^\x20-\x7E]/.test(p);
}

function getLegacyModelsDir(): string {
  const dir = path.join(app.getPath('userData'), 'models');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getModelsDir(): string {
  const userDir = getLegacyModelsDir();
  // On Windows, MSVC whisper-cli.exe uses narrow ANSI fopen() which fails on Turkish paths (e.g. Masaüstü / Şahin)
  // when 8.3 short paths are disabled. Prefer C:\Users\Public\CutForgeModels (always pure ASCII & user-writable).
  if (process.platform === 'win32' && hasNonAscii(userDir)) {
    const publicDir = path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'CutForgeModels');
    try {
      fs.mkdirSync(publicDir, { recursive: true });
      return publicDir;
    } catch {
      return userDir;
    }
  }
  return userDir;
}

function createAsciiSafeTempDir(): string {
  let baseTmp = os.tmpdir();
  if (process.platform === 'win32' && hasNonAscii(baseTmp)) {
    const pubTmp = path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'CutForgeTemp');
    try {
      fs.mkdirSync(pubTmp, { recursive: true });
      baseTmp = pubTmp;
    } catch {
      // fall back to os.tmpdir()
    }
  }
  return fs.mkdtempSync(path.join(baseTmp, 'cutforge-stt-'));
}

function findModelFile(fileName: string, minBytes: number): string | null {
  const primary = path.join(getModelsDir(), fileName);
  if (fs.existsSync(primary) && fs.statSync(primary).size >= minBytes) return primary;
  const legacy = path.join(getLegacyModelsDir(), fileName);
  if (legacy !== primary && fs.existsSync(legacy) && fs.statSync(legacy).size >= minBytes) {
    // Copy already-downloaded model to pure-ASCII dir so user does not re-download
    try {
      fs.copyFileSync(legacy, primary);
      if (fs.existsSync(primary) && fs.statSync(primary).size >= minBytes) return primary;
    } catch {
      // fall back to legacy path
    }
    return legacy;
  }
  return null;
}

export function getSpeechEngineStatus() {
  const whisperBin = resolveWhisperBinary();
  const dir = getModelsDir();
  return {
    whisperAvailable: Boolean(whisperBin),
    baseModelDownloaded: Boolean(findModelFile(WHISPER_MODELS.base.file, WHISPER_MODELS.base.minBytes)),
    smallModelDownloaded: Boolean(findModelFile(WHISPER_MODELS.small.file, WHISPER_MODELS.small.minBytes)),
    turboModelDownloaded: Boolean(findModelFile(WHISPER_MODELS.turbo.file, WHISPER_MODELS.turbo.minBytes)),
    modelsDir: dir,
  };
}

/**
 * Resolves a Windows 8.3 short ASCII path when a file path contains non-ASCII characters (e.g. Turkish username),
 * because MSVC-built whisper-cli.exe opens files via narrow ANSI char* fopen().
 */
function toWindowsAsciiSafePath(targetPath: string): Promise<string> {
  if (process.platform !== 'win32' || !/[^\x20-\x7E]/.test(targetPath)) {
    return Promise.resolve(targetPath);
  }
  return new Promise((resolve) => {
    execFile(
      'cmd.exe',
      ['/d', '/c', `for %I in ("${targetPath.replace(/"/g, '')}") do @echo %~sI`],
      { windowsHide: true },
      (err, stdout) => {
        const shortPath = (stdout || '').trim();
        if (!err && shortPath && fs.existsSync(shortPath)) {
          resolve(shortPath);
        } else {
          resolve(targetPath);
        }
      }
    );
  });
}

function downloadFileWithRedirects(
  url: string,
  destPath: string,
  minExpectedBytes: number,
  onProgress: (pct: number, downloadedMb: number, totalMb: number) => void,
  redirectsLeft = 6
): Promise<void> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(url, { headers: { 'User-Agent': 'CutForgeStudio/1.4' } }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location && redirectsLeft > 0) {
        const nextUrl = new URL(res.headers.location, url).toString();
        res.resume();
        downloadFileWithRedirects(nextUrl, destPath, minExpectedBytes, onProgress, redirectsLeft - 1)
          .then(resolve)
          .catch(reject);
        return;
      }
      if (status !== 200) {
        res.resume();
        reject(new Error(`Model indirilemedi (HTTP ${status})`));
        return;
      }

      const totalBytes = Number(res.headers['content-length'] || 0);
      const tmpPath = `${destPath}.tmp`;
      const ws = fs.createWriteStream(tmpPath);
      let received = 0;
      let lastReport = 0;

      res.on('data', (chunk: Buffer) => {
        received += chunk.length;
        const now = Date.now();
        if (now - lastReport > 220) {
          lastReport = now;
          const pct = totalBytes > 0 ? Math.min(99, Math.round((received / totalBytes) * 100)) : 0;
          onProgress(pct, received / (1024 * 1024), totalBytes / (1024 * 1024));
        }
      });

      res.on('error', (err) => {
        ws.destroy();
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
        reject(err);
      });

      res.pipe(ws);
      ws.on('finish', () => {
        ws.close(() => {
          try {
            const actualSize = fs.existsSync(tmpPath) ? fs.statSync(tmpPath).size : 0;
            const incomplete =
              !res.complete ||
              (totalBytes > 0 && actualSize < totalBytes * 0.99) ||
              actualSize < minExpectedBytes;
            if (incomplete) {
              if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
              reject(new Error('Model indirme yarım kaldı. İnternet bağlantınızı kontrol edip tekrar deneyin.'));
              return;
            }
            fs.renameSync(tmpPath, destPath);
            onProgress(100, received / (1024 * 1024), totalBytes / (1024 * 1024));
            resolve();
          } catch (err) {
            reject(err);
          }
        });
      });
      ws.on('error', (err) => {
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
        reject(err);
      });
    });
    req.on('error', reject);
  });
}

function countAudioStreams(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    const ffprobe = resolveFfprobeBin();
    execFile(
      ffprobe,
      ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', filePath],
      { windowsHide: true },
      (err, stdout) => {
        if (err) return resolve(1);
        const lines = (stdout || '')
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        resolve(lines.length);
      }
    );
  });
}

function extractTrimmedAudio(
  filePath: string,
  sourceStart: number,
  sourceDuration: number,
  outPath: string,
  format: 'wav16k' | 'mp3',
  opts?: { boost?: boolean; audioStreamCount?: number; plainFallback?: boolean }
): Promise<void> {
  return new Promise((resolve, reject) => {
    const ffmpeg = resolveFfmpegBin();
    const audioCount = opts?.audioStreamCount ?? 1;
    const args: string[] = [
      '-y',
      '-ss',
      Math.max(0, sourceStart).toFixed(3),
      '-i',
      filePath,
      '-t',
      Math.max(0.4, sourceDuration).toFixed(3),
      '-vn',
    ];

    if (!opts?.plainFallback) {
      const speechFilter = opts?.boost
        ? 'highpass=f=90,lowpass=f=7200,dynaudnorm=f=100:g=11:p=0.96:m=25,volume=1.8'
        : 'highpass=f=70,lowpass=f=7800,dynaudnorm=f=150:g=15:p=0.92:m=12';

      if (audioCount > 1) {
        // Mix all embedded audio tracks (e.g., OBS Track 1 desktop + Track 2 mic!) so speech is never lost
        const capped = Math.min(4, audioCount);
        const inputs = Array.from({ length: capped }, (_, i) => `[0:a:${i}]`).join('');
        args.push(
          '-filter_complex',
          `${inputs}amix=inputs=${capped}:duration=longest:normalize=0,${speechFilter}[aout]`,
          '-map',
          '[aout]'
        );
      } else {
        args.push('-af', speechFilter);
      }
    }

    if (format === 'wav16k') {
      args.push('-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', outPath);
    } else {
      // Adaptive mono 16kHz MP3 bitrate so even long videos stay well under Groq/OpenAI 25MB upload limit
      const mp3Rate = sourceDuration > 1500 ? '24k' : '32k';
      args.push('-ar', '16000', '-ac', '1', '-b:a', mp3Rate, outPath);
    }

    const proc = spawn(ffmpeg, args, { windowsHide: true });
    let errTail = '';
    proc.stderr.on('data', (d: Buffer) => {
      errTail = (errTail + d.toString()).slice(-600);
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 256) {
        resolve();
      } else if (!opts?.plainFallback) {
        // Retry once with plain unfiltered decode in case source codec/layout dislikes dynaudnorm/amix
        extractTrimmedAudio(filePath, sourceStart, sourceDuration, outPath, format, {
          ...opts,
          plainFallback: true,
        })
          .then(resolve)
          .catch(() => reject(new Error(`Videodan ses çıkarılamadı (kod ${code}): ${errTail.slice(-220)}`)));
      } else {
        reject(new Error(`Videodan ses çıkarılamadı (kod ${code}): ${errTail.slice(-220)}`));
      }
    });
  });
}

/**
 * Inspects a 16-bit mono 16kHz PCM WAV file to measure peak & RMS audio levels (in dBFS).
 * Allows immediate diagnosis when a clip's audio channel is completely silent.
 */
export function measureWavLevels(wavPath: string): { peakDb: number; rmsDb: number; durationSec: number } {
  try {
    const buf = fs.readFileSync(wavPath);
    if (buf.length < 48) return { peakDb: -96, rmsDb: -96, durationSec: 0 };

    // Locate 'data' chunk in WAV header
    let offset = 12;
    let dataStart = 44;
    let dataLen = Math.max(0, buf.length - 44);
    while (offset + 8 <= buf.length) {
      const id = buf.toString('ascii', offset, offset + 4);
      const size = buf.readUInt32LE(offset + 4);
      if (id === 'data') {
        dataStart = offset + 8;
        dataLen = Math.min(size, buf.length - dataStart);
        break;
      }
      offset += 8 + size + (size % 2);
    }

    const totalSamples = Math.floor(dataLen / 2);
    if (totalSamples <= 0) return { peakDb: -96, rmsDb: -96, durationSec: 0 };

    let peak = 0;
    let sumSq = 0;
    const step = totalSamples > 320_000 ? 4 : 1;
    let counted = 0;
    for (let i = 0; i < totalSamples; i += step) {
      const v = Math.abs(buf.readInt16LE(dataStart + i * 2)) / 32768;
      if (v > peak) peak = v;
      sumSq += v * v;
      counted++;
    }

    const rms = Math.sqrt(sumSq / Math.max(1, counted));
    const peakDb = peak > 1e-6 ? 20 * Math.log10(peak) : -96;
    const rmsDb = rms > 1e-6 ? 20 * Math.log10(rms) : -96;
    return {
      peakDb: Number(peakDb.toFixed(1)),
      rmsDb: Number(rmsDb.toFixed(1)),
      durationSec: Number((totalSamples / 16000).toFixed(2)),
    };
  } catch {
    return { peakDb: -96, rmsDb: -96, durationSec: 0 };
  }
}

const KNOWN_NON_SPEECH_RE =
  /^(\[\s*(blank_audio|silence|no_speech|music|müzik|applause|alkış|laughter|gülüşme|inaudible|ses yok|sessiz)\s*\]|\(\s*(music|müzik|applause|alkış|laughter|gülüşme|silence|sessizlik|blank_audio|ses efekt[iı]?|efekt)\s*\)|♪+|🎵+|…+|\.+|-+)$/i;

function isNonSpeechHallucination(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  if (KNOWN_NON_SPEECH_RE.test(clean)) return true;
  if (/^\[[A-Z0-9_\s-]+\]$/.test(clean)) return true;
  return false;
}

/**
 * Splits long Whisper sentences into clean cinema/Reels captions (<= maxChars Unicode chars)
 * without relying on Whisper C++'s experimental token-timestamp --max-len flag (which drops Turkish segments!).
 */
export function splitLongSegments(segments: TranscribedSegment[], maxChars = 42): TranscribedSegment[] {
  const result: TranscribedSegment[] = [];
  for (const seg of segments) {
    const cleanText = seg.text.replace(/\s+/g, ' ').trim();
    if (!cleanText || isNonSpeechHallucination(cleanText)) continue;

    if (cleanText.length <= maxChars) {
      result.push({ start: seg.start, end: seg.end, text: cleanText });
      continue;
    }

    const words = cleanText.split(' ');
    const chunks: string[] = [];
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (candidate.length > maxChars && current) {
        chunks.push(current);
        current = w;
      } else {
        current = candidate;
      }
    }
    if (current) chunks.push(current);

    if (chunks.length <= 1) {
      result.push({ start: seg.start, end: seg.end, text: cleanText });
      continue;
    }

    const totalLen = chunks.reduce((acc, c) => acc + Math.max(1, c.length), 0);
    const totalDur = Math.max(0.35 * chunks.length, seg.end - seg.start);
    let cursor = seg.start;
    for (let i = 0; i < chunks.length; i++) {
      const weight = Math.max(1, chunks[i].length) / totalLen;
      const chunkDur = i === chunks.length - 1 ? Math.max(0.25, seg.end - cursor) : Math.max(0.25, totalDur * weight);
      const nextEnd = i === chunks.length - 1 ? Math.max(cursor + 0.25, seg.end) : Math.min(seg.end, cursor + chunkDur);
      result.push({
        start: Number(cursor.toFixed(3)),
        end: Number(nextEnd.toFixed(3)),
        text: chunks[i],
      });
      cursor = nextEnd;
    }
  }
  return result;
}

export function parseSrtContent(raw: string): TranscribedSegment[] {
  const clean = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .trim();
  if (!clean) return [];
  const blocks = clean.split(/\n\s*\n/);
  const parseTs = (ts: string) => {
    const trimmed = ts.trim().split(/\s+/)[0] || '';
    const full = trimmed.match(/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/);
    if (full) {
      return Number(full[1]) * 3600 + Number(full[2]) * 60 + Number(full[3]) + Number(full[4].padEnd(3, '0')) / 1000;
    }
    // WebVTT short format: MM:SS.mmm
    const short = trimmed.match(/(\d{1,2}):(\d{2})[,.](\d{1,3})/);
    if (short) {
      return Number(short[1]) * 60 + Number(short[2]) + Number(short[3].padEnd(3, '0')) / 1000;
    }
    return 0;
  };

  const out: TranscribedSegment[] = [];
  for (const b of blocks) {
    const lines = b
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const tsIdx = lines.findIndex((l) => l.includes('-->'));
    if (tsIdx === -1) continue;
    const [sStr, eStr] = lines[tsIdx].split('-->');
    const text = lines
      .slice(tsIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!text || isNonSpeechHallucination(text)) continue;

    const start = parseTs(sStr);
    const end = Math.max(start + 0.35, parseTs(eStr));
    out.push({ start, end, text });
  }
  return splitLongSegments(out, 42);
}

/**
 * Fallback parser for whisper-cli stdout lines:
 * `[00:00:00.000 --> 00:00:02.840]   Merhaba arkadaşlar`
 */
export function parseWhisperStdout(raw: string): TranscribedSegment[] {
  if (!raw) return [];
  const out: TranscribedSegment[] = [];
  const re = /\[(\d{1,2}):(\d{2}):(\d{2})[.,](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[.,](\d{1,3})\]\s*(.+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const start = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
    const end = Number(m[5]) * 3600 + Number(m[6]) * 60 + Number(m[7]) + Number(m[8].padEnd(3, '0')) / 1000;
    const text = m[9].replace(/\s+/g, ' ').trim();
    if (!text || isNonSpeechHallucination(text)) continue;
    out.push({ start, end: Math.max(start + 0.35, end), text });
  }
  return splitLongSegments(out, 42);
}

function runWhisperCli(opts: {
  whisperBin: string;
  modelPath: string;
  tmpDir: string;
  wavFileName: string;
  outBaseName: string;
  language: string;
  noSpeechThold: number;
  logprobThold?: number;
  entropyThold?: number;
  onPercent: (pct: number) => void;
}): Promise<{ stdout: string; stderr: string; srtPath: string }> {
  return new Promise((resolve, reject) => {
    const args = [
      '-m',
      opts.modelPath,
      '-f',
      opts.wavFileName,
      '-l',
      opts.language,
      '-nth',
      opts.noSpeechThold.toFixed(2),
      '-osrt',
      '-of',
      opts.outBaseName,
      '-pp',
      '-t',
      String(Math.max(2, Math.min(8, os.cpus().length))),
    ];
    if (opts.logprobThold !== undefined) {
      args.push('-lpt', opts.logprobThold.toFixed(2));
    }
    if (opts.entropyThold !== undefined) {
      args.push('-et', opts.entropyThold.toFixed(2));
    }

    const binDir = path.dirname(opts.whisperBin);
    const envPath = `${binDir}${path.delimiter}${process.env.PATH || ''}`;

    const proc = spawn(opts.whisperBin, args, {
      cwd: opts.tmpDir,
      windowsHide: true,
      env: { ...process.env, PATH: envPath },
    });

    let stdoutBuf = '';
    let stderrBuf = '';
    proc.stdout.on('data', (d: Buffer) => {
      stdoutBuf += d.toString('utf-8');
    });
    proc.stderr.on('data', (d: Buffer) => {
      const txt = d.toString('utf-8');
      stderrBuf = (stderrBuf + txt).slice(-1200);
      const pctMatch = txt.match(/progress\s*=\s*(\d+)%/i);
      if (pctMatch) {
        opts.onPercent(Math.min(100, Number(pctMatch[1])));
      }
    });

    proc.on('error', reject);
    proc.on('close', (code) => {
      const srtPath = path.join(opts.tmpDir, `${opts.outBaseName}.srt`);
      if (code === 0) {
        resolve({ stdout: stdoutBuf, stderr: stderrBuf, srtPath });
      } else {
        reject(new Error(`Whisper altyazı hatası (kod ${code}): ${stderrBuf.slice(-260)}`));
      }
    });
  });
}

async function transcribeWithOpenAICompatible(opts: {
  endpoint: string;
  apiKey: string;
  model: string;
  mp3Path: string;
  language: string;
  providerLabel: string;
}): Promise<TranscribedSegment[]> {
  const fileBytes = fs.readFileSync(opts.mp3Path);
  const form = new FormData();
  form.append('file', new Blob([fileBytes], { type: 'audio/mpeg' }), 'audio.mp3');
  form.append('model', opts.model);
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  if (opts.language && opts.language !== 'auto') {
    form.append('language', opts.language);
  }

  const res = await fetch(opts.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${opts.apiKey.trim()}`,
    },
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`${opts.providerLabel} altyazı hatası (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = (await res.json()) as any;
  const rawSegs: any[] = Array.isArray(data?.segments) ? data.segments : [];
  if (rawSegs.length === 0 && typeof data?.text === 'string' && data.text.trim()) {
    return splitLongSegments([{ start: 0, end: Math.max(2, Number(data.duration || 4)), text: data.text.trim() }], 42);
  }
  const mapped: TranscribedSegment[] = rawSegs
    .filter((s) => s && typeof s.text === 'string' && s.text.trim())
    .map((s) => ({
      start: Math.max(0, Number(s.start || 0)),
      end: Math.max(Number(s.start || 0) + 0.35, Number(s.end || 0)),
      text: String(s.text).trim(),
    }));
  return splitLongSegments(mapped, 42);
}

async function transcribeWithGemini(
  mp3Path: string,
  language: string,
  apiKey: string,
  modelName: string
): Promise<TranscribedSegment[]> {
  const audioB64 = fs.readFileSync(mp3Path).toString('base64');
  const langLabel = language === 'tr' ? 'Türkçe' : language === 'auto' ? 'konuşulan dilde' : language;
  const prompt = `Bu ses kaydındaki konuşmaları eksiksiz ve doğru ${langLabel} imla/noktalama ile (ğ, ü, ş, ı, İ, ö, ç karakterlerini koruyarak) zaman damgalı altyazıya dönüştür.
Her satır en fazla 4-7 kelime olsun. SADECE geçerli bir JSON dizisi döndür, başka hiçbir açıklama veya markdown yazma:
[{"start": 0.0, "end": 2.4, "text": "Merhaba arkadaşlar"}, ...]`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName || 'gemini-2.5-flash'
  )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType: 'audio/mp3', data: audioB64 } },
          ],
        },
      ],
      generationConfig: { temperature: 0.1 },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini ses çözümleme hatası (${res.status}): ${errText.slice(0, 200)}`);
  }
  const data = (await res.json()) as any;
  const rawText: string = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const match = rawText.match(/\[[\s\S]*\]/);
  if (!match) {
    throw new Error('Gemini yanıtından altyazı zaman damgaları okunamadı.');
  }
  const parsed = JSON.parse(match[0]);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((x: any) => x && typeof x.text === 'string' && x.text.trim())
    .map((x: any) => ({
      start: Math.max(0, Number(x.start || 0)),
      end: Math.max(Number(x.start || 0) + 0.35, Number(x.end || 0)),
      text: String(x.text).trim(),
    }));
}

export async function transcribeMediaClip(
  req: TranscribeRequest,
  onProgress: (ev: TranscribeProgress) => void
): Promise<TranscribeResult> {
  if (!req.filePath || !fs.existsSync(req.filePath)) {
    throw new Error(
      `Ses çözümlenecek dosya diskte bulunamadı (${req.filePath || 'yol boş'}). Dosya taşınmış veya silinmiş olabilir; aşağıdan dosyayı yeniden seçin.`
    );
  }

  const speed = Math.max(0.25, Math.min(4, Number(req.speed || 1)));
  const sourceDur = Math.max(0.4, req.clipDuration * speed);
  const lang = req.language || 'tr';
  const tmpDir = createAsciiSafeTempDir();

  const cleanup = () => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };

  try {
    const audioStreamCount = await countAudioStreams(req.filePath);
    if (audioStreamCount === 0) {
      return {
        segments: [],
        engine: req.provider === 'gemini' ? 'Gemini AI' : req.provider === 'groq' ? 'Groq Whisper' : req.provider === 'openai' ? 'OpenAI Whisper' : 'Whisper',
        audioPeakDb: -96,
        diagnostic:
          'Bu video dosyasında hiç ses kanalı bulunmuyor. Konuşma ayrı bir ses dosyasındaysa yukarıdan o ses klibini seçin.',
      };
    }

    // Mode A1: Ultra-Fast Free-Tier Cloud Groq Whisper Large-v3-Turbo
    if (req.provider === 'groq') {
      if (!req.groqApiKey?.trim()) {
        throw new Error('Groq Whisper için ücretsiz Groq API anahtarı gerekir (console.groq.com).');
      }
      onProgress({ stage: 'extracting', percent: 18, message: 'Videodan ses çıkarılıyor...' });
      const mp3Path = path.join(tmpDir, 'audio.mp3');
      await extractTrimmedAudio(req.filePath, req.sourceStart, sourceDur, mp3Path, 'mp3', { audioStreamCount });

      onProgress({ stage: 'transcribing', percent: 58, message: 'Groq Whisper Large-v3-Turbo konuşmayı çözümlüyor...' });
      const rawSegs = await transcribeWithOpenAICompatible({
        endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
        apiKey: req.groqApiKey,
        model: 'whisper-large-v3-turbo',
        mp3Path,
        language: lang,
        providerLabel: 'Groq Whisper',
      });
      const mapped = rawSegs.map((s) => ({
        start: req.clipStartTime + Math.min(req.clipDuration - 0.1, s.start / speed),
        end: req.clipStartTime + Math.min(req.clipDuration, Math.max(s.start / speed + 0.3, s.end / speed)),
        text: s.text,
      }));
      onProgress({ stage: 'done', percent: 100, message: `${mapped.length} altyazı oluşturuldu!` });
      return { segments: mapped, engine: 'Groq Whisper Large-v3-Turbo' };
    }

    // Mode A2: OpenAI Whisper Cloud API
    if (req.provider === 'openai') {
      if (!req.openaiApiKey?.trim()) {
        throw new Error('OpenAI Whisper için OpenAI API anahtarı gerekir.');
      }
      onProgress({ stage: 'extracting', percent: 18, message: 'Videodan ses çıkarılıyor...' });
      const mp3Path = path.join(tmpDir, 'audio.mp3');
      await extractTrimmedAudio(req.filePath, req.sourceStart, sourceDur, mp3Path, 'mp3', { audioStreamCount });

      onProgress({ stage: 'transcribing', percent: 58, message: 'OpenAI Whisper konuşmayı çözümlüyor...' });
      const rawSegs = await transcribeWithOpenAICompatible({
        endpoint: 'https://api.openai.com/v1/audio/transcriptions',
        apiKey: req.openaiApiKey,
        model: 'whisper-1',
        mp3Path,
        language: lang,
        providerLabel: 'OpenAI Whisper',
      });
      const mapped = rawSegs.map((s) => ({
        start: req.clipStartTime + Math.min(req.clipDuration - 0.1, s.start / speed),
        end: req.clipStartTime + Math.min(req.clipDuration, Math.max(s.start / speed + 0.3, s.end / speed)),
        text: s.text,
      }));
      onProgress({ stage: 'done', percent: 100, message: `${mapped.length} altyazı oluşturuldu!` });
      return { segments: mapped, engine: 'OpenAI Whisper' };
    }

    // Mode A3: Optional Gemini Cloud Transcription
    if (req.provider === 'gemini' && req.geminiApiKey?.trim()) {
      onProgress({ stage: 'extracting', percent: 15, message: 'Videodan ses çıkarılıyor...' });
      const mp3Path = path.join(tmpDir, 'audio.mp3');
      await extractTrimmedAudio(req.filePath, req.sourceStart, sourceDur, mp3Path, 'mp3', {
        audioStreamCount,
      });

      onProgress({ stage: 'transcribing', percent: 55, message: 'Gemini AI konuşmayı Türkçe çözümlüyor...' });
      const rawSegs = await transcribeWithGemini(mp3Path, lang, req.geminiApiKey, req.geminiModel || 'gemini-2.5-flash');
      const mapped = rawSegs.map((s) => ({
        start: req.clipStartTime + Math.min(req.clipDuration - 0.1, s.start / speed),
        end: req.clipStartTime + Math.min(req.clipDuration, Math.max(s.start / speed + 0.3, s.end / speed)),
        text: s.text,
      }));
      onProgress({ stage: 'done', percent: 100, message: `${mapped.length} altyazı oluşturuldu!` });
      return { segments: mapped, engine: 'Gemini AI' };
    }

    // Mode B: Built-In Free Offline Whisper.cpp (Base / Small / Large-v3-Turbo Q5)
    const whisperBin = resolveWhisperBinary();
    if (!whisperBin) {
      throw new Error(
        'Yerleşik Whisper motoru bulunamadı. Groq Whisper, OpenAI Whisper veya Gemini bulut modunu seçebilir ya da .SRT dosyası içe aktarabilirsiniz.'
      );
    }

    const modelKey: 'base' | 'small' | 'turbo' =
      req.model === 'turbo' ? 'turbo' : req.model === 'small' ? 'small' : 'base';
    const modelMeta = WHISPER_MODELS[modelKey];
    let modelPath = findModelFile(modelMeta.file, modelMeta.minBytes);

    if (!modelPath) {
      modelPath = path.join(getModelsDir(), modelMeta.file);
      if (fs.existsSync(modelPath)) {
        try {
          fs.unlinkSync(modelPath);
        } catch {
          // ignore
        }
      }
      const modelDisplayName =
        modelKey === 'turbo' ? 'Large-v3-Turbo' : modelKey === 'small' ? 'Small' : 'Base';
      onProgress({
        stage: 'downloading',
        percent: 5,
        message: `Türkçe Whisper ${modelDisplayName} modeli indiriliyor (${modelMeta.sizeMb} MB)...`,
      });
      await downloadFileWithRedirects(modelMeta.url, modelPath, modelMeta.minBytes, (pct, gotMb, totMb) => {
        const mbTxt = totMb > 0 ? `${gotMb.toFixed(0)}/${totMb.toFixed(0)} MB` : `${gotMb.toFixed(0)} MB`;
        onProgress({
          stage: 'downloading',
          percent: Math.max(5, Math.min(50, Math.round(5 + pct * 0.45))),
          message: `Whisper ${modelDisplayName} indiriliyor (%${pct} • ${mbTxt}) — yalnızca 1 kez indirilir`,
        });
      });
    }

    onProgress({ stage: 'extracting', percent: 55, message: 'Videodan konuşma sesi temizlenip ayrıştırılıyor...' });
    const wavPath = path.join(tmpDir, 'clip.wav');
    await extractTrimmedAudio(req.filePath, req.sourceStart, sourceDur, wavPath, 'wav16k', {
      boost: false,
      audioStreamCount,
    });

    const levels = measureWavLevels(wavPath);
    if (levels.peakDb < -55) {
      onProgress({ stage: 'done', percent: 100, message: 'Ses kanalı sessiz görünüyor.' });
      return {
        segments: [],
        engine: `Whisper (${modelKey})`,
        audioPeakDb: levels.peakDb,
        diagnostic: `Bu klibin ses kanalı neredeyse tamamen sessiz (${levels.peakDb} dB). Konuşma ayrı bir ses dosyasındaysa yukarıdaki "Ses Kaynağı" listesinden o ses klibini seçin.`,
      };
    }

    const safeModelPath = await toWindowsAsciiSafePath(modelPath);

    onProgress({ stage: 'transcribing', percent: 64, message: 'Whisper AI konuşmayı algılıyor (Türkçe)...' });
    const pass1 = await runWhisperCli({
      whisperBin,
      modelPath: safeModelPath,
      tmpDir,
      wavFileName: 'clip.wav',
      outBaseName: 'out',
      language: lang,
      noSpeechThold: 0.78,
      onPercent: (wp) => {
        onProgress({
          stage: 'transcribing',
          percent: Math.min(86, Math.round(64 + wp * 0.22)),
          message: `Whisper AI konuşmayı çözümlüyor (%${wp})...`,
        });
      },
    });

    const srtRaw1 = fs.existsSync(pass1.srtPath) ? fs.readFileSync(pass1.srtPath, 'utf-8') : '';
    let parsed = parseSrtContent(srtRaw1);
    if (parsed.length === 0) {
      parsed = parseWhisperStdout(pass1.stdout);
    }

    // Automatic Pass 2 Recovery: if Pass 1 returned 0 segments on non-silent audio, boost vocals & relax thresholds!
    if (parsed.length === 0) {
      onProgress({
        stage: 'transcribing',
        percent: 88,
        message: 'Ses güçlendirilip hassas modda tekrar taranıyor...',
      });
      const boostWavPath = path.join(tmpDir, 'clip_boost.wav');
      await extractTrimmedAudio(req.filePath, req.sourceStart, sourceDur, boostWavPath, 'wav16k', {
        boost: true,
        audioStreamCount,
      });

      const pass2 = await runWhisperCli({
        whisperBin,
        modelPath: safeModelPath,
        tmpDir,
        wavFileName: 'clip_boost.wav',
        outBaseName: 'out_boost',
        language: lang,
        noSpeechThold: 0.96,
        logprobThold: -2.5,
        entropyThold: 3.5,
        onPercent: (wp) => {
          onProgress({
            stage: 'transcribing',
            percent: Math.min(98, Math.round(88 + wp * 0.1)),
            message: `Hassas konuşma taraması (%${wp})...`,
          });
        },
      });

      const srtRaw2 = fs.existsSync(pass2.srtPath) ? fs.readFileSync(pass2.srtPath, 'utf-8') : '';
      parsed = parseSrtContent(srtRaw2);
      if (parsed.length === 0) {
        parsed = parseWhisperStdout(pass2.stdout);
      }
    }

    const mapped: TranscribedSegment[] = parsed.map((s) => ({
      start: req.clipStartTime + Math.min(req.clipDuration - 0.1, s.start / speed),
      end: req.clipStartTime + Math.min(req.clipDuration, Math.max(s.start / speed + 0.35, s.end / speed)),
      text: s.text,
    }));

    if (mapped.length === 0) {
      const sampleRaw = (srtRaw1 || pass1.stdout || '').replace(/\s+/g, ' ').trim().slice(0, 110);
      const hint =
        modelKey === 'base'
          ? 'Ses algılandı ancak Whisper Base konuşmayı metne dökemedi (arka plan müziği veya düşük ses olabilir). Aşağıdan "Whisper Small (Stüdyo Kalite)" ile tekrar deneyin.'
          : 'Ses algılandı ancak anlaşılır konuşma çözümlenemedi. Konuşma ayrı bir ses katmanındaysa yukarıdan o ses klibini seçin.';
      onProgress({ stage: 'done', percent: 100, message: 'Konuşma algılanamadı.' });
      return {
        segments: [],
        engine: `Whisper (${modelKey})`,
        audioPeakDb: levels.peakDb,
        diagnostic: sampleRaw ? `${hint} (Ses: ${levels.peakDb} dB • Çıktı: ${sampleRaw})` : `${hint} (Ses: ${levels.peakDb} dB)`,
      };
    }

    onProgress({ stage: 'done', percent: 100, message: `${mapped.length} Türkçe altyazı oluşturuldu!` });
    return { segments: mapped, engine: `Whisper (${modelKey})`, audioPeakDb: levels.peakDb };
  } finally {
    cleanup();
  }
}
