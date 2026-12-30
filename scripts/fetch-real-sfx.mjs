#!/usr/bin/env node
/**
 * Downloads and optimizes all 62 curated CC0 1.0 real-recorded sound effects and short music beds
 * into `resources/sfx/<id>.mp3` so CutForge Studio ships with 100% genuine, offline, royalty-free audio.
 *
 * Run during CI portable build right after FFmpeg is downloaded into `resources/bin/`.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const catalogPath = path.join(rootDir, 'src', 'utils', 'realSfxCatalog.json');
const outDir = path.join(rootDir, 'resources', 'sfx');

const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));

function resolveFfmpeg() {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const local = path.join(rootDir, 'resources', 'bin', exe);
  if (fs.existsSync(local)) return local;
  return exe;
}

function encodeUrl(u) {
  try {
    const parsed = new URL(u);
    parsed.pathname = parsed.pathname
      .split('/')
      .map((seg) => encodeURIComponent(decodeURIComponent(seg)))
      .join('/');
    return parsed.toString();
  } catch {
    return u;
  }
}

async function downloadWithRetry(url, destPath, retries = 3) {
  const safeUrl = encodeUrl(url);
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(safeUrl, {
        headers: { 'User-Agent': 'CutForgeStudio-Build/1.5' },
        redirect: 'follow',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${safeUrl}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 512) throw new Error(`File too small (${buf.length}B) for ${safeUrl}`);
      fs.writeFileSync(destPath, buf);
      return;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 600 * attempt));
    }
  }
  throw lastErr;
}

function transcodeToMp3(ffmpeg, rawPath, mp3Path, item) {
  return new Promise((resolve, reject) => {
    const args = ['-y', '-i', rawPath, '-vn'];

    if (Array.isArray(item.repeatPattern) && item.repeatPattern.length > 1) {
      const n = item.repeatPattern.length;
      const splitOuts = item.repeatPattern.map((_, i) => `[s${i}]`).join('');
      const parts = [
        `[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,asplit=${n}${splitOuts}`,
      ];
      const mixInputs = [];
      item.repeatPattern.forEach((step, i) => {
        const delayMs = Math.max(0, Math.round((Number(step.at) || 0) * 1000));
        const gain = Number(step.gain ?? 1).toFixed(2);
        const rate = Number(step.rate ?? 1);
        const stepFilters = [];
        if (Math.abs(rate - 1) > 0.005) {
          stepFilters.push(`asetrate=${Math.round(44100 * rate)}`, 'aresample=44100');
        }
        stepFilters.push(`volume=${gain}`);
        if (delayMs > 0) {
          stepFilters.push(`adelay=${delayMs}|${delayMs}`);
        }
        parts.push(`[s${i}]${stepFilters.join(',')}[p${i}]`);
        mixInputs.push(`[p${i}]`);
      });
      let postMix = `${mixInputs.join('')}amix=inputs=${n}:duration=longest:normalize=0,alimiter=limit=0.95`;
      if (item.audioFilter) {
        postMix += `,${item.audioFilter}`;
      }
      if (item.maxSeconds && item.maxSeconds > 1.5) {
        const maxS = Number(item.maxSeconds);
        const fadeDur = Math.min(0.4, maxS * 0.12);
        const fadeStart = Math.max(0.2, maxS - fadeDur);
        postMix += `,atrim=0:${maxS.toFixed(2)},afade=t=out:st=${fadeStart.toFixed(2)}:d=${fadeDur.toFixed(2)}`;
      }
      parts.push(`${postMix}[aout]`);
      args.push('-filter_complex', parts.join(';'), '-map', '[aout]', '-ar', '44100', '-ac', '2');
    } else {
      args.push('-ar', '44100', '-ac', '2');
      const filters = [];

      if (item.audioFilter) {
        filters.push(item.audioFilter);
      }

      if (item.maxSeconds && item.maxSeconds > 2) {
        const maxS = Number(item.maxSeconds);
        args.push('-t', String(maxS));
        const fadeDur = Math.min(1.8, maxS * 0.12);
        const fadeStart = Math.max(0.5, maxS - fadeDur);
        filters.push(`afade=t=out:st=${fadeStart.toFixed(2)}:d=${fadeDur.toFixed(2)}`);
      }

      if (filters.length > 0) {
        args.push('-af', filters.join(','));
      }
    }

    const bitrate = item.isMusic ? '112k' : '128k';
    args.push('-c:a', 'libmp3lame', '-b:a', bitrate, mp3Path);

    execFile(ffmpeg, args, { windowsHide: true }, (err, _stdout, stderr) => {
      if (err) {
        reject(new Error(`FFmpeg failed for ${item.id}: ${stderr?.slice(-250) || err.message}`));
      } else {
        resolve();
      }
    });
  });
}

async function run() {
  fs.mkdirSync(outDir, { recursive: true });
  const ffmpeg = resolveFfmpeg();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cutforge-sfx-build-'));
  console.log(`Bundling ${catalog.length} real CC0 audio tracks using ${ffmpeg}...`);

  let completed = 0;
  let totalBytes = 0;
  const concurrency = 6;
  const queue = [...catalog];

  const worker = async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item) break;
      const outMp3 = path.join(outDir, `${item.id}.mp3`);
      if (fs.existsSync(outMp3) && fs.statSync(outMp3).size > 2048) {
        completed++;
        totalBytes += fs.statSync(outMp3).size;
        continue;
      }
      const ext = path.extname(new URL(item.sourceUrl).pathname) || '.audio';
      const rawTmp = path.join(tmpDir, `${item.id}${ext}`);
      await downloadWithRetry(item.sourceUrl, rawTmp);
      await transcodeToMp3(ffmpeg, rawTmp, outMp3, item);
      const sz = fs.statSync(outMp3).size;
      if (sz < 1500) {
        throw new Error(`Encoded MP3 too small (${sz}B) for ${item.id}`);
      }
      totalBytes += sz;
      completed++;
      try {
        fs.unlinkSync(rawTmp);
      } catch {
        // ignore
      }
      if (completed % 10 === 0 || completed === catalog.length) {
        console.log(`  [${completed}/${catalog.length}] bundled (${(totalBytes / (1024 * 1024)).toFixed(2)} MB total)`);
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    fs.writeFileSync(
      path.join(outDir, 'LICENSES.txt'),
      [
        'CutForge Studio Built-in Sound Effects & Music Library',
        'All audio tracks in this directory are licensed under CC0 1.0 Universal (Public Domain).',
        'Sources:',
        '- https://github.com/Robj1925/free-sfx-library (Wyzowl sfx-kit, Soundkit, Barty-Bart Freesound/Kenney CC0, JingleScript CC0, Warfork CC0, Red Eclipse CC0)',
        '- https://github.com/SoundSafari/CC0-1.0-Music (Public Domain / CC0-1.0 Music)',
      ].join('\n'),
      'utf-8'
    );
    console.log(`Done! ${completed} real CC0 MP3 tracks ready (${(totalBytes / (1024 * 1024)).toFixed(2)} MB).`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('Failed to bundle real CC0 SFX library:', err);
  process.exit(1);
});
