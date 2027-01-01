import { app } from 'electron';
import { ChildProcess, execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { detectFilterComplexFileFlag, escapeFfmpegPath } from './ffmpegService';

const activeSpeechChildren = new Set<ChildProcess>();
let activeSpeechAbort: AbortController | null = null;
let speechCancelRequested = false;

function registerSpeechChild(proc: ChildProcess) {
  activeSpeechChildren.add(proc);
  const cleanup = () => activeSpeechChildren.delete(proc);
  proc.once('close', cleanup);
  proc.once('error', cleanup);
}

function beginSpeechJob() {
  speechCancelRequested = false;
  if (activeSpeechAbort) {
    try {
      activeSpeechAbort.abort();
    } catch {
      // ignore
    }
  }
  activeSpeechAbort = new AbortController();
}

function checkSpeechCanceled() {
  if (speechCancelRequested) {
    throw new Error('Altyazı oluşturma iptal edildi.');
  }
}

export function cancelSpeechTranscription(): boolean {
  speechCancelRequested = true;
  let canceled = false;
  if (activeSpeechAbort) {
    try {
      activeSpeechAbort.abort();
      canceled = true;
    } catch {
      // ignore
    }
    activeSpeechAbort = null;
  }
  for (const proc of Array.from(activeSpeechChildren)) {
    try {
      proc.kill('SIGKILL');
      canceled = true;
    } catch {
      // ignore
    }
    activeSpeechChildren.delete(proc);
  }
  return canceled;
}

export interface TranscribeRequest {
  filePath: string;
  sourceStart: number;
  clipDuration: number;
  clipStartTime: number;
  speed: number;
  language?: string; // default 'tr'
  model?: 'base' | 'small' | 'turbo';
  provider?: 'whisper' | 'gemini' | 'groq' | 'openai' | 'deepgram';
  geminiApiKey?: string;
  geminiModel?: string;
  groqApiKey?: string;
  deepgramApiKey?: string;
  openaiApiKey?: string;
}

export interface TimelineSttClip {
  filePath: string;
  name?: string;
  sourceStart: number;
  clipDuration: number;
  clipStartTime: number;
  speed: number;
  volume?: number;
  reversed?: boolean;
}

export interface TranscribeTimelineRequest {
  clips: TimelineSttClip[];
  language?: string; // default 'tr'
  model?: 'base' | 'small' | 'turbo';
  provider?: 'whisper' | 'gemini' | 'groq' | 'openai' | 'deepgram';
  geminiApiKey?: string;
  geminiModel?: string;
  groqApiKey?: string;
  deepgramApiKey?: string;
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

const SILERO_VAD_MODEL = {
  file: 'ggml-silero-v6.2.0.bin',
  url: 'https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v6.2.0.bin',
  minBytes: 500_000,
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
    sileroVadDownloaded: Boolean(findModelFile(SILERO_VAD_MODEL.file, SILERO_VAD_MODEL.minBytes)),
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
  opts?: { boost?: boolean; audioStreamCount?: number; plainFallback?: boolean; reversed?: boolean }
): Promise<void> {
  return new Promise((resolve, reject) => {
    const ffmpeg = resolveFfmpegBin();
    const audioCount = opts?.audioStreamCount ?? 1;
    const safeStart = Math.max(0, Number(sourceStart) || 0);
    const safeDur = Math.max(0.4, Number(sourceDuration) || 0.4);
    const args: string[] = ['-y'];

    // Hybrid sample-accurate seeking: coarse fast seek to (start - 2s) before -i, then exact seek after -i
    // so split/trimmed clips NEVER lose the first 0.2-0.5s of speech to keyframe snapping!
    if (safeStart > 2.0) {
      args.push('-ss', (safeStart - 2.0).toFixed(3), '-i', filePath, '-ss', '2.000');
    } else {
      args.push('-i', filePath);
      if (safeStart > 0.005) {
        args.push('-ss', safeStart.toFixed(3));
      }
    }
    args.push('-t', safeDur.toFixed(3), '-vn');

    if (!opts?.plainFallback) {
      // Pass 1 keeps natural dynamics.
      // Pass 2 boost uses dynaudnorm capped at p=0.90 + alimiter=0.95 (NO post-norm volume=1.6 that hard-clipped speech!).
      const filterSteps = [
        opts?.boost
          ? 'highpass=f=85,lowpass=f=7600,dynaudnorm=f=120:g=9:p=0.90:m=15,alimiter=limit=0.95:attack=5:release=50'
          : 'highpass=f=85,lowpass=f=7600',
        'aresample=16000:async=1:first_pts=0,asetpts=N/SR/TB',
      ];
      if (opts?.reversed) {
        filterSteps.push('areverse');
      }
      const speechFilter = filterSteps.join(',');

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
    registerSpeechChild(proc);
    let errTail = '';
    proc.stderr.on('data', (d: Buffer) => {
      errTail = (errTail + d.toString()).slice(-600);
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (speechCancelRequested) {
        reject(new Error('Altyazı oluşturma iptal edildi.'));
        return;
      }
      if (code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 256) {
        resolve();
      } else if (!opts?.plainFallback) {
        // Retry once with plain unfiltered decode in case source codec/layout dislikes filter/amix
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

/**
 * Verifies every transcribed segment against the actual 16kHz mono PCM audio waveform.
 * Any hallucinated caption placed over a physically silent interval (peak < -40 dBFS or RMS < -50 dBFS)
 * is dropped immediately — even if Whisper invents a novel phrase!
 */
export function filterSilentWavSegments(
  wavPath: string,
  segments: TranscribedSegment[],
  opts?: { minPeakDb?: number; minRmsDb?: number }
): TranscribedSegment[] {
  if (!segments.length || !wavPath || !fs.existsSync(wavPath)) return segments;
  const minPeakDb = opts?.minPeakDb ?? -45;
  const minRmsDb = opts?.minRmsDb ?? -56;
  try {
    const buf = fs.readFileSync(wavPath);
    if (buf.length < 48) return segments;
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
    if (totalSamples <= 0) return segments;

    // Build 20ms RMS frame envelope (320 samples @ 16kHz) for adaptive speech-onset alignment
    const frameSamples = 320;
    const frameCount = Math.floor(totalSamples / frameSamples);
    const frameRmsDb = new Float32Array(frameCount);
    const nonSilentDbs: number[] = [];

    for (let f = 0; f < frameCount; f++) {
      const base = dataStart + f * frameSamples * 2;
      let sumSq = 0;
      for (let i = 0; i < frameSamples; i += 2) {
        const v = buf.readInt16LE(base + i * 2) / 32768;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / (frameSamples / 2));
      const db = rms > 1e-6 ? 20 * Math.log10(rms) : -96;
      frameRmsDb[f] = db;
      if (db > -60) nonSilentDbs.push(db);
    }

    // Adaptive vocal threshold anchored off the clip's own loud frames (p85 - 14 dB),
    // clamped safely so rain/hiss (~ -42 dB) is trimmed while quiet whispers still pass!
    let onsetDb = minRmsDb + 6;
    if (nonSilentDbs.length >= 10) {
      nonSilentDbs.sort((a, b) => a - b);
      const p85Db = nonSilentDbs[Math.min(nonSilentDbs.length - 1, Math.floor(nonSilentDbs.length * 0.85))];
      onsetDb = Math.max(minRmsDb + 4, Math.min(-22, p85Db - 14));
    }

    const out: TranscribedSegment[] = [];
    for (const seg of segments) {
      const startSample = Math.max(0, Math.floor((seg.start - 0.08) * 16000));
      const endSample = Math.min(totalSamples, Math.ceil((seg.end + 0.08) * 16000));
      if (endSample <= startSample) continue;

      let peak = 0;
      let sumSq = 0;
      const span = endSample - startSample;
      const step = span > 16000 ? 4 : 1;
      let count = 0;
      for (let i = startSample; i < endSample; i += step) {
        const v = Math.abs(buf.readInt16LE(dataStart + i * 2)) / 32768;
        if (v > peak) peak = v;
        sumSq += v * v;
        count++;
      }
      if (count === 0) continue;
      const rms = Math.sqrt(sumSq / count);
      const peakDb = peak > 1e-6 ? 20 * Math.log10(peak) : -96;
      const rmsDb = rms > 1e-6 ? 20 * Math.log10(rms) : -96;
      if (peakDb < minPeakDb || rmsDb < minRmsDb) continue;

      // Trim leading/trailing silence or quiet ambient noise (fixes Whisper/Groq 00:00.00 snapping!)
      // Require 2 consecutive active 20ms frames (40ms sustained energy) to ignore single rain crackles/clicks.
      let nextStart = seg.start;
      let nextEnd = seg.end;
      if (frameCount > 0) {
        const fStart = Math.max(0, Math.floor(seg.start * 50));
        const fEnd = Math.min(frameCount - 1, Math.ceil(seg.end * 50));
        let firstActive = -1;
        let lastActive = -1;
        for (let f = fStart; f <= fEnd; f++) {
          const sustained =
            frameRmsDb[f] >= onsetDb &&
            ((f + 1 <= fEnd && frameRmsDb[f + 1] >= onsetDb) ||
              (f - 1 >= fStart && frameRmsDb[f - 1] >= onsetDb));
          if (sustained) {
            if (firstActive === -1) firstActive = f;
            lastActive = f;
          }
        }
        // Entire segment is below adaptive speech floor (e.g., pure rain/ambient noise)
        if (firstActive === -1) {
          continue;
        }
        const firstActiveSec = firstActive / 50;
        const lastActiveSec = (lastActive + 1) / 50;
        if (firstActiveSec - nextStart >= 0.25) {
          nextStart = Math.max(nextStart, Number((firstActiveSec - 0.06).toFixed(3)));
        }
        if (nextEnd - lastActiveSec >= 0.45) {
          nextEnd = Math.max(nextStart + 0.25, Number((lastActiveSec + 0.16).toFixed(3)));
        }
      }

      if (nextEnd > nextStart + 0.12) {
        out.push({ start: Number(nextStart.toFixed(3)), end: Number(nextEnd.toFixed(3)), text: seg.text });
      }
    }
    return out;
  } catch {
    return segments;
  }
}

const KNOWN_NON_SPEECH_RE =
  /^(\[\s*(blank_audio|silence|no_speech|music|müzik|applause|alkış|laughter|gülüşme|inaudible|ses yok|sessiz)\s*\]|\(\s*(music|müzik|applause|alkış|laughter|gülüşme|silence|sessizlik|blank_audio|ses efekt[iı]?|efekt)\s*\)|♪+|🎵+|…+|\.+|-+)$/i;

const KNOWN_WHISPER_HALLUCINATION_PHRASE_RE =
  /^(izlediğiniz için teşekkür(ler| ederim| ederiz)|dinlediğiniz için teşekkür(ler| ederim| ederiz)|teşekkür(ler| ederim| ederiz)\s+izlediğiniz için|abone olmayı unutmayın|kanal(ıma|ımıza|a) abone ol(mayı unutmayın|un)?|beğenmeyi( ve abone olmayı)? unutmayın|bildirimleri açmayı unutmayın|altyazı\s*[:\-]?\s*(m\.?\s*k\.?|yapan.*|çeviri.*|hazırlayan.*)|altyazı\s*[:\-]\s*.+|m\.?\s*k\.?|çeviri\s*:.*|çeviren\s*:.*|senkron\s*:.*|müzik|alkış|gülüşme|sessizlik|ses efekti|efekt|thank you for watching|thanks for watching|please subscribe|like and subscribe|subtitles by.*|transcribed by.*|amara\.org.*)$/iu;

const KNOWN_HALLUCINATION_SUBSTRING_RE =
  /(izlediğiniz için teşekkür(ler| ederim| ederiz)?|dinlediğiniz için teşekkür(ler| ederim| ederiz)?|abone olmayı unutmayın|kanal(ıma|ımıza|a)\s+abone\s+ol|bildirimleri açmayı unutmayın|altyazı\s*[:\-]?\s*m\.?\s*k\.?|altyazı\s*[:\-]\s*\S+|amara\.org|subtitles\s+by|transcribed\s+by|thank\s+you\s+for\s+watching|thanks\s+for\s+watching|like\s+and\s+subscribe)/iu;

function normalizeForCompare(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/[.!?,;:"'“”‘’…\-–—()[\]♪🎵]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isRepetitionLoop(text: string): boolean {
  const norm = normalizeForCompare(text);
  if (!norm) return true;
  const tokens = norm.split(' ').filter(Boolean);
  if (tokens.length >= 4) {
    const counts = new Map<string, number>();
    let maxCount = 0;
    for (const t of tokens) {
      const next = (counts.get(t) || 0) + 1;
      counts.set(t, next);
      if (next > maxCount) maxCount = next;
    }
    if (maxCount >= 4 && maxCount / tokens.length >= 0.72) return true;
  }
  // Repeated 1-2 word phrase 3+ consecutive times (e.g. "bir iki bir iki bir iki")
  if (tokens.length >= 6) {
    for (const n of [1, 2]) {
      let streak = 1;
      for (let i = n; i + n <= tokens.length; i += n) {
        const prev = tokens.slice(i - n, i).join(' ');
        const cur = tokens.slice(i, i + n).join(' ');
        if (prev === cur) {
          streak += 1;
          if (streak >= 3 && streak * n >= tokens.length * 0.65) return true;
        } else {
          streak = 1;
        }
      }
    }
  }
  return false;
}

/**
 * Strips leading Whisper speaker-change markers (">> ", ">>> ", "&gt;&gt; ")
 * inspired by Cueaxis srt-cleanup.js while preserving real dialogue.
 */
export function stripSpeakerMarkers(text: string): string {
  return String(text || '')
    .replace(/^(?:\s*(?:&gt;|>){1,3}\s*)+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Cueaxis-style conservative missed-speech gap finder:
 * Scans the real 16kHz mono PCM waveform in 200ms windows and returns audible intervals
 * (>= minGapSec, peak >= minPeakDb) that received NO subtitle coverage on Pass 1.
 */
export function findAudibleUncoveredGaps(
  wavPath: string,
  segments: TranscribedSegment[],
  opts?: { minGapSec?: number; minPeakDb?: number; maxGaps?: number }
): Array<{ start: number; end: number }> {
  const minGapSec = opts?.minGapSec ?? 1.6;
  const minPeakDb = opts?.minPeakDb ?? -38;
  const maxGaps = opts?.maxGaps ?? 4;
  if (!wavPath || !fs.existsSync(wavPath)) return [];

  try {
    const buf = fs.readFileSync(wavPath);
    if (buf.length < 48) return [];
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
    const totalDur = totalSamples / 16000;
    if (totalDur < minGapSec) return [];

    const sorted = [...segments].sort((a, b) => a.start - b.start);
    const binSec = 0.2;
    const binSamples = Math.floor(16000 * binSec);
    const binCount = Math.floor(totalSamples / binSamples);

    const gaps: Array<{ start: number; end: number }> = [];
    let runStart = -1;
    let runHasLoud = false;

    const flush = (endTime: number) => {
      if (runStart >= 0 && runHasLoud && endTime - runStart >= minGapSec) {
        gaps.push({
          start: Number(runStart.toFixed(3)),
          end: Number(endTime.toFixed(3)),
        });
      }
      runStart = -1;
      runHasLoud = false;
    };

    for (let b = 0; b < binCount; b++) {
      const t0 = b * binSec;
      const t1 = t0 + binSec;
      const covered = sorted.some((s) => s.start < t1 && s.end > t0);
      if (covered) {
        flush(t0);
        continue;
      }

      let peak = 0;
      const base = b * binSamples;
      for (let i = 0; i < binSamples; i += 4) {
        const v = Math.abs(buf.readInt16LE(dataStart + (base + i) * 2)) / 32768;
        if (v > peak) peak = v;
      }
      const peakDb = peak > 1e-6 ? 20 * Math.log10(peak) : -96;
      if (peakDb >= minPeakDb) {
        if (runStart < 0) runStart = t0;
        runHasLoud = true;
      } else {
        flush(t0);
      }
    }
    flush(totalDur);

    return gaps
      .sort((a, b) => b.end - b.start - (a.end - a.start))
      .slice(0, maxGaps)
      .sort((a, b) => a.start - b.start);
  } catch {
    return [];
  }
}

export function isNonSpeechHallucination(text: string): boolean {
  const clean = stripSpeakerMarkers(text);
  if (!clean) return true;
  if (!/[\p{L}\p{N}]/u.test(clean)) return true;
  if (KNOWN_NON_SPEECH_RE.test(clean)) return true;
  if (/^\[[A-Z0-9_\s-]+\]$/.test(clean)) return true;
  const stripped = clean
    .toLocaleLowerCase('tr-TR')
    .replace(/^[.?!,;:"'“”‘’…\-–—\s]+/g, '')
    .replace(/[.?!,;:"'“”‘’…\-–—\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return true;
  // Drop standalone single-letter noise artifacts ("B.", "M", "Ş.", "Ö.", "A.") produced on ambient clips
  const alphaOnly = stripped.replace(/[^\p{L}\p{N}]/gu, '');
  if (alphaOnly.length <= 1 && !/^\d$/.test(alphaOnly)) return true;
  if (KNOWN_WHISPER_HALLUCINATION_PHRASE_RE.test(stripped)) return true;
  if (KNOWN_HALLUCINATION_SUBSTRING_RE.test(stripped)) return true;
  if (isRepetitionLoop(clean)) return true;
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
    const totalDur = Math.max(0.25 * chunks.length, seg.end - seg.start);
    let cursor = seg.start;
    for (let i = 0; i < chunks.length; i++) {
      const weight = Math.max(1, chunks[i].length) / totalLen;
      const chunkDur = i === chunks.length - 1 ? Math.max(0.2, seg.end - cursor) : Math.max(0.2, totalDur * weight);
      const nextEnd = i === chunks.length - 1 ? Math.max(cursor + 0.2, seg.end) : Math.min(seg.end, cursor + chunkDur);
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

/**
 * Cleans hallucinations, splits long lines, deduplicates immediate repeats, sorts chronologically,
 * and enforces a strict non-overlapping gap (30ms) so two captions NEVER stack on top of each other.
 */
export function sanitizeAndDeoverlapSegments(segments: TranscribedSegment[], maxChars = 42): TranscribedSegment[] {
  const GAP = 0.03;
  const MIN_DUR = 0.14;

  const cleaned: TranscribedSegment[] = [];
  for (const s of segments) {
    if (!s || typeof s.text !== 'string') continue;
    const text = stripSpeakerMarkers(s.text);
    if (!text || isNonSpeechHallucination(text)) continue;
    const start = Math.max(0, Number(s.start) || 0);
    const rawEnd = Math.max(start + MIN_DUR, Number(s.end) || start + 0.4);
    // Cueaxis natural display cap: prevent a 1-2 word line from hanging awkwardly over 6 seconds of silence
    const naturalCap = Math.min(6.0, Math.max(1.8, text.length * 0.14 + 1.0));
    const end = Math.min(rawEnd, start + naturalCap);
    cleaned.push({ start, end, text });
  }

  const split = splitLongSegments(cleaned, maxChars).sort((a, b) => a.start - b.start || a.end - b.end);

  const out: TranscribedSegment[] = [];
  for (const seg of split) {
    let start = Math.max(0, Number(seg.start.toFixed(3)));
    let end = Math.max(start + MIN_DUR, Number(seg.end.toFixed(3)));
    const text = seg.text.trim();
    if (!text || isNonSpeechHallucination(text)) continue;

    if (out.length > 0) {
      const prev = out[out.length - 1];
      const prevNorm = normalizeForCompare(prev.text);
      const curNorm = normalizeForCompare(text);
      // Drop immediate duplicate/echo captions within 1.0s OR identical phrases (>= 10 chars) echoed within last 4 cues / 6.0s
      if (prevNorm && prevNorm === curNorm && start - prev.end < 1.0) {
        continue;
      }
      if (curNorm && curNorm.length >= 10) {
        const recentStart = Math.max(0, out.length - 4);
        let isEcho = false;
        for (let ri = out.length - 1; ri >= recentStart; ri--) {
          if (start - out[ri].end > 6.0) break;
          if (normalizeForCompare(out[ri].text) === curNorm) {
            isEcho = true;
            break;
          }
        }
        if (isEcho) continue;
      }

      if (start < prev.end + GAP) {
        // Prefer clamping prev.end right before this caption starts if prev keeps a healthy duration
        if (start - prev.start >= 0.24) {
          prev.end = Number(Math.max(prev.start + MIN_DUR, start - GAP).toFixed(3));
        }
        // If still overlapping (e.g. near-identical start times), shift current start cleanly after prev.end
        if (start < prev.end + GAP) {
          start = Number((prev.end + GAP).toFixed(3));
          if (end - start < MIN_DUR) {
            // If completely swallowed by an earlier segment, skip degenerate sliver unless text is distinct & short gap
            if (end + 0.12 <= start) continue;
            end = Number((start + 0.28).toFixed(3));
          }
        }
      }
    }

    out.push({ start, end, text });
  }

  // Final mathematical invariant pass: guarantee out[i].end <= out[i + 1].start - GAP
  for (let i = 0; i < out.length - 1; i++) {
    const maxEnd = Number((out[i + 1].start - GAP).toFixed(3));
    if (out[i].end > maxEnd) {
      out[i].end = Math.max(Number((out[i].start + 0.12).toFixed(3)), maxEnd);
    }
  }

  return out;
}

/**
 * Parses Groq / OpenAI Whisper `verbose_json` responses with strict confidence filtering
 * (`no_speech_prob`, `avg_logprob`, `compression_ratio`) and optional word-level grouping
 * for razor-sharp Turkish phrase alignment without music/silence hallucinations.
 */
export function parseOpenAICompatibleTranscription(data: any, maxChars = 42): TranscribedSegment[] {
  const rawSegs: any[] = Array.isArray(data?.segments) ? data.segments : [];
  const rawWords: any[] = Array.isArray(data?.words) ? data.words : [];

  if (rawSegs.length === 0) {
    if (typeof data?.text === 'string' && data.text.trim() && !isNonSpeechHallucination(data.text)) {
      return sanitizeAndDeoverlapSegments(
        [{ start: 0, end: Math.max(2, Number(data.duration || 4)), text: data.text.trim() }],
        maxChars
      );
    }
    return [];
  }

  const keptSegs: TranscribedSegment[] = [];
  for (const s of rawSegs) {
    if (!s || typeof s.text !== 'string') continue;
    const text = s.text.replace(/\s+/g, ' ').trim();
    if (!text) continue;

    // Balanced Whisper confidence metrics: drop genuine noise/silence hallucinations without discarding real dialogue in noisy/action scenes
    if (typeof s.no_speech_prob === 'number' && s.no_speech_prob > 0.78) continue;
    if (typeof s.avg_logprob === 'number' && s.avg_logprob < -1.35) continue;
    if (typeof s.compression_ratio === 'number' && s.compression_ratio > 2.45) continue;
    const alphaLen = text.replace(/[^\p{L}\p{N}]/gu, '').length;
    if (alphaLen <= 3) {
      if (typeof s.no_speech_prob === 'number' && s.no_speech_prob > 0.72) continue;
      if (typeof s.avg_logprob === 'number' && s.avg_logprob < -1.25) continue;
    }
    if (isNonSpeechHallucination(text)) continue;

    const start = Math.max(0, Number(s.start) || 0);
    const end = Math.max(start + 0.2, Number(s.end) || start + 0.4);
    keptSegs.push({ start, end, text });
  }

  if (keptSegs.length === 0) {
    return [];
  }

  // If word-level timestamps are available, group ONLY words inside kept speech segments
  if (rawWords.length > 0) {
    const validWords: Array<{ start: number; end: number; word: string }> = [];
    for (const w of rawWords) {
      if (!w || typeof w.word !== 'string') continue;
      const token = w.word.replace(/\s+/g, ' ').trim();
      if (!token) continue;
      const ws = Math.max(0, Number(w.start) || 0);
      const we = Math.max(ws + 0.06, Number(w.end) || ws + 0.12);
      const mid = (ws + we) / 2;
      const insideKept = keptSegs.some((seg) => mid >= seg.start - 0.15 && mid <= seg.end + 0.15);
      if (insideKept) {
        validWords.push({ start: ws, end: we, word: token });
      }
    }

    if (validWords.length > 0) {
      const grouped: TranscribedSegment[] = [];
      let curWords: Array<{ start: number; end: number; word: string }> = [];
      let curText = '';

      const flush = () => {
        if (curWords.length === 0) return;
        const text = stripSpeakerMarkers(curText);
        if (text && !isNonSpeechHallucination(text)) {
          grouped.push({
            start: curWords[0].start,
            // Cueaxis +180ms natural hold so captions don't blink off abruptly (clamped later by de-overlap)
            end: Math.max(curWords[0].start + 0.3, curWords[curWords.length - 1].end + 0.18),
            text,
          });
        }
        curWords = [];
        curText = '';
      };

      for (const w of validWords) {
        const prev = curWords[curWords.length - 1];
        const candidate = curText ? `${curText} ${w.word}` : w.word;
        const pauseBreak = prev ? w.start - prev.end >= 0.5 : false;
        const durationBreak = curWords.length > 0 ? w.end - curWords[0].start > 5.5 : false;
        const lengthBreak = curWords.length > 0 && (candidate.length > maxChars || curWords.length >= 7);

        if (pauseBreak) {
          flush();
        } else if (durationBreak || lengthBreak) {
          // Cueaxis comma-boundary split: cut after the last comma in the second half instead of mid-phrase
          let commaCut = -1;
          for (let k = curWords.length - 1; k >= Math.floor(curWords.length / 2); k--) {
            if (/[,;:]$/.test(curWords[k].word)) {
              commaCut = k;
              break;
            }
          }
          if (commaCut >= 0 && commaCut < curWords.length - 1) {
            const head = curWords.slice(0, commaCut + 1);
            const tail = curWords.slice(commaCut + 1);
            const headText = stripSpeakerMarkers(head.map((x) => x.word).join(' '));
            if (headText && !isNonSpeechHallucination(headText)) {
              grouped.push({
                start: head[0].start,
                end: Math.max(head[0].start + 0.3, head[head.length - 1].end + 0.15),
                text: headText,
              });
            }
            curWords = tail;
            curText = tail.map((x) => x.word).join(' ');
          } else {
            flush();
          }
        }

        curWords.push(w);
        curText = curText ? `${curText} ${w.word}` : w.word;

        // Clean sentence punctuation break once cue is at least 0.8s (Cueaxis measured rule)
        if (
          curWords.length >= 2 &&
          /[.?!…]$/.test(w.word) &&
          w.end - curWords[0].start >= 0.8
        ) {
          flush();
        }
      }
      flush();

      const sanitized = sanitizeAndDeoverlapSegments(grouped, maxChars);
      if (sanitized.length > 0) {
        return sanitized;
      }
    }
  }

  return sanitizeAndDeoverlapSegments(keptSegs, maxChars);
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
  return sanitizeAndDeoverlapSegments(out, 42);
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
  return sanitizeAndDeoverlapSegments(out, 42);
}

let cachedWhisperVadSupport: { bin: string; supported: boolean } | null = null;

function whisperSupportsVad(whisperBin: string): boolean {
  if (cachedWhisperVadSupport && cachedWhisperVadSupport.bin === whisperBin) {
    return cachedWhisperVadSupport.supported;
  }
  let supported = false;
  try {
    const out = execFileSync(whisperBin, ['--help'], {
      windowsHide: true,
      timeout: 4000,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    supported = /--vad-model/i.test(String(out || ''));
  } catch (err: any) {
    const combined = `${err?.stdout || ''}\n${err?.stderr || ''}`;
    supported = /--vad-model/i.test(combined);
  }
  cachedWhisperVadSupport = { bin: whisperBin, supported };
  return supported;
}

async function ensureSileroVadModel(): Promise<string | null> {
  try {
    let vadPath = findModelFile(SILERO_VAD_MODEL.file, SILERO_VAD_MODEL.minBytes);
    if (!vadPath) {
      vadPath = path.join(getModelsDir(), SILERO_VAD_MODEL.file);
      await downloadFileWithRedirects(SILERO_VAD_MODEL.url, vadPath, SILERO_VAD_MODEL.minBytes, () => {
        // Tiny 885 KB model downloads almost instantaneously
      });
    }
    return await toWindowsAsciiSafePath(vadPath);
  } catch {
    // Graceful fallback: offline Whisper still runs normally even without internet for the first VAD fetch
    return null;
  }
}

async function transcribeWithDeepgram(opts: {
  apiKey: string;
  mp3Path: string;
  language: string;
}): Promise<TranscribedSegment[]> {
  const fileBytes = fs.readFileSync(opts.mp3Path);
  const params = new URLSearchParams({
    model: 'nova-3',
    smart_format: 'true',
    punctuate: 'true',
    utterances: 'true',
    utt_split: '0.8',
  });
  if (opts.language && opts.language !== 'auto') {
    params.set('language', opts.language);
  } else {
    params.set('detect_language', 'true');
  }
  const url = `https://api.deepgram.com/v1/listen?${params.toString()}`;

  let res: Response | null = null;
  let lastStatus = 0;
  let lastBody = '';
  const maxAttempts = 4;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Token ${opts.apiKey.trim()}`,
        'Content-Type': 'audio/mpeg',
      },
      body: fileBytes,
      signal: activeSpeechAbort?.signal,
    });
    if (res.ok) break;

    lastStatus = res.status;
    lastBody = await res.text().catch(() => '');
    const retryable = res.status === 429 || (res.status >= 500 && res.status <= 504);
    if (!retryable || attempt === maxAttempts - 1) {
      throw new Error(`Deepgram Nova-3 altyazı hatası (${lastStatus}): ${lastBody.slice(0, 220)}`);
    }
    const retryAfterHeader = Number(res.headers.get('retry-after') || '0');
    const baseDelayMs = retryAfterHeader > 0 ? retryAfterHeader * 1000 : 1200 * Math.pow(2, attempt);
    const delayMs = Math.min(20000, baseDelayMs + Math.round(Math.random() * 350));
    await sleepWithAbort(delayMs, activeSpeechAbort?.signal);
  }

  const data: any = await res!.json();
  const rawSegments: TranscribedSegment[] = [];

  const pushWordTimed = (
    words: Array<{ word?: string; punctuated_word?: string; start?: number; end?: number }>,
    fallbackStart: number,
    fallbackEnd: number
  ) => {
    let curWords: string[] = [];
    let curStart = fallbackStart;
    let curEnd = fallbackStart;
    let curLen = 0;

    const flush = () => {
      const txt = stripSpeakerMarkers(curWords.join(' '));
      if (txt) {
        rawSegments.push({
          start: Math.max(0, curStart),
          end: Math.max(curStart + 0.25, curEnd || fallbackEnd),
          text: txt,
        });
      }
      curWords = [];
      curLen = 0;
    };

    for (const w of words) {
      const token = String(w?.punctuated_word || w?.word || '').trim();
      if (!token) continue;
      const ws = Math.max(0, Number(w?.start ?? curEnd));
      const we = Math.max(ws + 0.05, Number(w?.end ?? ws + 0.15));
      if (curWords.length === 0) {
        curStart = ws;
      } else if (curLen + 1 + token.length > 42 || ws - curEnd > 0.75) {
        flush();
        curStart = ws;
      }
      curWords.push(token);
      curLen += (curLen > 0 ? 1 : 0) + token.length;
      curEnd = we;
      if (/[.!?…]$/.test(token) && curWords.length >= 2) {
        flush();
      }
    }
    if (curWords.length > 0) flush();
  };

  if (Array.isArray(data?.results?.utterances) && data.results.utterances.length > 0) {
    for (const utt of data.results.utterances) {
      const txt = stripSpeakerMarkers(String(utt?.transcript || ''));
      if (!txt) continue;
      const start = Math.max(0, Number(utt?.start || 0));
      const end = Math.max(start + 0.25, Number(utt?.end || start + 1.0));
      if (Array.isArray(utt?.words) && utt.words.length > 0) {
        pushWordTimed(utt.words, start, end);
      } else {
        rawSegments.push(...splitLongSegments([{ start, end, text: txt }], 42));
      }
    }
  } else {
    const alt = data?.results?.channels?.[0]?.alternatives?.[0];
    const transcript = stripSpeakerMarkers(String(alt?.transcript || ''));
    const words = Array.isArray(alt?.words) ? alt.words : [];
    if (words.length > 0) {
      const start = Math.max(0, Number(words[0]?.start || 0));
      const end = Math.max(start + 0.3, Number(words[words.length - 1]?.end || start + 1.0));
      pushWordTimed(words, start, end);
    } else if (transcript) {
      rawSegments.push(...splitLongSegments([{ start: 0, end: 3.0, text: transcript }], 42));
    }
  }

  return sanitizeAndDeoverlapSegments(rawSegments, 42);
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
  vadModelPath?: string | null;
  vadThreshold?: number;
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
    // NOTE: Do NOT pass --vad/--vad-model to whisper-cli.exe!
    // Upstream whisper.cpp (Issue #3174) emits SRT/JSON timestamps relative to the VAD-compressed
    // audio starting from 00:00:00 instead of the original clip timeline, causing severe sync drift.
    // CutForge handles silence safely via non-destructive measureWavLevels + filterSilentWavSegments + Cueaxis gap recovery.
    if (opts.noSpeechThold < 0.85) {
      // Prevent Whisper hallucination loops ("Altyazı M.K." / "İzlediğiniz için teşekkürler") across silent gaps
      args.push('-mc', '0', '-sns');
    }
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
    registerSpeechChild(proc);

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
      if (speechCancelRequested) {
        reject(new Error('Altyazı oluşturma iptal edildi.'));
        return;
      }
      const srtPath = path.join(opts.tmpDir, `${opts.outBaseName}.srt`);
      if (code === 0) {
        resolve({ stdout: stdoutBuf, stderr: stderrBuf, srtPath });
      } else {
        reject(new Error(`Whisper altyazı hatası (kod ${code}): ${stderrBuf.slice(-260)}`));
      }
    });
  });
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Altyazı oluşturma iptal edildi.'));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(new Error('Altyazı oluşturma iptal edildi.'));
    };
    const cleanup = () => signal?.removeEventListener('abort', onAbort);
    signal?.addEventListener('abort', onAbort, { once: true });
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

  const sendReq = async (includeWordGranularity: boolean) => {
    const form = new FormData();
    form.append('file', new Blob([fileBytes], { type: 'audio/mpeg' }), 'audio.mp3');
    form.append('model', opts.model);
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    if (includeWordGranularity) {
      form.append('timestamp_granularities[]', 'segment');
      form.append('timestamp_granularities[]', 'word');
    }
    if (opts.language && opts.language !== 'auto') {
      form.append('language', opts.language);
    }

    return fetch(opts.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${opts.apiKey.trim()}`,
      },
      body: form,
      signal: activeSpeechAbort?.signal,
    });
  };

  let res: Response | null = null;
  let lastStatus = 0;
  let lastBody = '';
  const maxAttempts = 4;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    res = await sendReq(true);
    if (!res.ok && (res.status === 400 || res.status === 422)) {
      // Some OpenAI-compatible endpoints don't support timestamp_granularities[]; retry cleanly without it
      res = await sendReq(false);
    }

    if (res.ok) break;

    lastStatus = res.status;
    lastBody = await res.text().catch(() => '');

    const retryable = res.status === 429 || (res.status >= 500 && res.status <= 504);
    if (!retryable || attempt === maxAttempts - 1) {
      throw new Error(`${opts.providerLabel} altyazı hatası (${lastStatus}): ${lastBody.slice(0, 220)}`);
    }

    const retryAfterHeader = Number(res.headers.get('retry-after') || '0');
    const baseDelayMs = retryAfterHeader > 0 ? retryAfterHeader * 1000 : 1500 * Math.pow(2, attempt);
    const waitMs = Math.min(12000, Math.max(800, baseDelayMs));
    await sleepWithAbort(waitMs, activeSpeechAbort?.signal);
  }

  if (!res || !res.ok) {
    throw new Error(`${opts.providerLabel} altyazı hatası (${lastStatus}): ${lastBody.slice(0, 220)}`);
  }

  const data = (await res.json()) as any;
  return parseOpenAICompatibleTranscription(data, 42);
}

async function transcribeWithGemini(
  mp3Path: string,
  language: string,
  apiKey: string,
  modelName: string
): Promise<TranscribedSegment[]> {
  const audioB64 = fs.readFileSync(mp3Path).toString('base64');
  const langLabel = language === 'tr' ? 'Türkçe' : language === 'auto' ? 'konuşulan dilde' : language;
  const prompt = `Bu ses kaydındaki yalnızca GERÇEK insan konuşmalarını eksiksiz ve doğru ${langLabel} imla/noktalama ile (ğ, ü, ş, ı, İ, ö, ç karakterlerini koruyarak) zaman damgalı altyazıya dönüştür.
Müzik veya sessizlik olan kısımlar için uydurma yazı ekleme, konuşma yoksa boş dizi [] döndür.
Her satır en fazla 4-6 kelime olsun ve zaman aralıkları birbiriyle çakışmasın. SADECE geçerli bir JSON dizisi döndür, başka hiçbir açıklama veya markdown yazma:
[{"start": 0.0, "end": 2.4, "text": "Merhaba arkadaşlar"}, ...]`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName || 'gemini-2.5-flash'
  )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: activeSpeechAbort?.signal,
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
  const raw = parsed
    .filter((x: any) => x && typeof x.text === 'string' && x.text.trim())
    .map((x: any) => ({
      start: Math.max(0, Number(x.start || 0)),
      end: Math.max(Number(x.start || 0) + 0.35, Number(x.end || 0)),
      text: String(x.text).trim(),
    }));
  return sanitizeAndDeoverlapSegments(raw, 42);
}

function buildAtempoChain(speed: number): string[] {
  const s = Math.max(0.25, Math.min(4, Number(speed) || 1));
  if (Math.abs(s - 1) < 0.01) return [];
  const filters: string[] = [];
  let rem = s;
  while (rem > 2.0) {
    filters.push('atempo=2.0');
    rem /= 2.0;
  }
  while (rem < 0.5) {
    filters.push('atempo=0.5');
    rem /= 0.5;
  }
  if (Math.abs(rem - 1) > 0.005) {
    filters.push(`atempo=${rem.toFixed(4)}`);
  }
  return filters;
}

function encodeWavToMp3(wavPath: string, mp3Path: string, durationSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const ffmpeg = resolveFfmpegBin();
    // 24k mono MP3 fits > 130 minutes under Groq's 25MB limit; 32k mono MP3 is crisp for shorter timelines
    const mp3Rate = durationSec > 1500 ? '24k' : '32k';
    const proc = spawn(
      ffmpeg,
      ['-y', '-i', wavPath, '-ar', '16000', '-ac', '1', '-b:a', mp3Rate, mp3Path],
      { windowsHide: true }
    );
    registerSpeechChild(proc);
    let errTail = '';
    proc.stderr.on('data', (d: Buffer) => {
      errTail = (errTail + d.toString()).slice(-400);
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (speechCancelRequested) {
        reject(new Error('Altyazı oluşturma iptal edildi.'));
        return;
      }
      if (code === 0 && fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 128) {
        resolve();
      } else {
        reject(new Error(`Ses MP3 dönüşümü başarısız (kod ${code}): ${errTail.slice(-180)}`));
      }
    });
  });
}

/**
 * Mixes multiple timeline clips into ONE single 16kHz mono vocal-cleaned WAV stream aligned to `baseOffset`.
 * Eliminates duplicate/overlapping STT calls and makes full-timeline Groq transcription finish in ~2-3 seconds!
 */
async function extractMixedTimelineAudio(
  clips: Array<TimelineSttClip & { audioStreamCount: number }>,
  baseOffset: number,
  outWavPath: string,
  opts?: { boost?: boolean; plainFallback?: boolean }
): Promise<void> {
  const ffmpeg = resolveFfmpegBin();
  const filterFileFlag = await detectFilterComplexFileFlag(ffmpeg);
  const filterScriptPath = path.join(
    os.tmpdir(),
    `cutforge_speech_fc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.txt`
  );

  const cleanupScript = () => {
    try {
      if (fs.existsSync(filterScriptPath)) fs.unlinkSync(filterScriptPath);
    } catch {
      // ignore
    }
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const args: string[] = ['-y'];
      const filterParts: string[] = [];
      const mixLabels: string[] = [];
      const MAX_CLI_INPUT_CHARS = 18000;
      let estimatedCliChars = 1200 + ffmpeg.length + outWavPath.length;
      let inputIdx = 0;

      clips.forEach((c, idx) => {
        const speed = Math.max(0.25, Math.min(4, Number(c.speed) || 1));
        const clipDur = Math.max(0.25, Number(c.clipDuration) || 0.25);
        const sourceDur = Math.max(0.25, clipDur * speed);
        const sourceStart = Math.max(0, Number(c.sourceStart) || 0);
        const delayMs = Math.max(0, Math.round((Math.max(0, c.clipStartTime) - baseOffset) * 1000));

        const argCost = c.filePath.length + 34;
        const chain: string[] = [];
        let inputTag: string;

        if (estimatedCliChars + argCost <= MAX_CLI_INPUT_CHARS) {
          const curIn = inputIdx++;
          args.push('-ss', sourceStart.toFixed(3), '-t', sourceDur.toFixed(3), '-i', c.filePath);
          estimatedCliChars += argCost;
          inputTag = `[${curIn}:a:0]`;
          if (!opts?.plainFallback && c.audioStreamCount > 1) {
            const capped = Math.min(4, c.audioStreamCount);
            const multiTags = Array.from({ length: capped }, (_, si) => `[${curIn}:a:${si}]`).join('');
            filterParts.push(`${multiTags}amix=inputs=${capped}:duration=longest:normalize=0[m${idx}]`);
            inputTag = `[m${idx}]`;
          }
        } else {
          filterParts.push(`amovie=filename='${escapeFfmpegPath(c.filePath)}'[amv${idx}]`);
          inputTag = `[amv${idx}]`;
          chain.push(
            `atrim=start=${sourceStart.toFixed(3)}:end=${(sourceStart + sourceDur).toFixed(3)}`,
            'asetpts=PTS-STARTPTS'
          );
        }

        chain.push('aformat=sample_rates=16000:channel_layouts=mono');
        chain.push(...buildAtempoChain(speed));
        if (c.reversed) chain.push('areverse');
        chain.push(`atrim=0:${clipDur.toFixed(3)}`, 'asetpts=PTS-STARTPTS');
        if (typeof c.volume === 'number' && Math.abs(c.volume - 1) > 0.02) {
          chain.push(`volume=${Math.max(0.05, Math.min(3, c.volume)).toFixed(2)}`);
        }
        if (delayMs > 0) {
          chain.push(`adelay=${delayMs}`);
        }

        filterParts.push(`${inputTag}${chain.join(',')}[a${idx}]`);
        mixLabels.push(`[a${idx}]`);
      });

      // Pass 1 keeps natural dynamics (no dynaudnorm pumping silent clips into hiss that causes hallucinations!)
      const speechFilter = opts?.plainFallback
        ? 'aformat=sample_rates=16000:channel_layouts=mono'
        : opts?.boost
        ? 'highpass=f=85,lowpass=f=7600,dynaudnorm=f=120:g=9:p=0.90:m=15,alimiter=limit=0.95:attack=5:release=50'
        : 'highpass=f=85,lowpass=f=7600';

      if (mixLabels.length === 1) {
        filterParts.push(`${mixLabels[0]}${speechFilter}[aout]`);
      } else {
        filterParts.push(
          `${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=longest:dropout_transition=0:normalize=0,${speechFilter}[aout]`
        );
      }

      fs.writeFileSync(filterScriptPath, filterParts.join(';\n'), 'utf-8');

      args.push(
        filterFileFlag,
        filterScriptPath,
        '-map',
        '[aout]',
        '-vn',
        '-ar',
        '16000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        outWavPath
      );

      let proc: ChildProcess;
      try {
        proc = spawn(ffmpeg, args, { windowsHide: true });
      } catch (err) {
        reject(err);
        return;
      }
      registerSpeechChild(proc);
      let errTail = '';
      proc.stderr?.on('data', (d: Buffer) => {
        errTail = (errTail + d.toString()).slice(-700);
      });
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (speechCancelRequested) {
          reject(new Error('Altyazı oluşturma iptal edildi.'));
          return;
        }
        if (code === 0 && fs.existsSync(outWavPath) && fs.statSync(outWavPath).size > 256) {
          resolve();
        } else if (!opts?.plainFallback) {
          extractMixedTimelineAudio(clips, baseOffset, outWavPath, { ...opts, plainFallback: true })
            .then(resolve)
            .catch(() => reject(new Error(`Zaman çizelgesi sesi birleştirilemedi (kod ${code}): ${errTail.slice(-240)}`)));
        } else {
          reject(new Error(`Zaman çizelgesi sesi birleştirilemedi (kod ${code}): ${errTail.slice(-240)}`));
        }
      });
    });
  } finally {
    cleanupScript();
  }
}

async function ensureLocalWhisperModel(
  modelKey: 'base' | 'small' | 'turbo',
  onProgress: (ev: TranscribeProgress) => void
): Promise<string> {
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
    const modelDisplayName = modelKey === 'turbo' ? 'Large-v3-Turbo' : modelKey === 'small' ? 'Small' : 'Base';
    onProgress({
      stage: 'downloading',
      percent: 5,
      message: `Türkçe Whisper ${modelDisplayName} modeli indiriliyor (${modelMeta.sizeMb} MB)...`,
    });
    await downloadFileWithRedirects(modelMeta.url, modelPath, modelMeta.minBytes, (pct, gotMb, totMb) => {
      const mbTxt = totMb > 0 ? `${gotMb.toFixed(0)}/${totMb.toFixed(0)} MB` : `${gotMb.toFixed(0)} MB`;
      onProgress({
        stage: 'downloading',
        percent: Math.max(5, Math.min(48, Math.round(5 + pct * 0.43))),
        message: `Whisper ${modelDisplayName} indiriliyor (%${pct} • ${mbTxt}) — yalnızca 1 kez indirilir`,
      });
    });
  }
  return toWindowsAsciiSafePath(modelPath);
}

/**
 * Builds clean chunk windows for a clip so long videos (> 32s) are transcribed in independent
 * Clipchamp-style chunks — preventing Whisper/Groq from losing track after gunfire/music/silence gaps.
 */
export function buildClipChunks(
  sourceStart: number,
  sourceDur: number,
  maxChunkSec = 28,
  overlapSec = 0.8
): Array<{ start: number; duration: number }> {
  const safeDur = Math.max(0.25, sourceDur);
  if (safeDur <= maxChunkSec + 4) {
    return [{ start: sourceStart, duration: safeDur }];
  }
  const chunks: Array<{ start: number; duration: number }> = [];
  const step = Math.max(4, maxChunkSec - overlapSec);
  let cursor = 0;
  while (cursor < safeDur - 0.15) {
    const remaining = safeDur - cursor;
    const dur = remaining <= maxChunkSec + 2 ? remaining : maxChunkSec;
    chunks.push({ start: sourceStart + cursor, duration: dur });
    if (cursor + dur >= safeDur - 0.05) break;
    cursor += step;
  }
  return chunks;
}

/**
 * Microsoft Clipchamp-style independent per-clip & chunked timeline transcription:
 * - Each unmuted clip is analyzed in its own isolated window (so gunfire/SFX/silence in Clip 5
 *   can NEVER suppress or erase dialogue in Clips 6..N!).
 * - Long clips (> 32s) are automatically split into 28s overlapping chunks.
 * - Any audible clip that returns 0 segments on Pass 1 gets an automatic vocal-boost retry.
 * - Final captions are deduplicated, filtered for silence/hallucinations, and de-overlapped cleanly.
 */
export async function transcribeTimelineClips(
  req: TranscribeTimelineRequest,
  onProgress: (ev: TranscribeProgress) => void
): Promise<TranscribeResult> {
  beginSpeechJob();
  const lang = req.language || 'tr';
  const engineLabel =
    req.provider === 'deepgram'
      ? 'Deepgram Nova-3'
      : req.provider === 'groq'
      ? 'Groq Whisper Large-v3-Turbo'
      : req.provider === 'openai'
      ? 'OpenAI Whisper'
      : req.provider === 'gemini'
      ? 'Gemini AI'
      : `Whisper (${req.model || 'base'})`;

  if (!Array.isArray(req.clips) || req.clips.length === 0) {
    throw new Error('Altyazı çıkarılacak sesli klip bulunamadı.');
  }

  if (req.provider === 'deepgram' && !req.deepgramApiKey?.trim()) {
    throw new Error('Deepgram Nova-3 için ücretsiz Deepgram API anahtarı gerekir (console.deepgram.com).');
  }
  if (req.provider === 'groq' && !req.groqApiKey?.trim()) {
    throw new Error('Groq Whisper için ücretsiz Groq API anahtarı gerekir (console.groq.com).');
  }
  if (req.provider === 'openai' && !req.openaiApiKey?.trim()) {
    throw new Error('OpenAI Whisper için OpenAI API anahtarı gerekir.');
  }
  if (req.provider === 'gemini' && !req.geminiApiKey?.trim()) {
    throw new Error('Gemini AI için Gemini API anahtarı gerekir.');
  }

  onProgress({
    stage: 'extracting',
    percent: 4,
    message: `${req.clips.length} klip bağımsız analiz için hazırlanıyor...`,
  });

  const validClips: Array<TimelineSttClip & { audioStreamCount: number }> = [];
  for (const c of [...req.clips].sort((a, b) => a.clipStartTime - b.clipStartTime)) {
    if (!c.filePath || !fs.existsSync(c.filePath) || c.clipDuration < 0.2) continue;
    const count = await countAudioStreams(c.filePath);
    if (count > 0) {
      validClips.push({ ...c, audioStreamCount: count });
    }
  }

  if (validClips.length === 0) {
    return {
      segments: [],
      engine: engineLabel,
      audioPeakDb: -96,
      diagnostic:
        'Seçilen kliplerde hiç ses kanalı bulunamadı. Konuşma ayrı bir ses katmanındaysa yukarıdan "Sadece Sesler" seçeneğini seçin.',
    };
  }

  // Pre-build independent chunk jobs across every clip
  interface ChunkJob {
    clip: TimelineSttClip & { audioStreamCount: number };
    clipIdx: number;
    chunkSrcStart: number;
    chunkSrcDur: number;
    chunkLocalOffset: number;
    speed: number;
  }

  const jobs: ChunkJob[] = [];
  validClips.forEach((c, clipIdx) => {
    const speed = Math.max(0.25, Math.min(4, Number(c.speed) || 1));
    const sourceDur = Math.max(0.25, c.clipDuration * speed);
    const sourceStart = Math.max(0, Number(c.sourceStart) || 0);
    const chunks = buildClipChunks(sourceStart, sourceDur, 28, 0.8);
    for (const ch of chunks) {
      jobs.push({
        clip: c,
        clipIdx,
        chunkSrcStart: ch.start,
        chunkSrcDur: ch.duration,
        chunkLocalOffset: (ch.start - sourceStart) / speed,
        speed,
      });
    }
  });

  const tmpDir = createAsciiSafeTempDir();
  const cleanup = () => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };

  try {
    const isCloud =
      req.provider === 'deepgram' || req.provider === 'groq' || req.provider === 'openai' || req.provider === 'gemini';
    let whisperBin: string | null = null;
    let safeModelPath: string | null = null;
    let safeVadPath: string | null = null;
    const modelKey: 'base' | 'small' | 'turbo' =
      req.model === 'turbo' ? 'turbo' : req.model === 'small' ? 'small' : 'base';

    if (!isCloud) {
      whisperBin = resolveWhisperBinary();
      if (!whisperBin) {
        throw new Error(
          'Yerleşik Whisper motoru bulunamadı. Deepgram Nova-3, Groq Whisper (2-3 sn), OpenAI Whisper veya Gemini bulut modunu seçebilir ya da .SRT dosyası içe aktarabilirsiniz.'
        );
      }
      safeModelPath = await ensureLocalWhisperModel(modelKey, onProgress);
      // Skip Silero VAD download while whisper.cpp --vad timestamp bug (#3174) is bypassed
      safeVadPath = null;
    }

    const allSegments: TranscribedSegment[] = [];
    let maxPeakDb = -96;
    let clipsWithSpeech = 0;
    const clipsWithSpeechSet = new Set<number>();
    let lastError: string | null = null;

    const transcribeWavOnce = async (
      wavFilePath: string,
      wavFileName: string,
      outBaseName: string,
      durationSec: number,
      boostPass: boolean
    ): Promise<TranscribedSegment[]> => {
      if (isCloud) {
        const mp3Path = path.join(tmpDir, `${outBaseName}.mp3`);
        await encodeWavToMp3(wavFilePath, mp3Path, durationSec);
        if (req.provider === 'deepgram') {
          return transcribeWithDeepgram({
            apiKey: req.deepgramApiKey!,
            mp3Path,
            language: lang,
          });
        }
        if (req.provider === 'groq') {
          return transcribeWithOpenAICompatible({
            endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
            apiKey: req.groqApiKey!,
            model: 'whisper-large-v3-turbo',
            mp3Path,
            language: lang,
            providerLabel: 'Groq Whisper',
          });
        }
        if (req.provider === 'openai') {
          return transcribeWithOpenAICompatible({
            endpoint: 'https://api.openai.com/openai/v1/audio/transcriptions',
            apiKey: req.openaiApiKey!,
            model: 'whisper-1',
            mp3Path,
            language: lang,
            providerLabel: 'OpenAI Whisper',
          });
        }
        return transcribeWithGemini(mp3Path, lang, req.geminiApiKey!, req.geminiModel || 'gemini-2.5-flash');
      }

      const cliRes = await runWhisperCli({
        whisperBin: whisperBin!,
        modelPath: safeModelPath!,
        tmpDir,
        wavFileName,
        outBaseName,
        language: lang,
        noSpeechThold: boostPass ? 0.90 : 0.72,
        logprobThold: boostPass ? -2.0 : undefined,
        entropyThold: boostPass ? 3.0 : undefined,
        vadModelPath: boostPass ? null : safeVadPath,
        vadThreshold: 0.45,
        onPercent: () => {
          // overall progress is tracked per clip/chunk so bar moves smoothly forward
        },
      });
      const srtRaw = fs.existsSync(cliRes.srtPath) ? fs.readFileSync(cliRes.srtPath, 'utf-8') : '';
      let parsed = parseSrtContent(srtRaw);
      if (parsed.length === 0) {
        parsed = parseWhisperStdout(cliRes.stdout);
      }
      return parsed;
    };

    for (let j = 0; j < jobs.length; j++) {
      checkSpeechCanceled();
      if (isCloud && j > 0) {
        // Polite pacing between sequential cloud chunk calls to avoid triggering Groq/OpenAI 429 rate limits
        await sleepWithAbort(350, activeSpeechAbort?.signal);
      }
      const job = jobs[j];
      const clipLabel = job.clip.name || `Klip ${job.clipIdx + 1}`;
      const basePct = isCloud ? 8 : 50;
      const spanPct = isCloud ? 88 : 46;
      const pct = Math.min(97, Math.round(basePct + (j / Math.max(1, jobs.length)) * spanPct));

      onProgress({
        stage: 'transcribing',
        percent: pct,
        message: `[${j + 1}/${jobs.length}] ${clipLabel} taranıyor... (${allSegments.length} altyazı)`,
      });

      const wavName = `chunk_${j}.wav`;
      const wavPath = path.join(tmpDir, wavName);
      try {
        await extractTrimmedAudio(job.clip.filePath, job.chunkSrcStart, job.chunkSrcDur, wavPath, 'wav16k', {
          boost: false,
          audioStreamCount: job.clip.audioStreamCount,
          reversed: Boolean(job.clip.reversed),
        });
      } catch (ex: any) {
        lastError = ex?.message || String(ex);
        continue;
      }

      const levels = measureWavLevels(wavPath);
      if (levels.peakDb > maxPeakDb) maxPeakDb = levels.peakDb;
      if (levels.peakDb < -60) {
        // Truly dead/silent chunk — skip cleanly without wasting API/CPU time
        continue;
      }

      let activeWavForVerify = wavPath;
      let chunkSegs: TranscribedSegment[] = [];
      try {
        chunkSegs = await transcribeWavOnce(wavPath, wavName, `out_${j}`, job.chunkSrcDur, false);
      } catch (ex: any) {
        const msg = ex?.message || String(ex);
        if (/API|401|403|anahtar|iptal/i.test(msg)) {
          throw ex;
        }
        lastError = msg;
      }

      // Automatic per-clip Pass 2 Vocal-Boost Retry if an audible clip returned 0 segments!
      if (chunkSegs.length === 0 && levels.peakDb >= -60) {
        checkSpeechCanceled();
        const boostName = `chunk_${j}_b.wav`;
        const boostPath = path.join(tmpDir, boostName);
        try {
          if (isCloud) {
            await sleepWithAbort(350, activeSpeechAbort?.signal);
          }
          await extractTrimmedAudio(job.clip.filePath, job.chunkSrcStart, job.chunkSrcDur, boostPath, 'wav16k', {
            boost: true,
            audioStreamCount: job.clip.audioStreamCount,
            reversed: Boolean(job.clip.reversed),
          });
          chunkSegs = await transcribeWavOnce(boostPath, boostName, `out_${j}_b`, job.chunkSrcDur, true);
          if (chunkSegs.length > 0) {
            // CRITICAL: verify Pass 2 segments against boostPath, NOT the unboosted raw wavPath!
            activeWavForVerify = boostPath;
          }
        } catch (ex: any) {
          const msg = ex?.message || String(ex);
          if (/API|401|403|anahtar|iptal/i.test(msg)) {
            throw ex;
          }
          lastError = msg;
        }
      }

      let verified = filterSilentWavSegments(activeWavForVerify, chunkSegs);

      // Cueaxis-style Missed-Speech Gap Recovery:
      // If a clip already produced some captions but still has audible uncovered gaps (>= 1.8s, peak >= -36 dB),
      // extract each gap with ±0.8s context and run a targeted vocal-boost pass so mid-clip or late speech is NEVER dropped!
      if (verified.length > 0 && job.chunkSrcDur >= 5.0) {
        const uncoveredGaps = findAudibleUncoveredGaps(activeWavForVerify, verified, {
          minGapSec: 1.8,
          minPeakDb: -36,
          maxGaps: 3,
        });
        for (let gi = 0; gi < uncoveredGaps.length; gi++) {
          checkSpeechCanceled();
          if (isCloud) {
            await sleepWithAbort(350, activeSpeechAbort?.signal);
          }
          const gap = uncoveredGaps[gi];
          const ctxStart = Math.max(0, gap.start - 0.8);
          const ctxEnd = Math.min(job.chunkSrcDur, gap.end + 0.8);
          const ctxDur = ctxEnd - ctxStart;
          if (ctxDur < 0.8) continue;

          const gapWavName = `gap_${j}_${gi}.wav`;
          const gapWavPath = path.join(tmpDir, gapWavName);
          try {
            await extractTrimmedAudio(
              job.clip.filePath,
              job.chunkSrcStart + ctxStart,
              ctxDur,
              gapWavPath,
              'wav16k',
              { boost: true, audioStreamCount: job.clip.audioStreamCount, reversed: Boolean(job.clip.reversed) }
            );
            const recRaw = await transcribeWavOnce(gapWavPath, gapWavName, `out_gap_${j}_${gi}`, ctxDur, true);
            const recVerified = filterSilentWavSegments(gapWavPath, recRaw);
            for (const rs of recVerified) {
              const mappedStart = ctxStart + rs.start;
              const mappedEnd = ctxStart + rs.end;
              // Keep ONLY segments that actually fall inside the missed gap window
              if (mappedEnd > gap.start + 0.1 && mappedStart < gap.end - 0.1) {
                verified.push({
                  start: Math.max(gap.start, mappedStart),
                  end: Math.min(gap.end, Math.max(Math.max(gap.start, mappedStart) + 0.25, mappedEnd)),
                  text: rs.text,
                });
              }
            }
          } catch (ex: any) {
            const msg = ex?.message || String(ex);
            if (/API|401|403|anahtar|iptal/i.test(msg)) {
              throw ex;
            }
            lastError = msg;
          }
        }
        verified = sanitizeAndDeoverlapSegments(verified, 42);
      }

      if (verified.length > 0) {
        clipsWithSpeechSet.add(job.clipIdx);
        const clipStart = Math.max(0, job.clip.clipStartTime);
        const clipEnd = clipStart + job.clip.clipDuration;
        for (const s of verified) {
          const absStart = Math.max(clipStart, Math.min(clipEnd - 0.12, clipStart + job.chunkLocalOffset + s.start / job.speed));
          const absEnd = Math.min(clipEnd, Math.max(absStart + 0.22, clipStart + job.chunkLocalOffset + s.end / job.speed));
          allSegments.push({
            start: Number(absStart.toFixed(3)),
            end: Number(absEnd.toFixed(3)),
            text: s.text,
          });
        }
      }
    }

    clipsWithSpeech = clipsWithSpeechSet.size;
    const missingClipNames = validClips
      .map((c, i) => ({ name: c.name || `Klip ${i + 1}`, hasSpeech: clipsWithSpeechSet.has(i) }))
      .filter((x) => !x.hasSpeech)
      .map((x) => x.name);
    const finalSegs = sanitizeAndDeoverlapSegments(allSegments, 42);

    if (finalSegs.length === 0) {
      onProgress({ stage: 'done', percent: 100, message: 'Konuşma algılanamadı.' });
      return {
        segments: [],
        engine: engineLabel,
        audioPeakDb: maxPeakDb,
        diagnostic:
          lastError ||
          `Ses algılandı (${maxPeakDb} dB) ancak anlaşılır konuşma çözümlenemedi. Konuşma ayrı bir ses katmanındaysa "Sadece Sesler" veya "Tüm Sesler" seçeneğini deneyin.`,
      };
    }

    const rateLimitHit = lastError && /429|rate|limit/i.test(lastError);
    const partialDiag =
      missingClipNames.length > 0
        ? rateLimitHit
          ? `API hız limiti (429) nedeniyle bazı klipler atlandı (${missingClipNames.length}): ${missingClipNames.slice(0, 4).join(', ')}${missingClipNames.length > 4 ? '…' : ''}. "Eksikleri Tamamla" butonuyla kalanları oluşturabilirsiniz.`
          : `Altyazı bulunamayan/sessiz klip (${missingClipNames.length}): ${missingClipNames.slice(0, 4).join(', ')}${missingClipNames.length > 4 ? '…' : ''}`
        : undefined;

    onProgress({
      stage: 'done',
      percent: 100,
      message: `${clipsWithSpeech}/${validClips.length} klipten ${finalSegs.length} temiz Türkçe altyazı oluşturuldu!`,
    });
    return {
      segments: finalSegs,
      engine: `${engineLabel} • ${clipsWithSpeech}/${validClips.length} klip`,
      audioPeakDb: maxPeakDb,
      diagnostic: partialDiag,
    };
  } catch (err: any) {
    if (speechCancelRequested || err?.name === 'AbortError') {
      throw new Error('Altyazı oluşturma iptal edildi.');
    }
    throw err;
  } finally {
    cleanup();
  }
}

export async function transcribeMediaClip(
  req: TranscribeRequest,
  onProgress: (ev: TranscribeProgress) => void
): Promise<TranscribeResult> {
  beginSpeechJob();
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
        engine:
          req.provider === 'deepgram'
            ? 'Deepgram Nova-3'
            : req.provider === 'gemini'
            ? 'Gemini AI'
            : req.provider === 'groq'
            ? 'Groq Whisper'
            : req.provider === 'openai'
            ? 'OpenAI Whisper'
            : 'Whisper',
        audioPeakDb: -96,
        diagnostic:
          'Bu video dosyasında hiç ses kanalı bulunmuyor. Konuşma ayrı bir ses dosyasındaysa yukarıdan o ses klibini seçin.',
      };
    }

    // Mode A1 / A2 / A3 / A4: Cloud Providers (Deepgram / Groq / OpenAI / Gemini)
    if (
      req.provider === 'deepgram' ||
      req.provider === 'groq' ||
      req.provider === 'openai' ||
      (req.provider === 'gemini' && req.geminiApiKey?.trim())
    ) {
      if (req.provider === 'deepgram' && !req.deepgramApiKey?.trim()) {
        throw new Error('Deepgram Nova-3 için ücretsiz Deepgram API anahtarı gerekir (console.deepgram.com).');
      }
      if (req.provider === 'groq' && !req.groqApiKey?.trim()) {
        throw new Error('Groq Whisper için ücretsiz Groq API anahtarı gerekir (console.groq.com).');
      }
      if (req.provider === 'openai' && !req.openaiApiKey?.trim()) {
        throw new Error('OpenAI Whisper için OpenAI API anahtarı gerekir.');
      }

      onProgress({ stage: 'extracting', percent: 18, message: 'Videodan konuşma sesi çıkarılıyor...' });
      const wavPath = path.join(tmpDir, 'clip.wav');
      await extractTrimmedAudio(req.filePath, req.sourceStart, sourceDur, wavPath, 'wav16k', { audioStreamCount });

      const levels = measureWavLevels(wavPath);
      const engineName =
        req.provider === 'deepgram'
          ? 'Deepgram Nova-3'
          : req.provider === 'groq'
          ? 'Groq Whisper Large-v3-Turbo'
          : req.provider === 'openai'
          ? 'OpenAI Whisper'
          : 'Gemini AI';

      if (levels.peakDb < -55) {
        onProgress({ stage: 'done', percent: 100, message: 'Ses kanalı sessiz görünüyor.' });
        return {
          segments: [],
          engine: engineName,
          audioPeakDb: levels.peakDb,
          diagnostic: `Bu klibin ses kanalı neredeyse tamamen sessiz (${levels.peakDb} dB). Konuşma ayrı bir ses dosyasındaysa yukarıdan o ses klibini seçin.`,
        };
      }

      const mp3Path = path.join(tmpDir, 'audio.mp3');
      await encodeWavToMp3(wavPath, mp3Path, sourceDur);

      onProgress({
        stage: 'transcribing',
        percent: 58,
        message:
          req.provider === 'deepgram'
            ? 'Deepgram Nova-3 konuşmayı çözümlüyor (~1–2 sn)...'
            : req.provider === 'groq'
            ? 'Groq Whisper Large-v3-Turbo konuşmayı çözümlüyor (~2–3 sn)...'
            : req.provider === 'openai'
            ? 'OpenAI Whisper konuşmayı çözümlüyor...'
            : 'Gemini AI konuşmayı Türkçe çözümlüyor...',
      });

      const rawSegs =
        req.provider === 'deepgram'
          ? await transcribeWithDeepgram({
              apiKey: req.deepgramApiKey!,
              mp3Path,
              language: lang,
            })
          : req.provider === 'groq'
          ? await transcribeWithOpenAICompatible({
              endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
              apiKey: req.groqApiKey!,
              model: 'whisper-large-v3-turbo',
              mp3Path,
              language: lang,
              providerLabel: 'Groq Whisper',
            })
          : req.provider === 'openai'
          ? await transcribeWithOpenAICompatible({
              endpoint: 'https://api.openai.com/v1/audio/transcriptions',
              apiKey: req.openaiApiKey!,
              model: 'whisper-1',
              mp3Path,
              language: lang,
              providerLabel: 'OpenAI Whisper',
            })
          : await transcribeWithGemini(mp3Path, lang, req.geminiApiKey!, req.geminiModel || 'gemini-2.5-flash');

      checkSpeechCanceled();
      const verifiedCloud = filterSilentWavSegments(wavPath, rawSegs);
      const mapped = sanitizeAndDeoverlapSegments(
        verifiedCloud.map((s) => ({
          start: req.clipStartTime + Math.min(req.clipDuration - 0.1, s.start / speed),
          end: req.clipStartTime + Math.min(req.clipDuration, Math.max(s.start / speed + 0.25, s.end / speed)),
          text: s.text,
        })),
        42
      );

      if (mapped.length === 0) {
        onProgress({ stage: 'done', percent: 100, message: 'Konuşma algılanamadı.' });
        return {
          segments: [],
          engine: engineName,
          audioPeakDb: levels.peakDb,
          diagnostic:
            'Bu klipte anlaşılır konuşma bulunamadı (müzik veya arka plan sesi uydurma yazıya çevrilmedi). Konuşma ayrı bir ses dosyasındaysa o klibi seçin.',
        };
      }

      onProgress({ stage: 'done', percent: 100, message: `${mapped.length} temiz Türkçe altyazı oluşturuldu!` });
      return { segments: mapped, engine: engineName, audioPeakDb: levels.peakDb };
    }

    // Mode B: Built-In Free Offline Whisper.cpp (Base / Small / Large-v3-Turbo Q5) + Silero VAD v6.2
    const whisperBin = resolveWhisperBinary();
    if (!whisperBin) {
      throw new Error(
        'Yerleşik Whisper motoru bulunamadı. Deepgram Nova-3, Groq Whisper, OpenAI Whisper veya Gemini bulut modunu seçebilir ya da .SRT dosyası içe aktarabilirsiniz.'
      );
    }

    const modelKey: 'base' | 'small' | 'turbo' =
      req.model === 'turbo' ? 'turbo' : req.model === 'small' ? 'small' : 'base';
    const safeModelPath = await ensureLocalWhisperModel(modelKey, onProgress);
    // Skip Silero VAD download while whisper.cpp --vad timestamp bug (#3174) is bypassed
    const safeVadPath: string | null = null;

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

    onProgress({ stage: 'transcribing', percent: 64, message: 'Whisper AI konuşmayı algılıyor (Türkçe)...' });
    const pass1 = await runWhisperCli({
      whisperBin,
      modelPath: safeModelPath,
      tmpDir,
      wavFileName: 'clip.wav',
      outBaseName: 'out',
      language: lang,
      noSpeechThold: 0.72,
      vadModelPath: safeVadPath,
      vadThreshold: 0.45,
      onPercent: (wp) => {
        onProgress({
          stage: 'transcribing',
          percent: Math.min(86, Math.round(64 + wp * 0.22)),
          message: `Whisper AI${safeVadPath ? ' + Silero VAD' : ''} konuşmayı çözümlüyor (%${wp})...`,
        });
      },
    });

    const srtRaw1 = fs.existsSync(pass1.srtPath) ? fs.readFileSync(pass1.srtPath, 'utf-8') : '';
    let parsed = parseSrtContent(srtRaw1);
    if (parsed.length === 0) {
      parsed = parseWhisperStdout(pass1.stdout);
    }

    // Automatic Pass 2 Recovery: if Pass 1 returned 0 segments on non-silent audio, boost vocals & relax thresholds!
    let activeWavForVerify = wavPath;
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
        noSpeechThold: 0.9,
        logprobThold: -2.0,
        entropyThold: 3.0,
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
      if (parsed.length > 0) {
        // CRITICAL: verify Pass 2 segments against boostWavPath, NOT unboosted wavPath!
        activeWavForVerify = boostWavPath;
      }
    }

    checkSpeechCanceled();
    const verifiedLocal = filterSilentWavSegments(activeWavForVerify, parsed);
    const mapped = sanitizeAndDeoverlapSegments(
      verifiedLocal.map((s) => ({
        start: req.clipStartTime + Math.min(req.clipDuration - 0.1, s.start / speed),
        end: req.clipStartTime + Math.min(req.clipDuration, Math.max(s.start / speed + 0.25, s.end / speed)),
        text: s.text,
      })),
      42
    );

    if (mapped.length === 0) {
      const sampleRaw = (srtRaw1 || pass1.stdout || '').replace(/\s+/g, ' ').trim().slice(0, 110);
      const hint =
        modelKey === 'base'
          ? 'Ses algılandı ancak Whisper Base konuşmayı metne dökemedi (arka plan müziği veya düşük ses olabilir). Groq Whisper veya Whisper Small ile tekrar deneyin.'
          : 'Ses algılandı ancak anlaşılır konuşma çözümlenemedi. Konuşma ayrı bir ses katmanındaysa yukarıdan o ses klibini seçin.';
      onProgress({ stage: 'done', percent: 100, message: 'Konuşma algılanamadı.' });
      return {
        segments: [],
        engine: `Whisper (${modelKey})`,
        audioPeakDb: levels.peakDb,
        diagnostic: sampleRaw ? `${hint} (Ses: ${levels.peakDb} dB • Çıktı: ${sampleRaw})` : `${hint} (Ses: ${levels.peakDb} dB)`,
      };
    }

    onProgress({ stage: 'done', percent: 100, message: `${mapped.length} temiz Türkçe altyazı oluşturuldu!` });
    return { segments: mapped, engine: `Whisper (${modelKey})`, audioPeakDb: levels.peakDb };
  } catch (err: any) {
    if (speechCancelRequested || err?.name === 'AbortError') {
      throw new Error('Altyazı oluşturma iptal edildi.');
    }
    throw err;
  } finally {
    cleanup();
  }
}
