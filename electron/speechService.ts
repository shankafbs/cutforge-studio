import { app } from 'electron';
import { spawn } from 'node:child_process';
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
  model?: 'base' | 'small';
  provider?: 'whisper' | 'gemini';
  geminiApiKey?: string;
  geminiModel?: string;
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

const WHISPER_MODELS: Record<'base' | 'small', { file: string; url: string; sizeMb: number }> = {
  base: {
    file: 'ggml-base.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin',
    sizeMb: 141,
  },
  small: {
    file: 'ggml-small.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin',
    sizeMb: 466,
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

function getModelsDir(): string {
  const dir = path.join(app.getPath('userData'), 'models');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getSpeechEngineStatus() {
  const whisperBin = resolveWhisperBinary();
  const dir = getModelsDir();
  const basePath = path.join(dir, WHISPER_MODELS.base.file);
  const smallPath = path.join(dir, WHISPER_MODELS.small.file);
  return {
    whisperAvailable: Boolean(whisperBin),
    baseModelDownloaded: fs.existsSync(basePath) && fs.statSync(basePath).size > 10_000_000,
    smallModelDownloaded: fs.existsSync(smallPath) && fs.statSync(smallPath).size > 50_000_000,
    modelsDir: dir,
  };
}

function downloadFileWithRedirects(
  url: string,
  destPath: string,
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
        downloadFileWithRedirects(nextUrl, destPath, onProgress, redirectsLeft - 1).then(resolve).catch(reject);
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

      res.pipe(ws);
      ws.on('finish', () => {
        ws.close(() => {
          try {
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

function extractTrimmedAudio(
  filePath: string,
  sourceStart: number,
  sourceDuration: number,
  outPath: string,
  format: 'wav16k' | 'mp3'
): Promise<void> {
  return new Promise((resolve, reject) => {
    const ffmpeg = resolveFfmpegBin();
    const args: string[] = [
      '-y',
      '-ss',
      Math.max(0, sourceStart).toFixed(3),
      '-t',
      Math.max(0.3, sourceDuration).toFixed(3),
      '-i',
      filePath,
      '-vn',
    ];
    if (format === 'wav16k') {
      args.push('-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', outPath);
    } else {
      args.push('-ar', '16000', '-ac', '1', '-b:a', '32k', outPath);
    }

    const proc = spawn(ffmpeg, args);
    let errTail = '';
    proc.stderr.on('data', (d: Buffer) => {
      errTail = (errTail + d.toString()).slice(-500);
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 256) {
        resolve();
      } else {
        reject(new Error(`Videodan ses çıkarılamadı (kod ${code}): ${errTail.slice(-200)}`));
      }
    });
  });
}

export function parseSrtContent(raw: string): TranscribedSegment[] {
  const clean = raw.replace(/^\uFEFF/, '').replace(/\r/g, '').trim();
  if (!clean) return [];
  const blocks = clean.split(/\n\s*\n/);
  const parseTs = (ts: string) => {
    const m = ts.trim().match(/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/);
    if (!m) return 0;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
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

    if (!text) continue;
    // Skip Whisper silence/non-speech hallucination markers
    if (/^(\[.*\]|\(.*\)|♪+|…+)$/.test(text)) continue;

    const start = parseTs(sStr);
    const end = Math.max(start + 0.35, parseTs(eStr));
    out.push({ start, end, text });
  }
  return out;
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
): Promise<{ segments: TranscribedSegment[]; engine: string }> {
  if (!req.filePath || !fs.existsSync(req.filePath)) {
    throw new Error('Ses çözümlenecek medya dosyası bulunamadı.');
  }

  const speed = Math.max(0.25, Math.min(4, Number(req.speed || 1)));
  const sourceDur = Math.max(0.4, req.clipDuration * speed);
  const lang = req.language || 'tr';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cutforge-stt-'));

  const cleanup = () => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };

  try {
    // Mode A: Optional Gemini Cloud Transcription
    if (req.provider === 'gemini' && req.geminiApiKey?.trim()) {
      onProgress({ stage: 'extracting', percent: 15, message: 'Videodan ses çıkarılıyor...' });
      const mp3Path = path.join(tmpDir, 'audio.mp3');
      await extractTrimmedAudio(req.filePath, req.sourceStart, sourceDur, mp3Path, 'mp3');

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

    // Mode B: Built-In Free Offline Whisper.cpp (True Multilingual Turkish STT)
    const whisperBin = resolveWhisperBinary();
    if (!whisperBin) {
      throw new Error(
        'Yerleşik Whisper motoru bulunamadı. Yapay Zeka sekmesinden ücretsiz Gemini API anahtarı girerek bulut modunu kullanabilirsiniz.'
      );
    }

    const modelKey = req.model === 'small' ? 'small' : 'base';
    const modelMeta = WHISPER_MODELS[modelKey];
    const modelPath = path.join(getModelsDir(), modelMeta.file);

    if (!fs.existsSync(modelPath) || fs.statSync(modelPath).size < 10_000_000) {
      onProgress({
        stage: 'downloading',
        percent: 5,
        message: `Türkçe Whisper (${modelKey}) modeli ilk kez indiriliyor (${modelMeta.sizeMb} MB)...`,
      });
      await downloadFileWithRedirects(modelMeta.url, modelPath, (pct, gotMb, totMb) => {
        const mbTxt = totMb > 0 ? `${gotMb.toFixed(0)}/${totMb.toFixed(0)} MB` : `${gotMb.toFixed(0)} MB`;
        onProgress({
          stage: 'downloading',
          percent: Math.max(5, Math.min(55, Math.round(5 + pct * 0.5))),
          message: `Türkçe ses tanıma modeli indiriliyor (%${pct} • ${mbTxt}) — yalnızca 1 kez indirilir`,
        });
      });
    }

    onProgress({ stage: 'extracting', percent: 60, message: 'Videodan 16kHz ses ayrıştırılıyor...' });
    const wavPath = path.join(tmpDir, 'clip.wav');
    await extractTrimmedAudio(req.filePath, req.sourceStart, sourceDur, wavPath, 'wav16k');

    onProgress({ stage: 'transcribing', percent: 72, message: 'Whisper AI konuşmayı algılıyor (Türkçe)...' });
    const outBase = path.join(tmpDir, 'out');
    const srtPath = `${outBase}.srt`;

    await new Promise<void>((resolve, reject) => {
      const args = [
        '-m',
        modelPath,
        '-f',
        wavPath,
        '-l',
        lang,
        '--max-len',
        '42',
        '--split-on-word',
        '-osrt',
        '-of',
        outBase,
        '-t',
        String(Math.max(2, Math.min(8, os.cpus().length))),
      ];

      const proc = spawn(whisperBin, args, {
        cwd: path.dirname(whisperBin),
        windowsHide: true,
      });

      let stderrTail = '';
      proc.stderr.on('data', (d: Buffer) => {
        const txt = d.toString();
        stderrTail = (stderrTail + txt).slice(-600);
        const pctMatch = txt.match(/progress\s*=\s*(\d+)%/i);
        if (pctMatch) {
          const wp = Math.min(100, Number(pctMatch[1]));
          onProgress({
            stage: 'transcribing',
            percent: Math.min(98, Math.round(72 + wp * 0.26)),
            message: `Whisper AI konuşmayı çözümlüyor (%${wp})...`,
          });
        }
      });

      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(srtPath)) {
          resolve();
        } else {
          reject(new Error(`Whisper altyazı hatası (kod ${code}): ${stderrTail.slice(-220)}`));
        }
      });
    });

    const srtRaw = fs.readFileSync(srtPath, 'utf-8');
    const parsed = parseSrtContent(srtRaw);
    const mapped: TranscribedSegment[] = parsed.map((s) => ({
      start: req.clipStartTime + Math.min(req.clipDuration - 0.1, s.start / speed),
      end: req.clipStartTime + Math.min(req.clipDuration, Math.max(s.start / speed + 0.35, s.end / speed)),
      text: s.text,
    }));

    onProgress({ stage: 'done', percent: 100, message: `${mapped.length} Türkçe altyazı oluşturuldu!` });
    return { segments: mapped, engine: `Whisper (${modelKey})` };
  } finally {
    cleanup();
  }
}
